"""Paints the textures, builds the Blender file with rig and clips, writes the GLB: python build.py <work folder> <out.glb>."""
import sys,os,math,json,struct; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from parts import *
import paint as K
from PIL import Image
OUT=os.path.join(os.path.abspath(sys.argv[1]),''); GLB=os.path.abspath(sys.argv[2]); os.makedirs(OUT,exist_ok=True); NAME='Ranger' if MAN else 'Courier'
def tris(p):
    P=p['P']; R,C=P.shape[:2]; T=[]
    for r in range(R-1):
        for c in range(C-1):
            if p['mask'] is not None and p['mask'][r,c]: continue
            a,b,d,e=[r*C+c,r*C+c+1,(r+1)*C+c,(r+1)*C+c+1]; Q=P.reshape(-1,3)
            for t in(((a,d,e),(a,e,b)) if np.linalg.norm(Q[a]-Q[e])<=np.linalg.norm(Q[b]-Q[d]) else ((a,d,b),(b,d,e))):
                if np.linalg.norm(np.cross(Q[t[1]]-Q[t[0]],Q[t[2]]-Q[t[0]]))>1e-3: T.append(t)
    return np.array(T)
def normals(p,T):
    Q=p['P'].reshape(-1,3); n=np.zeros_like(Q); f=np.cross(Q[T[:,1]]-Q[T[:,0]],Q[T[:,2]]-Q[T[:,0]])
    k=np.unique(np.round(Q,3),axis=0,return_inverse=True)[1].ravel(); m=np.zeros((k.max()+1,3))
    for i in range(3): np.add.at(m,k[T[:,i]],f)
    return nz(m[k])
CEN={'Arm':None}
def outward(p,T,N):
    """Which way the grid winds: compares with a point inside the part."""
    Q=p['P'].reshape(-1,3); R,C=p['P'].shape[:2]; c=p['P'].mean(1,keepdims=True).repeat(C,1).reshape(-1,3)
    if p['group'] in('Bangs','SideLocks') or p['name'] in('Head','Cap','Eye_L','Eye_R','Brow_L','Brow_R','Blush_L','Blush_R','Mouth','Nose','NoseTop','Ear'): c=np.array([0,167,-1.5])
    if p['name'] in('Torso','Hem','Collar','Pouch'): c=Q*[0,1,0]
    if p['name']=='Ear': c=np.array([0,167,0.])
    return 1 if (N*(Q-c)).sum()>=0 else -1
tex={k:np.zeros((256,256,4),np.uint8) for k in('body','head')}; tex['face']=K.faces(); tex['body'][...,3]=tex['head'][...,3]=255
def param(P,ax):
    d=np.linalg.norm(np.diff(P,axis=ax),axis=-1).mean(1-ax); s=np.r_[0,np.cumsum(d)]; return s/s[-1]
for p in PARTS:
    P=p['P']; p['T']=T=tris(p); N=normals(p,T); p['sg']=outward(p,T,N); N=N*p['sg']; R,C=P.shape[:2]; p['cu']=param(P,1); p['ru']=param(P,0); x,y,w,h=p['rect']
    if p['tex']=='face':
        if p['name'][-2:]=='_R': p['flip']=1
        continue
    u,v=(np.arange(w)+.5)/w,(np.arange(h)+.5)/h; ci,ri=np.interp(u,p['cu'],np.arange(C)),np.interp(v,p['ru'],np.arange(R)); c0,r0=np.minimum(ci.astype(int),C-2),np.minimum(ri.astype(int),R-2); cf,rf=(ci-c0)[None,:,None],(ri-r0)[:,None,None]
    def s(G): return (1-rf)*((1-cf)*G[r0][:,c0]+cf*G[r0][:,c0+1])+rf*((1-cf)*G[r0+1][:,c0]+cf*G[r0+1][:,c0+1])
    U,V_=np.meshgrid(u,v); tex[p['tex']][y:y+h,x:x+w,:3]=np.clip(p['paint'](s(P)+A([0,p['dy'],0]),nz(s(N.reshape(R,C,3))),U,V_),0,255)
for k,a in tex.items(): Image.fromarray(a).save(OUT+f't_{k}.png')
print('colors',{k:len(np.unique(a[a[...,3]>0][:,:3],axis=0)) for k,a in tex.items()})
# ---------------------------------------------------------------- Blender
import bpy
from mathutils import Vector as V,Quaternion,Matrix
bl=lambda q:(np.asarray(q,float)*[1,1,1])@np.array([[1,0,0],[0,0,1],[0,-1,0]])/100*STATURE
bpy.ops.wm.read_factory_settings(use_empty=True); coll=bpy.data.collections.new(NAME); bpy.context.scene.collection.children.link(coll)
arm=bpy.data.armatures.new('Rig'); rig=bpy.data.objects.new('Rig',arm); coll.objects.link(rig); bpy.context.view_layer.objects.active=rig; bpy.ops.object.mode_set(mode='EDIT')
def bone(n,a,b,par):
    a,b=[A(q)-A([0,HD if q[1]>=155.9 or n[:5]=='Extra' else 0,0]) for q in(a,b)]
    e=arm.edit_bones.new(n); e.head=bl(a); e.tail=bl(b); e.parent=arm.edit_bones[par] if par else None
for n,a,b,q in(('hips',(0,92,.3),(0,104,.3),None),('spine',(0,104,.3),(0,122,.3),'hips'),('chest',(0,122,.3),(0,149,-1.5),'spine'),('neck',(0,149,-1.5),(0,158.5,-1),'chest'),('head',(0,158.5,-1),(0,178,-1),'neck'),('Extra_Hair_1',(0,173.8,-12),(0,168,-17.8),'head'),('Extra_Hair_2',(0,168,-17.8),(0,156,-18),'Extra_Hair_1'),('Extra_Hair_3',(0,156,-18),(0,142,-15.2),'Extra_Hair_2')): bone(n,a,b,q)
for s,sd in((1,'left'),(-1,'right')):
    m=A([s,1,1]); tip=at(8,0,0)
    for n,a,b,q in(('UpperArm',S0,EL,'chest'),('LowerArm',EL,WR,sd+'UpperArm'),('Hand',WR,tip,sd+'LowerArm'),('UpperLeg',A([9.2,90,0]),A([10.4,51,.6]),'hips'),('LowerLeg',A([10.4,51,.6]),A([13.1,9,-1.5]),sd+'UpperLeg'),('Foot',A([13.1,9,-1.5]),A([13.5,1.5,13]),sd+'LowerLeg')): bone(sd+n,a*m,b*m,q)
    for k,j in JO.items():
        for i in range(3): bone(f'{sd}{k}{i+1}',j[i]*m,j[i+1]*m,f'{sd}{k}{i}' if i else sd+'Hand')
bpy.ops.object.mode_set(mode='OBJECT'); MAT={}
for k in tex:
    m=bpy.data.materials.new(k); m.use_nodes=True; im=bpy.data.images.load(OUT+f't_{k}.png'); im.pack(); nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'); x=nt.nodes.new('ShaderNodeTexImage'); x.image=im; x.interpolation='Closest'; nt.links.new(x.outputs[0],b.inputs['Base Color'])
    if k=='face': nt.links.new(x.outputs[1],b.inputs['Alpha'])
    MAT[k]=m
G={}; count={}
for p in PARTS:
    P=p['P']; R,C=P.shape[:2]; Q=P.reshape(-1,3); T=p['T'] if p['sg']>0 else p['T'][:,::-1]; x,y,w,h=p['rect']; cu=p['cu']; U,V_=np.meshgrid(x+cu*w,y+p['ru']*h)
    e=.02; U=np.clip(U,x+e,x+w-e); V_=np.clip(V_,y+e,y+h-e)
    if p.get('flip'): 
        # the atlas holds both eyes as seen from the front; single drawings are mirrored
        U=(x+w-(U-x)) if p['name'][:3]=='Eye' else U
    uv=np.stack([U/256,1-V_/256],-1).reshape(-1,2); W={k:np.broadcast_to(v,(len(Q),)) for k,v in p['w'](Q).items()}
    for s in((1,-1) if p['mirror'] else (1,)):
        nm=p['group'] if p['tex']!='face' else p['name']; g=G.setdefault(nm,dict(P=[],T=[],U=[],W=[],n=0,t=p['tex'],ti=[]))
        sw=lambda n:n if s>0 else (n.replace('left','right') if 'left' in n else n.replace('right','left'))
        g['P'].append(Q*[s,1,1]); g['T'].append((T if s>0 else T[:,::-1])+g['n']); g['U'].append(uv); g['W'].append((g['n'],{sw(k):v for k,v in W.items()})); g['n']+=len(Q); count[p['name']]=count.get(p['name'],0)+len(T)
tot=0
for nm,g in G.items():
    P,T,U=map(np.concatenate,(g['P'],g['T'],g['U'])); _,first,inv=np.unique(np.round(P,3),axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); T2=inv[T]; used=np.unique(T2); re=-np.ones(len(first),int); re[used]=np.arange(len(used))
    me=bpy.data.meshes.new(nm); me.from_pydata(bl(P[first[used]]).tolist(),[],re[T2].tolist()); 
    me.uv_layers.new(name='UVMap').data.foreach_set('uv',U[T.ravel()].ravel()); assert len(me.polygons)==len(T); me.materials.append(MAT[g['t']]); me.polygons.foreach_set('use_smooth',[True]*len(T)); me.update()
    o=bpy.data.objects.new(nm,me); coll.objects.link(o); o.parent=rig; o.modifiers.new('Armature','ARMATURE').object=rig; fullw={}
    for n0,W in g['W']:
        for b,v in W.items(): fullw.setdefault(b,np.zeros(len(P)))[n0:n0+len(v)]=v
    M=np.stack([fullw[b][first[used]] for b in fullw],1)
    if M.shape[1]>4: M=np.where(M<np.sort(M,1)[:,-4:-3],0,M)
    M=np.where(M<.01,0,M); M/=M.sum(1,keepdims=True)
    for j,b in enumerate(fullw):
        vg=o.vertex_groups.new(name=b)
        for i in np.nonzero(M[:,j])[0]: vg.add([int(i)],float(M[i,j]),'REPLACE')
    tot+=len(T)
print('TRIANGLES',tot,count)
# ---------------------------------------------------------------- clips
rig.animation_data_create(); bpy.context.scene.render.fps=24
for pb in rig.pose.bones: pb.rotation_mode='QUATERNION'
X_,Y_,Z_=(1,0,0),(0,1,0),(0,0,1); sn,cs=math.sin,math.cos # Blender axes: x her left, -y forward, z up
def clip(name,frames,fn,step):
    act=bpy.data.actions.new(name); rig.animation_data.action=act
    for f in range(0,frames+1,step):
        rots,dz=fn(f/frames*2*math.pi)
        for pb in rig.pose.bones:
            q=Quaternion(); inv=arm.bones[pb.name].matrix_local.to_3x3().inverted()
            for ax,dg in rots.get(pb.name,[]): q=Quaternion(inv@V(ax),math.radians(dg))@q
            pb.rotation_quaternion=q; pb.keyframe_insert('rotation_quaternion',frame=f)
        h=rig.pose.bones['hips']; h.location=arm.bones['hips'].matrix_local.to_3x3().inverted()@V((0,0,dz)); h.keyframe_insert('location',frame=f)
    act.use_fake_user=True; return act
def fingers(r,c=12):
    for s,k in(('left',1),('right',-1)):
        for n in('Index','Middle','Ring','Little'):
            for i in(1,2,3): r[f'{s}{n}{i}']=[(Y_,c*k)]
def idle(p):
    b=sn(p); r={}
    for s,k in(('left',1),('right',-1)): r[s+'UpperArm']=[(Y_,(46+.8*b)*k),(X_,3)]; r[s+'LowerArm']=[(X_,-14),(Y_,4*k)]; r[s+'UpperLeg']=[(Y_,(2.0)*k)]
    r.update(chest=[(X_,1.0*b)],head=[(X_,-1.1*sn(p-.5)),(Z_,3*sn(p+.8))],Extra_Hair_1=[(X_,1.5*sn(p-1))],Extra_Hair_2=[(X_,2*sn(p-1.6))]); fingers(r); return r,-.002+.002*cs(p)
def walk(p):
    s_=sn(p); r={}
    for s,k in(('left',1),('right',-1)):
        r[s+'UpperLeg']=[(X_,-3-24*s_*k)]; r[s+'LowerLeg']=[(X_,6+46*max(0,cs(p)*k)**1.3)]; r[s+'Foot']=[(X_,-6*s_*k)]; r[s+'UpperArm']=[(Y_,48*k),(X_,24*s_*k)]; r[s+'LowerArm']=[(X_,-24+6*s_*k)]
    r.update(hips=[(Z_,5*s_),(Y_,2*cs(p))],spine=[(X_,2),(Z_,-4*s_)],chest=[(Z_,-6*s_)],head=[(Z_,5*s_)],Extra_Hair_1=[(X_,4+3*cs(2*p-.8))],Extra_Hair_2=[(X_,4+5*cs(2*p-1.5)),(Y_,4*sn(p-.8))]); fingers(r,20); return r,-.014-.012*cs(2*p)
a0=clip('idle_loop',72,idle,4); clip('walk_loop',24,walk,2); rig.animation_data.action=a0; bpy.context.scene.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=OUT+NAME.lower()+'.blend')
bpy.ops.export_scene.gltf(filepath=OUT+'raw.glb',export_format='GLB',export_animation_mode='ACTIONS',export_yup=True,export_rest_position_armature=True)
d=open(OUT+'raw.glb','rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); rest=d[20+n:]
for m in j['materials']: m.update(doubleSided=True,alphaMode='MASK' if m['name']=='face' else 'OPAQUE',extensions={'KHR_materials_unlit':{}}); m.pop('alphaCutoff',None)
j['extensionsUsed']=sorted(set(j.get('extensionsUsed',[]))|{'KHR_materials_unlit'})
for s in j.get('samplers',[]): s.update(magFilter=9728,minFilter=9728)
j['asset']['extras']={'title':NAME,'expressions':K.SHEET}
b=json.dumps(j,separators=(',',':')).encode(); b+=b' '*(-len(b)%4); open(GLB,'wb').write(b'glTF'+struct.pack('<II',2,20+len(b)+len(rest))+struct.pack('<I',len(b))+b'JSON'+b+rest); print('glb',len(rest)//1024,'KB')
