import json,numpy as np,os
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(f):
    g=json.load(open(f)); B=[open(os.path.join(os.path.dirname(f),b['uri'].replace('%20',' ')),'rb').read() for b in g['buffers']]
    def acc(i):
        a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]; t=CT[a['componentType']]; n=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0)
        st=v.get('byteStride',0); 
        if st and st!=n*t().itemsize: x=np.stack([np.frombuffer(B[v['buffer']],t,n,o+k*st) for k in range(a['count'])])
        else: x=np.frombuffer(B[v['buffer']],t,a['count']*n,o).reshape(-1,n)
        if a.get('normalized'): x=x/np.iinfo(t).max
        return x
    out=[]
    for m in g['meshes']:
        for p in m['primitives']:
            A=p['attributes']; d=dict(name=m['name'],mat=g['materials'][p['material']]['name'],P=acc(A['POSITION']).astype(float),N=acc(A['NORMAL']).astype(float),uv=acc(A['TEXCOORD_0']).astype(float),F=acc(p['indices']).reshape(-1,3).astype(int),J=acc(A['JOINTS_0']).astype(int),W=acc(A['WEIGHTS_0']).astype(float))
            if 'JOINTS_1' in A: d['J']=np.c_[d['J'],acc(A['JOINTS_1'])];d['W']=np.c_[d['W'],acc(A['WEIGHTS_1'])]
            out.append(d)
    sk=g['skins'][0]; ibm=acc(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1); names=[g['nodes'][j]['name'] for j in sk['joints']]
    return out,names,np.linalg.inv(ibm)
