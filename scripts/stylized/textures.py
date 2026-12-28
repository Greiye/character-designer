import sys,os,pickle; Q=os.environ['STYLIZED_WORK'].rstrip('/')+'/'; OUT=os.environ['STYLIZED_OUT']+'/'
import numpy as np, json; from PIL import Image; from scipy.ndimage import gaussian_filter as G
from concurrent.futures import ThreadPoolExecutor
B=Q+'src/base/Base Characters/'; H=Q+'src/base/Hairstyles/Rigged/'; T=Q+'src/outfits/Textures/'; qb=np.load(Q+'qb.npz'); st=pickle.load(open(Q+'state.pkl','rb')); mean={}
im=lambda f,s=1024:np.asarray(Image.open(f).convert('RGB').resize((s,s),Image.LANCZOS)).astype('f4')/255
def save(n,a,q=86): Image.fromarray((a.clip(0,1)*255).round().astype('u1')).save(OUT+n+'.webp',quality=q,method=4)
def raster(uv,F,val,S=512):
    out=np.zeros((S,S,val.shape[1]),'f4'); hit=np.zeros((S,S),bool); p=np.c_[uv[:,0]*S,uv[:,1]*S]
    for f in F:
        a=p[f]; lo=np.floor(a.min(0)).astype(int).clip(0,S-1); hi=np.ceil(a.max(0)).astype(int).clip(0,S-1); y,x=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1]; x=x+.5; y=y+.5; d=(a[1,1]-a[2,1])*(a[0,0]-a[2,0])+(a[2,0]-a[1,0])*(a[0,1]-a[2,1])
        if abs(d)<1e-9: continue
        u=((a[1,1]-a[2,1])*(x-a[2,0])+(a[2,0]-a[1,0])*(y-a[2,1]))/d; v=((a[2,1]-a[0,1])*(x-a[2,0])+(a[0,0]-a[2,0])*(y-a[2,1]))/d; w=1-u-v; m=(u>-.15)&(v>-.15)&(w>-.15); yy,xx=np.nonzero(m); out[yy+lo[1],xx+lo[0]]=(u[m][:,None]*val[f[0]]+v[m][:,None]*val[f[1]]+w[m][:,None]*val[f[2]]).clip(0,1); hit[yy+lo[1],xx+lo[0]]=True
    return out,hit
def skin(a):
    s,k,f=a; t=im(B+f+('.png' if s=='m' else '_BaseColor.png')); uv=qb[k+'.uv']; F=qb[k+'.F']; P=qb[k+'.P']; u,inv=np.unique(np.round(P,5),axis=0,return_inverse=True); inv=inv.ravel(); M=st['MASKS'][s]; val=np.c_[M['scalp'][inv],M['beard'][inv],0*inv]; face=F[(val[F].max((1,2))>0)]; ma,_=raster(uv,face,val); save('mask.'+s,G(ma,(1.5,1.5,0)),82)
    _,hit=raster(uv,F,val,1024); sat=t.max(2)-t.min(2); ok=hit&(sat>.12); mu=t[ok].mean(0); mean[s]=[round(float(x),4) for x in mu]
    # calmer blotches: keep the painted shading, pull hue toward the mean a little; the painted-on scalp stubble is evened out, hair colour goes there instead
    lum=t@[.3,.59,.11]; flat=mu*(lum/lum[ok].mean())[...,None]; t2=np.where(sat[...,None]>.12,t*.72+flat*.28,t); save('skin.'+s,t2,90); save('skin.'+s+'.normal',im(B+f'T_Superhero_{"Male" if s=="m" else "Female"}_Normal.png'),86)
def hair(i): 
    t=im(H+f'T_Hair_{i}_BaseColor.png'); l=t@[.3,.59,.11]; l=(l/np.median(l)*.72); save(f'hair{i}',np.repeat(l[...,None],3,2),86); save(f'hair{i}.normal',im(H+f'T_Hair_{i}_Normal.png'),84)
def locktex(_):
    r=np.random.default_rng(4); W,Hh=256,512; x=np.linspace(0,1,W); n=sum(np.interp(x,np.linspace(0,1,k),r.uniform(-1,1,k))*a for k,a in((9,.10),(23,.07),(60,.035))); v=np.linspace(0,1,Hh)[:,None]; wob=np.stack([np.interp((x+.03*np.sin(v[j]*4))%1,x,n) for j in range(Hh)]); l=.62+wob+.20*np.exp(-((v-.34)/.13)**2)-.22*np.clip(1-v/.2,0,1)-.10*np.abs(2*x-1)**2+.05*v; save('hair3',np.repeat(l[...,None],3,2),86)
def outfit(n):
    t=im(T+f'{n}/T_{n}_BaseColor.png'); l=t@[.3,.59,.11]; mx,mn=t.max(2),t.min(2); s=(mx-mn)/(mx+1e-4); r,g,b=t[...,0],t[...,1],t[...,2]
    if n=='Ranger': A=(g>r*1.05)&(s>.25); Bm=~A&(s>.25)
    else: A=((g>r*.86)&(s<.62))|((l>.45)&(s<.35)); Bm=~A&(s>.25)
    A,Bm=[G(x.astype('f4'),1.2) for x in(A,Bm)]; tot=A+Bm+1e-4; k=np.minimum(1,1/tot); A,Bm=A*k,Bm*k; det=np.zeros_like(l)
    for m in(A,Bm,(1-A-Bm).clip(0,1)):
        lo=G(l*m,28)/(G(m,28)+1e-3); av=(l*m).sum()/m.sum(); det+=m*(l/(lo**.75*av**.25+.015))*.66
    save(n.lower(),np.stack([det.clip(.08,1),A,Bm],-1),90); save(n.lower()+'.normal',im(T+f'{n}/T_{n}_Normal.png'),84); print(n,'tint shares',A.mean().round(2),Bm.mean().round(2))
with ThreadPoolExecutor(8) as ex: list(ex.map(lambda f:f[0](f[1]),[(skin,('m','average','T_Superhero_Male_Dark')),(skin,('f','female','T_Superhero_Female_Dark')),(hair,1),(hair,2),(locktex,0),(outfit,'Peasant'),(outfit,'Ranger')]))
m=json.load(open(OUT+'body.json')); m['skinMean']=mean; json.dump(m,open(OUT+'body.json','w'),separators=(',',':')); print(mean); w=Image.new('RGB',(1800,900))
for i,n in enumerate(['skin.m','mask.m','mask.f','hair1','peasant','ranger','hair3','skin.f']): w.paste(Image.open(OUT+n+'.webp').convert('RGB').resize((450,450)),((i%4)*450,i//4*450))
w.save(Q+'tex2.jpg',quality=88)
