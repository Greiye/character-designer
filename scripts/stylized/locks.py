"""Chunky painted-style locks for the hairstyles the free Quaternius set has no model for."""
import numpy as np
def frames(path,nrm):
    t=np.gradient(path,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9; s=np.cross(t,nrm); s/=np.linalg.norm(s,axis=1,keepdims=True)+1e-9; return s,np.cross(s,t)
def lock(path,nrm,width,thick,sides=6):
    n=len(path); s,u=frames(path,nrm); t=np.linspace(0,1,n); w=width*np.minimum(1,(t/.18+.45))*np.sqrt(np.clip(1-t**2.4,0,1)); w[-1]=1e-4; a=np.linspace(0,2*np.pi,sides,endpoint=False)
    P=(path[:,None]+s[:,None]*(np.cos(a)[None,:,None]*w[:,None,None])+u[:,None]*(np.sin(a)[None,:,None]*w[:,None,None]*thick)).reshape(-1,3); uv=np.stack([np.tile(.5+.5*np.cos(a),(n,1)),np.repeat(1-t[:,None],sides,1)],-1).reshape(-1,2)
    F=[(i*sides+j,(i+1)*sides+j,i*sides+(j+1)%sides) for i in range(n-1) for j in range(sides)]+[(i*sides+(j+1)%sides,(i+1)*sides+j,(i+1)*sides+(j+1)%sides) for i in range(n-1) for j in range(sides)]
    return P,np.array(F),uv
def spread(P,n,seed=0):
    r=np.random.default_rng(seed); i=[int(r.integers(len(P)))]; d=np.linalg.norm(P-P[i[0]],axis=1)
    for _ in range(n-1): i.append(int(d.argmax())); d=np.minimum(d,np.linalg.norm(P-P[i[-1]],axis=1))
    return np.array(i)
def make(style,scalpP,scalpN,eye,top,sdf,closest,seed=1):
    """scalpP/N: points on the scalp and their normals"""
    r=np.random.default_rng(seed); H=top-eye[1]; c=np.array([0,eye[1]+H*.35,scalpP[:,2].mean()]); out=[]
    U=lambda v:v/(np.linalg.norm(v)+1e-9)
    def grow(p,n,field,length,steps,lift,width,thick,hug=0):
        L=[p+n*lift*.3]; q=L[0].copy(); Ns=[n]
        for k in range(steps):
            t=(k+1)/steps; q=q+U(field(q,n,t))*length/steps
            d=sdf(q[None])[0]; want=lift*(.6+.4*np.sin(np.pi*min(1,t*1.2)))
            if d<want: cp,cn=closest(q[None]); q=cp[0]+cn[0]*want
            elif hug and q[1]>eye[1]-.03: cp,cn=closest(q[None]); q=cp[0]+U(q-cp[0])*(want+(d-want)*(1-hug))
            cp,cn=closest(q[None]); nn=U(q-cp[0]) if np.linalg.norm(q-cp[0])>.004 else cn[0]; Ns.append(U(Ns[-1]*.5+nn*.5)); L.append(q.copy())
        out.append(lock(np.array(L),np.array(Ns),width,thick))
    crown=np.array([0,top,c[2]-.015])
    if style=='spiky':
        for i in spread(scalpP,84,seed):
            p,n=scalpP[i],scalpN[i]; hi=np.clip((p[1]-eye[1])/H,0,1); fr=p[2]>c[2]+.045
            f=lambda q,n0,t,h=hi,fr=fr:n0*(.22+.38*h)+np.array([0,1.0*h**1.5-.55*(1-h),(.75*(1-t) if fr else -.75+.2*h)])+r.normal(size=3)*.10
            grow(p,n,f,.038+.055*hi**1.5+r.uniform(0,.014),6,.007+.004*hi,.0175,.5)
    if style=='swept':
        part=.028
        for i in spread(scalpP,84,seed):
            p,n=scalpP[i],scalpN[i]; sd=1. if p[0]<part else -1.; hi=np.clip((p[1]-eye[1])/H,0,1); fr=p[2]>c[2]+.02
            f=lambda q,n0,t,sd=sd,hi=hi,fr=fr:np.array([-sd*(.9 if hi>.45 else .1),(.35-.9*t) if fr and hi>.45 else -.35-.4*t,(.15-1.1*t) if fr else -.9])
            grow(p,n,f,(.075+.075*hi)+r.uniform(0,.015),8,.013+.010*hi*fr,.0195,.42,.85)
    if style in('bob','twintails'):
        tail=[np.array([s*.082,eye[1]+H*.42,c[2]-.02]) for s in(-1,1)]
        for i in spread(scalpP,86 if style=='bob' else 70,seed):
            p,n=scalpP[i],scalpN[i]; away=p-crown; away[1]=0; away=U(away); fr=p[2]>c[2]+.045 and abs(p[0])<.055
            if style=='bob':
                goal=eye[1]+.026 if fr else eye[1]-.098; ln=max(.03,(p[1]-goal)*1.12+.01)
                f=lambda q,n0,t,a=away:np.array([a[0]*(.8-.9*t),-1.-t*.4,a[2]*(.7-.8*t)]); grow(p,n,f,ln,5 if fr else 10,.013,.0185,.42,.7)
            elif fr and p[1]>eye[1]+.02: grow(p,n,lambda q,n0,t,a=away:np.array([a[0]*.7+np.sign(p[0]+1e-6)*.25*t,-1.,a[2]*.6]),max(.03,(p[1]-eye[1]-.008)*1.1),5,.012,.0175,.42)
            else:
                g=tail[int(p[0]>0)]; ln=np.linalg.norm(g-p)*1.12; grow(p,n,lambda q,n0,t,g=g:g-q+1e-5,max(ln,.02),7,.010,.0175,.4)
        if style=='twintails':
            for s,g in zip((-1,1),tail):
                for k in range(11):
                    a=2*np.pi*k/10+.3; o=np.array([0,np.cos(a),np.sin(a)])*(.016 if k<10 else 0); ln=.33+r.uniform(-.05,.03); t=np.linspace(0,1,12)[:,None]; P=g+[s*.012,0,0]+o*(1+1.1*np.sin(np.pi*np.clip(t*1.15,0,1)))+np.c_[s*(.055*np.sin(np.pi*.5*np.clip(t*2.2,0,1))+.012*np.sin(t*5+k)),-(t**1.25)*ln+.012*np.sin(np.pi*np.clip(t*4,0,1)),-.018*t]
                    N=np.tile(U(o+[s*.4,0,.001]),(12,1)); out.append(lock(P,N,.0165,.6))
    P=[];F=[];uv=[];n=0
    for a,b,u in out: P.append(a);F.append(b+n);uv.append(u);n+=len(a)
    return np.concatenate(P),np.concatenate(F),np.concatenate(uv)
