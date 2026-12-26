# Packs arrays into one binary file with a table of contents, and garments in the form the browser reads.
import numpy as np, json
i16=lambda a,s:np.round(np.asarray(a)/s).clip(-32767,32767).astype('i2')
class Store:
    def __init__(s): s.blob=bytearray(); s.sec={}
    def put(s,n,a,scale=None):
        a=np.ascontiguousarray(a); ty={'int16':'i16','uint16':'u16','uint8':'u8','int8':'i8','uint32':'u32'}[a.dtype.name]
        while len(s.blob)%4: s.blob.append(0)
        s.sec[n]=dict(o=len(s.blob),n=int(a.size),t=ty,**({'s':scale} if scale else {})); s.blob.extend(a.tobytes())
    def garment(s,n,q,mp):
        R=q['R']; ref=np.zeros((len(R),4),int); wt=np.zeros((len(R),4))
        for i,r in enumerate(R):
            r=sorted(r,key=lambda a:-a[1])[:4]
            for j,(v,x) in enumerate(r): ref[i,j]=mp[v]; wt[i,j]=x
        wt/=wt.sum(1,keepdims=True); wq=np.round(wt*255).astype(int); wq[:,0]+=255-wq.sum(1); put=s.put
        put(f'g.{n}.ref',ref.astype('u2')); put(f'g.{n}.w',wq.astype('u1')); put(f'g.{n}.h',i16(q['h'],1e-5),1e-5); put(f'g.{n}.off',i16(q['off'],2e-5),2e-5); put(f'g.{n}.ao',np.round(q['ao'].clip(0,1)*255).astype('u1')); put(f'g.{n}.st',np.round((q['stitch']/.0005).clip(-127,127)).astype('i1')); put(f'g.{n}.uv',i16(q['uv'],1e-4),1e-4); put(f'g.{n}.idx',q['t'].astype('u2').ravel() if len(R)<65536 else q['t'].astype('u4').ravel())
        return dict(verts=len(R),tris=len(q['t']),tint=q['chan'],mat=q['mat'],shade=q['shade'])
