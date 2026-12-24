import os,sys; from hair import *; from PIL import Image
OUTD=os.path.abspath(os.environ['REALISTIC_OUT'])+'/'; os.makedirs(OUTD,exist_ok=True)
blob=bytearray(); sec={}
def put(n,a,scale=None):
    a=np.ascontiguousarray(a); ty={'int16':'i16','uint16':'u16','uint8':'u8','int8':'i8','uint32':'u32'}[a.dtype.name]
    while len(blob)%4: blob.append(0)
    sec[n]=dict(o=len(blob),n=int(a.size),t=ty,**({'s':scale} if scale else {})); blob.extend(a.tobytes())
i16=lambda a,s:np.round(np.asarray(a)/s).clip(-32767,32767).astype('i2')
g_=['body','helper-l-eye','helper-r-eye','helper-l-eyelashes-1','helper-l-eyelashes-2','helper-r-eyelashes-1','helper-r-eyelashes-2','helper-upper-teeth','helper-lower-teeth','helper-tongue','helper-tights','helper-skirt']
used=np.unique(F[np.isin(G,g_)]); used=used[used>=0]; mp=np.full(19158,-1); mp[used]=np.arange(len(used)); nU=len(used); print('base verts',nU)
PS=1/16000
meta=dict(count=nU,bones=BONES,bodies={},parts={},outfits={},hair={},sliders=[],expr={})
for k in ('slim','average','broad','female'):
    B=st['B_'+k]; put('pos.'+k,i16(B[used],PS),PS); j=joints(B); e=[B[np.unique(F[G==f'helper-{s}-eye'])] for s in 'lr']; top=B[:13380][B[:13380,1].argmax()]
    hv=B[:13380][(SW[:13380,4]>.9)]; ear=hv[(np.abs(hv[:,1]-(e[0].mean(0)[1]-.012))<.02)&(np.abs(hv[:,0])>.06)]; lob=hv[(np.abs(hv[:,0])>.068)&(hv[:,1]<e[0].mean(0)[1]-.02)&(hv[:,1]>e[0].mean(0)[1]-.06)]; lob=lob[lob[:,1].argsort()[:12]]
    meta['bodies']['body.'+k]=dict(joints={a:[round(float(x),4) for x in v] for a,v in j.items()},eye=[round(float(x),4) for x in (e[0].mean(0)+e[1].mean(0))/2],eyeX=round(float(e[0].mean(0)[0]),4),top=round(float(top[1]),4),headMin=[round(float(x),4) for x in np.percentile(hv[hv[:,1]>e[0].mean(0)[1]+.03],1,axis=0)],headMax=[round(float(x),4) for x in np.percentile(hv[hv[:,1]>e[0].mean(0)[1]+.03],99,axis=0)],lobe=[round(float(abs(lob[:,0]).mean()),4),round(float(lob[:,1].mean()),4),round(float(lob[:,2].mean()),4)])
o=np.argsort(-SW[used],1)[:,:4]; w4=np.take_along_axis(SW[used],o,1); w4/=w4.sum(1,keepdims=True); q=np.round(w4*255).astype(int); q[:,0]+=255-q.sum(1); put('skinIndex',o.astype('u1')); put('skinWeight',q.astype('u1'))
# meshes on the base, split by uv
def surf(n,gs,extra=None):
    m=np.isin(G,gs); f,ft=F[m],FT[m]; t=tri(f); tt=np.r_[ft[:,:3],ft[f[:,3]>=0][:,[0,2,3]]]; pr,inv=np.unique(np.c_[t.ravel(),tt.ravel()],axis=0,return_inverse=True); put(n+'.src',mp[pr[:,0]].astype('u2')); put(n+'.uv',np.round(T[pr[:,1]].clip(0,1)*65535).astype('u2')); put(n+'.idx',inv.reshape(-1).astype('u2')); meta['parts'][n]=dict(verts=len(pr),tris=len(t)); return t
t=surf('skin',['body']); assert (t==st['tr']).all(); bits=np.zeros(len(t),'u1')
for i,k in enumerate(KEEP): bits|=(KEEP[k].astype('u1')<<i); meta['outfits'][k]=dict(bit=i,parts=OUT[k])
put('skin.keep',bits)
# ambient light per skin vertex: folds, nostrils, behind the ears, and the inside of the mouth
def bake_ao(n=160,reach=.12):
    sc=o3d.t.geometry.RaycastingScene(); ey=np.r_[t,tri(F[np.isin(G,['helper-l-eye','helper-r-eye'])])]; sc.add_triangles(o3d.core.Tensor(X.astype('f4')),o3d.core.Tensor(ey.astype('u4')))
    N=vn(X[:13380],t); r=np.random.default_rng(0); d=r.normal(size=(n,3)); d/=np.linalg.norm(d,axis=1,keepdims=True); acc=np.zeros(13380)
    for k in range(n):
        D=N+d[k]*.98; D/=np.linalg.norm(D,axis=1,keepdims=True); h=sc.cast_rays(o3d.core.Tensor(np.c_[X[:13380]+N*.0006,D].astype('f4')))['t_hit'].numpy(); acc+=np.where(np.isfinite(h),np.clip(h/reach,0,1)**.7,1)
    return acc/n
AO=bake_ao()
_lv=np.unique(F[np.isin(G,[g for g in g_ if 'lash' in g and g.endswith('2')])]); _ls=o3d.t.geometry.RaycastingScene(); _ls.add_triangles(o3d.core.Tensor(X[:13380].astype('f4')),o3d.core.Tensor(t.astype('u4'))); _d=_ls.compute_distance(o3d.core.Tensor(X[_lv].astype('f4'))).numpy(); _root=_lv[_d<.0009]; AO*=1-.6*np.exp(-(cKDTree(X[_root]).query(X[:13380])[0]/.0014)**2)   # upper lash line
src=np.frombuffer(bytes(blob[sec['skin.src']['o']:sec['skin.src']['o']+2*sec['skin.src']['n']]),'u2'); put('skin.ao',np.round(AO[used[src]]*255).astype('u1')); print('ao',np.percentile(AO,[1,10,50,90]))
surf('lashes',[g for g in g_ if 'lash' in g]); lt=tri(F[np.isin(G,[g for g in g_ if 'lash' in g])]); lu=np.unique(lt); from scipy.sparse import coo_matrix as _co; from scipy.sparse.csgraph import connected_components as _cc
ld=o3d.t.geometry.RaycastingScene(); ld.add_triangles(o3d.core.Tensor(X[:13380].astype('f4')),o3d.core.Tensor(tr_.astype('u4'))); dd=np.zeros(19158); dd[lu]=ld.compute_distance(o3d.core.Tensor(X[lu].astype('f4'))).numpy(); LUV=np.zeros((19158,2))
for g in [g for g in g_ if 'lash' in g]:
    v=np.unique(F[G==g]); LUV[v,1]=(dd[v]/dd[v].max()).clip(0,1); LUV[v,0]=(X[v,0]-X[v,0].min())/np.ptp(X[v,0])*.5+(.5 if g.endswith('1') else 0); print(g,len(v),'reach mm',dd[v].max()*1000)
ls=np.frombuffer(bytes(blob[sec['lashes.src']['o']:sec['lashes.src']['o']+2*sec['lashes.src']['n']]),'u2'); put('lashes.uv',np.round(LUV[used[ls]]*65535).astype('u2'))
surf('teeth',['helper-upper-teeth','helper-lower-teeth']); surf('tongue',['helper-tongue'])
for s in 'lr': put(f'eye.{s}',mp[np.unique(F[G==f'helper-{s}-eye'])].astype('u2'))
put('drape.idx',mp[CT].astype('u2').ravel()); put('skirt.idx',mp[tri(F[G=='helper-skirt'])].astype('u2').ravel())
for n,q in GAR.items():
    R=q['R']; ref=np.zeros((len(R),4),int); wt=np.zeros((len(R),4))
    for i,r in enumerate(R):
        r=sorted(r,key=lambda a:-a[1])[:4]
        for j,(v,x) in enumerate(r): ref[i,j]=mp[v]; wt[i,j]=x
    wt/=wt.sum(1,keepdims=True); wq=np.round(wt*255).astype(int); wq[:,0]+=255-wq.sum(1)
    put(f'g.{n}.ref',ref.astype('u2')); put(f'g.{n}.w',wq.astype('u1')); put(f'g.{n}.h',i16(q['h'],1e-5),1e-5); put(f'g.{n}.off',i16(q['off'],2e-5),2e-5); put(f'g.{n}.ao',np.round(q['ao'].clip(0,1)*255).astype('u1')); put(f'g.{n}.st',np.round((q['stitch']/.0005).clip(-127,127)).astype('i1')); put(f'g.{n}.uv',i16(q['uv'],1e-4),1e-4); put(f'g.{n}.idx',q['t'].astype('u2').ravel() if len(R)<65536 else q['t'].astype('u4').ravel()); meta['parts']['g.'+n]=dict(verts=len(R),tris=len(q['t']),tint=q['chan'],mat=q['mat'],shade=q['shade'])
HS=1e-5*2
for n,h in HAIR.items():
    gs=[]; o=0
    for (c,seg,va,fl) in GRP[n]: gs.append([int(c),int(seg)]); 
    step=np.concatenate([np.full(c,(s+1)*2) for c,s in gs]); st0=np.r_[0,np.cumsum(step)[:-1]]
    tr3=st['tr'][h['tri'][st0]]; b=h['b'][st0]; root=(X[tr3]*b[...,None]).sum(1); off=h['V']-np.repeat(root,step,0)
    put(f'h.{n}.ref',mp[tr3].astype('u2')); bq=np.round(b*255).astype(int); bq[:,0]+=255-bq.sum(1); put(f'h.{n}.b',bq.astype('u1')); put(f'h.{n}.off',i16(off,HS),HS); put(f'h.{n}.n',np.round(h['N']*127).astype('i1')); put(f'h.{n}.col',np.concatenate([(va*2+fl) for _,_,va,fl in GRP[n]]).astype('u1')); put(f'h.{n}.tone',(h['C']*160).clip(0,255).astype('u1')); meta['hair'][n]=dict(groups=gs,verts=len(h['V']),tris=len(h['F']))
TO=np.unique(F[G=='helper-tongue']); LT=np.unique(F[G=='helper-lower-teeth'])
def morph(n,d):
    if n.startswith('x.mouth') and np.abs(d[LT]).max()>5*np.abs(d[TO]).max():   # the tongue rides on the jaw
        A=np.c_[X[LT],np.ones(len(LT))]; M=np.linalg.lstsq(A,d[LT],rcond=1e-3)[0]; d=d.copy(); d[TO]=np.c_[X[TO],np.ones(len(TO))]@M; print(n,'tongue follows')
    d=d[used]*.1; m=np.abs(d).max(1)>2e-5; i=np.flatnonzero(m); s=max(np.abs(d).max()/32767,1e-9); put(f'm.{n}.i',i.astype('u2')); put(f'm.{n}.d',i16(d[i],s),float(s)); return len(i)
lr=lambda a:[f'{a.split("/")[0]}/{s}-{a.split("/")[1]}' for s in 'lr']
SL=[('faceWidth','Face width','shape','head/head-scale-horiz-decr','head/head-scale-horiz-incr',.8),('faceLength','Face length','shape','head/head-scale-vert-decr','head/head-scale-vert-incr',.7),('fullness','Fullness','shape','head/head-fat-decr','head/head-fat-incr',.9),('forehead','Forehead','shape','forehead/forehead-scale-vert-decr','forehead/forehead-scale-vert-incr',.8),('age','Age','shape',None,None,1),
('jaw','Jaw width','jaw','chin/chin-bones-decr','chin/chin-bones-incr',1),('jawSharp','Jaw angle','jaw','head/head-round','head/head-square',.8),('chinWidth','Chin width','jaw','chin/chin-width-decr','chin/chin-width-incr',1),('chinLength','Chin length','jaw','chin/chin-height-decr','chin/chin-height-incr',1),('chinForward','Chin forward','jaw','chin/chin-prominent-decr','chin/chin-prominent-incr',1),
('cheekbones','Cheekbones','jaw',lr('cheek/cheek-bones-decr'),lr('cheek/cheek-bones-incr'),1),('cheeks','Cheeks','jaw',lr('cheek/cheek-volume-decr'),lr('cheek/cheek-volume-incr'),1),
('eyeSize','Eye size','eyes',lr('eyes/eye-scale-decr'),lr('eyes/eye-scale-incr'),.8),('eyeOpen','Eye openness','eyes',lr('eyes/eye-height2-decr'),lr('eyes/eye-height2-incr'),.8),('eyeSpacing','Eye spacing','eyes',lr('eyes/eye-trans-in'),lr('eyes/eye-trans-out'),.7),('eyeTilt','Eye tilt','eyes',lr('eyes/eye-corner2-down'),lr('eyes/eye-corner2-up'),1),('browHeight','Brow height','eyes','eyebrows/eyebrows-trans-down','eyebrows/eyebrows-trans-up',1),
('noseWidth','Nose width','nose','nose/nose-scale-horiz-decr','nose/nose-scale-horiz-incr',1),('noseLength','Nose length','nose','nose/nose-scale-vert-decr','nose/nose-scale-vert-incr',.8),('noseDepth','Nose projection','nose','nose/nose-scale-depth-decr','nose/nose-scale-depth-incr',.8),('noseTip','Nose tip','nose','nose/nose-point-down','nose/nose-point-up',1),('noseBridge','Nose bridge','nose','nose/nose-hump-decr','nose/nose-hump-incr',1),
('mouthWidth','Mouth width','mouth','mouth/mouth-scale-horiz-decr','mouth/mouth-scale-horiz-incr',.9),('lips','Lip fullness','mouth',['mouth/mouth-lowerlip-volume-decr','mouth/mouth-upperlip-volume-decr'],['mouth/mouth-lowerlip-volume-incr','mouth/mouth-upperlip-volume-incr'],1),('mouthHeight','Mouth height','mouth','mouth/mouth-trans-down','mouth/mouth-trans-up',.8),('ears','Ear size','shape',lr('ears/ear-scale-decr'),lr('ears/ear-scale-incr'),.8)]
S_=lambda a:sum(target(x) for x in ([a] if isinstance(a,str) else a))
hm=SW[:,3:5].sum(1); hm=ss(hm,.2,.9)[:,None]
SLD={}
for i,lab,grp,a,b,k in SL:
    if i=='age':
        d=np.mean([target(f'macrodetails/{r}-male-old')-target(f'macrodetails/{r}-male-young') for r in('caucasian','african','asian')],0)+target('macrodetails/universal-male-old-averagemuscle-averageweight')-target('macrodetails/universal-male-young-averagemuscle-averageweight'); h0=np.average(d[:13380],0,weights=(SW[:13380,3]>.5)); d=(d-h0)*hm*.9; SLD[i]=(None,d); morph(f'{i}+',d); meta['sliders'].append(dict(id=i,label=lab,group=grp,min=0)); continue
    n_,p_=S_(a)*k,S_(b)*k; SLD[i]=(n_,p_); morph(i+'-',n_); morph(i+'+',p_); meta['sliders'].append(dict(id=i,label=lab,group=grp,min=-1))
UN=sorted(os.listdir(D+'targets/expression/units/caucasian')); UN=[u[:-7] for u in UN if u.endswith('.target')]
for u in UN: morph('x.'+u,np.mean([target(f'expression/units/{r}/{u}') for r in('caucasian','african','asian')],0))
meta['units']=UN;
D_=np.asarray(Image.open('skin.png'),float); m=st['hit']&(np.load('masks.npz')['lips']<.1); lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
meta['skinMean']=[round(float(x),4) for x in lin(D_[m]/255).mean(0)]; meta['skinMeanSrgb']=[round(float(x),4) for x in (D_[m]/255).mean(0)]
meta['sections']=sec; open(OUTD+'human.bin','wb').write(blob); json.dump(meta,open(OUTD+'human.json','w'),separators=(',',':'))
Image.open('skin.png').save(OUTD+'skin.webp',quality=88); Image.open('detail.png').save(OUTD+'detail.webp',quality=86); Image.open('mask.png').save(OUTD+'mask.webp',quality=86); Image.open('brow.png').save(OUTD+'brow.webp',quality=86); Image.open('brow4.png').save(OUTD+'brow4.webp',quality=86); Image.open('hair.png').save(OUTD+'hair.webp',quality=88,exact=True)
os.system(f'ls -la {OUTD}; gzip -c {OUTD}human.bin | wc -c'); print(UN)
