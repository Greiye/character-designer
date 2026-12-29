# Dresses and suits of the MakeHuman community packs, sewn onto the cage -> wardrobe.bin, wardrobe.json. Runs on its own.
import sys,os,io,json,zipfile
here=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[here+'/cage']
import numpy as np,open3d as o3d,scipy.sparse as sp
from scipy.sparse.csgraph import connected_components as cc
from scipy.spatial import cKDTree
from scipy.sparse.linalg import splu
from PIL import Image
from mh import obj,body
from store import Store,i16
PACKS=os.environ['MAKEHUMAN_PACKS'].rstrip('/')+'/'; OUT=os.environ.get('STYLIZED_OUT',here+'/../../public/stylized')+'/'; D=os.environ['MAKEHUMAN_DATA'].rstrip('/')+'/'
meta=json.load(open(OUT+'body.json')); blob=open(OUT+'body.bin','rb').read(); DT=dict(i16='i2',u16='u2',u8='u1',i8='i1',u32='u4')
def raw(n): s=meta['sections'][n]; return np.frombuffer(blob,DT[s['t']],s['n'],s['o'])*(s.get('s') or 1)
tris=lambda n:raw(n).reshape(-1,3).astype(int)
# MakeHuman's numbers -> the ones the browser has: joints, the genital and hair helpers and the floor marks are left out
KEEP=np.r_[0:13606,14598:15128,15328:18722]; MP=np.full(19158,-1); MP[KEEP]=np.arange(len(KEEP)); assert len(KEEP)==meta['count']
DRAPE,SKIRT=tris('drape.idx'),tris('skirt.idx'); ALL=np.r_[tris('cage.idx'),DRAPE,SKIRT]
BASE=obj(D+'3dobjs/base.obj')[0]
SEX=dict(m=('average',BASE+body('male')),f=('female',BASE+body('female')))
def vn(P,t):
    n=np.zeros_like(P); c=np.cross(P[t[:,1]]-P[t[:,0]],P[t[:,2]]-P[t[:,0]])
    for k in range(3): np.add.at(n,t[:,k],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def scene(P,F): s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(P.astype('f4')),o3d.core.Tensor(F.astype('u4'))); return s
def closest(sc,P): r=sc.compute_closest_points(o3d.core.Tensor(P.astype('f4'))); u=r['primitive_uvs'].numpy(); return r['points'].numpy(),r['primitive_ids'].numpy().astype(int),np.c_[1-u.sum(1),u],r['primitive_normals'].numpy()
ss=lambda x,a,b:(lambda t:t*t*(3-2*t))(((x-a)/(b-a)).clip(0,1))
def lap(F,n): e=np.unique(np.sort(np.r_[F[:,:2],F[:,1:],F[:,[2,0]]],1),axis=0); A=sp.coo_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(n,n)).tocsr(); return sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
# ---- how each spot of the body turned and grew between MakeHuman's stance and ours
class Fit:
    def __init__(s,sex):
        k,B=SEX[sex]; s.B=B; s.C=raw('pos.'+k).reshape(-1,3); s.N=vn(s.C,ALL); X=B[KEEP]*.1; dr=np.unique(DRAPE); kd=cKDTree(X[dr]); _,j=kd.query(X,24); j=dr[j]; p,q=X[j],s.C[j]; p=p-p.mean(1,keepdims=True); q=q-q.mean(1,keepdims=True)
        H=np.einsum('nki,nkj->nij',q,p); s.R=s.rot(H); s.S=(np.sqrt((q**2).sum((1,2))/(p**2).sum((1,2)))).clip(.8,1.2)
        s.skin=raw(f'skin.{sex}.pos.{k}').reshape(-1,3); s.skinF=tris(f'skin.{sex}.tris'); s.scene=scene(s.skin,s.skinF)
    @staticmethod
    def rot(H): u,_,v=np.linalg.svd(H); d=np.sign(np.linalg.det(u@v)); u=u.copy(); u[...,2]*=d[...,None]; return u@v
FIT={s:Fit(s) for s in SEX}
# ---- one garment file: corner positions on the cage, triangles, and what color its picture has there
def load(pack,name,fit):
    z=zipfile.ZipFile(f'{PACKS}{pack}_cc0.zip'); pre=f'clothes/{name}/'; ls=[n for n in z.namelist() if n.startswith(pre)]; rd=lambda e:z.read(next(n for n in ls if n.endswith(e))).decode('utf8','replace').splitlines()
    cl=rd('.mhclo'); assert any(l.strip().lower()=='# license cc0' for l in cl),name+' is not CC0'
    den={}; ref=[];w=[];d=[]; on=False
    for l in cl:
        s=l.split()
        if not s: continue
        if s[0][1:]=='_scale': den[s[0][0]]=(int(s[1]),int(s[2]),float(s[3]))
        elif s[0]=='verts': on=True
        elif on and s[0].isdigit():
            if len(s)==1: ref.append([int(s[0])]*3);w.append([1,0,0]);d.append([0,0,0])
            else: ref.append([int(x) for x in s[:3]]);w.append([float(x) for x in s[3:6]]);d.append([float(x) for x in s[6:9]])
        elif on: break
    ref,w,d=np.array(ref),np.array(w),np.array(d); k=np.array([abs(fit.B[den[a][0],i]-fit.B[den[a][1],i])/den[a][2] if a in den else 1. for i,a in enumerate('xyz')]); assert (MP[ref]>=0).all(),name; r=MP[ref]
    V,T,F,FT=[],[],[],[]
    for l in rd('.obj'):
        s=l.split()
        if not s: continue
        if s[0]=='vt': T.append([float(x) for x in s[1:3]])
        elif s[0]=='f':
            q=[x.split('/') for x in s[1:]]
            for i in range(2,len(q)): F.append([int(q[a][0])-1 for a in(0,i-1,i)]); FT.append([int(q[a][1])-1 for a in(0,i-1,i)])
    F,FT,T=np.array(F),np.array(FT),np.array(T); tex=next(l.split()[-1] for l in rd('.mhmat') if l.startswith('diffuseTexture')).split('/')[-1]; im=np.asarray(Image.open(io.BytesIO(z.read(pre+tex))).convert('RGB')).astype(float); uv=T[FT].mean(1)%1
    col=im[((1-uv[:,1])*im.shape[0]).astype(int).clip(0,im.shape[0]-1),(uv[:,0]*im.shape[1]).astype(int).clip(0,im.shape[1]-1)]
    at=T[FT]%1; cv=im[((1-at[...,1])*im.shape[0]).astype(int).clip(0,im.shape[0]-1),(at[...,0]*im.shape[1]).astype(int).clip(0,im.shape[1]-1)].mean(-1); tone=np.zeros(len(ref)); many=np.zeros(len(ref)); np.add.at(tone,F.ravel(),(cv.ravel()>130)*2.-1); np.add.at(many,F.ravel(),1); tone/=np.maximum(many,1)
    R=Fit.rot((fit.R[r]*w[...,None,None]).sum(1)); P=(fit.C[r]*w[...,None]).sum(1)+np.einsum('nij,nj->ni',R,d*k*.1)*(fit.S[r]*w).sum(1)[:,None]
    own=(fit.B[KEEP][r]*w[...,None]).sum(1)*.1+d*k*.1; P=settle(own,P,F)
    n,l=cc(sp.coo_matrix((np.ones(len(F)*2),(np.r_[F[:,0],F[:,1]],np.r_[F[:,1],F[:,2]])),shape=(len(P),)*2)); size=np.bincount(l[F[:,0]],minlength=n)
    return dict(P=P,own=own,F=F,col=col,ref=r,w=w,part=l[F[:,0]],size=size,tone=tone)
def settle(P0,P,F,hold=.02,turns=8):
    """The garment's own shape (P0), bent as smoothly as it goes to where the body takes it (P)."""
    e=np.unique(np.sort(np.r_[F[:,:2],F[:,1:],F[:,[2,0]]],1),axis=0); i,j=np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]]; n=len(P); W=sp.coo_matrix((np.ones(len(i)),(i,j)),shape=(n,n)).tocsr(); L=sp.diags(np.asarray(W.sum(1)).ravel())-W; lu=splu((L+hold*sp.eye(n)).tocsc()); d0=P0[i]-P0[j]; Q=P.copy()
    for _ in range(turns):
        d=Q[i]-Q[j]; H=np.zeros((n,3,3)); np.add.at(H,i,d[:,:,None]*d0[:,None]); H=H+(W@H.reshape(n,9)).reshape(n,3,3); size=np.zeros(n); np.add.at(size,i,(d0**2).sum(1)); size=size+W@size; R=Fit.rot(H+1e-12*np.eye(3)); k=((R*H).sum((1,2))/np.maximum(size,1e-12)).clip(.75,1.3)
        k=(W@k+k)/(1+np.asarray(W.sum(1)).ravel()); M=R*k[:,None,None]; b=np.zeros((n,3)); np.add.at(b,i,np.einsum('nij,nj->ni',(M[i]+M[j])/2,d0)); Q=lu.solve(b+hold*P)
    return Q
def clear(P,F,fit,gap,near=.05):
    """Moves cloth that comes too close to the skin out, and its surroundings with it."""
    L=lap(F,len(P)); P=P.copy(); body=fit.skin[(np.abs(fit.skin[:,0])<.5)&(fit.skin[:,1]>.1)]
    for i in range(24):
        mv=np.zeros_like(P); any_=False
        for sc,g,reach in [(fit.scene,gap,near)]+[]:
            p,_,_,n=closest(sc,P); d=((P-p)*n).sum(1); w=g(P) if callable(g) else np.full(len(P),g); m=(d<w-1e-4)&(np.linalg.norm(P-p,axis=1)<reach); mv=np.where((m&((w-d)>np.linalg.norm(mv,axis=1)))[:,None],n*(w-d)[:,None],mv); any_|=m.any()
        # flat triangles over round skin: push where a point of the skin comes through
        N=vn(P,F)
        for pts in [body]:
            p,t,_,n=closest(scene(P,F),pts); out=((pts-p)*n).sum(1); far=np.linalg.norm(pts-p,axis=1); m=(out>-.0012)&(far<.015)&(np.abs(out)>.9*far); q=np.zeros(len(P)); np.maximum.at(q,F[t[m]].ravel(),np.repeat(out[m]+.002,3).clip(0,.004)); more=q>np.linalg.norm(mv,axis=1); mv[more]=(N*q[:,None])[more]; any_|=m.any()
        if not any_: break
        fix=(mv!=0).any(1)
        for _ in range(3): mv=np.where(fix[:,None],mv,L@mv)
        P+=mv*.8
    return P
def lift(P,F,fit,gap,under=(),turns=40,reach=.014):
    """The same for cloth in several layers (collars, lapels, a tie): all of them move together, as one soft lump."""
    P=P.copy(); body=fit.skin[(np.abs(fit.skin[:,0])<.7)&(fit.skin[:,1]>.7)]
    for _ in range(turns):
        at=[];mv=[]
        for (sc,pts),g,near in [((fit.scene,body),gap,.04)]+[((scene(*u[:2]),u[0]),.002,.014) for u in under]:
            p,_,_,n=closest(sc,P); d=((P-p)*n).sum(1); far=np.linalg.norm(P-p,axis=1); m=(d<g-1e-4)&(far<near)&(np.abs(d)>.8*far); at.append(P[m]); mv.append(n[m]*(g-d[m])[:,None])
            p,_,_,n=closest(scene(P,F),pts); far=np.linalg.norm(pts-p,axis=1); nq=closest(sc,pts)[3]; out=((pts-p)*nq).sum(1); m=(out>-.0008)&(far<(.03 if pts is body else .012))&(np.abs(out)>.8*far); at.append(pts[m]); mv.append(nq[m]*(out[m]+.0015)[:,None])
        at,mv=np.concatenate(at),np.concatenate(mv)
        if not len(at): break
        m=(np.abs(at[:,0])>.06)|(at[:,1]>.97); at,mv=at[m],mv[m]   # it hangs over the gap between the legs
        l=np.linalg.norm(mv,axis=1); mv*=np.minimum(1,.006/np.maximum(l,1e-9))[:,None]; k=min(8,len(at)); d,j=cKDTree(at).query(P,k); d,j=d.reshape(len(P),k),j.reshape(len(P),k); g=np.exp(-(d/reach)**2); P+=.8*(mv[j]*(g*g)[...,None]).sum(1)/(g.sum(1)[:,None]+1e-9)
    return P
def level(P,own,F):
    """The front of a jacket below the waist hangs straight down instead of following the body in between the legs."""
    D=P-own; low=np.flatnonzero((np.abs(P[:,0])<.1)&(P[:,1]<1.02)); L=lap(F,len(P))[low]
    for _ in range(600): D[low]=L@D
    return own+D
def bind(P,fit,net): _,i,b,_=closest(scene(fit.C,net),P); return net[i],b
# ---- a piece of a garment, on its own
S=Store(); parts={}; DONE={}
def take(P,F,keep):
    f=F[keep]; u,i=np.unique(f,return_inverse=True); return u,i.reshape(-1,3)
def split(P,F,X,f):
    """Cuts triangles along f=0, keeping f>0. X: further columns per vertex."""
    v=f; out=[]; A=[np.c_[P,X]]; n=len(P); new={}
    def mid(a,b):
        k=(min(a,b),max(a,b))
        if k not in new: t=v[a]/(v[a]-v[b]); new[k]=n+len(A)-1; A.append((A[0][a]*(1-t)+A[0][b]*t)[None])
        return new[k]
    for t in F:
        if (v[t]>0).all(): out.append(t); continue
        if (v[t]<=0).all(): continue
        ring=[]
        for i in range(3):
            a,b=t[i],t[(i+1)%3]
            if v[a]>0: ring.append(a)
            if (v[a]>0)!=(v[b]>0): ring.append(mid(a,b))
        for i in range(2,len(ring)): out.append([ring[0],ring[i-1],ring[i]])
    Q=np.concatenate(A); F=np.array(out); u,i=np.unique(F,return_inverse=True); return Q[u][:,:3],i.reshape(-1,3),Q[u][:,3:]
BW=np.zeros((meta['count'],len(meta['bones']))); np.add.at(BW,(np.arange(len(BW))[:,None],raw('skinIndex').reshape(-1,4).astype(int)),raw('skinWeight').reshape(-1,4)/255)
def agree(name,P,F,ref,w,fit):
    """Anchors for the odd vertices that would move with another bone than the cloth around them: the nearest place that moves like it."""
    L=lap(F,len(P)); own=(BW[ref]*w[...,None]).sum(1); by=L@own; odd=np.flatnonzero(np.abs(own-by).sum(1)>.4)
    if len(odd):
        ref,w=ref.copy(),w.copy(); u=np.unique(DRAPE); _,j=cKDTree(fit.C[u]).query(P[odd],24); j=u[j]; k=(np.abs(BW[j]-by[odd][:,None]).sum(2)+np.linalg.norm(fit.C[j]-P[odd][:,None],axis=2)*4).argmin(1); ref[odd]=j[np.arange(len(j)),k][:,None]; w[odd]=[1]+[0]*(w.shape[1]-1); print(name,'vertices re-anchored',len(odd))
    return ref,w
def put(name,P,F,ref,w,fit,sex,tint,mat,shade=1.,fold=.004,others=()):
    ref,w=agree(name,P,F,ref,w,fit); e=np.r_[F[:,:2],F[:,1:],F[:,[2,0]]]; have={(a,b) for a,b in e.tolist()}; rim=[(a,b) for a,b in have if (b,a) not in have]; N=vn(P,F); n0=len(P)
    # distance to the hem, for stitching
    st=np.full(n0,.0635)
    if rim: a,b=P[[x for x,_ in rim]],P[[x for _,x in rim]]; q=np.concatenate([a*(1-t)+b*t for t in(0,.25,.5,.75)]); st=np.minimum(st,cKDTree(q).query(P)[0])
    # fold shading
    rng=np.random.default_rng(2); d=rng.normal(size=(72,3)); d/=np.linalg.norm(d,axis=1,keepdims=True); sc=scene(np.r_[P,fit.skin],np.r_[F,fit.skinF+n0]); ao=np.zeros(n0)
    for v in d: x=N+v*.98; x/=np.linalg.norm(x,axis=1,keepdims=True); t=sc.cast_rays(o3d.core.Tensor(np.c_[P+N*.0012,x].astype('f4')))['t_hit'].numpy(); ao+=np.where(np.isfinite(t),(t/.09).clip(0,1)**.6,1)/len(d)
    ao=.45+.55*ao; uv=np.c_[np.abs(np.arctan2(P[:,0],P[:,2]+.02))*.15,P[:,1]]; arm=(np.abs(P[:,0])>.21)&(P[:,1]>1.2); uv[arm]=np.c_[np.arctan2(P[arm,2],P[arm,1]-1.4)*.05,np.abs(P[arm,0])]
    # the edge folds in, so the cloth has a thickness
    X=[P]; idx=[F]; src=np.arange(n0)
    if fold and rim:
        rv=sorted({v for q in rim for v in q}); at={v:i for i,v in enumerate(rv)}; m=len(rv); X+=[P[rv],P[rv]-N[rv]*fold]; src=np.r_[src,rv,rv]; idx.append(np.array([t for a,b in rim for t in((n0+at[a],n0+m+at[a],n0+m+at[b]),(n0+at[a],n0+m+at[b],n0+at[b]))])[:,[0,1,2]])
    Q=np.concatenate(X); I=np.concatenate(idx); ao=ao[src]; ao[n0+(len(src)-n0)//2:]*=.7
    ref,w=ref[src],w[src].clip(0,1); w=w/w.sum(1,keepdims=True); wq=np.round(w*255).astype(int); wq[np.arange(len(wq)),wq.argmax(1)]+=255-wq.sum(1); w=wq/255; at=(fit.C[ref]*w[...,None]).sum(1); nn=(fit.N[ref]*w[...,None]).sum(1); nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-12; h=((Q-at)*nn).sum(1).clip(-.05,.05); off=Q-at-nn*h[:,None]
    osc=max(np.abs(off).max()/32000,1e-5); name+='.'+sex; g=f'g.{name}'
    S.put(g+'.ref',ref.astype('u2')); S.put(g+'.w',wq.astype('u1')); S.put(g+'.h',i16(h,1e-5),1e-5); S.put(g+'.off',i16(off,osc),float(osc)); S.put(g+'.ao',np.round(ao.clip(0,1)*255).astype('u1')); S.put(g+'.st',np.round(np.c_[st[src],np.full((len(src),2),.0635)]/.0005).clip(-127,127).astype('i1')); S.put(g+'.uv',i16(uv[src],1e-4),1e-4); S.put(g+'.idx',I.astype('u2').ravel())
    parts[g]=dict(verts=len(Q),tris=len(I),tint=tint,mat=mat,shade=shade); DONE[name]=dict(P=P,F=F); print(f'{name:16s}{len(Q):6d} verts {len(I):6d} tris  y {Q[:,1].min():.2f}..{Q[:,1].max():.2f}')
def hides(name,sex,lo=None,hi=None,coat=None):
    """Marks the skin a finished garment covers for sure; between the heights `lo` and `hi` all of the legs and hips; `coat`: hem, collar bone and cuff of a jacket."""
    fit=FIT[sex]; g=DONE[f'{name}.{sex}']; P,w=fit.skin,fit.skinF; N=vn(P,w); si,sw=raw(f'skin.{sex}.si').reshape(-1,4).astype(int),raw(f'skin.{sex}.sw').reshape(-1,4)/255; bw=np.zeros((len(P),len(meta['bones']))); np.add.at(bw,(np.repeat(np.arange(len(P)),4),si.ravel()),sw.ravel())
    of=lambda *a:bw[:,[meta['bones'].index(b) for b in a]].sum(1); deep=.03*of('hips','spine','chest','leftUpperLeg','rightUpperLeg')+.02*of('leftLowerLeg','rightLowerLeg')+.018*of('leftUpperArm','rightUpperArm')+.013*of('leftLowerArm','rightLowerArm')+.004*of('leftHand','rightHand','neck','head')
    sc=scene(g['P'],g['F']); hit=np.zeros(len(P)); unit=lambda v:v/(np.linalg.norm(v,axis=1,keepdims=True)+1e-9)
    for d in [N]+[unit(N+.55*np.cross(N,a)) for a in([1,0,0],[0,1,0],[0,0,1],[-1,0,0],[0,-1,0],[0,0,-1])]: hit+=sc.cast_rays(o3d.core.Tensor(np.c_[P-N*deep[:,None],d].astype('f4')))['t_hit'].numpy()<.075+deep
    vt=sp.coo_matrix((np.ones(w.size),(w.ravel(),np.repeat(np.arange(len(w)),3))),shape=(len(P),len(w))).tocsr(); cov=(hit>=6)[w].all(1)
    for _ in range(2): cov&=~(vt@(~cov)>0)[w].any(1)        # two rings in from every edge stay
    if lo is not None: y=P[w][:,:,1]; cov|=(of('hips','leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg')[w].min(1)>.6)&(y.min(1)>lo)&(y.max(1)<hi)
    if coat: Q=P[w]; far=np.abs(Q[:,:,0]).max(1); cov|=(of('hips','spine','chest','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm')[w].min(1)>.6)&np.where(far>.24,far<coat[2],(Q[:,:,1].min(1)>coat[0])&(Q[:,:,1].max(1)<coat[1]))
    S.put(f'hide.{sex}.g.{name}.{sex}',np.packbits(cov,bitorder='little')); parts[f'g.{name}.{sex}'].setdefault('hides',{})[sex]=int(cov.sum())
def four(ref,w):
    """The three or more anchors of each vertex as its four strongest."""
    o=np.argsort(-w,1)[:,:4]; r=np.take_along_axis(ref,o,1); w=np.take_along_axis(w,o,1)
    if r.shape[1]<4: r=np.c_[r,r[:,:1]]; w=np.c_[w,0*w[:,:1]]
    return r,w/w.sum(1,keepdims=True)
def biggest(g,n=1): return np.argsort(-g['size'])[n-1]
def skirt(P,fit,free):
    """Anchors for a skirt: the hidden skirt around both legs if it swings `free`, else both legs, shared across the middle."""
    if free: return four(*bind(P,fit,SKIRT))
    side=(P[:,0]*[[1],[-1]]).T; r=[];w=[]
    legs=DRAPE[(np.abs(fit.C[DRAPE][:,:,0]).max(1)<.2)&(fit.C[DRAPE][:,:,1].max(1)<1.12)]; mid=fit.C[legs][:,:,0].mean(1); y=P[:,1]
    for s in(1,-1):
        q=P*[s,1,1]; q[:,0]=np.maximum(q[:,0],.035); i,b=bind(q*[s,1,1],fit,legs[mid*s>0]); k=ss(P[:,0]*s,-.07,.07)[:,None]; o=np.argsort(-b,1)[:,:2]; r.append(np.take_along_axis(i,o,1)); w.append(np.take_along_axis(b,o,1)*k)
    return four(np.concatenate(r,1),np.maximum(np.concatenate(w,1),1e-6))
WAISTS=dict(m=1.09,f=1.08); TOPS=.98   # where skirts begin, and where the tops that go with them end when worn over something else
def even(P,F,turns=10):
    """Evens out the open edges."""
    P=P.copy(); e=np.r_[F[:,:2],F[:,1:],F[:,[2,0]]]; have={(a,b) for a,b in e.tolist()}; rim=np.array([(a,b) for a,b in have if (b,a) not in have]); n=len(P); A=sp.coo_matrix((np.ones(2*len(rim)),(rim.T.ravel(),rim[:,::-1].T.ravel())),shape=(n,n)).tocsr(); k=np.asarray(A.sum(1)).ravel(); on=k>0; A=sp.diags(1/np.maximum(k,1))@A
    Q=P.copy()
    for _ in range(turns): Q[on]+=.5*((A@Q)-Q)[on]
    D=Q-P; L=lap(F,n)
    for _ in range(12): D=np.where(on[:,None],D,L@D)
    return P+D
def dress(pack,name,top,bottom,hem=None,free=False,mat='cloth'):
  for sex,fit in FIT.items():
    WAIST=WAISTS[sex]; g=load(pack,name,fit); P=clear(even(g['P'],g['F']),g['F'],fit,lambda P:.0045+.0035*ss(P[:,1],1.36,1.42)+.005*ss(P[:,1],WAIST-.16,WAIST-.1)*ss(P[:,1],WAIST+.06,WAIST)); X=np.c_[g['ref'],g['w']]
    if top:
        Q,F,_=split(P,g['F'],X,P[:,1]-TOPS); r,b=bind(Q,fit,DRAPE); put(top,Q,F,*four(r,b),fit,sex,'outfitPrimary',mat)
    if bottom:
        Q,F,_=split(P,g['F'],X,WAIST-P[:,1]); Q=Q+vn(Q,F)*.002; put(bottom,Q,F,*skirt(Q,fit,free),fit,sex,'pants',mat)
layered=lambda zone:not zone.endswith('Pants')
WORN={x:{} for x in SEX}
def suit(pack,name,zones):
  """zones, bottom layer first: name -> (parts of the file by their triangle count, side of the light/dark border, color, cloth, shade, fold, gap to the skin, layers under it)."""
  for sex,fit in FIT.items():
    g=load(pack,name,fit); worn=WORN[sex]; moved={}
    for zone,(counts,side,tint,mat,shade,fold,gap,under) in zones.items():
        if counts not in moved:
            u,F=take(g['P'],g['F'],np.isin(g['size'][g['part']],counts)); P=g['P'][u]; under=[worn[x] for x in under]
            if zone.endswith('Jacket'): P=level(P,g['own'][u],F)
            if gap: Q=lift(P,F,fit,gap,under) if layered(zone) else clear(P,F,fit,gap)
            else: a,b=under[0][2],under[0][0]; Q=P+(b-a)[cKDTree(a).query(P)[1]]   # sewn onto another piece
            moved[counts]=(u,F,Q,P)
        u,F,P,P0=moved[counts]; worn[zone]=(P,F,P0)
    for zone,(counts,side,tint,mat,shade,fold,gap,under) in zones.items():
        u,F,P,P0=moved[counts]; ref,w=g['ref'][u],g['w'][u]
        # what lies out of sight under the jacket would only come through it in motion
        over=next((worn[z] for z,v in zones.items() if z.endswith('Jacket') and zone in v[7] and layered(zone)),None)
        if over:
            sc=scene(*over[:2]); far=.045 if zone.endswith('Tie') else .036
            def under(Q,n): n=n*[1,.3,1]; n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; n[(Q[:,2]>.02)&(np.abs(Q[:,0])<.12)]=[0,0,1]; return sc.cast_rays(o3d.core.Tensor(np.c_[Q+n*.03,-n].astype('f4')))['t_hit'].numpy()<far
            N=vn(P,F); F=F[~(under(P,N)[F].all(1)&under(P[F].mean(1),N[F].mean(1)))]; keep,F=np.unique(F,return_inverse=True); F=F.reshape(-1,3); P,ref,w=P[keep],ref[keep],w[keep]
        if side:
            t=g['tone'][u]; L=lap(F,len(P))
            for _ in range(4): t=.5*t+.5*(L@t)
            P,F,X=split(P,F,np.c_[P],t*side); n,l=cc(sp.coo_matrix((np.ones(F.size),(F.ravel(),F[:,[1,2,0]].ravel())),shape=(len(P),)*2)); l=l[F[:,0]]; big=np.bincount(l)[l]>60; u,F=take(P,F,big|(side>0)); P=P[u]; ref,w=bind(P,fit,DRAPE)
        put(zone,P,F,*four(ref,w),fit,sex,tint,mat,shade,fold)
dress('dress01','toigo_camisole_dress_with_full_skirt','camisole','fullSkirt',free=True,mat='linen')
dress('dress01','toigo_halter_dress_midi','halter','pencil')
dress('dress01','toigo_halter_dress_with_fluted_skirt',None,'gown')
MAIN,SHIRT,TIE='outfitPrimary','outfitSecondary','accent'
suit('suits01','toigo_male_suit_3',{
    'suitPants':((4016,),0,'pants','cloth',1.,.004,.005,()),
    'suitShirt':((1392,144),0,SHIRT,'linen',1.,.002,.003,()),
    'suitTie':((1232,),0,TIE,'cloth',1.,0,.003,('suitShirt',)),
    'suitJacket':((8242,),0,MAIN,'cloth',1.,.004,.003,('suitPants','suitShirt','suitTie')),
    'suitButton':((120,),0,MAIN,'rubber',.45,0,0,('suitJacket',))})
suit('suits01','toigo_suit_with_dinner_jacket',{
    'tuxShirt':((948,388,144,256,208,192),0,SHIRT,'linen',1.,.002,.003,()),
    'tuxBow':((1160,632),0,TIE,'cloth',1.,0,0,('tuxShirt',)),
    'tuxJacket':((5332,),1,MAIN,'cloth',1.,.004,.003,('suitPants','tuxShirt')),
    'tuxLapel':((5332,),-1,TIE,'cloth',1.,.004,.003,('suitPants','tuxShirt')),
    'tuxButton':((412,),0,TIE,'rubber',.8,0,0,('tuxJacket',))})
for x in FIT:
    top=WAISTS[x]-.02
    for n in('suitShirt','tuxShirt'): hides(n,x)
    for n in('camisole','halter'): hides(n,x,coat=(TOPS,1.23,0))
    for n in('suitJacket','tuxJacket'): P=DONE[f'{n}.{x}']['P']; hides(n,x,coat=(P[:,1].min()+.09,dict(m=1.45,f=1.41)[x],np.abs(P[:,0]).max()-.012))
    for n,lo in(('pencil',.47),('gown',.22),('suitPants',.13),('fullSkirt',.57)): hides(n,x,lo,min(top,DONE[f'{n}.{x}']['P'][:,1].max())-.03)
json.dump(dict(parts=parts,sections=S.sec),open(OUT+'wardrobe.json','w'),separators=(',',':')); open(OUT+'wardrobe.bin','wb').write(S.blob); print('wardrobe',len(S.blob)>>10,'KB')
