# Writes public/stylized: body.bin/json, gear.bin/json
import sys,os,json; Q=os.environ['STYLIZED_WORK'].rstrip('/')+'/'; OUT=os.environ.get('STYLIZED_OUT',Q+'out')+'/'; OLD=os.environ.get('CAGE_OUT',Q+'cage')+'/'; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): from tailor import *
from store import Store,i16; from bodies import load,w17,B17,O; from scipy.spatial import cKDTree
import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
assert B17==BONES
qb=np.load(Q+'qb.npz'); names=[str(n) for n in qb['names']]; KS=['slim','average','broad','female']; C={k:dict(np.load(Q+f'cage_{k}.npz')) for k in KS}
S=Store(); put=S.put; _oj=json.load(open(OLD+'human.json'))['sections']; _ob=open(OLD+'human.bin','rb').read(); raw0=lambda n:np.frombuffer(_ob,'u2',_oj[n]['n'],_oj[n]['o']).copy(); PS=1/16000; meta=dict(count=nU,bones=BONES,bodies={},parts={},hair={},sliders=[],units=[]); f3=lambda v:[round(float(x),4) for x in v]
BT=tri(F[G=='body']); HT=tri(F[G=='helper-tights']); SK=tri(F[G=='helper-skirt']); hv=np.unique(np.r_[HT,SK]); tv=np.unique(HT)
def scene(P,F): s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(P.astype('f4')),o3d.core.Tensor(F.astype('u4'))); return s
def closest(sc,P): r=sc.compute_closest_points(o3d.core.Tensor(P.astype('f4'))); u=r['primitive_uvs'].numpy(); return r['points'].numpy(),r['primitive_ids'].numpy().astype(int),np.c_[1-u.sum(1),u],r['primitive_normals'].numpy()
sdf=lambda sc,P:sc.compute_signed_distance(o3d.core.Tensor(P.astype('f4'))).numpy()
# teeth and tongue sit behind the inner lips of the new heads
for k in KS:
    for g_,dz,sx in(('helper-upper-teeth',.003,.92),('helper-lower-teeth',.005,.9),('helper-tongue',.006,.88)):
        i_=np.unique(tri(F[G==g_])); z_=C[k]['Z']; f_=.75 if k=='female' else 1; z_[i_,2]-=dz*f_; z_[i_,0]*=sx; z_[i_,1]-=.0015*(g_=='helper-lower-teeth')
# ---------------------------------------------------------------- clothing base: smooth, and nowhere inside the body
def laplace(tris):
    e=np.unique(np.sort(np.r_[tris[:,:2],tris[:,1:],tris[:,[2,0]]],1),axis=0); A=sp.coo_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(19158,)*2).tocsr(); d=np.asarray(A.sum(1)).ravel(); return sp.diags(1/np.maximum(d,1))@A
LA=laplace(HT)
def base(k):
    Z=C[k]['Z'].copy(); b=scene(qb[k+'.P'],qb[k+'.F']); foot=ss(Z[tv,1],.16,.10)[:,None]
    for i in range(36):
        N=LA@Z; Z[tv]+=(N[tv]-Z[tv])*.6
        if i%3==2:
            p,_,_,n=closest(b,Z[tv]); d=sdf(b,Z[tv]); m=d<.002; Z[tv[m]]=p[m]+n[m]*.0025
    Pb=qb[k+'.P']; wb=qb[k+'.W']; body=wb[:,[i for i,n in enumerate(names) if n in('Head','neck_01') or 'hand' in n or any(x in n for x in('thumb','index','middle','ring','pinky'))]].sum(1)<.3; Pb=Pb[body]
    for i in range(14):
        p,t,bw_,n=closest(scene(Z,HT),Pb); gap=((Pb-p)*n).sum(1); m=(gap>-.0015)&(np.linalg.norm(Pb-p,axis=1)<.03); mv=np.zeros(19158); np.maximum.at(mv,HT[t[m]].ravel(),np.repeat(gap[m]+.002,3)); nn=vn(Z,HT); Z+=nn*mv[:,None]*.6
        if i<11: N=LA@Z; Z[tv]+=(N[tv]-Z[tv])*.12
    print(k,'body points outside the base',((gap>.0005)&(np.linalg.norm(Pb-p,axis=1)<.03)).mean().round(4))
    # feet: the clean foot of the original clothing base, turned and scaled onto this foot, so shoes keep a shoe's shape
    J_=qb[k+'.j']; Pq=qb[k+'.P']
    for sd,l,L in((1,'l','left'),(-1,'r','right')):
        a0,a1=J_[names.index('foot_'+l)],J_[names.index('ball_'+l)]; q0,q1=JA[L+'Foot'],JA[L+'FootTip']; fv=tv[(XD[tv,0]*sd>0)&(XD[tv,1]<.17)]; qv=Pq[(Pq[:,0]*sd>0)&(Pq[:,1]<.085)]
        def frame(o,t): f=np.array([t[0]-o[0],0,t[2]-o[2]]); f/=np.linalg.norm(f); return np.c_[np.cross([0,1,0],f),[0,1,0],f]
        FA,FB=frame(q0,q1),frame(a0,a1); u=XD[fv]@FA; low=XD[fv,1]<.085; v=qv@FB; ul,uh=u[low].min(0),u[low].max(0); vl,vh=v.min(0)-[.004,.001,.005],v.max(0)+[.004,.004,.007]; r_=(u-ul)/(uh-ul); r_[:,1]=u[:,1]/.085*.089/(vh-vl)[1]; t_=(r_*(vh-vl)+np.r_[vl[0],0,vl[2]])@FB.T
        g_=ss(XD[fv,1],.15,.085)[:,None] if ss(.0,.15,.085)>.5 else 1-ss(XD[fv,1],.085,.15)[:,None]; Z[fv]=Z[fv]*(1-g_)+t_*g_
    d=sdf(b,Z[tv]); print(k,'clothing base: inside',(d<0).mean().round(4),'median gap mm',(np.median(d)*1000).round(1),'max',(d.max()*1000).round(1)); return Z
ZB={k:base(k) for k in KS}
# ---------------------------------------------------------------- cage
for k in KS:
    Z=ZB[k]; put('pos.'+k,i16(Z[used],PS),PS); J=qb[k+'.j']; q=lambda n:J[names.index(n)]; jo=dict(hips=q('pelvis'),spine=q('spine_01'),chest=q('spine_02'),neck=q('neck_01'),head=q('Head'))
    for s,l in(('left','l'),('right','r')): jo.update({s+'UpperArm':q('upperarm_'+l),s+'LowerArm':q('lowerarm_'+l),s+'Hand':q('hand_'+l),s+'UpperLeg':q('thigh_'+l),s+'LowerLeg':q('calf_'+l),s+'Foot':q('foot_'+l),s+'HandTip':q('middle_01_'+l),s+'FootTip':q('ball_'+l)})
    jo['headTip']=jo['head']+[0,.2,0]; P=qb[k+'.P']; bl=qb[k+'.L.ball']; h=P[(P[:,1]>bl[1]+.03)]; lob=P[(np.abs(P[:,0])>.07)&(P[:,1]<bl[1]-.03)&(P[:,1]>bl[1]-.075)&(qb[k+'.W'][:,names.index('Head')]>.8)]; lob=lob[lob[:,1].argsort()[:6]]
    meta['bodies']['body.'+k]=dict(joints={a:f3(v) for a,v in jo.items()},eye=f3([0,bl[1],bl[2]]),eyeX=round(float(bl[0]),4),eyeR=round(float(bl[3]),4),top=round(float(P[:,1].max()),4),headMin=f3(np.percentile(h,1,axis=0)),headMax=f3(np.percentile(h,99,axis=0)),lobe=f3([np.abs(lob[:,0]).mean(),lob[:,1].mean(),lob[:,2].mean()]),sex='f' if k=='female' else 'm')
# joint weights: Quaternius' own, made for this T-pose; the skirt keeps the cage's
WQ=w17(np.tile(np.arange(len(names)),(len(qb['average.P']),1)),qb['average.W'],names); bv=np.unique(np.r_[BT.ravel(),tv]); fq=qb['average.F']; _,_i,_b,_=closest(scene(qb['average.P'],fq),C['average']['Z'][bv]); SW=SW.copy(); SW[bv]=(WQ[fq[_i]]*_b[...,None]).sum(1)
for _ in range(4): SW[tv]=SW[tv]*.5+(LA@SW)[tv]*.5
SW/=np.maximum(SW.sum(1,keepdims=True),1e-9)
o=np.argsort(-SW[used],1)[:,:4]; w4=np.take_along_axis(SW[used],o,1); w4/=w4.sum(1,keepdims=True); qz=np.round(w4*255).astype(int); qz[:,0]+=255-qz.sum(1); put('skinIndex',o.astype('u1')); put('skinWeight',qz.astype('u1'))
# where each base vertex is on the body the wear rules were written for
put('spot.y',i16(X[used,1],1/16000),1/16000); put('spot.z',i16(X[used,2],1/16000),1/16000)
put('cage.idx',mp[BT[(mp[BT]>=0).all(1)]].astype('u2').ravel()); put('drape.idx',mp[HT].astype('u2').ravel()); put('skirt.idx',mp[SK].astype('u2').ravel())
def surf(n,gs):
    m=np.isin(G,gs); f,ft=F[m],FT[m]; t=tri(f); tt=np.r_[ft[:,:3],ft[f[:,3]>=0][:,[0,2,3]]]; pr,inv=np.unique(np.c_[t.ravel(),tt.ravel()],axis=0,return_inverse=True); put(n+'.src',mp[pr[:,0]].astype('u2')); put(n+'.uv',np.round(T[pr[:,1]].clip(0,1)*65535).astype('u2')); put(n+'.idx',inv.reshape(-1).astype('u2')); meta['parts'][n]=dict(verts=len(pr),tris=len(t))
for e_ in('l','r'): put('eye.'+e_,raw0('eye.'+e_))
surf('teeth',['helper-upper-teeth','helper-lower-teeth']); surf('tongue',['helper-tongue'])
# ---------------------------------------------------------------- the visible body, riding on the cage
def bind(P,N,cage,tris,lim=.3):
    """closest cage triangle that faces the same way -> refs, weights"""
    sc=scene(cage,tris); p,i,b,n=closest(sc,P); bad=(n*N).sum(1)<lim
    if bad.any():
        c=cage[tris].mean(1); fn=np.cross(cage[tris][:,1]-cage[tris][:,0],cage[tris][:,2]-cage[tris][:,0]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-12; kd=cKDTree(c); d,j=kd.query(P[bad],60); ok=(fn[j]*N[bad][:,None]).sum(-1)>lim; a=np.where(ok.any(1),ok.argmax(1),0); j=j[np.arange(len(j)),a]; ib=np.flatnonzero(bad); i[ib]=j
        t=cage[tris[j]]; v0,v1=t[:,1]-t[:,0],t[:,2]-t[:,0]; v2=P[ib]-t[:,0]; d00,d01,d11,d20,d21=[(x*y).sum(1) for x,y in((v0,v0),(v0,v1),(v1,v1),(v2,v0),(v2,v1))]; de=d00*d11-d01**2+1e-18; v=(d11*d20-d01*d21)/de; w=(d00*d21-d01*d20)/de; q=np.c_[1-v-w,v,w].clip(0,1); b[ib]=q/q.sum(1,keepdims=True)
    return tris[i],b
def u8w(b): q=np.round(b*255).astype(int); q[np.arange(len(q)),q.argmax(1)]+=255-q.sum(1); return q.astype('u1')
def weights17(ref,b): w=(SW[ref]*b[...,None]).sum(1); o=np.argsort(-w,1)[:,:4]; w=np.take_along_axis(w,o,1); w/=w.sum(1,keepdims=True); return o.astype('u1'),u8w(w)
SKIN={}
for s,ks in(('m',['average','slim','broad']),('f',['female'])):
    k0=ks[0]; P,Fq,uv=qb[k0+'.P'],qb[k0+'.F'],qb[k0+'.uv']; u,first,inv=np.unique(np.round(P,5),axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); w=inv[Fq]; Pw=P[first]; Nw=vn(Pw,w); 
    # eyelids and lips: never bind across the gap; the mouth pocket follows its own lip
    ref,b=bind(Pw,Nw,C[k0]['Z'],BT); e=qb[k0+'.eP']; sc=scene(np.r_[Pw,e],np.r_[w,qb[k0+'.eF']+len(Pw)]); r=np.random.default_rng(0); d=r.normal(size=(128,3)); d/=np.linalg.norm(d,axis=1,keepdims=True); sky=np.zeros(len(Pw)); ao=np.zeros(len(Pw))
    for x in d:
        D=Nw+x*.98; D/=np.linalg.norm(D,axis=1,keepdims=True); h=sc.cast_rays(o3d.core.Tensor(np.c_[Pw+Nw*.0006,D].astype('f4')))['t_hit'].numpy(); ao+=np.where(np.isfinite(h),np.clip(h/.10,0,1)**.7,1)/128; sky+=~np.isfinite(h)/128
    ed=np.unique(np.sort(np.r_[w[:,:2],w[:,1:],w[:,[2,0]]],1),axis=0); A=sp.coo_matrix((np.linalg.norm(Pw[ed[:,0]]-Pw[ed[:,1]],axis=1)+1e-7,(ed[:,0],ed[:,1])),shape=(len(Pw),)*2).tocsr(); A=A+A.T; out_=sky>.25; far=~((Pw[:,1]>qb[k0+'.j'][names.index('Head'),1]-.02)&(Pw[:,2]>.02)); out_|=far&(sky>.02); _,lab=cc(A[out_][:,out_]); io=np.flatnonzero(out_)[lab==np.bincount(lab).argmax()]; out_[:]=False; out_[io]=True
    from scipy.sparse.csgraph import dijkstra
    _,_,near_=dijkstra(A,directed=False,indices=io,min_only=True,return_predecessors=True); # a lip point belongs to the lip its neighbours are on
    om=json.load(open(OLD+'human.json'))['sections']; ob=open(OLD+'human.bin','rb').read(); rd=lambda n,t:np.frombuffer(ob,t,om[n]['n'],om[n]['o']); mo=np.zeros(19158); mo[used[rd('m.x.mouth-open.i','u2')]]=-rd('m.x.mouth-open.d','i2').reshape(-1,3)[:,1]*om['m.x.mouth-open.d']['s']; mv_=(mo[ref]*b).sum(1); ey=qb[k0+'.L.ball']; rel=Pw-[0,ey[1],ey[2]]; Ag=A[out_][:,out_]; go=np.flatnonzero(out_); mid_=np.abs(rel[go,0])<.004; fr=rel[go,2]>.005
    src=lambda lo,hi:np.flatnonzero(mid_&fr&(rel[go,1]>lo)&(rel[go,1]<hi)); gn=np.full(len(Pw),9.); gc=gn.copy(); gn[go]=dijkstra(Ag,directed=False,indices=src(-.066,-.060),min_only=True); gc[go]=dijkstra(Ag,directed=False,indices=src(-.098,-.092),min_only=True)
    lipz=out_&(np.abs(rel[:,0])<.026)&(rel[:,2]>-.005)&(rel[:,1]<-.066)&(rel[:,1]>-.09); lowl=gc<gn; wrong=[]; r0,b0=ref.copy(),b.copy()
    for v_ in np.flatnonzero(lipz):
        c_=np.flatnonzero(out_&(lowl==lowl[v_])&(np.abs(rel[:,0]-rel[v_,0])<.0035)&(np.linalg.norm(Pw-Pw[v_],axis=1)<.012)); w_=c_[mv_[c_].argmax() if lowl[v_] else mv_[c_].argmin()]
        if (lowl[v_] and mv_[v_]<mv_[w_]*.7) or (not lowl[v_] and mv_[v_]>mv_[w_]+.005): ref[v_]=r0[w_]; b[v_]=b0[w_]; wrong.append(v_)
    print('lip points moved to their own lip',len(wrong)); hidv=np.flatnonzero(~out_); ref[hidv]=ref[near_[hidv]]; b[hidv]=b[near_[hidv]]; print('hidden pocket points',len(hidv))
    SKIN[s]=dict(out=out_,near=near_,tris=w,P={k:qb[k+'.P'][first] for k in ks},ref=ref,b=b)
    lipc=np.array([0,0,0.]); q_=C[k0]['Z'][np.unique(tri(F[G=='helper-upper-teeth']))]; tc=q_.mean(0); front=q_[:,2].max(); hid=~SKIN[s]['out']&(np.abs(Pw[:,0])<.035)&(np.abs(Pw[:,1]-tc[1])<.03)&(Pw[:,2]>tc[2]-.03); hop=np.full(len(Pw),99); hop[SKIN[s]['out']]=0; H_=(A>0).astype(float)
    for h_ in range(1,9): nb=(H_@(hop==h_-1).astype(float))>0; hop[nb&(hop==99)]=h_
    print('mouth pocket',hid.sum(),'hops',np.bincount(hop[hid])); SKIN[s]['pocket']=hid; SKIN[s]['hop']=hop
    for k in ks:
        Pk=SKIN[s]['P'][k]; tk=C[k]['Z'][np.unique(tri(F[G=='helper-upper-teeth']))]; a_=np.clip(hop[hid]-1.,0,1)[:,None]; cy=Pk[hid,1].mean(); far_=np.c_[Pk[hid,0]*.9,cy+(Pk[hid,1]-cy)*1.6,np.full(hid.sum(),tk[:,2].min()-.004)]; Pk[hid]=Pk[hid]*(1-a_)+far_*a_
    for k in ks: put(f'skin.{s}.pos.{k}',i16(SKIN[s]['P'][k],PS),PS)
    deepf=(hid&(hop>=2))[w].any(1); print('mouth faces cut',deepf.sum()); w=w[~deepf]; Fq=Fq[~deepf]; SKIN[s]['tris']=w; lz=Pw[hid&(hop==1)]
    for k in ks: pk=SKIN[s]['P'][k][hid&(hop==1)]; meta['bodies']['body.'+k]['mouth']=f3([0,pk[:,1].mean(),pk[:,2].max()])
    put(f'skin.{s}.ref',mp[ref].astype('u2')); put(f'skin.{s}.b',u8w(b)); si,sw=weights17(ref,b); put(f'skin.{s}.si',si); put(f'skin.{s}.sw',sw)
    put(f'skin.{s}.tris',w.astype('u2').ravel()); put(f'skin.{s}.src',inv.astype('u2')); put(f'skin.{s}.uv',np.round(uv.clip(0,1)*65535).astype('u2')); put(f'skin.{s}.idx',Fq.astype('u2').ravel())
    SKIN[s]['ao']=ao; put(f'skin.{s}.ao',np.round(ao[inv]*255).astype('u1')); meta['parts']['skin.'+s]=dict(verts=len(P),tris=len(Fq),points=len(Pw)); print('skin',s,len(P),len(Pw),'ao pct',np.percentile(ao,[1,10,50]).round(2))
# ---------------------------------------------------------------- sliders and expressions, turned into the new head's proportions
def jac(A,B,tris):
    """per vertex: the linear map that takes A's surroundings to B's"""
    e=np.r_[tris[:,:2],tris[:,1:],tris[:,[2,0]]]; e=np.r_[e,e[:,::-1]]; n=len(A); M=np.zeros((n,3,3)); K=np.zeros((n,3,3)); nA,nB=vn(A,tris),vn(B,tris); dA,dB=A[e[:,1]]-A[e[:,0]],B[e[:,1]]-B[e[:,0]]; np.add.at(M,e[:,0],dB[:,:,None]*dA[:,None]); np.add.at(K,e[:,0],dA[:,:,None]*dA[:,None])
    deg=np.bincount(e[:,0],minlength=n); s=np.sqrt(np.trace(K,axis1=1,axis2=2)/np.maximum(deg,1)/2)[:,None]; r=np.sqrt(np.trace(M@np.linalg.pinv(K+np.eye(3)*1e-12),axis1=1,axis2=2).clip(.1)/3)[:,None]*0+1
    M+=(nB*s*r)[:,:,None]*(nA*s)[:,None]*deg[:,None,None]/2; K+=(nA*s)[:,:,None]*(nA*s)[:,None]*deg[:,None,None]/2; return M@np.linalg.inv(K+np.eye(3)*1e-10),deg>0
Zm,Zo=C['average']['Z'],C['average']['X']; Jc,has=jac(Zo[:13380],Zm[:13380],BT); hd=(Zo[:13380,1]>JA['neck'][1])
L_=sp.coo_matrix((np.ones(2*len(BT)*3),(np.r_[BT[:,[0,1,2]].ravel(),BT[:,[1,2,0]].ravel()],np.r_[BT[:,[1,2,0]].ravel(),BT[:,[0,1,2]].ravel()])),shape=(13380,)*2).tocsr(); L_=sp.diags(1/np.maximum(np.asarray(L_.sum(1)).ravel(),1))@L_
Jf=Jc.reshape(-1,9)
for _ in range(12): Jf=Jf*.4+(L_@Jf)*.6
Jf=Jf.reshape(-1,3,3); print('local stretch on the head (sing. values) p5..p95',np.percentile(np.linalg.svd(Jf[hd&has],compute_uv=False),[5,50,95]).round(2))
JV=np.tile(np.eye(3),(19158,1,1)); JV[:13380]=Jf; near=cKDTree(Zo[:13380]).query(Zo[13380:])[1]; JV[13380:]=Jf[near]
old=json.load(open(OLD+'human.json')); og=json.load(open(OLD+'gear.json')); OB,GB=open(OLD+'human.bin','rb').read(),open(OLD+'gear.bin','rb').read(); DT=dict(i16='i2',u16='u2',u8='u1',i8='i1',u32='u4')
def raw(n,f=False):
    s,b=(old['sections'][n],OB) if n in old['sections'] else (og['sections'][n],GB); a=np.frombuffer(b,DT[s['t']],s['n'],s['o']); return a*s.get('s',1) if f else a
hf=np.flatnonzero((Zm[used,1]>JA['neck'][1]-.05)&(used<13380)); put('head.idx',hf.astype('u2')); put('head.frame',i16(JV[used[hf]].reshape(-1),1/8000),1/8000)
meta['sliders']=old['sliders']; meta['units']=old['units']
for n in old['sections']:
    if n.startswith('m.') and n.endswith('.i') and '-closure' not in n:
        m=n[:-2]; i=raw(n); d=raw(m+'.d',True).reshape(-1,3); d=np.einsum('nij,nj->ni',JV[used[i]],d); s=max(np.abs(d).max()/32767,1e-9); put(m+'.i',i.copy()); put(m+'.d',i16(d,s),float(s))
# ---------------------------------------------------------------- shut lids: sweep the upper lid down over the eyeball
def lidmove(P,k,side,near=None):
    c=qb[k+'.L.ball'][:3]; R=qb[k+'.L.ball'][3]; up,lo=qb[k+'.L.up'],qb[k+'.L.lo']; p=P*[side,1,1]; q=p-c; x=p[:,0]; yu=np.interp(x,up[:,0],up[:,1])-c[1]; yl=np.interp(x,lo[:,0],lo[:,1])-c[1]+.0004; r=np.sqrt(np.maximum(R*R-(np.clip(x,up[0,0],up[-1,0])-c[0])**2,1e-8)); an=lambda y:np.arcsin(np.clip(y/r,-1,1)); sweep=an(yu)-an(yl); ph=np.arctan2(q[:,1],q[:,2]); rho=np.hypot(q[:,1],q[:,2]); base=an(yu)
    over=(q[:,1]-yu)/.0125; w=np.where(over<0,1,1-ss(over,0.02,1)); w*=ss(q[:,2],-.002,.004); mid=(yu+yl)/2; w=np.where(q[:,1]<mid-.0002,0,w); edge=ss(x,up[0,0]-.004,up[0,0]+.001)*(1-ss(x,up[-1,0]-.001,up[-1,0]+.005)); w*=edge*(rho<R+.02)
    a=ph-sweep*w; tgt=np.maximum(rho,(r+.0012)*(w>.5)+0*rho); rh=rho+(tgt-rho)*ss(w,.3,1); d=np.c_[0*x,rh*np.sin(a)-q[:,1],rh*np.cos(a)-q[:,2]]*(w>0)[:,None]
    lw=np.where(q[:,1]<=mid,1-ss((yl-q[:,1])/.006,0,1),0)*edge*ss(q[:,2],0,.004); d[:,1]+=lw*.0006
    return d*[side,1,1]
def lashes(P,F,k):
    u,inv=np.unique(np.round(P,5),axis=0,return_inverse=True); inv=inv.ravel(); f=inv[F]; _,lab=cc(sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(len(u),)*2)); lab=lab[inv]; up=qb[k+'.L.up'][:,1].max(); return np.isin(lab,[i for i in np.unique(lab) if P[lab==i,1].mean()<up+.006])
def putlid(name,P,k,keep=None):
    for side,l in((1,'left'),(-1,'right')):
        d=lidmove(P,k,side); d=d if keep is None else d*keep[:,None]; i=np.flatnonzero(np.abs(d).max(1)>2e-5); sc_=max(np.abs(d).max()/32767,1e-9); put(f'{name}.x.eye-{l}-closure.i',i.astype('u2')); put(f'{name}.x.eye-{l}-closure.d',i16(d[i],sc_),float(sc_))
for s_,k_ in(('m','average'),('f','female')): putlid('skin.'+s_,SKIN[s_]['P'][k_],k_)
# ---------------------------------------------------------------- garments cut on the cage: turn folds with the arms
def rotfield():
    A,B=XD.copy(),ZB['average']; o=np.tile(np.eye(3),(19158,1,1))
    for t in(HT,SK,BT):
        Jx,h=jac(A[:],B,t); U,_,V=np.linalg.svd(Jx); R=U@V; R[np.linalg.det(R)<0]=np.eye(3); m=h; v=np.unique(t); o[v]=R[v]
    o9=o.reshape(-1,9); LB=laplace(np.r_[HT,SK,BT])
    for _ in range(10): o9=o9*.5+(LB@o9)*.5
    U,_,V=np.linalg.svd(o9.reshape(-1,3,3)); return U@V
RO=rotfield(); print('arm turn deg',np.degrees(np.arccos((np.trace(RO[CV][AT[CV]>.5],axis1=1,axis2=2).clip(-1,3)-1)/2)).mean().round(1))
gs=Store(); gmeta={}; NK={}
for k in KS: Z=ZB[k]; n=np.zeros_like(Z); t=np.r_[BT,HT,SK]; c=np.cross(Z[t[:,1]]-Z[t[:,0]],Z[t[:,2]]-Z[t[:,0]]); [np.add.at(n,t[:,a],c) for a in range(3)]; NK[k]=n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def place(g,k): Z,n=ZB[k],NK[k]; p=(Z[g['r']]*g['w'][...,None]).sum(1); m=(n[g['r']]*g['w'][...,None]).sum(1); m/=np.linalg.norm(m,axis=1,keepdims=True)+1e-12; return p+m*g['h'][:,None]+g['off']
GARM={}
SCN={k:scene(qb[k+'.P'],qb[k+'.F']) for k in KS}
CLEAR=dict(robeSkirt=.006,belt=.013,teeS=.003,tee=.004,teeRib=.0055,under=.003,pants=.003,cargo=.0035,jacket=.0075,jacketTrim=.009,jacketCuff=.009,jacketHem=.009,robeTop=.005,robeTrim=.0065,field=.0055,fieldCollar=.007,fieldTrim=.007,vest=.009,packHarness=.012,packStrap=.012,webBelt=.008)
for src in(old,og):
    for gn,inf in src['parts'].items():
        if not gn.startswith('g.'): continue
        r=raw(gn+'.ref').reshape(-1,4); w=raw(gn+'.w').reshape(-1,4)/255; off=raw(gn+'.off',True).reshape(-1,3); R=(RO[used[r]]*w[...,None,None]).sum(1); off=np.einsum('nij,nj->ni',R,off)
        ao_=raw(gn+'.ao').astype(float)
        if inf['mat'] in('cloth','canvas','linen','rib'):
            pos=place(dict(r=used[r],w=w,h=raw(gn+'.h',True),off=off),'average'); _,wi=np.unique(np.round(pos,5),axis=0,return_inverse=True); wi=wi.ravel(); nw=wi.max()+1; ct=np.bincount(wi,minlength=nw); avg=lambda v:np.stack([np.bincount(wi,v[:,c],nw)/ct for c in range(v.shape[1])],1); tt_=wi[raw(gn+'.idx').reshape(-1,3).astype(int)]; ee=np.unique(np.sort(np.r_[tt_[:,:2],tt_[:,1:],tt_[:,[2,0]]],1),axis=0); ee=ee[ee[:,0]!=ee[:,1]]; Aw=sp.coo_matrix((np.ones(2*len(ee)),(np.r_[ee[:,0],ee[:,1]],np.r_[ee[:,1],ee[:,0]])),shape=(nw,nw)).tocsr(); dg=np.maximum(np.asarray(Aw.sum(1)).ravel(),1); Lw=sp.diags(1/dg)@Aw; o0=avg(off); o1=o0.copy(); a1=avg(ao_[:,None])
            for _ in range(14): o1=o1*.5+(Lw@o1)*.5
            for _ in range(8): a1=a1*.5+(Lw@a1)*.5
            off=off+(o1-o0)[wi]; ao_=a1[wi,0]
        hh=raw(gn+'.h',True).astype(float)
        if gn[2:] in CLEAR:   # stand clear of the skin on every build
            pos_=[place(dict(r=used[r],w=w,h=hh,off=off),k) for k in KS]; need=np.max([np.where((d_:=sdf(SCN[k],p_))>-.03,CLEAR[gn[2:]]-d_,0) for k,p_ in zip(KS,pos_)],0).clip(0,.02); _,wj=np.unique(np.round(pos_[1],5),axis=0,return_inverse=True); wj=wj.ravel(); nj=wj.max()+1; tj=wj[raw(gn+'.idx').reshape(-1,3).astype(int)]; nq=np.zeros(nj); np.maximum.at(nq,wj,need); ej=np.r_[tj[:,:2],tj[:,1:],tj[:,[2,0]]]; Aj=sp.coo_matrix((np.ones(2*len(ej)),(np.r_[ej[:,0],ej[:,1]],np.r_[ej[:,1],ej[:,0]])),shape=(nj,nj)).tocsr(); dj=np.maximum(np.asarray(Aj.sum(1)).ravel(),1); full=nq.copy()
            for _ in range(6): nq=np.maximum(full,nq*.4+(Aj@nq)/dj*.6)
            hh=hh+nq[wj]
        h_i=gs.put(gn+'.h',i16(hh,2e-5),2e-5)
        gs.put(gn+'.ao',np.round(ao_).clip(0,255).astype('u1'))
        for a in('ref','w','st','uv','idx'): gs.put(f'{gn}.{a}',raw(f'{gn}.{a}').copy(),(old['sections'].get(f'{gn}.{a}') or og['sections'].get(f'{gn}.{a}')).get('s'))
        gs.put(gn+'.off',i16(off,2e-5),2e-5); gmeta[gn]=inf; GARM[gn[2:]]=dict(r=used[r],w=w,h=hh,off=off,t=raw(gn+'.idx').reshape(-1,3).astype(int))
# ---------------------------------------------------------------- Quaternius outfits: fixed to the clothing base as they are
OUTF=dict(peasantTop=(['Peasant_Body','Peasant_Arms'],'outfitPrimary','outfitSecondary'),peasantPants=(['Peasant_Legs'],'pants','outfitSecondary'),peasantShoes=(['Peasant_Feet'],'shoes','shoes'),rangerTop=(['Ranger_Body','Ranger_Arms'],'outfitPrimary','outfitSecondary'),rangerPants=(['Ranger_Legs'],'pants','outfitSecondary'),rangerBoots=(['Ranger_Feet','Ranger_Feet_Boots'],'shoes','shoes'),rangerBracer=(['Ranger_Arms#Bracer'],'straps','armor'),rangerPauldron=(['Ranger_Acc_Pauldrons','Ranger_Acc_Pauldron'],'armor','straps'),rangerHood=(['Ranger_Head_Hood'],'accent','accent'))
def pieces(sex,fs):
    o=[]
    for f in fs:
        f,_,only=f.partition('#')
        for full in((O+f'{sex}_{f}.gltf'),):
            if not os.path.exists(full): continue
            for m in load(full)[0]:
                if 'Regular' in m['mat']: continue
                br='Bracer' in m['name']
                if br!=bool(only): continue
                o.append(m)
        if only and not o:   # the male bracers are only in the whole outfit
            o+=[m for m in load(O.replace('Modular Parts','Outfits')+f'{sex}_Ranger.gltf')[0] if 'Bracer' in m['name']]
    return o
for n,(fs,ta,tb) in OUTF.items():
    for sex,s,k in(('Male','m','average'),('Female','f','female')):
        ms=pieces(sex,fs); P=np.concatenate([m['P'] for m in ms]); N=np.concatenate([m['N'] for m in ms]); uv=np.concatenate([m['uv'] for m in ms]); o=np.cumsum([0]+[len(m['P']) for m in ms]); t=np.concatenate([m['F']+a for m,a in zip(ms,o)]); fl=qb[k+'.dh'][1]; P=P+[0,fl,0]
        Zc=ZB[k]; tb_=HT if 'Hood' not in n else BT; p,i,b,_=closest(scene(Zc,tb_),P); r=tb_[i]
        W=np.concatenate([w17(m['J'],m['W'],names) for m in ms]); oo=np.argsort(-W,1)[:,:4]; ww=np.take_along_axis(W,oo,1); ww/=ww.sum(1,keepdims=True)
        g=f'q.{n}.{s}'; gs.put(g+'.pos',i16(P,PS),PS); gs.put(g+'.nrm',np.round(N*127).astype('i1')); gs.put(g+'.uv',np.round(uv%1.0000001*65535).clip(0,65535).astype('u2')); gs.put(g+'.ref',mp[r].astype('u2')); gs.put(g+'.b',u8w(b)); gs.put(g+'.si',oo.astype('u1')); gs.put(g+'.sw',u8w(ww)); gs.put(g+'.idx',t.astype('u2').ravel())
        gmeta[g]=dict(verts=len(P),tris=len(t),tint=ta,tint2=tb,mat='painted',map='peasant' if 'peasant' in n else 'ranger',shade=1); GARM[f'{n}.{s}']=dict(P=P,t=t); print(g,len(t),'tris; uv',uv.min().round(2),uv.max().round(2))
# ---------------------------------------------------------------- skin each garment hides
for s,k in(('m','average'),('f','female')):
    w=SKIN[s]['tris']; P=SKIN[s]['P'][k]; N=vn(P,w); cen=P[w].mean(1); fn=N[w].mean(1); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-12; adj=laplace(HT) if 0 else None
    vt=sp.coo_matrix((np.ones(w.size),(w.ravel(),np.repeat(np.arange(len(w)),3))),shape=(len(P),len(w))).tocsr()
    bw=(SW[SKIN[s]['ref']]*SKIN[s]['b'][...,None]).sum(1); I_=lambda *a:bw[:,[BONES.index(z_) for z_ in a]].sum(1)[:,None]; deep=.03*I_('hips','spine','chest','leftUpperLeg','rightUpperLeg')+.02*I_('leftLowerLeg','rightLowerLeg')+.018*I_('leftUpperArm','rightUpperArm')+.013*I_('leftLowerArm','rightLowerArm')+.012*I_('leftFoot','rightFoot')+.004*I_('leftHand','rightHand','neck','head')
    for n,g in GARM.items():
        if n.endswith(('.m','.f')):
            if not n.endswith('.'+s): continue
            gp,nm=g['P'],'q.'+n
        else: gp,nm=place(g,k),'g.'+n
        sc=scene(gp,g['t']); hit=np.zeros(len(P)); D=[N]+[ (lambda v:v/np.linalg.norm(v,axis=1,keepdims=True))(N+.55*np.cross(N,a)) for a in([1,0,0],[0,1,0],[0,0,1],[-1,0,0],[0,-1,0],[0,0,-1])]
        for d in D: hit+=sc.cast_rays(o3d.core.Tensor(np.c_[P-N*deep,d].astype('f4')))['t_hit'].numpy()<.075+deep[:,0]
        cov=hit>=6; tcov=cov[w].all(1); unc=vt@(~tcov)>0; tcov&=~unc[w].any(1)    # one ring in from every edge stays
        base_=n.split('.')[0]; fy=P[w][:,:,1]; lo_,hi_=np.percentile(gp[:,1],[1,99.5]); W_=lambda *a:I_(*a)[w,0].min(1)>.6
        if base_ in('pants','cargo','peasantPants','rangerPants'): tcov|=W_('hips','leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg')&(fy.min(1)>lo_+.03)&(fy.max(1)<hi_-.03)
        if base_ in('shoes','boots','peasantShoes','rangerBoots'): tcov|=W_('leftFoot','rightFoot','leftLowerLeg','rightLowerLeg')&(fy.max(1)<hi_-.015)
        if tcov.sum()>200:
            un=np.flatnonzero(~tcov); fe=vt[:,un]; _,lb=cc(fe.T@fe); sz=np.bincount(lb); tcov[un[sz[lb]<60]]=True
        if tcov.sum()>20: gs.put(f'hide.{s}.{nm}',np.packbits(tcov,bitorder='little'))
        gmeta[nm].setdefault('hides',{})[s]=int(tcov.sum())
print({n:m['hides'] for n,m in gmeta.items() if sum(m['hides'].values())>200})
# ---------------------------------------------------------------- hair and brows
HR=Q+'src/base/Hairstyles/Rigged/'; hm={}
def headbox(k): b=meta['bodies']['body.'+k]; return np.array(b['eye']),np.array([b['headMax'][0]-b['headMin'][0],b['top']-b['eye'][1],b['headMax'][2]-b['headMin'][2]]),(np.array(b['headMax'])+b['headMin'])/2
def addhair(n,files,face=False):
    for s,k in(('m','average'),('f','female')):
        f,nat=files[s] if isinstance(files,dict) else files; m=load(HR+f)[0][0]; P=m['P']+[0,qb[nat+'.dh'][1],0]
        if nat!=k:
            (e0,b0,c0),(e1,b1,c1)=headbox(nat),headbox(k); q=(P-[0,e0[1],c0[2]])*(b1/b0)+[0,e1[1],c1[2]]; P=q
            bd=scene(SKIN[s]['P'][k],SKIN[s]['tris']); bn=scene(qb[nat+'.P'],qb[nat+'.F'])
            want=sdf(bn,m['P']+[0,qb[nat+'.dh'][1],0])
            for _ in range(6): p,_,_,nn=closest(bd,P); d=sdf(bd,P); mv=(want.clip(-.004,.012)-d); mv=np.where(d<np.minimum(want,.012),mv,0); P=P+nn*mv[:,None]*.8
        Zc=C[k]['Z']; p,i,b,_=closest(scene(Zc,BT),P); r=BT[i]; g=f'hair.{n}.{s}'; n=='brows' and putlid(g,P,k,lashes(P,m['F'],k)); put(g+'.pos',i16(P,PS),PS); put(g+'.nrm',np.round(m['N']*127).astype('i1')); put(g+'.uv',np.round(m['uv'].clip(0,1)*65535).astype('u2')); put(g+'.ref',mp[r].astype('u2')); put(g+'.b',u8w(b)); put(g+'.idx',m['F'].astype('u2').ravel()); put(g+'.gap',np.round((np.linalg.norm(P-p,axis=1)*1000).clip(0,255)).astype('u1'))
        meta['hair'][f'{n}.{s}']=dict(verts=len(P),tris=len(m['F']),map=int(m['mat'][-1]))
addhair('parted',('Hair_SimpleParted.gltf','average')); addhair('long',('Hair_Long.gltf','female')); addhair('buns',('Hair_Buns.gltf','female')); addhair('buzz',dict(m=('Hair_Buzzed.gltf','average'),f=('Hair_BuzzedFemale.gltf','female'))); addhair('beard',('Hair_Beard.gltf','average'),True); addhair('brows',dict(m=('Eyebrows_Regular.gltf','average'),f=('Eyebrows_Female.gltf','female')),True)
import locks
def write_hair(n,s,P,N,uv,F_,mp_,k):
    Zc=C[k]['Z']; p,i,b,_=closest(scene(Zc,BT),P); r=BT[i]; g=f'hair.{n}.{s}'; put(g+'.pos',i16(P,PS),PS); put(g+'.nrm',np.round(N*127).astype('i1')); put(g+'.uv',np.round(uv.clip(0,1)*65535).astype('u2')); put(g+'.ref',mp[r].astype('u2')); put(g+'.b',u8w(b)); put(g+'.idx',F_.astype('u2').ravel()); put(g+'.gap',np.round((np.linalg.norm(P-p,axis=1)*1000).clip(0,255)).astype('u1')); meta['hair'][f'{n}.{s}']=dict(verts=len(P),tris=len(F_),map=mp_)
for s,k in(('m','average'),('f','female')):
    B_=meta['bodies']['body.'+k]; P=SKIN[s]['P'][k]; T_=SKIN[s]['tris']; bd=scene(P,T_); hn=f'hair.buzz.{s}'; sec=S.sec[hn+'.pos']; bz=np.frombuffer(bytes(S.blob),'i2',sec['n'],sec['o']).reshape(-1,3)*PS; d,_i=cKDTree(bz).query(P); N=vn(P,T_); m=(d<.009)&(P[:,1]>B_['eye'][1]-.02); cl=lambda q:(lambda r:(r[0],r[3]))(closest(bd,q)); print('scalp points',m.sum())
    for st_ in('spiky','bob','twintails','swept'):
        A_,F_,uv_=locks.make(st_,P[m],N[m],np.array(B_['eye']),B_['top'],lambda q:sdf(bd,q),cl); nn=vn(A_,F_); write_hair(st_,s,A_,nn,uv_,F_,3,k); print(st_,s,len(F_))
    pickle_masks=globals().setdefault('MASKS',{}); bs=S.sec[f'hair.beard.{s}.pos']; bp=np.frombuffer(bytes(S.blob),'i2',bs['n'],bs['o']).reshape(-1,3)*PS; db,_=cKDTree(bp).query(P); pickle_masks[s]=dict(scalp=(1-ss(d,.0025,.0055))*ss(B_['headMax'][2]-P[:,2],.028,.05),beard=1-ss(db,.004,.011))
meta['sections']=S.sec; open(OUT+'body.bin','wb').write(S.blob); json.dump(meta,open(OUT+'body.json','w'),separators=(',',':')); open(OUT+'gear.bin','wb').write(gs.blob); json.dump(dict(parts=gmeta,sections=gs.sec),open(OUT+'gear.json','w'),separators=(',',':')); print('body',len(S.blob)>>10,'KB gear',len(gs.blob)>>10,'KB')
import pickle; pickle.dump(dict(MASKS=MASKS,ZB=ZB,NK=NK,GARM=GARM,SKIN=SKIN),open(Q+'state.pkl','wb'))
