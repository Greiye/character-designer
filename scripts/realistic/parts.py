# the everyday clothes and the plate armor
from tailor import *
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
PAR={'teeRib':'tee','jacketTrim':'jacket','jacketCuff':'jacket','jacketHem':'jacket','robeTrim':'robeTop','robeCuff':'robeTop','robeSkirt':'belt','robeTop':'belt','tee':'pants'}
order=['pants','belt']+[n for n in GAR if n not in('pants','belt')]
for n in order: finish(n,PAR.get(n))
# body triangles to keep per outfit
tb=st['tr']; Pc=X[tb].mean(1); ac=AT[tb].max(1); wc=armw[tb].mean(1); cr=crew(-.034,.5)(Pc,ac,wc)
crt=crew(-.010,.75,.2)(Pc,ac,wc)
def hide(sleeve,c=cr): return np.where(wc>.3,ac<sleeve-.12,c>0)
KEEP={'outfit.tee':~hide(.62,crt),'outfit.jacket':~hide(1.9),'outfit.robe':~hide(1.2),'outfit.armor':~hide(1.93)}
for k,v in KEEP.items(): print(k,'body tris',v.sum(),'garment tris',sum(len(GAR[g]['t']) for g in OUT[k]))

