"""The ultra low poly woman, or the man with WHO=man: every part as a small grid of points. Centimeters, x = her left, y up, z forward."""
import os
import numpy as np
MAN=os.environ.get('WHO')=='man'; STATURE=1.03 if MAN else 1.
A=lambda q:np.array(q,float)
nz=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
PARTS=[]
def part(name,P,rect,paint,w,tex='body',mirror=False,mask=None,group=None,cu=None,ru=None,tip=None,out=None):
    PARTS.append(dict(name=name,P=A(P),rect=rect,paint=paint,w=w,tex=tex,mirror=mirror,mask=mask,group=group or name,cu=cu,ru=ru,out=out))
def full(half):
    """Half rows (front center .. back center) to whole rows (back, her right, front, her left, back)."""
    h=A(half); return np.concatenate([(h*[-1,1,1])[:,:0:-1],h],1)
# ---------------------------------------------------------------- head
CROWN=[0,178.5,-2]
HEAD=A([ # front center, front, cheek corner, side, behind the ear, back corner, back center
 [CROWN]*7,
 [[0,176.6,6.0],[2.9,176.4,5.3],[5.0,176.0,3.2],[6.1,175.4,-.8],[5.8,175.4,-5.6],[3.4,175.8,-8.7],[0,176,-9.5]],
 [[0,171.9,9.5],[3.0,171.8,8.7],[5.6,171.5,7.0],[7.2,170.8,1.8],[7.2,170.2,-4.4],[4.5,170.2,-9.6],[0,170.2,-11.1]],
 [[0,168.2,9.7],[3.1,168.1,8.8],[5.7,167.9,7.2],[7.2,167.4,1.6],[7.0,167,-4.2],[4.4,166.8,-9.1],[0,166.8,-10.6]],
 [[0,164.9,10.1],[3.0,164.8,9.1],[5.5,164.8,7.1],[6.9,164.4,1.5],[6.5,164,-3.6],[4.1,163.4,-7.8],[0,163.2,-9.2]],
 [[0,161.6,10.0],[2.3,161.5,9.1],[4.6,161.7,6.6],[6.2,162,1.3],[5.7,161.6,-2.8],[3.7,160.4,-6.2],[0,160.2,-7.2]],
 [[0,158.1,9.3],[1.5,158.2,8.7],[3.1,159.1,5.9],[4.9,160.2,1.1],[4.5,159.9,-2.4],[3.0,158.6,-5.2],[0,158.4,-6]],
 [[0,159,4.4],[1.2,159,4.2],[2.4,159.3,3.0],[3.6,159.8,.4],[3.4,159.6,-2],[2.2,158.2,-4],[0,158,-4.6]]])
if MAN: # a wider jaw and chin, a heavier brow
    for r,k in((4,[1,1,1.03,1.02,1.02,1.02,1]),(5,[1,1.1,1.12,1.06,1.06,1.05,1]),(6,[1,1.4,1.28,1.1,1.1,1.05,1]),(7,[1,1.3,1.25,1.1,1.1,1,1])): HEAD[r,:,0]*=k
    HEAD[6,:3,1]-=[.5,.4,.5]; HEAD[2,:3,2]+=[.35,.35,.2]
def surf(s,y,off=0.):
    """A point over the skull: s = column (0 front .. 6 back, negative on her right), y = height."""
    k=abs(s); i=min(int(k),5); f=k-i; c=[]
    for j in(i,i+1):
        col=HEAD[:7,j][::-1]; c.append([np.interp(y,col[:,1],col[:,n]) for n in(0,2)])
    x,z=(1-f)*A(c[0])+f*A(c[1]); p=A([x,y,z]); o=A([x,(y-168)*.55,z+1.6]); p=p+nz(o)*off; return p*[1 if s>=0 else -1,1,1]
def face_z(x,y): # height of the face at a place seen from the front
    F=full(HEAD)[:,3:10]; best=-99.
    for r in range(1,6):
        for c in range(6):
            for t in((F[r,c],F[r,c+1],F[r+1,c]),(F[r,c+1],F[r+1,c+1],F[r+1,c])):
                M=A([[t[0][0],t[1][0],t[2][0]],[t[0][1],t[1][1],t[2][1]],[1,1,1]]); b=np.linalg.solve(M,[x,y,1]) if abs(np.linalg.det(M))>1e-6 else [-1]*3
                if min(b)>-1e-6: best=max(best,b@A([q[2] for q in t]))
    return best
# ---------------------------------------------------------------- body tables
TORSO=A([
 [[0,148.6,3.2],[2.6,148.8,2.6],[4.4,149.3,.9],[5.2,149.8,-1.6],[4.5,150.3,-4.2],[2.6,150.6,-5.8],[0,150.8,-6.2]],
 [[0,143.2,6.6],[4.6,144.0,5.9],[9.8,145.0,3.3],[12.6,146.2,-1.4],[10.6,145.4,-5.8],[5.2,145.4,-8.2],[0,145.4,-8.6]],
 [[0,137.6,9.2],[5.7,137.4,10.2],[11.9,138.2,5.0],[13,138.5,-.8],[12.5,138.2,-6.6],[6.2,138,-9.9],[0,138,-9.2]],
 [[0,131,10.9],[6.6,130.6,13.0],[11.9,131.6,6.9],[13.7,132.2,-.4],[12.2,131.6,-6.8],[6.2,131,-9.3],[0,131,-8.3]],
 [[0,125.4,9.8],[5.6,125.2,10.4],[10.2,125.4,6.6],[12.1,125.6,.1],[10.6,125.4,-5.7],[5.6,125,-7.7],[0,125,-6.8]],
 [[0,118.6,8.9],[4.9,118.6,8.5],[9.0,118.6,5.5],[11,118.6,.6],[9.4,118.6,-4.3],[5,118.6,-6],[0,118.6,-5.3]],
 [[0,108.6,9.4],[6,108.6,9.1],[11.8,108.6,6.3],[14.9,108.6,.3],[12.5,108.6,-6.5],[6.5,108.6,-9.3],[0,108.6,-8.4]],
 [[0,98,8.9],[7,98,9.3],[14,98,6.9],[18.1,98,.1],[15.5,98,-7.8],[8.2,97.6,-11.5],[0,97.6,-9.7]],
 [[0,88.6,5.2],[5.6,90.2,8.7],[13.4,90.8,7.2],[17.9,91,0],[15.6,90,-7.9],[8.2,87.2,-10.5],[0,86.8,-6.4]]])
if MAN:
    TORSO[:,:,0]*=A([1.2,1.17,1.17,1.15,1.2,1.24,1.02,.9,.92])[:,None]
    TORSO[2,:3,2]+=[1.3,.5,.4]; TORSO[3,:3,2]+=[.6,-1.5,.2]; TORSO[4,:3,2]+=[.4,-.2,.3]; TORSO[5,:,2]+=[1,1,.6,0,-.6,-1,-1]; TORSO[7,:,2]*=[1,1,1,1,1,.9,.95]; TORSO[1:3,4:,2]-=.5
CROTCH=A([0,85.2,-.6])
S0,EL,WR=A([14,144.8,-1]),A([36.5,130.1,2.0]),A([55.1,117.5,5.0])
if MAN: S0=S0+[2.3,0,0]; EL=EL+[3.0,-.5,0]; WR=WR+[3.8,-1.,0]
K_ARM=1.16 if MAN else 1.
def arm_at(t):
    a,b=np.linalg.norm(EL-S0),np.linalg.norm(WR-EL); d1,d2=(EL-S0)/a,(WR-EL)/b
    p=S0+d1*t if t<a else EL+d2*(t-a); k=np.clip((t-a+4)/8,0,1); d=nz(d1*(1-k)+d2*k); f=nz(np.cross(d,[0,1,0]))*1.; f=f if f[2]>0 else -f; up=nz(np.cross(f,d)); up=up if up[1]>0 else -up; return p,d,up,f
UP,FO=np.linalg.norm(EL-S0),np.linalg.norm(WR-EL)
def ring(t,ru,rf,n=8,ph=0):
    ru,rf=ru*K_ARM,rf*K_ARM; p,d,up,f=arm_at(t); a=np.arange(n+1)*2*np.pi/n+ph; return p+np.cos(a)[:,None]*ru*up+np.sin(a)[:,None]*rf*f
def legring(y,cx,rx,rz,cz):
    if MAN: cx,rx,rz=cx+.2,rx*1.05,rz*1.04
    a=np.radians([-45,0,45,90,135,180,225,270,315]); return np.stack([cx+rx*np.sin(a),np.full(9,float(y)),cz+rz*np.cos(a)],1)
