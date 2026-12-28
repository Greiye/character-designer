# Warps the MakeHuman cage onto one Quaternius build. usage: fit.py <build> -> cage_<build>.npz
import sys,os,json,time; Q=os.environ['STYLIZED_WORK'].rstrip('/')+'/'; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np,open3d as o3d,scipy.sparse as sp; from scipy.sparse.linalg import splu; from scipy.spatial import cKDTree
k=sys.argv[1]; MD=os.environ['MAKEHUMAN_DATA']+'/'; W2=Q+'cage_work/'
z=np.load(W2+'base.npz'); st=np.load(W2+'stage.npz'); F0,G=z['F'],z['G']; X=st['B_'+k].copy(); qb=np.load(Q+'qb.npz'); g=lambda n:qb[f'{k}.{n}']
tri=lambda F:np.r_[F[:,:3],F[F[:,3]>=0][:,[0,2,3]]]
T=tri(F0[G=='body']); nb=13380
P,F=g('P'),g('F'); names=list(qb['names']); J=g('j')
def scene(P,F): s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(P.astype('f4')),o3d.core.Tensor(F.astype('u4'))); return s
def vn(P,t):
    n=np.zeros_like(P); c=np.cross(P[t[:,1]]-P[t[:,0]],P[t[:,2]]-P[t[:,0]])
    for i in range(3): np.add.at(n,t[:,i],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
# ---- pose the cage bone by bone
sk=json.load(open(MD+'rigs/default.mhskel')); wj=json.load(open(MD+'rigs/default_weights.mhw'))['weights']; bo=sk['bones']; jt=lambda n,e='head':X[sk['joints'][bo[n][e]]].mean(0); q=lambda n:J[names.index(n)]
seg={}
def add(n,h,t,qh,qt): seg[n]=(np.array(h),np.array(t),np.array(qh),np.array(qt))
eyeM=(jt('eye.L')+jt('eye.R'))/2; E=g('eP'); eyeQ=np.array([0,(g('L.ball')[1]),g('L.ball')[2]])
mid=lambda a,b,t:a+(b-a)*t
add('root',jt('root'),jt('spine03'),q('pelvis'),q('spine_02')); add('spine03',jt('spine03'),jt('spine01'),q('spine_02'),q('spine_03')); add('spine01',jt('spine01'),jt('neck01'),q('spine_03'),q('neck_01')); add('neck01',jt('neck01'),jt('head'),q('neck_01'),q('Head'))
for S,s in(('L','l'),('R','r')):
    add('clavicle.'+S,jt('clavicle.'+S),jt('upperarm01.'+S),q('clavicle_'+s),q('upperarm_'+s)); add('upperarm.'+S,jt('upperarm01.'+S),jt('lowerarm01.'+S),q('upperarm_'+s),q('lowerarm_'+s)); add('lowerarm.'+S,jt('lowerarm01.'+S),jt('wrist.'+S),q('lowerarm_'+s),q('hand_'+s))
    add('wrist.'+S,jt('wrist.'+S),jt('finger3-1.'+S),q('hand_'+s),q('middle_01_'+s))
    for i,f in enumerate(('thumb','index','middle','ring','pinky'),1):
        for c in(1,2,3): add(f'finger{i}-{c}.{S}',jt(f'finger{i}-{c}.{S}'),jt(f'finger{i}-{c}.{S}','tail'),q(f'{f}_0{c}_{s}'),q(f'{f}_0{c+1}'+('_leaf_' if c==3 else '_')+s))
    add('upperleg.'+S,jt('upperleg01.'+S),jt('lowerleg01.'+S),q('thigh_'+s),q('calf_'+s)); add('lowerleg.'+S,jt('lowerleg01.'+S),jt('foot.'+S),q('calf_'+s),q('foot_'+s)); add('foot.'+S,jt('foot.'+S),jt('toe2-1.'+S),q('foot_'+s),q('ball_'+s))
def group(n):
    while n:
        S=n[-1] if '.' in n else ''; b=n.split('.')[0]
        if n in seg: return n
        if b in('root','spine05','spine04','pelvis'): return 'root'
        if b in('spine02','spine03'): return 'spine03'
        if b=='spine01' or b=='breast': return 'spine01'
        if b[:4]=='neck': return 'neck01'
        if b=='head': return 'head'
        if b in('shoulder01',): return 'clavicle.'+S
        for a in('upperarm','lowerarm','upperleg','lowerleg'):
            if b.startswith(a): return a+'.'+S
        if b.startswith('metacarpal'): return 'wrist.'+S
        if b.startswith('toe'): return 'foot.'+S
        n=bo[n]['parent']
gs=list(seg)+['head']; WW=np.zeros((19158,len(gs)))
for n,l in wj.items(): i=np.array([int(a[0]) for a in l]); np.add.at(WW[:,gs.index(group(n))],i,np.array([a[1] for a in l]))
no=WW.sum(1)<1e-6; ii=np.flatnonzero(~no[:nb]); WW[no]=WW[ii[cKDTree(X[ii]).query(X[no])[1]]]; WW/=WW.sum(1,keepdims=True)
def rot(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);c=a@b;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c)
Y=np.zeros_like(X)
# head: box fit from landmarks (eyes, chin, crown)
hv=np.flatnonzero(WW[:nb,gs.index('head')]>.9); topM=X[hv,1].max(); topQ=P[:,1].max(); sy=(topQ-eyeQ[1])/(topM-eyeM[1]); ys=P[(P[:,1]>eyeQ[1]+.03)]; xs=X[hv][X[hv,1]>eyeM[1]+.03]; sx=np.abs(ys[:,0]).max()/np.abs(xs[:,0]).max(); sz=np.ptp(ys[:,2])/np.ptp(xs[:,2]); print(k,'head scale',np.round([sx,sy,sz],3))
eyeQ[2]=eyeM[2]*0+ (ys[:,2].max()-(xs[:,2].max()-eyeM[2])*sz)
for i,n in enumerate(gs):
    w=WW[:,[i]]
    if n=='head': Y+=w*((X-eyeM)*[sx,sy,sz]+eyeQ); continue
    h,t,qh,qt=seg[n]; L=np.linalg.norm(t-h); L2=np.linalg.norm(qt-qh); d=(t-h)/L; a=(X-h)@d; y=X-h-a[:,None]*d; Y+=w*(qh+((a*L2/L)[:,None]*d+y)@rot(t-h,qt-qh).T)
# ---- landmarks, measured the same way on both
def marks(sc,ball,zeye,ny0):
    c=ball; st_=.00025; gx=np.arange(c[0]-.03,c[0]+.03,st_); gy=np.arange(c[1]-.022,c[1]+.022,st_); A,B=np.meshgrid(gx,gy); r=np.stack([A,B,0*A+1,0*A,0*A,0*A-1],-1).astype('f4')
    z1=1-sc.cast_rays(o3d.core.Tensor(r))['t_hit'].numpy(); z2=1-zeye.cast_rays(o3d.core.Tensor(r))['t_hit'].numpy(); vis=z2>z1
    from scipy.ndimage import label; lb,nn=label(vis); vis=lb==1+np.argmax([(lb==i+1).sum() for i in range(nn)]); cols=np.flatnonzero(vis.any(0)); o=[]
    for f in(0.,.12,.3,.5,.7,.88,1.):
        i=int(round(cols[0]+f*(cols[-1]-cols[0]))); yy=np.flatnonzero(vis[:,i])
        for y in(yy[-1]+1,yy[0]-1): o.append([gx[i],gy[y],z1[y,i]])
    o=np.array(o); yy=np.arange(c[1]-.14,c[1]+.03,.0003); prof=lambda x:1-sc.cast_rays(o3d.core.Tensor(np.stack([0*yy+x,yy,0*yy+1,0*yy,0*yy,0*yy-1],-1).astype('f4')))['t_hit'].numpy()
    from scipy.signal import argrelextrema as ae; zz=prof(.0003); ns=np.argmax(np.where(yy<c[1]-.02,np.nan_to_num(zz,neginf=-9),-9)); m=[[0,yy[ns],zz[ns]]]
    lo=[i for i in ae(zz,np.less_equal,order=6)[0] if yy[ns]-.055<yy[i]<yy[ns]-.004]; hi=[i for i in ae(zz,np.greater_equal,order=6)[0] if yy[ns]-.06<yy[i]<yy[ns]-.008]
    base=lo[-1]; hi=[i for i in hi if i<base]; up=hi[-1]; lw=[i for i in hi if i<up-10][-1]; ln=lw+int(np.argmin(zz[lw:up])); 
    ch=[i for i in lo if i<lw]; dent=ch[-1] if ch else lw-30; chin=dent-60+int(np.argmax(zz[dent-60:dent])) if dent>60 else 0
    for i in(base,up,ln,lw,dent,chin): m.append([0,yy[i],zz[i]])
    # lip line outwards from the middle
    y0=yy[ln]; line=[]
    for x in np.arange(.001,.034,.001):
        zc=prof(x); w=np.flatnonzero(np.abs(yy-y0)<.0035); i=w[np.argmin(zc[w])]; dep=min(zc[i:i+22].max(),zc[max(i-22,0):i+1].max())-zc[i]
        if dep<.0008 and x>.018: break
        y0=yy[i]; line.append([x,y0,zc[i]])
    return o,np.array(m),np.array(line)
Qs=scene(P,F); eL=E[:,0]>0; Qe=scene(E,g('eF')); lb=g('L.ball')
qo,qm,ql=marks(Qs,lb,Qe,0)
eT=tri(F0[G=='helper-l-eye']); ev=np.unique(eT); Ms=scene(Y[:nb],T); Me=scene(Y,eT); mo,mm,ml=marks(Ms,(Y[ev].min(0)+Y[ev].max(0))/2,Me,0)
print('nose/base/up/line/low/dent/chin  cage y',mm[:,1].round(4),'body y',qm[:,1].round(4)); print('mouth half width cage',ml[-1,0].round(4),'body',ql[-1,0].round(4))
rs=lambda l,n=6:np.stack([np.interp(np.linspace(0,1,n)[1:],np.linspace(0,1,len(l)),l[:,a]) for a in range(3)],1)
LM=np.r_[mo,mm,rs(ml)]; LQ=np.r_[qo,qm,rs(ql)]; s_=LM[:,0]>.0005; LM=np.r_[LM,LM[s_]*[-1,1,1]]; LQ=np.r_[LQ,LQ[s_]*[-1,1,1]]
# landmark = point on a cage triangle
def bary(sc,V,t,p):
    r=sc.compute_closest_points(o3d.core.Tensor(p.astype('f4'))); i=r['primitive_ids'].numpy().astype(int); uv=r['primitive_uvs'].numpy(); return t[i],np.c_[1-uv.sum(1),uv]
li,lw=bary(Ms,Y,T,LM); C=sp.csr_matrix((lw.ravel(),(np.repeat(np.arange(len(LM)),3),li.ravel())),shape=(len(LM),nb))
# ---- non-rigid fit of the body skin
e=np.unique(np.sort(np.r_[T[:,:2],T[:,1:],T[:,[2,0]]],1),axis=0); A_=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(nb,nb)).tocsr(); deg=np.asarray(A_.sum(1)).ravel(); L=sp.diags(np.where(deg>0,1.,0))-sp.diags(1/np.maximum(deg,1))@A_; LL=(L.T@L).tocsr()
Pn=vn(P,F); # inside the head: leave to the smoothness term
fnQ=np.cross(P[F][:,1]-P[F][:,0],P[F][:,2]-P[F][:,0]); fnQ/=np.linalg.norm(fnQ,axis=1,keepdims=True)
V=Y[:nb].copy(); hd=WW[:nb,gs.index('head')]>.5
def inside(V):   # mouth pocket, sockets, nostrils: little open sky above the skin, then only what hangs together with the outside
    sc=scene(np.r_[V,Y[nb:]],np.r_[T,tri(F0[np.isin(G,['helper-l-eye','helper-r-eye'])])]); n=vn(V,T); r=np.random.default_rng(0); d=r.normal(size=(96,3)); d/=np.linalg.norm(d,axis=1,keepdims=True); c=np.zeros(nb)
    for q_ in d:
        D=n+q_*.98; D/=np.linalg.norm(D,axis=1,keepdims=True); t=sc.cast_rays(o3d.core.Tensor(np.c_[V+n*.0006,D].astype('f4')))['t_hit'].numpy(); c+=~np.isfinite(t)
    out=c/96>.30; face=(np.abs(V[:,0])<.065)&(V[:,2]>eyeQ[2]-.03)&(V[:,1]<eyeQ[1]+.02); out|=~face&(c/96>.12)
    from scipy.sparse.csgraph import connected_components as cc
    sub=A_[out][:,out]; _,l=cc(sub); big=np.bincount(l).argmax(); o=np.zeros(nb,bool); o[np.flatnonzero(out)[l==big]]=True; return ~o
ins=inside(V)&hd; print('inside verts',ins.sum())
for it,(lam,wl,mx) in enumerate([(300,40,.09)]*3+[(100,40,.06)]*3+[(30,30,.045)]*3+[(8,25,.03)]*4+[(3,20,.02)]*4+[(1.2,12,.012)]*4+[(.8,8,.008)]*3):
    n=vn(V,T); r=Qs.compute_closest_points(o3d.core.Tensor(V.astype('f4'))); c=r['points'].numpy(); fid=r['primitive_ids'].numpy(); d=np.linalg.norm(c-V,axis=1); ok=((n*fnQ[fid]).sum(1)>.35)&(d<mx)&~ins
    # where the nearest point faces the wrong way, shoot along the normal instead
    bad=~ok&~ins; o=V[bad]; t1=Qs.cast_rays(o3d.core.Tensor(np.c_[o,n[bad]].astype('f4'))); t2=Qs.cast_rays(o3d.core.Tensor(np.c_[o,-n[bad]].astype('f4'))); a,b=t1['t_hit'].numpy(),t2['t_hit'].numpy(); f1=(t1['primitive_normals'].numpy()*n[bad]).sum(1)>.35; f2=(t2['primitive_normals'].numpy()*n[bad]).sum(1)>.35; a=np.where(f1,a,np.inf); b=np.where(f2,b,np.inf); m=np.minimum(a,b); good=m<mx; ib=np.flatnonzero(bad)[good]; c[ib]=o[good]+n[ib]*np.where(a<b,a,-b)[good][:,None]; ok[ib]=True
    w=np.where(ok,1.,0); D=np.where(ok[:,None],c-V,0)
    M=(sp.diags(w+1e-5)+lam*LL+wl*(C.T@C)).tocsc(); rhs=w[:,None]*D+wl*(C.T@(LQ-C@V)); V=V+splu(M).solve(rhs)
# hidden pockets take the movement of their rim (no overshoot)
hid=np.flatnonzero(ins); vis_=np.flatnonzero(~ins); D=V-Y[:nb]; Lm=(sp.diags(deg)-A_).tocsr(); D[hid]=splu((Lm[hid][:,hid]+1e-6*sp.eye(len(hid))).tocsc()).solve(-(Lm[hid][:,vis_]@D[vis_])); V=Y[:nb]+D
r=Qs.compute_closest_points(o3d.core.Tensor(V.astype('f4'))); d=np.linalg.norm(r['points'].numpy()-V,axis=1)[~ins]*1000; print(k,'cage to body mm: median %.2f p95 %.2f p99 %.2f max %.1f'%tuple(np.percentile(d,[50,95,99,100])),'landmark err mm %.2f max %.2f'%(np.linalg.norm(C@V-LQ,axis=1).mean()*1000,np.linalg.norm(C@V-LQ,axis=1).max()*1000))
r2=scene(V,T).compute_distance(o3d.core.Tensor(P.astype('f4'))).numpy()*1000; print('body to cage mm p50 %.2f p95 %.2f p99 %.2f'%tuple(np.percentile(r2,[50,95,99])))
# ---- helpers (clothing base, skirt, eyes, teeth, lashes) follow the skin near them
Z=Y.copy(); Z[:nb]=V; H=np.arange(nb,19158); sk_=np.flatnonzero(~ins); kd=cKDTree(Y[sk_]); dd,ix=kd.query(Y[H],12); w=1/(dd**2+1e-6); w/=w.sum(1,keepdims=True); Z[H]=Y[H]+((V-Y[:nb])[sk_][ix]*w[...,None]).sum(1)
HT=tri(F0[np.isin(G,['helper-tights','helper-skirt'])]); hv=np.unique(HT); e=np.unique(np.sort(np.r_[HT[:,:2],HT[:,1:],HT[:,[2,0]]],1),axis=0); 
D=Z-Y
for _ in range(20):
    s=np.zeros_like(D); c=np.zeros(len(D)); np.add.at(s,e[:,0],D[e[:,1]]); np.add.at(s,e[:,1],D[e[:,0]]); np.add.at(c,e.ravel(),1); D[hv]=D[hv]*.5+s[hv]/c[hv][:,None]*.5
Z[hv]=(Y+D)[hv]
for _ in range(6):   # nowhere closer than 3 mm to the skin
    sd=Qs.compute_signed_distance(o3d.core.Tensor(Z[hv].astype('f4'))).numpy(); cp=Qs.compute_closest_points(o3d.core.Tensor(Z[hv].astype('f4'))); fnn=cp['primitive_normals'].numpy(); m=sd<.003; Z[hv[m]]=cp['points'].numpy()[m]+fnn[m]*.0035
n=vn(Z,HT); r=Qs.compute_signed_distance(o3d.core.Tensor(Z[hv].astype('f4'))).numpy(); print('clothing base inside the body',(r<0).mean().round(3),'median gap mm',np.median(r)*1000)
for S,sg in(('l',1),('r',-1)):   # eyeballs: similarity onto the body's own
    v=np.unique(F0[G==f'helper-{S}-eye']); lo,hi=X[v].min(0),X[v].max(0); c=(lo+hi)/2; rad=max(hi[0]-lo[0],hi[1]-lo[1])/2; Z[v]=(X[v]-c)*lb[3]/rad+lb[:3]*[sg,1,1]
np.savez(Q+f'cage_{k}.npz',Z=Z,Y=Y,X=X,ins=ins)
