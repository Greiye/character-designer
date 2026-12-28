# 4 builds (P,N,joints65,W65,W17) and landmarks -> qb.npz
from bodies import *
import open3d as o3d
def ray(P,F): s=o3d.t.geometry.RaycastingScene(); s.add_triangles(o3d.core.Tensor(P.astype('f4')),o3d.core.Tensor(F.astype('u4'))); return s
def reshape(P,j,n,W,jn,rad):
    out=np.zeros_like(P); I=lambda k:n.index(k)
    child={'spine_01':'spine_02','spine_02':'spine_03','spine_03':'neck_01','pelvis':'spine_01'}
    for s in'lr': child.update({f'upperarm_{s}':f'lowerarm_{s}',f'lowerarm_{s}':f'hand_{s}',f'thigh_{s}':f'calf_{s}',f'calf_{s}':f'foot_{s}'})
    for i,k in enumerate(n):
        if not W[:,i].any(): continue
        b=k[:-2] if k[-2:] in('_l','_r') else k; r=rad.get(b,1.); d=P-j[i]
        if k in child:
            a=j[I(child[k])]-j[i]; L=np.linalg.norm(a); a=a/L; a2=jn[I(child[k])]-jn[i]; L2=np.linalg.norm(a2); a2/=L2; t=d@a; y=d-t[:,None]*a
            q=jn[i]+(t*L2/L)[:,None]*a2+y*r
        else: q=jn[i]+d*r
        out+=W[:,[i]]*q
    return out
R=dict(average=dict(upperarm=.81,lowerarm=.92,thigh=.92,calf=.95,pelvis=.93,spine_01=.93,spine_02=.90,spine_03=.87,clavicle=.87,neck_01=.93),slim=dict(upperarm=.68,lowerarm=.83,thigh=.82,calf=.87,pelvis=.87,spine_01=.85,spine_02=.81,spine_03=.79,clavicle=.76,neck_01=.86,hand=1.))
out={}
for k in('broad','average','slim','female'):
    s='Female' if k=='female' else 'Male'; M,n,b=load(Q+f'src/base/Base Characters/Superhero_{s}_FullBody.gltf'); j=b[:,:3,3]; m=max(M,key=lambda m:len(m['P'])); W=w65(m['J'],m['W'],len(n)); P=m['P'].copy(); jn=j.copy()
    if k in R:
        jr=load(O+'Male_Peasant_Arms.gltf')[2][:,:3,3]; jn=jr.copy()
        if k=='slim':
            for i,x in enumerate(n):
                if any(q in x for q in('arm','hand','index','middle','ring','pinky','thumb')): jn[i,0]-=np.sign(jn[i,0])*.014
        P=reshape(P,j,n,W,jn,R[k])
    e=[x for x in M if x['mat']=='MI_Eyes'][0]; br=[x for x in M if 'Hair' in x['mat']][0]
    dh=jn[n.index('Head')]-j[n.index('Head')]; print(k,'head shift',dh.round(4),'height',P[:,1].max().round(3),'floor',P[:,1].min().round(4))
    fl=np.array([0,P[:,1].min(),0]); 
    out.update({f'{k}.P':P-fl,f'{k}.F':m['F'],f'{k}.uv':m['uv'],f'{k}.j':jn-fl,f'{k}.W':W,f'{k}.eP':e['P']+dh-fl,f'{k}.eF':e['F'],f'{k}.eUV':e['uv'],f'{k}.brP':br['P']+dh-fl,f'{k}.brF':br['F'],f'{k}.brUV':br['uv'],f'{k}.dh':dh-fl})
    # face landmarks from front rays
    P=P-fl; ey=e['P']+dh-fl; L={}
    E=ey[ey[:,0]>0]; c=np.r_[ (E.min(0)+E.max(0))/2]; A=np.c_[2*E,np.ones(len(E))]; so=np.linalg.lstsq(A,(E**2).sum(1),rcond=None)[0]; rr=np.sqrt(so[3]+so[:3]@so[:3]); L['ball']=np.r_[so[:3],rr]; print(' eyeball',L['ball'].round(4),'box',np.ptp(E,0).round(4))
    sc=ray(P,m['F']); sc2=ray(ey,e['F']); st=.00025
    gx=np.arange(c[0]-.03,c[0]+.03,st); gy=np.arange(c[1]-.022,c[1]+.022,st); X,Y=np.meshgrid(gx,gy); rr_=np.stack([X,Y,0*X+1,0*X,0*X,0*X-1],-1).astype('f4')
    z1=1-sc.cast_rays(o3d.core.Tensor(rr_))['t_hit'].numpy(); z2=1-sc2.cast_rays(o3d.core.Tensor(rr_))['t_hit'].numpy(); vis=z2>z1
    from scipy.ndimage import label; lb,nn=label(vis); vis=lb==1+np.argmax([ (lb==i+1).sum() for i in range(nn)])
    cols=np.flatnonzero(vis.any(0)); print(' eye opening x',gx[cols[0]].round(4),gx[cols[-1]].round(4)); up=[];lo=[]
    for f in(0.,.12,.3,.5,.7,.88,1.):
        i=int(round(cols[0]+f*(cols[-1]-cols[0]))); ys=np.flatnonzero(vis[:,i]); 
        for y,l in((ys[-1]+1,up),(ys[0]-1,lo)): l.append([gx[i],gy[y],z1[y,i]])
    L['up']=np.array(up);L['lo']=np.array(lo); print(' lid gap mm',((L['up']-L['lo'])[:,1]*1000).round(1))
    # profile and lip line
    yy=np.arange(1.45,1.80,.0005)-fl[1]; r=np.stack([0*yy+.0003,yy,0*yy+1,0*yy,0*yy,0*yy-1],-1).astype('f4'); zz=1-sc.cast_rays(o3d.core.Tensor(r))['t_hit'].numpy(); ns=np.argmax(np.where(np.isfinite(zz),zz,-9)); L['nose']=np.array([0,yy[ns],zz[ns]])
    from scipy.signal import argrelextrema as ae; lo_=ae(zz,np.less,order=4)[0]; hi=ae(zz,np.greater,order=4)[0]; print(' nose',L['nose'].round(4),'minima',[(yy[i].round(4),zz[i].round(4)) for i in lo_ if yy[i]<yy[ns] and yy[i]>yy[ns]-.09],'maxima',[(yy[i].round(4),zz[i].round(4)) for i in hi if yy[i]<yy[ns] and yy[i]>yy[ns]-.09])
    for a,b_ in L.items(): out[f'{k}.L.{a}']=b_
out['names']=np.array(n); np.savez(Q+'qb.npz',**out)
