# clothes + hair in "bound vertex" form: refs(4), weights(4), h (along normal), off(3)
from mh import *; import json, open3d as o3d
from scipy.spatial import cKDTree
import cloth
z=np.load('base.npz'); F,FT,G,T=[z[k] for k in ('F','FT','G','T')]; st=np.load('stage.npz'); X=st['B_average']; XF=st['B_female']; rng=np.random.default_rng(7)
sk=json.load(open(D+'rigs/default.mhskel')); wj=json.load(open(D+'rigs/default_weights.mhw'))['weights']
BONES=['hips','spine','chest','neck','head','leftUpperArm','leftLowerArm','leftHand','rightUpperArm','rightLowerArm','rightHand','leftUpperLeg','leftLowerLeg','leftFoot','rightUpperLeg','rightLowerLeg','rightFoot']
bo=sk['bones']
def bone(n):
    while n:
        s={'L':'left','R':'right'}.get(n[-1],'') if '.' in n else ''; b=n.split('.')[0]
        if b in('root','spine05','pelvis'): return 'hips'
        if b in('spine04','spine03'): return 'spine'
        if b in('spine02','spine01','clavicle','shoulder01','breast'): return 'chest'
        if b[:4]=='neck': return 'neck'
        if b=='head': return 'head'
        for k,v in (('upperarm','UpperArm'),('lowerarm','LowerArm'),('wrist','Hand'),('upperleg','UpperLeg'),('lowerleg','LowerLeg'),('foot','Foot')):
            if b.startswith(k): return s+v
        n=bo[n]['parent']
SW=np.zeros((19158,17))
for n,l in wj.items():
    b=BONES.index(bone(n)); i=np.array([int(a[0]) for a in l]); np.add.at(SW[:,b],i,np.array([a[1] for a in l]))
no=SW.sum(1)<1e-6; print('unweighted',no[:13380].sum(),no.sum()); kd=cKDTree(X[:13380][~no[:13380]]); ii=np.flatnonzero(~no[:13380]); SW[no]=SW[ii[kd.query(X[no])[1]]]; SW/=SW.sum(1,keepdims=True)
J={'hips':'root','spine':'spine04','chest':'spine02','neck':'neck01','head':'head'}
for s,S in(('left','L'),('right','R')):
    for a,b in(('UpperArm','upperarm01'),('LowerArm','lowerarm01'),('Hand','wrist'),('UpperLeg','upperleg01'),('LowerLeg','lowerleg01'),('Foot','foot')): J[s+a]=b+'.'+S
def joints(X):
    o={b:X[sk['joints'][bo[m]['head']]].mean(0) for b,m in J.items()}
    for s,S in(('left','L'),('right','R')): o[s+'HandTip']=X[sk['joints'][bo[[k for k in bo if k.startswith('finger3-1') and k.endswith(S)][0]]['head']]].mean(0); o[s+'FootTip']=X[sk['joints'][bo[[k for k in bo if k.startswith('toe2-1') and k.endswith(S)][0]]['head']]].mean(0)
    o['headTip']=o['head']+[0,.2,0]; return o
JA=joints(X)
def vn(X,t):
    n=np.zeros_like(X); c=np.cross(X[t[:,1]]-X[t[:,0]],X[t[:,2]]-X[t[:,0]])
    for k in range(3): np.add.at(n,t[:,k],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
ss=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
armw=SW[:,5:11].sum(1)
def armt(P,w):
    r=np.full(len(P),-1.)
    for s in ('left','right'):
        a,b,c=JA[s+'UpperArm'],JA[s+'LowerArm'],JA[s+'Hand']; m=(P[:,0]>0)==(s=='left')
        t1=((P-a)@(b-a))/((b-a)@(b-a)); t2=((P-b)@(c-b))/((c-b)@(c-b)); t=np.where(t1<1,t1,1+np.maximum(t2,0)); r=np.where(m&(w>.3),t,r)
    return r
# drape: smooth the clothing base so creases fill; same maths runs in the browser
CT=np.r_[tri(F[G=='helper-tights'])]; CV=np.unique(CT); _e=np.unique(np.sort(np.r_[CT[:,:2],CT[:,1:],CT[:,[2,0]]],1),axis=0)
def drape(A):
    A=A.copy(); n=vn(A,CT); o=A[CV].copy()
    def sm(P,k):
        for _ in range(k):
            s=np.zeros_like(P); c=np.zeros(len(P)); np.add.at(s,_e[:,0],P[_e[:,1]]); np.add.at(s,_e[:,1],P[_e[:,0]]); np.add.at(c,_e.ravel(),1); m=c>0; Q=P.copy(); Q[m]=s[m]/c[m][:,None]; P=P*.4+Q*.6
        return P
    S=sm(A,24); d=((A-S)*n).sum(1).clip(0); S=S+n*d[:,None]; S=sm(S,3); A[CV]=S[CV]; return A
XD=drape(X)
AT=armt(X,armw)
class Mesh:
    def __init__(s,W,t): s.W=W; s.t=t        # W dict-rows: (n,8) refs, (n,8) weights
def make(g):
    f=F[G==g]; t=tri(f); u,i=np.unique(t,return_inverse=True); return [[(int(v),1.)] for v in u],i.reshape(-1,3)
def ev(R,A): return np.array([sum(A[v]*w for v,w in r) for r in R])
def mix(a,b,k):
    d={}
    for r,q in((a,1-k),(b,k)):
        for v,w in r: d[v]=d.get(v,0)+w*q
    return list(d.items())
def clip(R,t,fv):
    # keep fv>0, split crossing triangles
    R=list(R); fv=list(fv); out=[]; mem={}
    def cut(a,b):
        k=(min(a,b),max(a,b))
        if k not in mem: q=fv[k[0]]/(fv[k[0]]-fv[k[1]]); mem[k]=len(R); R.append(mix(R[k[0]],R[k[1]],q)); fv.append(0.)
        return mem[k]
    for tr in t:
        p=[fv[i]>0 for i in tr]; n=sum(p)
        if n==3: out.append(list(tr))
        elif n:
            poly=[]
            for i in range(3):
                a,b=tr[i],tr[(i+1)%3]
                if p[i]: poly.append(a)
                if p[i]!=p[(i+1)%3]: poly.append(cut(a,b))
            for i in range(1,len(poly)-1): out.append([poly[0],poly[i],poly[i+1]])
    return compact(R,np.array(out))
def compact(R,t):
    u,i=np.unique(t,return_inverse=True); return [R[k] for k in u],i.reshape(-1,3)
def subdiv(R,t):
    R=list(R); mem={}; out=[]
    def m(a,b):
        k=(min(a,b),max(a,b))
        if k not in mem: mem[k]=len(R); R.append(mix(R[a],R[b],.5))
        return mem[k]
    for a,b,c in t: x,y,w=m(a,b),m(b,c),m(c,a); out+=[[a,x,w],[x,b,y],[w,y,c],[x,y,w]]
    return R,np.array(out)
def rim(R,t,h,depth):
    e=np.r_[t[:,:2],t[:,1:],t[:,[2,0]]]; key={(a,b) for a,b in e.tolist()}; bd=[(a,b) for a,b in key if (b,a) not in key]
    R=list(R); h=list(h); m={}; o=[]
    for a,b in bd:
        for v in(a,b):
            if v not in m: m[v]=len(R); R.append(R[v]); h.append(h[v]-depth)
        o+=[[a,m[a],b],[b,m[a],m[b]]]
    # split so the rim has its own normals
    return R,np.r_[t,np.array(o).reshape(-1,3)],np.array(h)
GAR={}
def garment(name,src,clips,h,chan,mat='cloth',shade=1.,depth=.004,sub=2,inner=True):
    R,t=[],np.zeros((0,3),int)
    for s in src: r,q=make(s); t=np.r_[t,q+len(R)]; R+=r
    for _ in range(sub): R,t=subdiv(R,t)      # before cutting, so the cut lines come out smooth
    for c in clips:
        P=ev(R,XD); w=ev(R,armw[:,None])[:,0]; a=ev(R,AT[:,None])[:,0]; R,t=clip(R,t,c(P,a,w)+1e-7)
    P=ev(R,XD); a=ev(R,AT[:,None])[:,0]; hh=np.broadcast_to(h(P,a),len(P)).astype(float).copy()
    GAR[name]=dict(R=R,t=t,h=hh,chan=chan,mat=mat,shade=shade,depth=depth if inner else 0); return name
# the base's normals, as the browser computes them after draping
_sk=tri(F[G=='helper-skirt']); NBASE=np.zeros_like(XD); NBASE[CV]=vn(XD,CT)[CV]; _su=np.unique(_sk); NBASE[_su]=vn(XD,_sk)[_su]
def nrm(v): return v/np.maximum(np.linalg.norm(v,axis=1,keepdims=True),1e-12)
def placed(q): return ev(q['R'],XD)+nrm(ev(q['R'],NBASE))*q['h'][:,None]
def limb(q):
    P=ev(q['R'],XD); a=ev(q['R'],AT[:,None])[:,0]; w=ev(q['R'],armw[:,None])[:,0]; ax=np.tile([0.,1,0],(len(P),1))
    for s_ in('left','right'):
        m=(w>.5)&((P[:,0]>0)==(s_=='left'))
        for lo_,b0,b1 in((-9,'UpperArm','LowerArm'),(1,'LowerArm','Hand')): d=JA[s_+b1]-JA[s_+b0]; ax[m&(a>=lo_)]=d/np.linalg.norm(d)
    return P,np.where(w>.3,a,-1),ax
def dress():
    from concurrent.futures import ThreadPoolExecutor
    body=cloth.Body(X[:13380],st['tr']); SIM={}; jobs=[]; pool=ThreadPoolExecutor(4)
    def sim(*a,**k): jobs.append(pool.submit(sim_,*a,**k))
    def sim_(n,thick,pin,girth,length,**k):
        q=GAR[n]; P0=placed(q); P,a,ax=limb(q); f=lambda v:np.broadcast_to(v(P,a) if callable(v) else v,len(P)).astype(float)
        p=cloth.simulate(P0,q['t'],body,f(thick),f(pin)>.5,ax,f(girth),f(length),**k); q['off']=p-P0; SIM[n]=(P0,q['off']); m=np.linalg.norm(q['off'],axis=1)*1000; print('cloth',n,len(P0),'moved mm',np.percentile(m,[50,95,100]).round(1))
    def follow(n,parent):
        q=GAR[n]; A,o=SIM[parent]; d,i=cKDTree(A).query(placed(q),k=5); w=1/(d+1e-4)**2; w/=w.sum(1,keepdims=True); q['off']=(o[i]*w[...,None]).sum(1)
    arm_=lambda a,lo_,hi:ss(a,lo_,hi)
    sim('tee',lambda P,a:.0055+.0075*ss(hip+.09-P[:,1],0,.05)*(a<0),lambda P,a:crew(.006-.012,.75,.2)(P,a,a)<0,lambda P,a:1.05+.05*ss(1.35-P[:,1],0,.3)*(a<0),lambda P,a:1.03+.03*(a>0),bend=.14)
    sim('pants',.0045,lambda P,a:P[:,1]>hip-.005,lambda P,a:1.03+.06*ss(.75-P[:,1],0,.4),lambda P,a:1.015+.04*ss(.40-P[:,1],0,.25)+.02*np.exp(-((P[:,1]-.52)/.07)**2),keep=.0003,bend=.3)
    sim('jacket',lambda P,a:.0115+.003*ss(hip+.09-P[:,1],0,.05)*(a<0),lambda P,a:crew(.002-.014,.25)(P,a,a)<0,lambda P,a:1.04+.03*(a>0),lambda P,a:1.025+.075*arm_(a,.1,.6),bend=.16)
    sim('robeTop',.0085,lambda P,a:(crew(-.01-.012,.5)(P,a,a)<0)|((P[:,1]<waist+.02)&(a<0)),lambda P,a:1.05+.05*(a>0),lambda P,a:1.05+.04*(a>0),bend=.12)
    sim('robeSkirt',.013,lambda P,a:P[:,1]>waist-.03,lambda P,a:1.03+.30*ss(waist-P[:,1],.02,.7),1.01,bend=.14,keep=.00004,steps=110)
    sim('under',.0035,lambda P,a:(crew(-.005-.012,.4)(P,a,a)<0)|(P[:,1]<hip+.0)&(a<0),1.02,lambda P,a:1.02+.05*(a>0),keep=.0004)
    for j in jobs: j.result()
    follow('teeRib','tee')
    for n in('jacketTrim','jacketCuff','jacketHem'): follow(n,'jacket')
    for n in('robeTrim','robeCuff'): follow(n,'robeTop')
    def finish(n):
        q=GAR[n]; P,a,_=limb(q); q.setdefault('off',np.zeros((len(P),3))); p=placed(q)+q['off']; N=vn(p,q['t']); N*=np.sign((N*nrm(ev(q['R'],NBASE))).sum(1).mean())
        b=cloth.boundary(q['t']); edge=cKDTree(p[b]).query(p)[0]
        ar=a>0; zc=np.full(len(P),-.012); leg=np.interp(P[:,1],[JA['leftFoot'][1],JA['leftLowerLeg'][1],JA['leftUpperLeg'][1]],[JA['leftFoot'][2],JA['leftLowerLeg'][2],JA['leftUpperLeg'][2]]); zc=np.where((P[:,1]<hip)&(a<0),leg*.7-.012*.3,zc)
        az=np.interp(a.clip(0,2),[0,1,2],[JA['leftUpperArm'][2],JA['leftLowerArm'][2],JA['leftHand'][2]]); zc=np.where(ar,az,zc); side=P[:,2]-zc; hole=np.where(P[:,1]>1.28,np.abs(P[:,0])-(JA['leftUpperArm'][0]+.004),-1)
        if n[-4:] in('Trim','Cuff'): edge=edge.clip(0,.012)      # narrow bands have no hem line of their own
        q['stitch']=np.c_[edge,side,hole]; other=[(X[:13380],st['tr'])]; par={'teeRib':'tee','jacketTrim':'jacket','jacketCuff':'jacket','jacketHem':'jacket','robeTrim':'robeTop','robeCuff':'robeTop','robeSkirt':'belt','robeTop':'belt','tee':'pants'}.get(n)
        if par: other.append((placed(GAR[par])+GAR[par].get('off',0),GAR[par]['t']))
        q['ao']=cloth.shade(p,q['t'],N,other)
        # rim: turn the edge inwards so the cloth has thickness
        if q['depth']:
            k0=len(q['R']); src=[]; R2,t2,h2=rim(q['R'],q['t'],q['h'],q['depth']); src=np.array([-1]*(len(R2)-k0)); at={id(r_):i for i,r_ in enumerate(q['R'])}; src=np.array([at[id(r_)] for r_ in R2[k0:]],int)
            for k in('off','stitch'): q[k]=np.r_[q[k],q[k][src]]
            q['ao']=np.r_[q['ao'],q['ao'][src]*.45]; q['R'],q['t'],q['h']=R2,t2,h2
        P=ev(q['R'],X); w=ev(q['R'],armw[:,None])[:,0]; q['uv']=np.c_[np.where(w>.5,np.arctan2(P[:,2],P[:,1]-1.2)*.06,np.arctan2(P[:,0],P[:,2]+.02)*.15),np.where(w>.5,np.abs(P[:,0]),P[:,1])]
    order=['pants','belt']+[n for n in GAR if n not in('pants','belt')]
    for n in order: finish(n)
front=lambda P:P[:,2]>.02
neck=JA['neck']; print({k:v.round(3).tolist() for k,v in JA.items()})
T1='helper-tights'; hip=JA['hips'][1]
legc=lambda P,a:np.where((a<0),1,-1.)
def crew(d,dz=.55,back=None): return lambda P,a,w:(neck[1]+d)-P[:,1]-np.where(P[:,2]>neck[2],dz,dz if back is None else back)*(P[:,2]-neck[2])
arm=lambda e:lambda P,a,w:e-a
nohand=arm(1.93)
low=lambda y:lambda P,a,w:np.where(w>.3,1,P[:,1]-y)
up=lambda y:lambda P,a,w:np.where(w>.3,-1,y-P[:,1])
garment('tee',[T1],[crew(.006,.75,.2),arm(.62),low(hip-.06)],lambda P,a:.010+.006*ss(a,.1,.6)+.006*ss(1.2-P[:,1],.0,.3)*(a<0),'outfitPrimary')
garment('teeRib',[T1],[crew(.008,.75,.2),lambda P,a,w:-crew(-.013,.75,.2)(P,a,w),arm(-.2)],lambda P,a:.0125+0*a,'outfitPrimary','rib',.92,depth=.005)
garment('teeS',[T1],[crew(-.022,.5),arm(.45),low(hip-.02)],lambda P,a:.004+0*a,'outfitSecondary',sub=1)
garment('pants',[T1],[up(hip+.015),low(.075)],lambda P,a:.006+.012*ss(.75-P[:,1],0,.6)+.006*ss(P[:,1],.5,.7)*0,'pants')
ankle=.125
garment('shoes',[T1],[up(ankle),lambda P,a,w:np.where(w>.3,-1,P[:,1]-.028)],lambda P,a:.007+.004*ss(P[:,2],.05,.12),'shoes','leather',inner=True,sub=1)
garment('sole',[T1],[lambda P,a,w:np.where(w>.3,-1,.030-P[:,1])],lambda P,a:.0125+0*a,'shoes','leather',.38,depth=.004,sub=1)
op=lambda P:.028+.05*ss(P[:,1],hip+.15,1.42)
jh=lambda P,a:.013+.007*ss(a,.0,.6)+.004*ss(1.15-P[:,1],0,.2)*(a<0)
garment('jacket',[T1],[crew(.002,.25),arm(1.90),low(hip-.055),lambda P,a,w:np.where(P[:,2]>.03,np.abs(P[:,0])-op(P),1)],jh,'outfitPrimary','canvas',depth=.009)
garment('jacketTrim',[T1],[crew(.004,.25),lambda P,a,w:.135-np.abs(P[:,0]),low(hip-.055),lambda P,a,w:np.where(P[:,2]>.03,np.abs(P[:,0])-op(P)-.0005,.4-abs(P[:,1]-9)),lambda P,a,w:np.where(P[:,2]>.03,op(P)+.012+.022*ss(P[:,1],1.1,1.4)-np.abs(P[:,0]),-1)],lambda P,a:jh(P,a)+.004,'outfitPrimary','canvas',.75,depth=.006)
garment('jacketCuff',[T1],[arm(1.915),lambda P,a,w:a-1.80],lambda P,a:.0225+0*a,'outfitPrimary','canvas',.75)
garment('jacketHem',[T1],[low(hip-.06),up(hip-.02),lambda P,a,w:np.where(P[:,2]>.03,np.abs(P[:,0])-op(P),1)],lambda P,a:.0205+0*a,'outfitPrimary','canvas',.75)
waist=hip+.10
garment('robeTop',[T1],[crew(-.01,.5),arm(1.86),low(waist-.03)],lambda P,a:.011+.012*ss(a,.0,1)+.05*ss(a,1.,1.9)**1.5,'outfitPrimary','linen')
garment('robeSkirt',['helper-skirt'],[lambda P,a,w:waist+.02-P[:,1],lambda P,a,w:P[:,1]-.10],lambda P,a:.012+.02*ss(waist-P[:,1],0,.8),'outfitPrimary','linen')
garment('robeCuff',[T1],[arm(1.868),lambda P,a,w:a-1.72],lambda P,a:.013+.012+.05*ss(a,1.,1.9)**1.5,'outfitSecondary','linen')
garment('belt',[T1],[low(waist-.03),up(waist+.03)],lambda P,a:.026+0*a,'outfitSecondary','leather')
lap=lambda P:P[:,0]-(P[:,1]-(waist+.02))*.24   # crossing collar line
garment('robeTrim',[T1],[crew(-.008,.5),lambda P,a,w:.135-np.abs(P[:,0]),low(waist),lambda P,a,w:np.where(P[:,2]>.0,.020-np.abs(np.abs(P[:,0])-.24*np.maximum(P[:,1]-waist-.02,0)),-1)],lambda P,a:.0145+0*a,'outfitSecondary','linen')
garment('under',[T1],[crew(-.005,.4),arm(1.93),low(hip-.05)],lambda P,a:.005+0*a,'outfitPrimary','cloth',.45)
garment('chest',[T1],[crew(-.035,.5),lambda P,a,w:np.where(a>-.5,.02-a,1.),low(waist+.015)],lambda P,a:.017+.010*ss(P[:,2],.05,.12),'outfitPrimary','metal',depth=.008,sub=1)
garment('gorget',[T1],[crew(.0,.35),lambda P,a,w:-crew(-.05,.5)(P,a,w),arm(-.5)],lambda P,a:.024+0*a,'outfitSecondary','metal')
for i,(a0,a1,hh) in enumerate(((-.12,.22,.040),(.12,.38,.032),(.28,.52,.026))): garment(f'paul{i}',[T1],[arm(a1),lambda P,a,w,a0=a0:np.where(a>-.9,a-a0,-1)],lambda P,a,hh=hh,a0=a0,a1=a1:hh-.012*ss(a,a0,a1)+.006,'outfitSecondary','metal',depth=.012)
garment('bracer',[T1],[arm(1.88),lambda P,a,w:a-1.18],lambda P,a:.014-.004*ss(a,1.2,1.9),'outfitSecondary','metal',sub=1)
garment('greave',[T1],[up(.44),low(.115)],lambda P,a:.029+.006*ss(P[:,2],.03,.07),'outfitSecondary','metal',sub=1)
garment('tasset',['helper-skirt'],[lambda P,a,w:waist-.0-P[:,1],lambda P,a,w:P[:,1]-(waist-.25),lambda P,a,w:np.abs(np.sin(np.arctan2(P[:,0],P[:,2])*3))-.10],lambda P,a:.027+.014*ss(waist-P[:,1],0,.25),'outfitPrimary','metal',sub=1)
SHOE=['shoes','sole']; OUT={'outfit.tee':['tee','teeRib','pants']+SHOE,'outfit.jacket':['teeS','jacket','jacketTrim','jacketCuff','jacketHem','pants']+SHOE,'outfit.robe':['robeTop','robeTrim','robeCuff','belt','robeSkirt','pants']+SHOE,'outfit.armor':['under','chest','gorget','paul0','paul1','paul2','bracer','belt','tasset','pants','greave']+SHOE}
dress()
# body triangles to keep per outfit
tb=st['tr']; Pc=X[tb].mean(1); ac=AT[tb].max(1); wc=armw[tb].mean(1); cr=crew(-.034,.5)(Pc,ac,wc)
crt=crew(-.010,.75,.2)(Pc,ac,wc)
def hide(sleeve,c=cr): return np.where(wc>.3,ac<sleeve-.12,c>0)
KEEP={'outfit.tee':~hide(.62,crt),'outfit.jacket':~hide(1.9),'outfit.robe':~hide(1.2),'outfit.armor':~hide(1.93)}
for k,v in KEEP.items(): print(k,'body tris',v.sum(),'garment tris',sum(len(GAR[g]['t']) for g in OUT[k]))

