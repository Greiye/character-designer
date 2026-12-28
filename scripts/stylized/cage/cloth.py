# Offline cloth simulation: real folds for the fabric garments, plus fold shading and stitch distances.
import numpy as np, open3d as o3d
from numba import njit
from scipy.spatial import cKDTree

CELL=.006
class Body:
    """Signed distance to the skin on a grid (negative inside)."""
    def __init__(s,V,t):
        s.lo=V.min(0)-.06; n=np.ceil((V.max(0)+.06-s.lo)/CELL).astype(int); sc=o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(V.astype('f4')),o3d.core.Tensor(t.astype('u4')))
        g=np.stack(np.meshgrid(*[np.arange(k)*CELL+l for k,l in zip(n,s.lo)],indexing='ij'),-1).astype('f4'); s.d=sc.compute_signed_distance(o3d.core.Tensor(g)).numpy().astype('f8')

@njit(nogil=True)
def _sdf(d,lo,x,y,z):
    fx=(x-lo[0])/CELL; fy=(y-lo[1])/CELL; fz=(z-lo[2])/CELL; i=int(fx); j=int(fy); k=int(fz)
    if i<0 or j<0 or k<0 or i>=d.shape[0]-1 or j>=d.shape[1]-1 or k>=d.shape[2]-1: return 1.
    a=fx-i; b=fy-j; c=fz-k; r=0.
    for u in range(2):
        for v in range(2):
            for w in range(2): r+=d[i+u,j+v,k+w]*(a if u else 1-a)*(b if v else 1-b)*(c if w else 1-c)
    return r

@njit(nogil=True)
def _run(p,home,inv,keep,e,L,ke,thick,d,lo,steps,sub,g,drag):
    n=len(p); q=p.copy(); dt=1/60/sub
    for st in range(steps):
        fade=1. if st<steps*.8 else .9           # settle at the end
        for _ in range(sub):
            for i in range(n):
                if inv[i]==0: continue
                for a in range(3):
                    v=(p[i,a]-q[i,a])*(1-drag)*fade; q[i,a]=p[i,a]; p[i,a]+=v+(g*dt*dt if a==1 else 0)+(home[i,a]-p[i,a])*keep[i]
            for c in range(len(e)):
                i=e[c,0]; j=e[c,1]; w=inv[i]+inv[j]
                if w==0: continue
                x=p[i,0]-p[j,0]; y=p[i,1]-p[j,1]; z=p[i,2]-p[j,2]; l=(x*x+y*y+z*z)**.5+1e-12
                k=ke[c]; r=(l-L[c])/l*k/w
                p[i,0]-=x*r*inv[i]; p[i,1]-=y*r*inv[i]; p[i,2]-=z*r*inv[i]; p[j,0]+=x*r*inv[j]; p[j,1]+=y*r*inv[j]; p[j,2]+=z*r*inv[j]
            for i in range(n):
                if inv[i]==0: continue
                s=_sdf(d,lo,p[i,0],p[i,1],p[i,2])
                if s<thick[i]:
                    h=.003; gx=_sdf(d,lo,p[i,0]+h,p[i,1],p[i,2])-_sdf(d,lo,p[i,0]-h,p[i,1],p[i,2]); gy=_sdf(d,lo,p[i,0],p[i,1]+h,p[i,2])-_sdf(d,lo,p[i,0],p[i,1]-h,p[i,2]); gz=_sdf(d,lo,p[i,0],p[i,1],p[i,2]+h)-_sdf(d,lo,p[i,0],p[i,1],p[i,2]-h)
                    m=(gx*gx+gy*gy+gz*gz)**.5
                    if m<1e-9: continue
                    m=(thick[i]-s)/m; p[i,0]+=gx*m; p[i,1]+=gy*m; p[i,2]+=gz*m
                    for a in range(3): q[i,a]+=(p[i,a]-q[i,a])*.35      # friction
    return p

def edges(t):
    e=np.sort(np.r_[t[:,:2],t[:,1:],t[:,[2,0]]],1); return np.unique(e,axis=0)
def bends(t):
    m={}; o=[]
    for a,b,c in t.tolist():
        for i,j,k in((a,b,c),(b,c,a),(c,a,b)):
            key=(min(i,j),max(i,j))
            if key in m: o.append((min(m[key],k),max(m[key],k)))
            else: m[key]=k
    return np.array(o)
def boundary(t):
    e=np.r_[t[:,:2],t[:,1:],t[:,[2,0]]]; k={(a,b) for a,b in e.tolist()}; return np.array(sorted({v for a,b in k if (b,a) not in k for v in(a,b)}))

def simulate(P,t,body,thick,pin,axis,girth,length,keep=.0004,bend=.08,steps=80,sub=14,seed=0,drag=.02):
    """Hangs the garment P on the body. The fabric is `girth` x `length` bigger than the tailored shape; the slack becomes folds."""
    e=edges(t); b=bends(t); rng=np.random.default_rng(seed)
    def rest(q):
        v=P[q[:,0]]-P[q[:,1]]; a=axis[q].mean(1); a/=np.linalg.norm(a,axis=1,keepdims=True); s=(v*a).sum(1); r=np.linalg.norm(v-a*s[:,None],axis=1); gg=girth[q].mean(1); ll=length[q].mean(1); return np.hypot(s*ll,r*gg)
    E=np.r_[e,b]; L=np.r_[rest(e),rest(b)]; k=np.r_[np.full(len(e),.9),np.full(len(b),bend)]; o=rng.permutation(len(E)); inv=(~pin).astype('f8')
    p=P+rng.normal(size=P.shape)*.0008*inv[:,None]
    return _run(p,P.copy(),inv,np.broadcast_to(keep,len(P)).astype('f8').copy(),E[o].astype('i8'),L[o],k[o],np.broadcast_to(thick,len(P)).astype('f8').copy(),body.d,body.lo,steps,sub,-1.6,drag)

def shade(P,t,N,others,n=72,reach=.07):
    """Open sky per vertex, 0 to 1: folds, armpits and layers under other layers go dark."""
    sc=o3d.t.geometry.RaycastingScene()
    for V,q in [(P,t)]+others: sc.add_triangles(o3d.core.Tensor(V.astype('f4')),o3d.core.Tensor(q.astype('u4')))
    r=np.random.default_rng(0); d=r.normal(size=(n,3)); d/=np.linalg.norm(d,axis=1,keepdims=True); a=np.zeros(len(P))
    for q in d:
        D=N+q*.98; D/=np.linalg.norm(D,axis=1,keepdims=True); h=sc.cast_rays(o3d.core.Tensor(np.c_[P+N*.0012,D].astype('f4')))['t_hit'].numpy(); a+=np.where(np.isfinite(h),np.clip(h/reach,0,1)**.7,1)
    return a/n
