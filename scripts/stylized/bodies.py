# Quaternius bodies in 17-bone form, plus slimmer builds. -> qbodies.npz
import sys,os; Q=os.environ['STYLIZED_WORK'].rstrip('/')+'/'; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from qload import load; import numpy as np
from scipy.spatial import cKDTree
B17=['hips','spine','chest','neck','head','leftUpperArm','leftLowerArm','leftHand','rightUpperArm','rightLowerArm','rightHand','leftUpperLeg','leftLowerLeg','leftFoot','rightUpperLeg','rightLowerLeg','rightFoot']
def to17(n):
    s={'l':'left','r':'right'}.get(n[-1],'') if '_' in n else ''; b=n[:-2] if n[-2:] in('_l','_r') else n
    if b in('root','pelvis'): return 'hips'
    if b=='spine_01': return 'spine'
    if b in('spine_02','spine_03','clavicle'): return 'chest'
    if b=='neck_01': return 'neck'
    if b=='Head': return 'head'
    for k,v in dict(upperarm='UpperArm',lowerarm='LowerArm',thigh='UpperLeg',calf='LowerLeg',foot='Foot',ball='Foot',ball_leaf='Foot').items():
        if b==k: return s+v
    return s+'Hand'
def w17(J,W,names):
    M=np.array([B17.index(to17(n)) for n in names]); o=np.zeros((len(J),17)); 
    for k in range(J.shape[1]): np.add.at(o,(np.arange(len(J)),M[J[:,k]]),W[:,k])
    return o/o.sum(1,keepdims=True)
def w65(J,W,n):
    o=np.zeros((len(J),n)); 
    for k in range(J.shape[1]): np.add.at(o,(np.arange(len(J)),J[:,k]),W[:,k])
    return o/o.sum(1,keepdims=True)
O=Q+'src/outfits/Exports/glTF (Godot-Unreal)/Modular Parts/'
def segs(j,n):
    g=lambda k:j[n.index(k)]
    r=[]
    for s in 'lr': r+=[(f'upperarm_{s}',g(f'upperarm_{s}'),g(f'lowerarm_{s}')),(f'lowerarm_{s}',g(f'lowerarm_{s}'),g(f'hand_{s}')),(f'thigh_{s}',g(f'thigh_{s}'),g(f'calf_{s}')),(f'calf_{s}',g(f'calf_{s}'),g(f'foot_{s}'))]
    return r
if __name__=='__main__':
    out={}
    for s in('Male','Female'):
        M,n,b=load(Q+f'src/base/Base Characters/Superhero_{s}_FullBody.gltf'); m=max(M,key=lambda m:len(m['P'])); j=b[:,:3,3]
        P=m['P']; W=w65(m['J'],m['W'],len(n))
        r,rn,rb=load(O+f'{s}_Peasant_Arms.gltf'); r=[x for x in r]; jr=rb[:,:3,3]
        print(s,'joint shift regular vs superhero mm',np.abs(jr-j).max(1).round(4).max()*1000)
        arms=r[-1]['P'] if s=='Male' else load(O+'Female_Ranger_Arms.gltf')[0][1]['P']
        for k,a,c in segs(j,n)[:2]:
            d=(c-a)/np.linalg.norm(c-a); 
            def rad(X): 
                t=(X-a)@d/np.linalg.norm(c-a); y=np.linalg.norm((X-a)-((X-a)@d)[:,None]*d,axis=1); return [np.median(y[(t>u)&(t<u+.2)&(y<.12)]).round(4) if ((t>u)&(t<u+.2)&(y<.12)).any() else None for u in(0,.2,.4,.6,.8)]
            print(k,'superhero',rad(P),'regular',rad(arms))
        for part in('Legs','Body'):
            x=load(O+f'{s}_Ranger_{part}.gltf')[0][0]['P']
            for y0 in(.5,.6,.7,.8,.95,1.05,1.15,1.25,1.35):
                f=lambda X:X[(abs(X[:,1]-y0)<.02)&(abs(X[:,0])<.24)]
                a,c=f(P),f(x)
                if len(c)>8: print(part,y0,'body x',a[:,0].max().round(3),'z',a[:,2].min().round(3),a[:,2].max().round(3),' garment x',c[:,0].max().round(3),'z',c[:,2].min().round(3),c[:,2].max().round(3))
