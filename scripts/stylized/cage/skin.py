# stage 3: painted skin, brow, beard and scalp masks -> png + masks.npz
from parts import *; from PIL import Image, ImageDraw, ImageFilter; from scipy.ndimage import gaussian_filter as gf, map_coordinates as mc, distance_transform_edt as edt
S=2048; hit,pid,w=st['hit'],st['pid'],st['w']; tr_,=(st['tr'],); P=(X[tr_[pid]]*w[...,None]).sum(-2); N=(st['N'][tr_[pid]]*w[...,None]).sum(-2); ao=(st['ao'][tr_[pid]]*w).sum(-1)
VE=lambda g:X[np.unique(F[G==g])]
eL,eR=VE('helper-l-eye'),VE('helper-r-eye'); eye=(eL.mean(0)+eR.mean(0))/2; ex=eL.mean(0)[0]; print('eye',eye,ex)
def tmask(n,q=.35): d=np.linalg.norm(target(n),axis=1)[:13380]; return d/d.max()
def smooth(names): return ((np.max([tmask(n) for n in names],0)[tr_[pid].clip(0,13379)])*w).sum(-1)
lips=ss(smooth(['mouth/mouth-lowerlip-volume-incr','mouth/mouth-upperlip-volume-incr']),.10,.55)
lips=gf(lips,3)
E_=np.where(hit)
vol=[gf(np.random.default_rng(i).normal(size=(96,)*3),1.) for i in range(3)]
def noise(f,i=0): q=(P*f+[50,3,50])%95; v=vol[i]; r=np.zeros(hit.shape); r[hit]=mc(v,q[hit].T,order=1,mode='wrap'); return r/v.std()
x,y,zf=P[...,0],P[...,1]-eye[1],P[...,2]; fr=ss(N[...,2],.0,.35)*(y>-.14)
g_=lambda cx,cy,sx,sy:np.exp(-(((np.abs(x)-cx)/sx)**2+((y-cy)/sy)**2)/2)
cheek=g_(.042,-.045,.017,.016)*fr; nose=g_(0,-.043,.013,.012)*fr; eyer=g_(ex,-.012,.015,.008)*fr
ears=ss(np.abs(x),.068,.078)*(abs(y+.01)<.05)*(P[...,1]>1.5)
hw=(SW[:,[7,10]].sum(1)[tr_[pid]]*w).sum(-1); fingertip=ss(AT[tr_[pid]].max(-1),2.6,3.2)*hw
red=np.clip(.55*cheek+.7*nose+.45*ears+.25*hw+.3*fingertip,0,1)
D=np.ones((S,S,3))*.86
D*=1+.012*noise(60,0)[...,None]+.013*noise(260,1)[...,None]*[.6,1,1]
D*=1-red[...,None]*[.02,.15,.15]; D*=1-eyer[...,None]*[.14,.17,.12]
D=D*(1-lips[...,None])+D*lips[...,None]*[.86,.70,.70]
fine=np.random.default_rng(3).normal(size=(S,S)); pore=gf(fine,1.0)/gf(fine,1.0).std(); D*=1+(.016*pore*(1-.5*lips))[...,None]
D*=(.60+.40*np.clip(ao,0,1)[...,None]**.9)**np.array([.8,1.15,1.2])
fk=noise(500,2); D*=1-(ss(fk,2.0,2.8)*.10*fr)[...,None]*[.6,1,1.1]
def pad(I):
    i=edt(~hit,return_distances=False,return_indices=True); return I[i[0],i[1]]
D=pad(D); Image.fromarray((D.clip(0,1)*255).astype('u1')).save('skin.png')
hgt=gf(fine,1.2)/gf(fine,1.2).std()*.5+gf(fine,3)/gf(fine,3).std()*.35+noise(500,0)*.25; hgt=pad(hgt*(1-.6*lips)+lips*np.sin(x*2600)*.5)
rough=pad(.56-.10*g_(0,.03,.03,.05)*fr-.10*nose-.16*lips+.03*pore); Image.fromarray(np.stack([(hgt*28+128).clip(0,255),(rough*255).clip(0,255),0*hgt],-1).astype('u1')).save('detail.png')
# front-projected drawings: 4096 px over 0.20 m centred on the eyes
Q=4096; W_=.20; px=lambda X_,Y_:((np.asarray(X_)/W_+.5)*Q,(.5-(np.asarray(Y_)+.01)/W_)*Q)
def proj(im,fm=.12):
    r=np.zeros((S,S)); a=np.asarray(im,float)/255; u,v=px(x,y); m=hit&(N[...,2]>fm-.12)&(P[...,1]>1.4); r[m]=mc(a,[v[m],u[m]],order=1); return r*ss(N[...,2],fm-.12,fm+.1)
def brow(ang,wid,arch,lift=0,seed=0):
    r=np.random.default_rng(seed); im=Image.new('L',(Q,Q),0); d=ImageDraw.Draw(im)
    for sg in(-1,1):
        for k in range(620):
            t=r.beta(1.05,1.25); X_=.0125+t*.043; top=wid*(1-.72*ss(t,.45,1))*(.75+.25*ss(t,0,.12)); base=.0185+lift+arch*np.sin(np.pi*min(1,t*1.12)**1.3)-(t-.35)*ang*.022; o=r.uniform(-.5,.5); Y_=base+o*top
            th=np.interp(t,[0,.2,.55,1],[1.25,.75,.18,-.25])-o*.75+r.normal()*.10; L=.0062*(.8+.4*r.random())*(1-.3*t); pts=[]
            for s in np.linspace(0,1,7): a=th-.35*s*(1 if o<.1 else .2); pts.append((X_+L*s*np.cos(a)*1.0,Y_+L*s*np.sin(a)-.0012*s*s))
            q=[tuple(px(sg*p[0],p[1])) for p in pts]; c=int(120+120*r.random())
            for j in range(6): d.line([q[j],q[j+1]],fill=c,width=max(1,int(5.5*(1-j/7))))
    im=im.filter(ImageFilter.GaussianBlur(1.2)); b=im.filter(ImageFilter.GaussianBlur(26)); return np.maximum(np.asarray(im,float),np.asarray(b,float)*.55)
BR={'soft':brow(.10,.0072,.0035),'straight':brow(.12,.0085,.0008),'stern':brow(-.28,.0098,.0022,-.0015),'worried':brow(.42,.0070,.0022,.001)}
br={k:proj(v) for k,v in BR.items()}
# scalp and beard masks
az=np.degrees(np.arctan2(np.abs(x),zf-.03)); HL=([0,25,45,60,74,84,92,104,122,145,180],[.066,.067,.061,.050,.018,-.018,-.018,.020,-.015,-.052,-.062])
hl=lambda az:np.interp(az,*HL)
hd=(SW[:,3:5].sum(1)[tr_[pid]]*w).sum(-1)>.5
notear=(np.abs(x)<.0725+.0*y)|(y>.03)|(zf<-.02)
scalp=ss(y-hl(az),-.004,.007)*hd*notear
mouthc=np.array([0,VE('helper-lower-teeth')[:,1].mean()-eye[1]]); my=mouthc[1]; print('mouth y',my)
jaw=ss(-y-np.interp(np.abs(x),[0,.012,.025,.034,.05,.062,.072],[.052,.052,.056,.070,.068,.045,.005]),-.003,.006)*ss((SW[:,4][tr_[pid]]*w).sum(-1),.55,.95)*(1-lips)*notear*ss(zf,-.0,.012)
soul=1-g_(.012,my-.012,.006,.003)*.6; chinfront=g_(0,-.105,.05,.02)
beard=jaw*soul*(1-ss(np.abs(x),.030,.040)*(1-ss(-y,.055,.075)))
ff=np.random.default_rng(5).random((S,S)); stub=gf((ff>.90).astype(float),.75); stub=(stub/np.percentile(stub,99.5)).clip(0,1)
u8=lambda a:(pad(a).clip(0,1)*255).astype('u1')
print('beard px',(beard>.5).sum(),'lips',(lips>.5).sum())
np.savez('masks.npz',scalp=scalp,beard=beard,lips=lips,eye=eye,ex=ex,my=my)
Image.fromarray(np.stack([u8(scalp),u8(beard*(.35+.65*stub)),u8(lips)],-1)).save('mask.png'); Image.fromarray(np.stack([u8(br['soft']),u8(br['straight']),u8(br['stern'])],-1)).save('brow.png'); Image.fromarray(u8(br['worried'])).save('brow4.png')
