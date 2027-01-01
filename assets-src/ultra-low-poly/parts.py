from geo import *
import paint as K
ss=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
def chain(t,names,at,wid):
    t=np.asarray(t,float); k=[ss((t-a)/w+.5) for a,w in zip(at,wid)]; W={}
    for i,n in enumerate(names):
        lo=k[i-1] if i else 1.; hi=k[i] if i<len(k) else 0.; W[n]=W.get(n,0)+np.broadcast_to(lo*(1-hi),t.shape)
    return W
def side(P): return np.where(P[:,0]>=0,1,0)
def w_torso(P):
    x,y=np.abs(P[:,0]),P[:,1]; W=chain(y,['hips','spine','chest','neck'],[104,122,149.5],[12,14,4]); out={}
    a=.55*ss((x-8.5)/5)*ss((y-127)/6)*(1-ss((y-147)/3)); l=.6*ss((98-y)/13)*ss(x/5)
    for k,v in W.items(): out[k]=v*(1-a)*(1-l)
    for s,n in((1,'left'),(0,'right')):
        m=(P[:,0]>0)==bool(s); out[n+'UpperArm']=a*m; out[n+'UpperLeg']=l*(1-a)*m
    return out
def w_head(P): return {'head':np.ones(len(P))}
def w_arm(R,C,ts,first=True):
    def f(P):
        t=np.repeat(ts,C); W=chain(t,['chest','leftUpperArm','leftLowerArm','leftHand'],[0,UP,UP+FO],[9,8,5])
        if first:
            T=w_torso(P[:C])
            for k in set(W)|set(T):
                v=np.array(W.get(k,np.zeros(len(P))),float); v[:C]=T.get(k,0); W[k]=v
        return W
    return f
def w_leg(C,first):
    def f(P):
        W={k:np.array(v,float) for k,v in chain(-P[:,1],['hips','leftUpperLeg','leftLowerLeg','leftFoot'],[-88,-51,-9],[12,11,7]).items()}
        if first:
            T=w_torso(P[:C])
            for k in set(W)|set(T):
                v=W.get(k,np.zeros(len(P))); v[:C]=T.get(k,0); W[k]=v
        return W
    return f
one=lambda n:(lambda P:{n:np.ones(len(P))})
# ---- head (bald first)
part('Head',full(HEAD),(0,0,204,140),K.head,w_head,'head')
ear=[[6.95,168.8,-.2],[7.9,169.9,-2.4],[7.1,168.2,-3.0]],[[6.7,164.6,-.2],[7.5,165.8,-2.0],[6.8,165.2,-2.6]]
NK=1.24 if MAN else 1.
part('Neck',full([TORSO[0],A([[0,157.6,2.3],[2.1,157.6,1.8],[3.5,157.6,.3],[4.0,157.6,-1.7],[3.5,157.6,-3.7],[2.1,157.6,-5.0],[0,157.6,-5.4]])*[NK,1,1.08 if MAN else 1]]),(0,146,120,40),K.neck,lambda P:{'chest':np.where(P[:,1]<155,w_torso(P)['chest'],0),'neck':np.where(P[:,1]<155,1-w_torso(P)['chest'],.3),'head':np.where(P[:,1]<155,0,.7)},'head',group='Head')
part('Ear',ear,(208,0,16,24),K.ear,w_head,'head',mirror=True,group='Head')
xs=(1.0,3.05,5.95)
def fz(x,y):
    if abs(x)<=5.45: return face_z(x,y)
    a,b=face_z(3.2,y),face_z(5.4,y); return b+(b-a)/2.2*(abs(x)-5.4)
def strip(xs,y0,y1,off): return [[[x,y,fz(x,y)+off] for x in xs] for y in(y1,y0)]
def decal(name,xs,y0,y1,rect,off,bone='head'):
    for s in(1,-1):
        g=A(strip(xs,y0,y1,off)); g=g*[s,1,1]; r=rect[s]
        part(name+('_L' if s>0 else '_R'),g,r,None,w_head,'face',out=s)
ey=168.2
decal('Eye',xs,ey-1.6,ey+1.45,{1:(0,0,50,24),-1:(52,0,50,24)},.30)
by=168.5 if MAN else 168.9
decal('Brow',(1.0,3.05,5.5),by,by+2.2,{1:(160,0,44,20),-1:(160,0,44,20)},.42)
decal('Blush',(2.0,3.4,5.7),164.6,167.0,{1:(208,0,36,22),-1:(208,0,36,22)},.18)
mx=(-2.4,0,2.4); part('Mouth',A(strip(mx,160.9,163.8,.3)),(110,0,44,18),None,w_head,'face')
n=face_z
part('Nose',[[[-1.15,164.5,n(1.15,164.5)-.1],[0,164.95,n(0,165)+1.45],[1.15,164.5,n(1.15,164.5)-.1]],[[0,163.9,n(0,163.9)-.05]]*3],(232,0,16,8),K.nose,w_head,'head',group='Head')
part('NoseTop',[[[0,168.6,n(0,168.6)-.05]]*3,[[-1.15,164.5,n(1.15,164.5)-.1],[0,164.95,n(0,165)+1.45],[1.15,164.5,n(1.15,164.5)-.1]]],(232,10,16,16),K.nose,w_head,'head',group='Head')
# ---- hair
H_=[173.9,173.7,172.2,170.3,163.6,161.0,160.6]; cap=[]
for r in range(4):
    row=[]
    for s in range(-6,7):
        k=abs(s); hl=H_[k]
        row.append([0,179.7,-2.0] if r==0 else surf(s,[0,176.7,(176.7*.45+hl*.55),hl][r],[0,1.25,1.35 if k>2 else 1.1,.35][r]))
    cap.append(row)
part('Cap',cap,(150,0,106,60),K.hair,w_head,group='Hair')
def lock(name,path,wid,ridge=.75,group='Bangs',rect=(162,60,24,76),last=None,tw=None,w=None):
    C=A([surf(s,y,o) for s,y,o in path]); T=nz(np.gradient(C,axis=0)); O=A([nz(A([c[0],(c[1]-168)*.35,c[2]+1.6])) for c in C]); S=nz(np.cross(T,O)); W_=A(wid)[:,None]
    part(name,np.stack([C-S*W_-O*.45,C+O*ridge*np.minimum(1,W_),C+S*W_-O*.45],1),rect,K.lock,w or w_head,group=group)
if not MAN: lock('Bang1',[(.75,177.0,1.5),(-.55,174.6,1.7),(-1.75,170.6,1.5),(-2.45,165.2,1.5)],[1.3,2.5,1.9,.05])
if not MAN: lock('Bang2',[(.6,176.9,1.3),(.1,174.2,1.55),(-.35,171.6,1.4),(-.55,168.9,1.2)],[1.0,1.7,1.2,.05])
if not MAN: lock('Bang3',[(.7,177.0,1.5),(1.75,174.2,1.6),(2.5,170.0,1.5),(2.75,164.8,1.5)],[1.2,2.2,1.6,.05])
for s in(1,-1) if not MAN else (): lock('Side'+'LR'[s<0],[(2.7*s,173.2,1.2),(2.95*s,168,1.35),(2.75*s,161.5,1.9),(2.6*s,154.6,2.0)],[1.0,1.5,1.25,.05],group='SideLocks')
if MAN: # short hair swept up and back, one piece falling over the brow
    for i,(path,wid) in enumerate((
        ([(.5,175.0,.9),(.2,177.4,2.5),(-.3,178.2,2.9)],[1.7,2.1,.05]),
        ([(-1.0,174.0,.9),(-1.4,176.6,2.4),(-2.1,177.3,3.3)],[1.7,2.1,.05]),
        ([(1.5,173.8,.9),(1.9,176.4,2.4),(2.5,177.0,3.2)],[1.7,2.1,.05]),
        ([(.1,176.8,1.7),(-.65,174.6,2.1),(-1.4,171.2,1.3)],[1.3,1.9,.05]),
        ([(.9,176.4,1.6),(1.25,174.2,1.8),(1.7,171.8,1.1)],[1.1,1.5,.05]),
        ([(-2.1,175.4,1.3),(-2.8,173.0,1.9),(-3.3,169.4,1.3)],[1.5,1.9,.05]),
        ([(2.1,175.4,1.3),(2.8,173.0,1.9),(3.3,169.4,1.3)],[1.5,1.9,.05]),
        ([(5.0,177.0,1.3),(5.2,174.2,1.5),(5.0,170.2,.5)],[2.2,2.5,.05]),
        ([(-5.3,177.0,1.3),(-5.6,173.6,1.5),(-5.4,169.4,.5)],[2.2,2.5,.05]))): lock(f'Tuft{i}',path,wid,ridge=.8,group='Bangs')
def tube(cs,n,ax=(1,0,0)):
    C=A([c[:3] for c in cs]); T=nz(np.gradient(C,axis=0)); X=A(ax); a=np.arange(n+1)*2*np.pi/n
    return A([c+np.cos(a)[:,None]*q[3]*X+np.sin(a)[:,None]*q[4]*nz(np.cross(t,X)) for c,t,q in zip(C,T,cs)])
def w_tail(P):
    d=np.repeat(np.linspace(0,1,len(P)//7),7); return chain(d,['head','Extra_Hair_1','Extra_Hair_2','Extra_Hair_3'],[.12,.45,.7],[.2,.25,.25])
if not MAN: part('Tail',tube([(0,173.4,-10.2,1.3,1.3),(0,174.2,-13.6,2.5,2.3),(0,169.5,-17.6,3.7,2.9),(0,160,-18.6,3.9,2.7),(0,150.5,-16.9,2.7,2.0),(0,142,-15.2,.05,.05)],6),(186,60,40,80),K.tail,w_tail,group='Ponytail')
if not MAN: part('Tie',tube([(0,173.2,-10.6,2.0,2.0),(0,173.9,-12.6,2.0,2.0)],6),(228,60,24,10),K.tie,w_head,group='Ponytail')
# ---- torso, arms, legs
NM=np.zeros((8,12),bool)
for r in(1,2):
    for c in(2,3): NM[r,6+c]=NM[r,5-c]=True
part('Torso',full(TORSO),(0,0,150,92),K.torso,w_torso,mask=NM,group='Body')
T_=TORSO; loop=[T_[1,3],T_[1,2],T_[2,2],T_[3,2],T_[3,3],T_[3,4],T_[2,4],T_[1,4],T_[1,3]]
ts=A([0,4.2,12,23.6,UP,30,36.5]); rr=[(5.0,5.2),(4.7,5.1),(4.1,4.4),(4.1,4.4),(4.0,4.3),(3.7,4.0)]
sleeve=A([loop]+[ring(t,a,b) for t,(a,b) in zip(ts[1:],rr)])
part('Sleeve',sleeve,(66,92,48,70),K.sleeve,w_arm(7,9,ts),mirror=True,group='Body')
tc=A([33.6,38.2,38.2]); part('Cuff',[ring(33.6,4.9,5.2),ring(38.0,4.7,5.0),ring(37.4,3.2,3.5)],(160,192,48,18),K.cuff,w_arm(3,9,tc,False),mirror=True,group='Body')
tf=A([36.5,42.5,UP+FO-.2]); part('Forearm',[ring(36.5,3.3,3.6),ring(43,2.9,3.2),ring(UP+FO-.2,1.5,1.9)],(66,162,48,30),K.forearm,w_arm(3,9,tf,False),mirror=True,group='Body')
part('Collar',(lambda a:[np.stack([np.sin(a)*rx,y+.9*(1-np.cos(a))+dz*0,cz+np.cos(a)*rz],1) for y,rx,rz,cz,dz in(((147.9,6.0,4.8,-1.4,0),(152.4,7.2,6.2,-1.6,0),(148.2,8.8,7.6,-1.4,0)) if MAN else ((147.9,5.0,4.4,-1.4,0),(153.0,6.3,5.6,-1.6,0),(148.6,7.6,7.0,-1.4,0)))])(np.radians(np.linspace(28,332,9))),(186,140,60,24),K.collar,w_torso,group='Body')
def tsurf(c,y,off):
    k=abs(c); col=TORSO[3:7,k][::-1]; x,z=[np.interp(y,col[:,1],col[:,i]) for i in(0,2)]; p=A([x,y,z]); return (p+nz(A([x,0,z+.3]))*off)*[1 if c>=0 else -1,1,1]
hc=[1,2,3,4,5,6,-5,-4,-3,-2,-1]
part('Hem',[[tsurf(c,y,o) for c in hc] for y,o in((118.2,.15),(110.8,1.25),(112,.2))],(114,168,100,24),K.hem,w_torso,group='Body')
ly=[78,66,55.5,50.8,46,36,27.5]; lp=[(9.3,8.2,8.9,-.7),(10.0,6.8,7.7,.3),(10.3,5.4,6.2,.8),(10.5,5.1,5.6,.9),(10.8,4.9,5.4,.1),(11.6,5.3,6.0,-1.6),(12.2,4.7,5.3,-1.9)]
B=TORSO[8]; l0=[B[i] for i in range(7)]+[CROTCH,B[0]]
part('Leg',[l0]+[legring(y,*q) for y,q in zip(ly,lp)],(0,92,66,120),K.leg,w_leg(9,True),mirror=True,group='Body')
part('Shaft',[legring(32.4,12.0,5.9,6.5,-1.7),legring(28.2,12.2,5.8,6.4,-1.8),legring(18,12.7,4.5,5.2,-1.7),legring(8,13.1,3.9,4.7,-1.5)],(66,192,48,44),K.shaft,w_leg(9,False),mirror=True,group='Boots')
def shoe(z,w,h,t=0): return [[13.3+t+x*w,y*h,z] for x,y in((-.92,0),(-1,.42),(-.55,1),(.55,1),(1,.42),(.92,0),(-.92,0))]
part('Shoe',[[[13.2,1.6,-7.4]]*7,shoe(-7.2,2.7,8.6),shoe(-1.2,3.8,10.6),shoe(4.6,4.2,8.2,.2),shoe(11.2,4.5,5.2,.4),shoe(16.2,3.1,3.3,.3),[[13.5,1.2,16.6]]*7],(114,92,48,48),K.shoe,one('leftFoot'),mirror=True,group='Boots')
# ---- hand: thumb side forward, palm down
p,d,up,f=arm_at(UP+FO); f=nz(f-up*.25); up=nz(np.cross(f,d)); up=up if up[1]>0 else -up
KH=1.13 if MAN else 1.
at=lambda D,F,U:p+(d*D+f*F+up*U)*KH
def pr(D,w,h,F0=0,n=8):
    a=np.arange(n+1)*2*np.pi/n; c,s=np.cos(a),np.sin(a); q=lambda v:np.sign(v)*np.abs(v)**.75
    return [at(D-(.55*abs(F0+w*x/1.)*.12),F0+w*x,h*y) for x,y in zip(q(s),q(c))]
part('Palm',[pr(-2.0,3.0,2.5),pr(.2,2.5,1.9),pr(3.6,3.7,1.5,.1),pr(7.6,4.0,1.15,0),[at(8.0,0,0)]*9],(114,140,36,28),K.palm,one('leftHand'),mirror=True,group='Hands')
FING=[('Index',2.95,7.2,.3,7.5),('Middle',.98,8.0,.08,7.9),('Ring',-1.0,7.4,-.12,7.6),('Little',-2.9,5.9,-.32,6.9)]
def finger(nm,base,dirn,bend,L,r0,bones):
    a=np.arange(6)*2*np.pi/5+.3; D=nz(dirn); S=nz(np.cross(D,up)); pos=A(base); rows=[]; L*=KH; r0*=KH
    seg=[0,.44,.74,.97,1.0]; rad=[r0,r0*.94,r0*.84,r0*.62,.02]; last=0; ang=0
    for i,(q,r) in enumerate(zip(seg,rad)):
        if i: ang+=bend*(1 if i<4 else 0); dd=nz(D*np.cos(ang)-up*np.sin(ang)); pos=pos+dd*L*(q-last); last=q
        else: dd=D
        nU=nz(np.cross(S,dd)); nU=nU if nU@up>0 else -nU; rows.append(pos+np.cos(a)[:,None]*r*nU+np.sin(a)[:,None]*r*S)
    def w(P):
        W=chain(np.repeat(seg,6),bones,[.44,.74],[.2,.2]); return W
    part(nm,rows,(150,140,20,28),K.finger,w,mirror=True,group='Hands'); JO[nm]=[A(base),rows[1].mean(0),rows[2].mean(0),rows[4].mean(0)]
JO={}
for nm,F,L,sp,D in FING: finger(nm,at(D-.9,F,-.1),d+f*sp*.45,.10,L+.9,.92 if nm!='Little' else .8,[f'left{nm}{i}' for i in(1,2,3)])
finger('Thumb',at(1.6,2.3,-.5),d*.72+f*.75-up*.28,.06,6.6,1.12,[f'leftThumb{i}' for i in(1,2,3)])
def box(x0,x1,y0,y1,z0,z1):
    q=lambda y,x:[[x0,y,z0],[x,y,z0],[x,y,z1],[x0,y,z1]]; return [q(y1,x0),q(y1,x1),q(y0,x1),q(y0,x0)]
part('Pouch',box(15 if MAN else 16.3,20.2 if MAN else 21.2,95.2,106,-5.2,4.4),(114,194,44,40),K.pouch,lambda P:{'hips':np.full(len(P),.8),'leftUpperLeg':np.full(len(P),.2)},group='Body')

HD=2.3 # the head sits this much lower than it is drawn: a short neck
for q in PARTS:
    q['dy']=HD if (q['tex'] in('head','face') and q['name']!='Neck') or q['group'] in('Hair','Bangs','SideLocks','Ponytail') else 0
    q['P']=q['P']-A([0,q['dy'],0])
