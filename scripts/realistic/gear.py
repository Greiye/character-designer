# The soldier's uniform, armor and backpack -> gear.bin, gear.json. Runs on its own after prep.py.
from tailor import *
from store import Store
import os
waist=hip+.10; CY=np.array([0,1.,0]); unit=lambda v:v/np.linalg.norm(v)
kn,foot,chest_=JA['leftLowerLeg'],JA['leftFoot'],JA['chest'][1]
mx=lambda P:np.abs(P[:,0])                                    # everything is described on the left side
fold=lambda P:P*[1,1,1] if P.ndim<2 else np.c_[mx(P),P[:,1:]]
legz=lambda y:np.interp(y,[foot[1],kn[1],JA['leftUpperLeg'][1]],[foot[2],kn[2],JA['leftUpperLeg'][2]])
legx=lambda y:np.interp(y,[foot[1],kn[1],JA['leftUpperLeg'][1]],[foot[0],kn[0],JA['leftUpperLeg'][0]+.01])
noarm=lambda f:lambda P,a,w:np.where(w>.3,-1,f(P))
SPRUNG={}                                                     # garment -> what it is sewn onto
def patch(name,fs,h,on,chan,mat,**k): SPRUNG[name]=on; return garment(name,[T1],fs,h,chan,mat,**k)

# ---- plates: a flat face, a beveled edge with its own normals, and a wall down to the cloth
def plate(name,pieces,mat='plate',chan='armor',shade=1.,sub=2):
    """pieces: (fs, h, wall, bevel). Each f is a distance inside one side of the outline."""
    R,t,h,rimmed=[],np.zeros((0,3),int),[],[]
    for fs,hh,wall,bev in pieces:
        r0,t0=make(T1)
        def cut(r,q,f): P=ev(r,XD); w=ev(r,armw[:,None])[:,0]; a=ev(r,AT[:,None])[:,0]; return clip(r,q,f(P,a,w)+1e-7) if len(q) else (r,q)
        inside=lambda P,a,w:np.min([np.broadcast_to(f(P,a,w),len(P)) for f in fs],0)
        P=ev(r0,XD); v=inside(P,ev(r0,AT[:,None])[:,0],ev(r0,armw[:,None])[:,0]); near=(v[t0]>-.05).any(1); r0,t0=compact(r0,t0[near])
        for _ in range(sub): r0,t0=subdiv(r0,t0)
        for f in fs: r0,t0=cut(r0,t0,f)
        rb,tb=cut(r0,t0,lambda P,a,w:bev-inside(P,a,w)); rf,tf=cut(r0,t0,lambda P,a,w:inside(P,a,w)-bev)
        def H(r): P=ev(r,XD); a=ev(r,AT[:,None])[:,0]; d=inside(P,a,ev(r,armw[:,None])[:,0]); return np.broadcast_to(hh(P,a,d) if callable(hh) else hh,len(P))-bev*.75*(1-(d/bev).clip(0,1)),d
        hb,db=H(rb); hf,_=H(rf)
        # wall under the outer edge only
        e=np.r_[tb[:,:2],tb[:,1:],tb[:,[2,0]]]; key={(a,b) for a,b in e.tolist()}; m={}; rw=[];hw=[];tw=[]
        for a,b in key:
            if (b,a) in key or max(db[a],db[b])>bev*.2: continue
            for v in(a,b):
                if v not in m: m[v]=len(rw); rw+=[rb[v],rb[v]]; hw+=[hb[v],hb[v]-wall]
            tw+=[[m[a],m[a]+1,m[b]],[m[b],m[a]+1,m[b]+1]]
        for r,q,x in((rf,tf,hf),(rb,tb,hb),(rw,np.array(tw).reshape(-1,3),np.array(hw))): t=np.r_[t,np.asarray(q,int)+len(R)]; R+=list(r); h+=list(x)
    GAR[name]=dict(R=R,t=t,h=np.array(h),chan=chan,mat=mat,shade=shade,depth=0)

# ---- solids: stiff things that hang on one point of the body
def pad(size,r=.012,bulge=0.,n=7):
    """Rounded box, z outwards. `bulge` puffs up the faces like a filled bag."""
    V=[];T_=[];size=np.array(size)/2; g=np.linspace(-1,1,n)
    # rows close to the edges, so they come out round
    g=np.sign(g)*np.abs(g)**.6 if n>3 else g
    for ax in range(3):
        for s in(-1,1):
            u,v=np.meshgrid(g,g,indexing='ij'); q=np.zeros(u.shape+(3,)); q[...,ax]=s; q[...,(ax+1)%3]=u; q[...,(ax+2)%3]=v; k=len(V); q=q.reshape(-1,3); V+=q.tolist()
            for i in range(n-1):
                for j in range(n-1): a,b,c,d=[k+x for x in(i*n+j,(i+1)*n+j,(i+1)*n+j+1,i*n+j+1)]; T_+=[[a,b,c],[a,c,d]] if s>0 else [[a,c,b],[a,d,c]]
    q=np.array(V); p=q*size; core=p.clip(-(size-r),size-r); d=p-core; l=np.linalg.norm(d,axis=1,keepdims=True); p=core+d/np.maximum(l,1e-9)*np.minimum(l,r)
    if bulge: p+=q*bulge*np.stack([(1-q[:,1]**2)*(1-q[:,2]**2),.3*(1-q[:,0]**2)*(1-q[:,2]**2),(1-q[:,0]**2)*(1-q[:,1]**2)],1)
    k=np.round(p*2e5).astype(int); _,i,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); T_=inv.reshape(-1)[np.array(T_)]; T_=T_[(T_[:,0]!=T_[:,1])&(T_[:,1]!=T_[:,2])&(T_[:,0]!=T_[:,2])]; return p[i],T_
def solid(name,items,chan='straps',mat='canvas',shade=1.):
    """items: (vertices, triangles, anchor point, position, out, up). The anchor's closest body point carries the piece."""
    R,t,off,uv=[],np.zeros((0,3),int),[],[]; base=CV[armw[CV]<2]
    for V,q,anchor,pos,out,up in items:
        out=unit(np.asarray(out,float)); up=unit(np.asarray(up,float)-out*(np.asarray(up,float)@out)); side=np.cross(up,out)
        for s in(1,-1) if abs(pos[0])>1e-6 else (1,):
            m=np.array([s,1,1]); v=int(base[np.linalg.norm(XD[base]-np.asarray(anchor)*m,axis=1).argmin()]); p=(np.asarray(pos)+V@np.stack([side,up,out]))*m; k=len(R); R+=[[(v,1.)]]*len(p); off+=(p-XD[v]).tolist(); uv+=(np.c_[V[:,0]+V[:,2]*.7,V[:,1]+V[:,2]*.4]).tolist(); t=np.r_[t,(q if s>0 else q[:,::-1])+k]
    GAR[name]=dict(R=R,t=t,h=np.zeros(len(R)),off=np.array(off),uv=np.array(uv),chan=chan,mat=mat,shade=shade,depth=0,solid=True)
def finish_solid(n):
    q=GAR[n]; p=ev(q['R'],XD)+q['off']; N=vn(p,q['t']); q['stitch']=np.full((len(p),3),.0635); q['ao']=cloth.shade(p,q['t'],N,[(X[:13380],st['tr'])])
# where the clothed body is, seen from its middle line at height y
def surface(y,deg,h):
    c=np.array([0,y,-.012]); d=np.array([np.sin(np.radians(deg)),0,np.cos(np.radians(deg))]); s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(XD.astype('f4')),o3d.core.Tensor(CT[armw[CT].max(1)<.3].astype('u4'))); r=s.cast_rays(o3d.core.Tensor(np.r_[c,d][None].astype('f4'))); n=r['primitive_normals'].numpy()[0]; n*=np.sign(n@d); n=unit(n*[1,.3,1]); return c+d*float(r['t_hit'].numpy()[0]),c+d*float(r['t_hit'].numpy()[0])+n*h,n

# one rubber sole per foot: the footprint, squared off, with a heel. It hangs on the heel, both sides of the ball and the toe.
def sole_():
    from scipy.spatial import ConvexHull
    base=CV[SW[CV][:,BONES.index('leftFoot')]>.9]; q=XD[base]; q=q[q[:,1]<.07][:,[0,2]]; q=q[ConvexHull(q).vertices]
    d=np.r_[0,np.cumsum(np.linalg.norm(np.roll(q,-1,0)-q,axis=1))]; u=np.linspace(0,d[-1],73)[:-1]; o=np.stack([np.interp(u,d,np.r_[q[:,k],q[:1,k]]) for k in(0,1)],1)
    for _ in range(6): o=(np.roll(o,1,0)+2*o+np.roll(o,-1,0))/4
    c=o.mean(0); g=np.roll(o,-1,0)-np.roll(o,1,0); n=np.stack([g[:,1],-g[:,0]],1); n/=np.linalg.norm(n,axis=1,keepdims=True); n*=np.sign((n*(o-c)).sum(1)).mean()
    z0=o[:,1].min(); L=np.ptp(o[:,1]); arch=lambda z:.009*ss(z-z0,.27*L,.31*L)*ss(z-z0,.52*L,.44*L)+.004*ss(z-z0,.86*L,1.02*L)
    rings=[]                                                  # outline offset, height; the inner ones close the top and the tread
    for grow,y,k in((-.012,.034,1),(.0145,.034,1),(.0175,.031,1),(.0175,.018,1),(.0165,.0165,1),(.0175,.015,1),(.0175,.004,1),(.0145,.001,1),(0,.001,.6),(0,.001,.2)):
        w=c+(o-c)*k+n*grow; rings.append(np.c_[w[:,0],y+arch(w[:,1])*(y<.01),w[:,1]])
    P=np.concatenate(rings+[[[c[0],.001+arch(c[1]),c[1]]]]); m=len(o); T_=[]
    for r in range(len(rings)-1):
        for i in range(m): a,b=r*m+i,r*m+(i+1)%m; T_+=[[a,b,a+m],[b,b+m,a+m]]
    T_=np.array(T_+[[(len(rings)-1)*m+i,(len(rings)-1)*m+(i+1)%m,len(P)-1] for i in range(m)]); N=vn(P,T_); mid=slice(3*m,4*m)
    if (N[mid][:,[0,2]]*n).sum()<0: T_=T_[:,::-1]
    zb=z0+.62*L; ball=o[np.abs(o[:,1]-zb)<.03*L]; x0,x1=ball[:,0].min(),ball[:,0].max(); near=lambda B,p:int(B[np.linalg.norm(XD[B]-p,axis=1).argmin()])
    pin=[near(base,p) for p in((c[0],.02,z0),(x0,.02,zb),(x1,.02,zb),(c[0],.02,z0+L))]; lz=(P[:,2]-z0)/L; side=((P[:,0]-x0)/(x1-x0)).clip(0,1)
    heel=(1-lz/.62).clip(0,1); toe=((lz-.62)/.38).clip(0,1); W=np.stack([heel,(1-heel-toe)*(1-side),(1-heel-toe)*side,toe],1)
    R,t,off,uv=[],np.zeros((0,3),int),[],[]
    for s_ in(1,-1):
        v=pin if s_>0 else [near(CV,XD[i]*[-1,1,1]) for i in pin]; k=len(R); r_=[[(i,float(x)) for i,x in zip(v,w_) if x>0] for w_ in W]
        R+=r_; off+=(P*[s_,1,1]-ev(r_,XD)).tolist(); uv+=(np.c_[P[:,0]+P[:,1],P[:,2]+P[:,1]*.5]).tolist(); t=np.r_[t,(T_ if s_>0 else T_[:,::-1])+k]
    GAR['bootSole']=dict(R=R,t=t,h=np.zeros(len(R)),off=np.array(off),uv=np.array(uv),chan='shoes',mat='rubber',shade=.42,depth=0,solid=True)

# ================================================================ clothes
fh=lambda P,a:.013+.007*ss(a,.0,.6)+.003*ss(1.15-P[:,1],0,.2)*(a<0)
fieldhem=hip-.075
garment('field',[T1],[crew(-.004,.35),arm(1.92),low(fieldhem)],fh,'outfitPrimary','canvas',depth=.008)
patch('fieldCollar',[crew(.028,.25,-.1),lambda P,a,w:-crew(-.012,.35)(P,a,w),lambda P,a,w:.11-mx(P)],lambda P,a:.017+.002*ss(P[:,1],1.47,1.50),'field','outfitPrimary','canvas',shade=.92,depth=.006)
patch('fieldTrim',[crew(-.006,.35),low(fieldhem),noarm(lambda P:np.where(P[:,2]>.03,.019-np.abs(P[:,0]),-1))],lambda P,a:fh(P,a)+.0035,'field','outfitPrimary','canvas',depth=.005,sub=3)
patch('fieldCuff',[arm(1.925),lambda P,a,w:a-1.80],lambda P,a:.0215+0*a,'field','outfitPrimary','canvas',shade=.9)
pocket=lambda x0,x1,y0,y1:[noarm(lambda P:np.where(P[:,2]>.0,mx(P)-x0,-1)),noarm(lambda P:x1-mx(P)),low(y0),up(y1)]
patch('fieldPocket',pocket(.045,.128,1.19,1.315),lambda P,a:fh(P,a)+.005,'field','outfitPrimary','canvas',shade=.97,depth=.007,sub=3)
patch('fieldFlap',pocket(.041,.132,1.278,1.322),lambda P,a:fh(P,a)+.009,'field','outfitPrimary','canvas',shade=.92,depth=.006,sub=3)
# cargo trousers, gathered over the boots
tie=.215; strap=.79
garment('cargo',[T1],[up(hip+.015),low(.075)],lambda P,a:.007+.012*ss(.75-P[:,1],0,.6)-.010*np.exp(-((P[:,1]-tie)/.02)**2),'pants','canvas')
ch=lambda P,a:.012+.010*ss(.75-P[:,1],0,.6)
outer=lambda f:noarm(f)
cx=lambda P:mx(P)-legx(P[:,1])
pk=lambda y0,y1,z:[low(y0),up(y1),noarm(lambda P:cx(P)-.02),noarm(lambda P:z-np.abs(P[:,2]-legz(P[:,1])+.012))]
patch('cargoPocket',pk(.60,.755,.068),lambda P,a:ch(P,a)+.007+.006*ss(P[:,1],.74,.66),'cargo','pants','canvas',shade=.97,depth=.012)
patch('cargoFlap',pk(.713,.765,.072),lambda P,a:ch(P,a)+.0155,'cargo','pants','canvas',shade=.92,depth=.008,sub=3)
patch('cargoKnee',[low(kn[1]-.10),up(kn[1]+.115),noarm(lambda P:P[:,2]-legz(P[:,1])-.012)],lambda P,a:ch(P,a)+.0045,'cargo','pants','canvas',shade=.9,depth=.005)
patch('cargoStrap',[low(strap-.014),up(strap+.014)],lambda P,a:.0145+0*a,'cargo','straps','webbing',depth=.005,sub=3)
# boots
bt=.262
garment('boots',[T1],[up(bt),lambda P,a,w:np.where(w>.3,-1,P[:,1]-.024)],lambda P,a:.010+.002*ss(P[:,2],.05,.12)+.003*np.exp(-((P[:,1]-bt)/.02)**2)+.002*ss(P[:,1],.12,.16),'shoes','leather',depth=.007)
sole_()
garment('bootToe',[T1],[lambda P,a,w:np.where(w>.3,-1,P[:,1]-.024),up(.10),noarm(lambda P:P[:,2]-.128)],lambda P,a:.0148+0*a,'shoes','leather',.8,depth=.005)
lace=[.125,.150,.175,.200,.225,.248]
for i,y in enumerate(lace): garment(f'lace{i}',[T1],[low(y-.0035),up(y+.0035),noarm(lambda P:P[:,2]-legz(P[:,1])-.018),noarm(lambda P:.030-np.abs(cx(P)))],lambda P,a:.0165+0*a,'shoes','webbing',.45,depth=.004,sub=3)
garment('bootStrap',[T1],[low(.232),up(.256)],lambda P,a:.0175+0*a,'straps','webbing',depth=.004)
# gloves: the hand itself, a little bigger
fw=np.full(19158,-1.)                                         # 0 at the knuckle, 1 at the first finger joint, 3 at the tip
for S,s in(('L',1),('R',-1)):
    for f in range(1,6):
        for j in range(1,4):
            b=f'finger{f}-{j}.{S}'; A_,B_=[X[sk['joints'][bo[b][e]]].mean(0) for e in('head','tail')]; i=np.array([int(x[0]) for x in wj[b] if x[1]>.34]); 
            if f==1 and j==1: continue
            v=(j-1 if f>1 else j-2)+(((X[i]-A_)@(B_-A_))/((B_-A_)@(B_-A_))).clip(0,1); fw[i]=np.maximum(fw[i],v)
HB=[v for v in range(13380) if armw[v]>.5 and AT[v]>1.86]
def glove(name,stop):
    global F,G
    garment(name,['body'],[lambda P,a,w:np.where(w>.5,a-1.875,-1)],lambda P,a:.0024+0*a,'gloves','suede',depth=.0022,sub=1)
    q=GAR[name]; v=ev(q['R'],fw[:,None])[:,0]
    if stop: q['R'],q['t']=clip(q['R'],q['t'],stop-v); q['h']=np.full(len(q['R']),.0026)
NBASE[:13380]=vn(X[:13380],st['tr'])
glove('gloveFull',0); glove('gloveHalf',.62)
garment('gloveCuff',['body'],[lambda P,a,w:np.where(w>.5,a-1.74,-1),lambda P,a,w:2.0-a],lambda P,a:.0055+0*a,'gloves','webbing',.7,depth=.004)
NBASE[:13380][~np.isin(np.arange(13380),CV)]*=1

# ================================================================ armor
S_,E_,W_=JA['leftUpperArm'],JA['leftLowerArm'],JA['leftHand']; ua,fa=unit(E_-S_),unit(W_-E_)
def frame(o,axis,out): out=unit(out-axis*(out@axis)); v=np.cross(axis,out); return lambda P:(lambda q:((q-o)@axis,(q-o)@v,(q-o)@out))(fold(P))
only=lambda f:lambda P,a,w:np.where(w>.02,f(P),-1)
# vest: webbing carrier with the plates on it
hole=lambda P:np.hypot(mx(P)-.222,(P[:,1]-1.355)*.72)-.105
garment('vest',[T1],[crew(-.045,.62,.25),noarm(hole),lambda P,a,w:np.where(P[:,1]>1.2,.2-mx(P),1),low(waist-.012)],lambda P,a:.0235+0*a,'straps','webbing',.9,depth=.010)
fr=lambda P,a,w:np.where(w>.5,-1,P[:,2]-.0); bk=lambda P,a,w:np.where(w>.5,-1,-.03-P[:,2])
def torso(x,y0,y1,neck_,low_): return [lambda P,a,w:x-mx(P),low(y0),lambda P,a,w:y1-P[:,1],lambda P,a,w:(neck_-mx(P)+(y1-P[:,1]))*.7,lambda P,a,w:(low_-mx(P)+(P[:,1]-y0))*.7]
plate('breast',[(torso(.128,1.172,1.418,.066,.088)+[fr],lambda P,a,d:.037+.003*ss(d,.0,.05),.016,.007),
 ([lambda P,a,w:(.030+.14*(P[:,1]-1.2)-mx(P)),low(1.205),lambda P,a,w:1.392-P[:,1],fr],.0465,.010,.006)]+
 [([lambda P,a,w,x=x:x-mx(P),low(y0),lambda P,a,w,y1=y1:y1-P[:,1],fr],.036,.014,.006) for y0,y1,x in((1.122,1.166,.112),(1.072,1.116,.104),(1.022,1.066,.096))])
plate('backplate',[(torso(.128,1.12,1.425,.075,.09)+[bk],lambda P,a,d:.036+.002*ss(d,0,.05),.015,.007)])
sh=frame(S_+ua*.0,ua,np.array([.75,.62,-.05])); 
def shp(t0,t1,half,taper,o0=.012): return [only(lambda P:sh(P)[0]-t0),only(lambda P:t1-sh(P)[0]),only(lambda P:half-np.abs(sh(P)[1])),only(lambda P:(half+taper-np.abs(sh(P)[1])+(sh(P)[0]-t0))*.7),only(lambda P:(half+taper-np.abs(sh(P)[1])+(t1-sh(P)[0]))*.7),only(lambda P:sh(P)[2]-o0)]
plate('caps',[(shp(-.055,.082,.078,-.035),lambda P,a,d:.034+.012*ss(d,0,.05),.020,.008),(shp(.066,.135,.066,-.016),lambda P,a,d:.028+.004*ss(d,0,.03),.014,.006)])
out_f=np.array([.8,.55,-.25]); el=frame(E_,unit(W_-S_),E_-(S_+W_)/2); gu=frame(E_,fa,out_f)
def oct_(f,l0,l1,half,c,o0): return [only(lambda P:f(P)[0]-l0),only(lambda P:l1-f(P)[0]),only(lambda P:half-np.abs(f(P)[1])),only(lambda P:(half-c-np.abs(f(P)[1])+(f(P)[0]-l0))*.7),only(lambda P:(half-c-np.abs(f(P)[1])+(l1-f(P)[0]))*.7),only(lambda P:f(P)[2]-o0)]
plate('elbow',[(oct_(el,-.058,.058,.046,.022,.004),lambda P,a,d:.030+.010*ss(d,0,.035),.016,.007)])
plate('guard',[(oct_(gu,.046,.206,.045,.02,.010),lambda P,a,d:.032+.002*ss(d,0,.03),.014,.006),(oct_(gu,.064,.109,.030,.008,.010),.0375,.006,.004)])
plate('screen',[(oct_(gu,.127,.186,.026,.004,.010),.039,.007,.003)],mat='glass',shade=.16)
band=lambda t0,t1:[lambda P,a,w:np.where(a>.0,a-t0,-1),arm(t1)]
for i,(t0,t1) in enumerate(((.74,.80),(1.30,1.37),(1.68,1.75))): garment(f'armStrap{i}',[T1],band(t0,t1),lambda P,a:.0225+0*a,'straps','webbing',depth=.006)
# belt with pouches
by=hip+.055
garment('webBelt',[T1],[low(by-.024),up(by+.024)],lambda P,a:.0235+0*a,'straps','webbing',depth=.008)
at=lambda deg,y,h:surface(y,deg,h)
def pouch(deg,y,size,r=.010): s,p,n=at(deg,y,.024+size[2]/2); q=pad(size,r,.006); f=pad((size[0]+.008,size[1]*.36,size[2]+.006),r*.8,.003); return (*q,s,p,n,CY),(*f,s,p+CY*size[1]*.34+n*.004,n,CY)
P_=[pouch(38,by-.022,(.082,.118,.042)),pouch(82,by-.026,(.105,.135,.052)),pouch(140,by-.018,(.092,.105,.044))]
solid('pouch',[p[0] for p in P_],shade=.97); solid('pouchFlap',[p[1] for p in P_],shade=.84)
s,p,n=at(0,by,.030); solid('buckle',[(*pad((.066,.046,.012),.004,n=5),s,p,n,CY),(*pad((.040,.024,.018),.004,n=5),s,p,n,CY)],'armor','plate')
clipat=lambda y,x,h:(lambda s:s)(at(np.degrees(np.arctan2(x,.13)),y,h))
# knee pads
ky=kn[1]+.012; kf=[low(ky-.092),up(ky+.092)]; kh=noarm
kneefs=lambda x,y,c:[low(ky-y),up(ky+y),noarm(lambda P:x-np.abs(cx(P))),noarm(lambda P:(x-c-np.abs(cx(P))+(P[:,1]-ky+y))*.7),noarm(lambda P:(x-c-np.abs(cx(P))+(ky+y-P[:,1]))*.7),noarm(lambda P:P[:,2]-legz(P[:,1])-.012)]
plate('knee',[(kneefs(.064,.094,.030),lambda P,a,d:.036+.010*ss(d,0,.05),.020,.008),(kneefs(.036,.052,.016),.052,.008,.005)])
for i,y in enumerate((ky-.062,ky+.062)): garment(f'kneeStrap{i}',[T1],[low(y-.013),up(y+.013)],lambda P,a:.0265+0*a,'straps','webbing',depth=.006)
# backpack: a filled bag, its lid and pockets, and the shoulder straps
s,p,n=at(180,1.25,.0); zb=p[2]-.024; an=(0,1.25,p[2]); back=np.array([0,0,-1.])
bag=lambda size,x,y,z,r,b:(*pad(size,r,b,9),an,(x,y,zb-z),back,CY)
solid('pack',[bag((.29,.40,.13),0,1.225,.065,.035,.014)],shade=1.)
solid('packPocket',[bag((.225,.19,.05),0,1.135,.150,.018,.010),bag((.055,.21,.095),.168,1.135,.062,.018,.008)],shade=.93)
solid('packLid',[bag((.305,.095,.155),0,1.425,.072,.030,.012),bag((.215,.058,.058),0,1.222,.151,.014,.004)],shade=.86)
solid('packStrap',[bag((.022,.40,.012),.075,1.235,.146,.004,.0),bag((.30,.022,.012),0,1.335,.142,.004,0)],mat='webbing',shade=.62)
sx=lambda P:.086+.16*np.maximum(1.36-P[:,1],0)*(P[:,2]>0)      # they swing out towards the armpit
garment('packHarness',[T1],[noarm(lambda P:.021-np.abs(mx(P)-sx(P))),noarm(lambda P:np.where(P[:,2]>-.02,P[:,1]-1.13,P[:,1]-1.32))],lambda P,a:.0225+0*a,'straps','canvas',.85,depth=.010)

# ================================================================ hang, bake, write
sim('field',lambda P,a:.0115+.003*ss(hip+.09-P[:,1],0,.05)*(a<0),lambda P,a:crew(-.004-.014,.35)(P,a,a)<0,lambda P,a:1.045+.03*(a>0),lambda P,a:1.02+.075*ss(a,.1,.6),bend=.17)
sim('cargo',lambda P,a:.0055+.002*ss(.7-P[:,1],0,.2),lambda P,a:(P[:,1]>hip-.005)|(np.abs(P[:,1]-tie)<.012)|(np.abs(P[:,1]-strap)<.010),lambda P,a:1.05+.07*ss(.78-P[:,1],0,.25),lambda P,a:1.02+.09*ss(.42-P[:,1],0,.12)+.02*np.exp(-((P[:,1]-.52)/.07)**2),keep=.0002,bend=.26)
for j in jobs: j.result()
for n,on in SPRUNG.items(): follow(n,on)
for n,q in GAR.items():
    if q.get('solid'): finish_solid(n)
    else: finish(n,SPRUNG.get(n) or ('vest' if n in('breast','backplate') else 'guard' if n=='screen' else None))
s=Store(); meta={n:s.garment(n,q,mp) for n,q in GAR.items()}
out=os.path.abspath(os.environ['REALISTIC_OUT'])+'/'; os.makedirs(out,exist_ok=True)
open(out+'gear.bin','wb').write(s.blob); json.dump(dict(parts={'g.'+n:m for n,m in meta.items()},sections=s.sec),open(out+'gear.json','w'),separators=(',',':'))
print(len(s.blob),'bytes'); print({n:(m['verts'],m['tris']) for n,m in meta.items()})
