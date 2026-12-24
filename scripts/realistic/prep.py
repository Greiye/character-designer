# stage 1: base.npz; bodies, uv raster, AO -> stage.npz
from mh import *; import open3d as o3d, json
V,T,F,FT,G=obj(D+'3dobjs/base.obj'); np.savez('base.npz',V=V,T=T,F=F,FT=FT,G=G)
B={'average':V+.6*body('male')+.4*body('male',mus='max')*1.0,'slim':V+.35*body('male')+.65*body('male',mus='min',wt='min')*1.0,'broad':V+.25*body('male')+.45*body('male',mus='max')+.3*body('male',mus='max',wt='max'),'female':V+.75*body('female')+.25*body('female',mus='max')}
sk=json.load(open(D+'rigs/default.mhskel')); wj=json.load(open(D+'rigs/default_weights.mhw'))['weights']
fl=min(b[:13380,1].min() for b in [B['average']])
for k in B: B[k]=(B[k]-[0,B[k][:13380,1].min(),0])*.1
for k,b in B.items(): print(k,'height',b[:13380,1].max().round(3))
bf=G=='body'; f,ft=F[bf],FT[bf]; tr=np.r_[f[:,:3],f[f[:,3]>=0][:,[0,2,3]]]; tt=np.r_[ft[:,:3],ft[f[:,3]>=0][:,[0,2,3]]]
S=2048; s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(np.c_[T,np.zeros(len(T))].astype('f4')),o3d.core.Tensor(tt.astype('u4')))
gx,gy=np.meshgrid((np.arange(S)+.5)/S,1-(np.arange(S)+.5)/S); r=s.cast_rays(o3d.core.Tensor(np.stack([gx,gy,np.ones_like(gx),0*gx,0*gx,-np.ones_like(gx)],-1).astype('f4')))
hit=np.isfinite(r['t_hit'].numpy()); pid=np.where(hit,r['primitive_ids'].numpy(),0).astype(int); uv=r['primitive_uvs'].numpy(); w=np.stack([1-uv.sum(-1),uv[...,0],uv[...,1]],-1)
print('uv coverage',hit.mean())
X=B['average']; 
def vn(X,t):
    n=np.zeros_like(X); c=np.cross(X[t[:,1]]-X[t[:,0]],X[t[:,2]]-X[t[:,0]])
    for k in range(3): np.add.at(n,t[:,k],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
N=vn(X,tr)
sc=o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(X.astype('f4')),o3d.core.Tensor(tr.astype('u4')))
rng=np.random.default_rng(1); nb=13380; ao=np.zeros(nb); R=64
d=rng.normal(size=(R,3)); d/=np.linalg.norm(d,axis=1,keepdims=True)
for q in d:
    dd=np.where((N[:nb]@q)[:,None]<0,-q,q); o=X[:nb]+N[:nb]*.0012; t=sc.cast_rays(o3d.core.Tensor(np.c_[o,dd].astype('f4')))['t_hit'].numpy(); c=(N[:nb]*dd).sum(1); ao+=c*np.clip(np.where(np.isfinite(t),t,9)/.06,0,1)*2/R
np.savez('stage.npz',**{'B_'+k:b for k,b in B.items()},tr=tr,tt=tt,hit=hit,pid=pid.astype(np.int32),w=w.astype('f4'),ao=ao,N=N)
from PIL import Image
P=(X[tr[pid]]*w[...,None]).sum(-2); Image.fromarray((np.where(hit[...,None],np.clip((P-[-.6,0,-.2])/[1.2,1.8,.5],0,1),0)*255).astype('u1')).resize((900,900)).save('uv.png')
mx=max(int(i) for v in wj.values() for i,_ in v); print('max weighted vert',mx)
