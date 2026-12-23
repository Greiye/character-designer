from parts import *
m=np.load('masks.npz'); hit,pid,w=st['hit'],st['pid'],st['w']; ey=m['eye'][1]; tr_=st['tr']; NB=vn(X[:13380],tr_)
sc=o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(X[:13380].astype('f4')),o3d.core.Tensor(tr_.astype('u4')))
sc2=o3d.t.geometry.RaycastingScene(); sc2.add_triangles(o3d.core.Tensor(X[:13380].astype('f4')),o3d.core.Tensor(tr_.astype('u4'))); 
def near(p):
    q=sc.compute_closest_points(o3d.core.Tensor(p.astype('f4'))); c=q['points'].numpy(); f=q['primitive_ids'].numpy(); uv=q['primitive_uvs'].numpy(); W=np.c_[1-uv.sum(1),uv]; n=(NB[tr_[f]]*W[...,None]).sum(1); n/=np.linalg.norm(n,axis=1,keepdims=True); return c,n,f,W,((p-c)*n).sum(1)
nz=lambda a:a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
C=np.array([0,ey+.022,.028])
def roots(mask,n,r):
    # uniform on the surface: area-weighted triangles, accepted by mask
    f=np.arange(len(tr_)); a=np.linalg.norm(np.cross(X[tr_[:,1]]-X[tr_[:,0]],X[tr_[:,2]]-X[tr_[:,0]]),axis=1); fm=np.zeros(len(tr_)); np.maximum.at(fm,pid[hit],m[mask][hit]); a=a*(fm>.05); mean=np.zeros(len(tr_)); c=np.zeros(len(tr_)); np.add.at(mean,pid[hit],m[mask][hit]); np.add.at(c,pid[hit],1); a*=mean/np.maximum(c,1)
    k=r.choice(len(tr_),n,p=a/a.sum()); b=r.dirichlet([1,1,1],n); return (X[tr_[k]]*b[...,None]).sum(1),(NB[tr_[k]]*b[...,None]).sum(1),k,b
HAIR={}; GRP={}
def cards(name,P0,N0,k,b,step,L,W,seg,r,lift,wig=.0,taper=.6,chest=False,snug=None):
    n=len(P0); P=[P0+N0*.0012]; p=P0.copy(); N=[N0]
    for s in range(1,seg+1):
        t=s/seg; d=step(p,N[-1],t); d=nz(d+r.normal(size=d.shape)*wig); p=p+d*(L/seg)[:,None]
        for _ in range(2):
            c,nn,_f,_w,h=near(p); need=lift(t); q=np.maximum(need-h,0)*(h>-.08); p=p+nn*q[:,None]
            if snug: over=np.maximum(h-(need+snug),0)*ss(p[:,1]-ey,-.075,-.015)*(h<.12); p=p-nn*over[:,None]
        P.append(p.copy()); N.append(nn)
    P=np.stack(P,1); N=np.stack(N,1); T_=nz(np.gradient(P,axis=1)); 
    out=nz(P-C*[1,1,1]*np.array([1,1,1])); 
    B_=nz(np.cross(T_,nz(N*.6+out*.4))+0); tw=r.normal(size=(n,1,1))*.35; NN=nz(np.cross(B_,T_)); B_=nz(B_+NN*tw)
    ts=np.linspace(0,1,seg+1)[None,:,None]; ww=W[:,None,None]*(1-taper*ts**2)/2; Vv=np.stack([P-B_*ww,P+B_*ww],2).reshape(-1,3); sn=nz(NN*.5+out*.5); Nn=np.repeat(sn,2,1).reshape(-1,3)
    va=r.integers(0,8,n); fl=r.integers(0,2,n); u0=(va+fl)/8; u1=(va+1-fl)/8; U=np.stack([np.stack([np.broadcast_to(u0[:,None],(n,seg+1)),np.broadcast_to(u1[:,None],(n,seg+1))],-1),np.broadcast_to(1-ts,(n,seg+1,2))],-1).reshape(-1,2)
    tone=np.repeat(np.clip(1+r.normal(size=n)*.13,.6,1.4)[:,None],(seg+1)*2,1)*np.repeat(.55+.45*np.linspace(0,1,seg+1)**.6,2)[None]; o=np.arange(n)[:,None]*(seg+1)*2; q=np.arange(seg)*2
    F_=np.stack([np.stack([q,q+1,q+2],-1),np.stack([q+1,q+3,q+2],-1)],1).reshape(-1,3); F_=(o[...,None]+F_[None]).reshape(-1,3); GRP.setdefault(name,[]).append((n,seg,va,fl))
    g=HAIR.setdefault(name,dict(V=[],N=[],U=[],C=[],F=[],tri=[],b=[],o=0)); g['V'].append(Vv); g['N'].append(Nn); g['U'].append(U); g['C'].append(tone.ravel()); g['F'].append(F_+g['o']); g['tri'].append(np.repeat(k,(seg+1)*2)); g['b'].append(np.repeat(b,(seg+1)*2,0)); g['o']+=len(Vv)
crown=np.array([.01,ey+.108,-.015])
R=lambda s:np.random.default_rng(s)
def pick(q,m_): return tuple(a[m_] for a in q)
down=np.array([0,-1,0.])
# crop: short, forward on top, down at the sides
r=R(1); q=roots('scalp',3400,r); y=q[0][:,1]-ey; side=ss(-y,-.075,-.02)
def st_(p,n,t): top=ss(p[:,1]-ey,.02,.085)[:,None]; f=np.stack([p[:,0]*2.2,0*p[:,0],np.where(p[:,2]>-.03,1.-.75*ss(q[0][:,2],.075,.095),-.6)],1); return nz((f*top+down*(1-top)*1.0)+n*(.55-.5*t+.5*ss(q[0][:,2],.07,.09)[:,None])*(.35+.65*top))
cards('hair.crop',*q,st_,.012+.026*ss(y,.02,.09)*r.uniform(.7,1.2,len(y)),.010+.005*r.random(len(y)),3,r,lambda t:.002+.004*t,.12)
# spiky: up and out
r=R(2); q=roots('scalp',2600,r); y=q[0][:,1]-ey; cl=nz(r.normal(size=(60,3))+[0,.3,0]); ci=cKDTree(cl).query(nz(q[0]-C))[1]
def st2(p,n,t): top=ss(p[:,1]-ey,.0,.08)[:,None]; return nz(n*.9+cl[ci]*(.4+.6*t)+np.array([0,.5,.25])*top+down*(1-top)*.8)
cards('hair.spiky',*q,st2,(.016+.05*ss(y,.0,.085))*r.uniform(.75,1.15,len(y)),.013+.006*r.random(len(y)),4,r,lambda t:.002+.004*t,.10,.85)
# falling hair helper
def fall(part,fw,out=.0):
    sgn=np.where(q[0][:,0]>=part,1.,-1.)
    def f(p,n,t):
        top=ss(p[:,1]-ey,.03,.10)[:,None]; back=ss(-q[0][:,2],-.03,.03); d=np.stack([sgn*(1-.5*back)*1.0,0*sgn,-.35-.5*back+fw*(q[0][:,2]>.08)],1); return nz(d*top*1.0+down*(1.15-top)+n*(.15*(1-t))+np.stack([sgn*out*t,0*sgn,0*sgn],1))
    return f
def front_clear(p0): return ss(p0[:,2],.075,.10)
# bob
r=R(3); q=roots('scalp',2600,r); q=pick(q,(q[0][:,1]>ey-.045)&~((q[0][:,2]>.078)&(np.abs(q[0][:,0])<.052))); y=q[0][:,1]-ey; L=(y+.115)*1.05+.055*ss(y,.03,.1)+.0; L*=r.uniform(.94,1.03,len(y)); 
cards('hair.bob',*q,fall(.012,0),L.clip(.03),.015+.007*r.random(len(y)),9,r,lambda t:.003+.012*min(1,t*2)+0*t,.05,.45,snug=.004)
q=roots('scalp',2600,r); mm=(q[0][:,2]>.085)&(np.abs(q[0][:,0])<.055)&(q[0][:,1]>ey+.05); q=pick(q,mm)
def bang(p,n,t): return nz(np.stack([p[:,0]*3,0*p[:,0]-.55-t*.9,0*p[:,0]+.7-t*.9],1)+n*.15)
cards('hair.bob',*q,bang,.052*r.uniform(.9,1.1,mm.sum()),.013+.005*r.random(mm.sum()),5,r,lambda t:.004+.005*t,.05,.5)
# long
r=R(4); q=roots('scalp',2900,r); y=q[0][:,1]-ey; L=(.36+.07*ss(y,.0,.1))*r.uniform(.86,1.04,len(y)); 
cards('hair.long',*q,fall(-.010,-.25),L,.018+.009*r.random(len(y)),14,r,lambda t:.003+.012*min(1,t*3)+.012*ss(t,.5,.8),.045,.5,snug=.004)
# twin tails: scalp hair swept to two ties, then tails
r=R(5); q=roots('scalp',2600,r); sg=np.where(q[0][:,0]>=0,1.,-1.); tie=np.stack([sg*.083,0*sg+ey+.055,0*sg-.035],1); LL=np.linalg.norm(tie-q[0],axis=1)
def sweep(p,n,t): return nz(tie-p)
cards('hair.twintails',*q,sweep,LL*1.0,.015+.006*r.random(len(sg)),6,r,lambda t:.003+.005*np.sin(np.pi*min(t,1)),.02,.4)
n=360; sg=np.where(r.random(n)<.5,1.,-1.); base=np.stack([sg*.090,0*sg+ey+.055,0*sg-.035],1)+r.normal(size=(n,3))*.006; _,nn,k,b,_=near(base); a=r.uniform(0,2*np.pi,n); rad=np.stack([np.cos(a),0*a,np.sin(a)],1)
def tail(p,n,t): return nz(np.stack([sg*(1.3*(1-t)**2),0*sg+.35*(1-t)**3-1.0*ss(t,.0,.35),0*sg-.1],1)+rad*(.38-.62*t))
cards('hair.twintails',base,nn,k,b,tail,.34*r.uniform(.85,1.05,n),.020+.008*r.random(n),12,r,lambda t:.012+.02*ss(t,.4,.7),.03,.6)
q=roots('scalp',2600,r); mm=(q[0][:,2]>.088)&(np.abs(q[0][:,0])<.05)&(q[0][:,1]>ey+.052); q=pick(q,mm); cards('hair.twintails',*q,bang,.050*r.uniform(.85,1.1,mm.sum()),.013+.005*r.random(mm.sum()),5,r,lambda t:.004+.005*t,.05,.5)
# beards
for nm,n,L0,sd in (('beard.short',2600,.011,6),('beard.full',3000,.030,7)):
    r=R(sd); q=roots('beard',n,r); y=q[0][:,1]-ey; mou=(y>float(m['my']))&(np.abs(q[0][:,0])<.032); chin=ss(-y,.085,.12)
    def bs(p,n,t): return nz(n*(.45-.3*t)+down*.9+np.stack([np.where(mou,np.sign(p[:,0])*1.3,0),np.where(mou,.25,0),0*y],1)+np.array([0,0,.25]))
    LL=L0*np.where(mou,.55,.55+.6*chin)*r.uniform(.8,1.15,n); LL*=ss(-y,.01,.05)*.6+.4
    cards(nm,*q,bs,LL,.006+.003*r.random(n) if nm=='beard.short' else .008+.004*r.random(n),3,r,lambda t:.0008+.002*t,.14,.7)
for h in HAIR.values():
    for k in ('V','N','U','C','F','tri','b'): h[k]=np.concatenate(h[k])
print({k:len(v['F']) for k,v in HAIR.items()})
# strand texture 8 columns
from PIL import Image, ImageDraw, ImageFilter
def tex():
    r=R(9); W,H=1024,512; al=np.zeros((H*2,W*2)); lu=np.zeros((H*2,W*2)); A=Image.new('L',(W*2,H*2),0); Lm=Image.new('L',(W*2,H*2),150); da,dl=ImageDraw.Draw(A),ImageDraw.Draw(Lm); cw=W*2//8
    for c in range(8):
        for i in range(46):
            x0=c*cw+cw*(.10+.80*r.random()); e=r.uniform(.55,1.0); cx=c*cw+cw/2; conv=r.uniform(.1,.45); wv=r.normal()*8; v=int(r.uniform(95,235)); pts=[]
            for s in np.linspace(0,1,24): t=s*e; xx=x0+(cx-x0)*conv*t**2+wv*np.sin(t*3); pts.append((min(max(xx,c*cw+4),c*cw+cw-4),t*H*2))
            for j in range(23): wd=max(1,int(9*(1-(j/23)**2*.75))); da.line([pts[j],pts[j+1]],fill=255,width=wd); dl.line([pts[j],pts[j+1]],fill=v,width=wd+2)
    Image.merge('LA',[Lm.resize((W,H),Image.LANCZOS),A.resize((W,H),Image.LANCZOS)]).convert('RGBA').save('hair.png')
tex()
