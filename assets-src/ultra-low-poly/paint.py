"""Pixel painting: every texel knows where it sits on the body, and takes one of a few flat tones."""
import os
import numpy as np
from PIL import Image,ImageDraw
H=lambda s:np.array([int(s[i:i+2],16) for i in(0,2,4)],float)
pal=lambda *c:np.array([H(x) for x in c])
SKIN=pal('a8705c','cf9377','ecb796','f9d3b4'); HAIR=pal('5a1f22','8a3327','b94f2c','e07a3c'); TEAL=pal('123a44','1b5660','267a80','3b9c9a'); CREAM=pal('9a8a80','c9b9a4','eadfc8','fbf5e4')
DARK=pal('14151f','1f2230','2d3244','40475c'); OCH=pal('7c4a1c','b57424','e0a035','f5cb62'); BROWN=pal('33211f','553630','7d5342','a1765a'); INK=H('0e0f18')
PANTS=DARK; HIM=os.environ.get('WHO')=='man'
if HIM: # the Ranger: olive jacket zipped up, sand trousers, black hair
    SKIN=pal('6e4433','965f45','bd8159','d9a074'); HAIR=pal('12131c','20222f','343a4d','56607a'); TEAL=pal('2b2f1d','434a2a','5f6a3a','86924f'); PANTS=pal('4a3a2c','6f5840','92785a','b39a76'); BROWN=pal('1d1a1f','322b2f','4b4143','6e6060')
rng=np.random.default_rng(4); NOI=rng.random((64,64))
def noise(h,w,b=3): y,x=np.mgrid[:h,:w]; return NOI[(y//b)%64,(x//b)%64]-.5
L=np.array([0,.72,.69])
def lit(N): z=N[...,2]; return .72*N[...,1]+.69*np.where(z<0,-.72*z,z)+.04
def tone(p,N,th=(-.12,.3,.86),jit=.07,add=0.,b=3):
    l=lit(N)+noise(*N.shape[:2],b)*jit+add; i=sum((l>t).astype(int) for t in th); return p[i]
def put(c,m,col): c[m]=col
def line(d,w): return np.abs(d)<w/2
X,Y,Z=(lambda P:P[...,0]),(lambda P:P[...,1]),(lambda P:P[...,2])
def head(P,N,u,v):
    x,y,z=X(P),Y(P),Z(P); ax=np.abs(x); n=noise(*x.shape,2)
    c=np.broadcast_to(SKIN[3],P.shape).copy()
    put(c,(ax>5.55+.25*n+np.clip(y-165,-9,0)*.17)&(z>-2),SKIN[2]); put(c,(ax>6.75+np.clip(y-165,-9,0)*.26)|(z<-1),SKIN[1])
    put(c,(y<158.9+.06*ax**1.6)&(z<9.0-.05*ax),SKIN[1]); put(c,(z<5.2)&(y<160.5),SKIN[0]) # under the jaw
    put(c,(y>(172.4 if HIM else 171.6)+.3*n)&(z>0),SKIN[2]) # shade of the fringe
    put(c,(y<160.35)&(y>160.1)&(ax<.75)&(z>7),SKIN[2]) # below the lip
    if HIM: put(c,(ax>3.3+.42*np.abs(y-160.2)+.25*n)&(y<166)&(z>1.5),SKIN[2]); put(c,(y>160.2)&(y<160.55)&(ax<1)&(z>7),SKIN[2])
    hl=np.interp(ax,[0,3.2,5.4,6.6,7.3],[173.6,173.4,172.0,170.2,169.2]); s=(y>hl+.5*n)|(z<-2.6)&(y>(164.4 if HIM else 162.2)+.5*n)
    put(c,s,HAIR[1]); put(c,s&((u*204).astype(int)%5==0),HAIR[0])
    return c
def neck(P,N,u,v):
    c=np.broadcast_to(SKIN[2],P.shape).copy(); y=Y(P); n=noise(*y.shape,3); put(c,(lit(N)<.25),SKIN[1]); put(c,(y>153.2+.8*n)&(Z(P)>-4),SKIN[1]); put(c,y>155.4,SKIN[0]); return c
def ear(P,N,u,v): c=np.broadcast_to(SKIN[2],P.shape).copy(); put(c,(u>.3)&(u<.7)&(v>.15)&(v<.75),SKIN[0]); put(c,u>.8,SKIN[1]); return c
def nose(P,N,u,v):
    c=np.broadcast_to(SKIN[3],P.shape).copy(); put(c,X(P)<-.35,SKIN[2]); put(c,(np.abs(X(P))<.3)&(Y(P)<165.7)&(Y(P)>164.9),H('ffffff')); put(c,Y(P)<164.75,SKIN[1]); return c
def strands(u,v,w,k=1.):
    i=(u*w).astype(int); return (NOI[7,i%64]-.5)*k+(NOI[9,(i//3)%64]-.5)*k
def hair(P,N,u,v):
    y=Y(P); s=strands(u,v,106,.5); l=lit(N)*.75+s*.55; i=(l>-.05).astype(int)+(l>.38); c=HAIR[i]
    band=np.abs(y-174.6-1.3*s)<.75; put(c,band&(Z(P)>-9),HAIR[3]); put(c,(v>.93),HAIR[0]); return c
def lock(P,N,u,v):
    s=strands(u,v,24,.5); l=.55-.75*np.abs(u-.42)+s*.35-.25*(v>.72); i=(l>.12).astype(int)+(l>.38); c=HAIR[i]; put(c,(np.abs(v-.33-.10*s)<.05)&(np.abs(u-.45)<.36),HAIR[3]); put(c,(u<.05)|(u>.95),HAIR[0]); return c
def tail(P,N,u,v):
    s=strands(u,v,40,.6); l=lit(N)*.5+s*.6+.1; i=(l>-.12).astype(int)+(l>.3); c=HAIR[i]; put(c,(np.abs(v-.3-.08*s)<.045),HAIR[3]); put(c,(v>.55)&(np.abs(((u*40).astype(int)%9)-4)<.5),HAIR[0]); return c
def tie(P,N,u,v): return tone(OCH,N)
def torso(P,N,u,v):
    x,y,z=X(P),Y(P),Z(P); ax=np.abs(x); fr=z>0; c=tone(TEAL,N)
    # seams, yoke, pocket
    put(c,line(y-139.6-.10*ax,.7),TEAL[0]); put(c,(y>139.9+.10*ax)&(y<141.6+.10*ax),CREAM[2]); put(c,(y>139.9+.10*ax)&(y<141.6+.10*ax)&(lit(N)<.35),CREAM[1])
    put(c,(y<131.5)&(y>112)&line(ax-9.4,.55),TEAL[0])
    pk=fr&(x>5.6)&(x<10.4)&(y>130.6)&(y<136.8); put(c,pk,TEAL[2]); put(c,pk&((x<6.1)|(x>9.9)|(y<131.3)),TEAL[0]); put(c,pk&(y>135),TEAL[1]); put(c,pk&line(x-8,.9)&line(y-135.3,1.0),OCH[3])
    put(c,(~fr)&line(x,.6)&(y<139)&(y>110),TEAL[0])
    if HIM: yk=y>139.6+.10*ax; c=np.where(yk[...,None],tone(BROWN,N),c); put(c,line(y-139.6-.10*ax,.8),OCH[1])
    # open front: shirt, lapels, skin
    g=np.interp(y,[108,118,128,140,147],[3.0,2.5,2.9,3.9,3.4] if not HIM else [0,0,0,0,2.4]); op=fr&(ax<g)&(y>106); sh=tone(CREAM,N,add=-.05); c=np.where(op[...,None],sh,c)
    put(c,op&(ax>g-.8),CREAM[1]); put(c,fr&(ax>=g)&(ax<g+(.45 if HIM else .75))&(y>110)&(y<147),OCH[1]); put(c,op&line(y-123-.6*ax,.6),CREAM[1]); put(c,op&line(y-127.3+.5*ax,.6),CREAM[1]); put(c,op&(y<113.4),CREAM[1])
    sk=op&(y>141.6+.55*ax); put(c,sk,SKIN[2]); put(c,sk&(y>145.6),SKIN[1]); put(c,op&line(y-141.6-.55*ax,.8),CREAM[3])
    nk=(y>148.3)&(~np.array(HIM)|fr&(ax<3.4)); put(c,nk,SKIN[1]);
    # trousers
    t=y<111.4; c=np.where(t[...,None],tone(PANTS,N,b=4),c); be=(y>105.4)&(y<109.3); c=np.where(be[...,None],tone(BROWN,N),c); put(c,be&((y<106)|(y>108.7)),BROWN[0]); bk=be&fr&(ax<2.1); put(c,bk,OCH[3]); put(c,bk&(ax<1.1)&(np.abs(y-107.3)<1),BROWN[0]); put(c,be&line((ax-8.5),1.1),PANTS[0])
    put(c,(y<105)&fr&line(x-.35*(y<99),.6),PANTS[0]); pp=fr&(y<104.5)&line(ax-(7+ (104.5-y)*.95),.8); put(c,pp,PANTS[0]); put(c,(y<104)&(~fr)&line(x,.6),PANTS[0]); bp=(~fr)&(ax>4.5)&(ax<11.5)&(y<102.5)&(y>93.5); put(c,bp&((ax<5.1)|(ax>10.9)|(y<94.2)|(y>101.8)),PANTS[0])
    return c
def sleeve(P,N,u,v):
    c=tone(TEAL,N); t=v*36.5; put(c,(t>12.6)&(t<16.6),CREAM[2]); put(c,(t>12.6)&(t<16.6)&(lit(N)<.3),CREAM[1]); put(c,line(t-12.3,.8)|line(t-16.9,.8),TEAL[0]); put(c,line(t-1.5-.5*np.cos(u*6.283),.7),TEAL[0])
    for k,(a,b) in enumerate(((22.3,.5),(25.2,-.6),(28.2,.5))): put(c,line(t-a-b*3*np.sin(u*6.283),.8)&(np.sin(u*6.283+k)>.1),TEAL[1]-4)
    put(c,t>33.5,TEAL[0])
    if HIM: k=t<11; c=np.where(k[...,None],tone(BROWN,N),c); put(c,(t>11)&(t<17.4),TEAL[2]); put(c,(t>11)&(t<17.4)&(lit(N)<.3),TEAL[1]); put(c,line(t-11,.9),OCH[1])
    return c
def cuff(P,N,u,v): Q=BROWN if HIM else CREAM; c=tone(Q,N,add=-.05); put(c,v<.1,Q[1]); put(c,v>.68,TEAL[0]); put(c,line(v-.5,.07),Q[1]); return c
def forearm(P,N,u,v): c=tone(SKIN,N,(-.35,.02,.5)); put(c,v<.16,SKIN[0]); return c
def collar(P,N,u,v): c=tone(TEAL,N); put(c,v<.45,CREAM[1]); put(c,v<.14,CREAM[0]); put(c,line(v-.5,.10),OCH[1]); put(c,(v>.9)|(u<.02)|(u>.98),TEAL[0]); return c
def hem(P,N,u,v): c=tone(TEAL,N); put(c,(v>.42)&(v<.74),TEAL[1]); put(c,(v>.42)&(v<.74)&((u*100).astype(int)%4==0),TEAL[0]); put(c,line(v-.4,.07),OCH[1]); put(c,v>.76,TEAL[0]-6); return c
def leg(P,N,u,v):
    x,y,z=X(P),Y(P),Z(P); a=((u*360-45)+180)%360-180; c=tone(PANTS,N,b=4)
    put(c,line(np.abs(a)-92,5)&(y>30),PANTS[0]) # side seams
    put(c,(y>70)&(a<-52)&(a>-128),PANTS[0])
    kn=(np.abs(a)<58)&(y>44.5)&(y<61); put(c,kn,PANTS[3]); put(c,kn&(y<50),PANTS[2]); put(c,kn&((np.abs(a)>51)|(y>60)|(y<45.4)),PANTS[0]); put(c,kn&line(y-52.8,.7),PANTS[1])
    cp=(a>58)&(a<128)&(y>62)&(y<77); put(c,cp,PANTS[2]); put(c,cp&((a<64)|(a>122)|(y<62.8)),PANTS[0]); put(c,cp&(y>73),PANTS[3]); put(c,cp&line(y-73,.7),PANTS[0]); put(c,cp&line(a-93,12)&line(y-74.6,1.1),OCH[2])
    put(c,(y<41)&line(y-37-2*np.sin(np.radians(a*2)),.9)&(np.abs(a)<120),PANTS[0]); put(c,y<33.5,PANTS[0]); put(c,(np.abs(a)<30)&line(y-67-.05*a,.8),PANTS[1]); return c
def shaft(P,N,u,v):
    a=((u*360-45)+180)%360-180; y=Y(P); c=tone(BROWN,N); put(c,v<.17,CREAM[1]); put(c,(v<.17)&(lit(N)>.4),CREAM[2]); put(c,(v>.17)&(v<.34),BROWN[0]); f=np.abs(a)<26; put(c,f&(v>.38),BROWN[1]); put(c,f&(v>.4)&(((v*44).astype(int)%5)<1),CREAM[2]); put(c,line(np.abs(a)-27,5)&(v>.38),BROWN[0]); put(c,(np.abs(a)>160)&(v>.4),BROWN[0]); return c
def shoe(P,N,u,v):
    x,y,z=X(P)-13.5,Y(P),Z(P); c=tone(BROWN,N); put(c,z>11.3,BROWN[3]); put(c,(z>11.3)&(lit(N)<.55),BROWN[2]); put(c,line(z-11.2,.8),BROWN[0]); put(c,(np.abs(x)<1.9)&(z>2)&(z<10.8)&(y>4),BROWN[1]); put(c,(np.abs(x)<1.9)&(z>2)&(z<10.4)&(y>4)&((z*1.0).astype(int)%3==0),CREAM[2]); put(c,(z<-4)&(y>2),BROWN[1]); put(c,y<2.1,INK); put(c,line(y-2.3,.7),OCH[1]); return c
def palm(P,N,u,v): c=tone(DARK,N,(-.1,.25,.7)); put(c,v<.17,OCH[2]); put(c,(v<.17)&(lit(N)<.2),OCH[1]); put(c,line(v-.19,.05),DARK[0]); put(c,(v>.55)&(v<.74)&(np.minimum(u,1-u)<.13),DARK[3]); return c
def finger(P,N,u,v): c=tone(SKIN,N,(-.45,-.05,.45)); g=v<.42; c=np.where(g[...,None],tone(DARK,N),c); put(c,line(v-.43,.05),DARK[0]); put(c,(v>.84)&(np.minimum(u,1-u)<.13),SKIN[3]); return c
def pouch(P,N,u,v): x,y,z=X(P),Y(P),Z(P); c=tone(BROWN,N,(-.1,.2,.8),add=.12); put(c,v<.5,BROWN[1]); put(c,(y>101.3),BROWN[2]); put(c,line(y-101.1,.7),BROWN[0]); put(c,line(z+.4,1.8)&(y>98.6),OCH[1]); put(c,line(z+.4,1.3)&line(y-99.6,1.5),OCH[3]); put(c,(y<96)|(y>105.4)|(x>20.5)&((z<-4.5)|(z>3.7)),BROWN[0]); return c
# ---------------------------------------------------------------- face pieces, drawn big and reduced to hard pixels
CL=dict(o=(0,0,0,0),k=(24,14,22,255),b=(26,26,36,255) if HIM else (70,28,32,255),w=(246,240,236,255),g=(186,172,184,255),d=(84,44,14,255) if HIM else (10,62,58,255),i=(176,104,28,255) if HIM else (24,128,108,255),l=(244,190,84,255) if HIM else (104,214,162,255),h=(255,255,255,255),p=(8,22,30,255),s=(140,84,60,255) if HIM else (176,104,88,255),r=(122,34,40,255),t=(222,112,108,255),m=(104,52,44,255) if HIM else (150,70,66,255))
S=8
class Px:
    def __init__(s,w,h): s.w,s.h=w,h; s.im=Image.new('P',(w*S,h*S)); s.im.putpalette([0]*768); s.d=ImageDraw.Draw(s.im); s.k=list(CL)
    def poly(s,c,pts,clip=None): s._(c,lambda d:d.polygon([(x*S,y*S) for x,y in pts],fill=1),clip)
    def oval(s,c,x,y,a,b,clip=None): s._(c,lambda d:d.ellipse([(x-a)*S,(y-b)*S,(x+a)*S,(y+b)*S],fill=1),clip)
    def stroke(s,c,pts,w,clip=None): s._(c,lambda d:d.line([(x*S,y*S) for x,y in pts],fill=1,width=int(w*S),joint='curve'),clip)
    def _(s,c,f,clip):
        m=Image.new('1',s.im.size); f(ImageDraw.Draw(m))
        if clip is not None: m=Image.fromarray(np.array(m)&clip)
        s.im.paste(s.k.index(c),mask=m)
    def mask(s,pts): m=Image.new('1',s.im.size); ImageDraw.Draw(m).polygon([(x*S,y*S) for x,y in pts],fill=1); return np.array(m)
    def out(s,flip=False):
        a=np.array(s.im).reshape(s.h,S,s.w,S).transpose(0,2,1,3).reshape(s.h,s.w,-1); n=np.stack([(a==i).sum(-1) for i in range(len(s.k))],-1); n[...,0]=n[...,0]*1.0; r=np.array([CL[k] for k in s.k],np.uint8)[n.argmax(-1)]; return r[:,::-1] if flip else r
def bez(p,n=24): t=np.linspace(0,1,n)[:,None]; p=np.array(p,float); return ((1-t)**3*p[0]+3*t*(1-t)**2*p[1]+3*t*t*(1-t)*p[2]+t**3*p[3]).tolist()
def eye(kind,hx):
    q=Px(50,24)
    if kind in('closed','happy'):
        c=bez([(5,13),(14,20),(32,20),(44,13)]) if kind=='closed' else bez([(6,17),(14,6),(33,6),(43,17)])
        q.stroke('k',c,2.6); q.stroke('k',[c[-2],(48,c[-1][1]-(2 if kind=='closed' else -1))],1.6); q.stroke('k',[c[-6],(44,c[-6][1]+(3.5 if kind=='closed' else -2))],1.2); 
        if kind=='closed': q.stroke('s',bez([(12,7),(20,5),(32,5),(40,9)]),1)
        return q
    dy={'open':0,'wide':-1.6,'half':4.2,'angry':2.0,'sad':1.2}[kind]+(1.9 if HIM else 0); top=5.2+dy; inn=(5,15 if kind!='angry' else 16); out=(43.5,10.5+dy*.5+(2.2 if kind=='sad' else 0))
    up=bez([inn,(11,top-1),(30,top-4),out]); bo=1.6 if HIM else 0; lo=bez([out,(41,20-bo),(30,22.6-bo),(18,21.6-bo)])+[inn]; M=q.mask(up+lo)
    q.poly('w',up+lo); q.stroke('g',[(x,y+1.6) for x,y in up],3.2,M); k=(.84 if kind=='wide' else 1)*(.95 if HIM else 1)
    cx,cy=24.5,13.2; q.oval('d',cx,cy,9.2*k,10.2*k,M); q.oval('i',cx,cy+1.2,7.7*k,8.2*k,M); q.oval('l',cx,cy+5.2*k,5.6*k,3.6*k,M); q.oval('p',cx,cy-.2,(3.5 if HIM else 3.1)*k,(3.5 if HIM else 4.3)*k,M); q.stroke('p',[(x,y+1.2) for x,y in up],3.0,q.mask(up+lo)&np.array(Image.fromarray(M))&ovalmask(q,cx,cy,9.2*k,10.2*k))
    q.oval('h',cx+hx*3.9,max(cy-4.2,top+3.4),2.5,2.3,M); q.oval('h',cx-hx*3.6,cy+4.8,1.3,1.2,M)
    th=[(x,y-(2.0 if HIM else 2.9)*np.sin(np.pi*min(1,.16+.84*i/23))**.6-.3) for i,(x,y) in enumerate(up)]
    q.poly('k',up+[(44.5,out[1]+1.4),(46.4,out[1]-.8),(44,out[1]-1.8)]+th[::-1]) if HIM else q.poly('k',up+[(44.5,out[1]+1.4),(48.6,out[1]-3.6),(44,out[1]-2.4)]+th[::-1]); HIM or q.poly('k',[(41.5,out[1]+.5),(47.6,out[1]+1.6),(42.6,out[1]+3.2)]); q.stroke('b',bez([(41.5,15+dy*.3),(38,20.5),(30,22.3),(20,21.9)]),1.1)
    if kind!='angry': q.stroke('s',bez([(11,top-2.4),(18,top-5.2),(32,top-5.6),(41,out[1]-5.4)]),1)
    return q
def ovalmask(q,x,y,a,b): m=Image.new('1',q.im.size); ImageDraw.Draw(m).ellipse([(x-a)*S,(y-b)*S,(x+a)*S,(y+b)*S],fill=1); return np.array(m)
def mouth(kind):
    q=Px(44,18); c=22
    if kind=='neutral': q.stroke('m',bez([(13,6.8),(18,9),(26,9),(31,6.8)]),1.3); q.stroke('s',[(19.5,11.4),(24.5,11.4)],1)
    if kind=='smile': q.stroke('m',bez([(11.5,6),(17,10.6),(27,10.6),(32.5,6)]),1.3); q.stroke('s',[(19.5,12.6),(24.5,12.6)],1)
    if kind=='frown': q.stroke('m',bez([(14.5,9.6),(19,6.8),(25,6.8),(29.5,9.6)]),1.3)
    if kind in('open','grin'):
        w,h=(8.5,8) if kind=='open' else (11.5,7.5); pts=bez([(c-w,5),(c-4,6.2),(c+4,6.2),(c+w,5)])+bez([(c+w,5),(c+w*.6,5+h*1.3),(c-w*.6,5+h*1.3),(c-w,5)]); M=q.mask(pts); q.poly('r',pts)
        if kind=='open': q.oval('t',c,12.6,4.6,2.6,M)
        q.poly('h',[(0,0),(44,0),(44,7.7 if kind=='open' else 9.4),(0,7.7 if kind=='open' else 9.4)],M)
        q.stroke('m',pts+[pts[0]],1.0)
    if kind=='laugh':
        pts=bez([(10,4.4),(18,5.8),(26,5.8),(34,4.4)])+bez([(34,4.4),(30.5,18.5),(13.5,18.5),(10,4.4)]); M=q.mask(pts); q.poly('r',pts); q.oval('t',c,15,6,2.8,M); q.poly('h',[(0,0),(44,0),(44,8),(0,8)],M); q.stroke('m',pts+[pts[0]],1.0)
    if kind=='shout':
        pts=bez([(14,3),(19,1.6),(25,1.6),(30,3)])+bez([(30,3),(33,18.5),(11,18.5),(14,3)]); M=q.mask(pts); q.poly('r',pts); q.oval('t',c,15.6,5,2.6,M); q.poly('h',[(0,0),(44,0),(44,5.2),(0,5.2)],M); q.stroke('m',pts+[pts[0]],1.0)
    if kind=='grit':
        pts=[(13,5.4),(31,5.4),(32.4,8),(31,11.4),(13,11.4),(11.6,8)]; q.poly('h',pts); q.stroke('m',pts+pts[:2],1.1); q.stroke('m',[(12,8.5),(32,8.5)],1.0); [q.stroke('g',[(x,6.2),(x,10.8)],1.0) for x in(17.5,22.5,27.5)]
    if kind=='smirk': q.stroke('m',bez([(14,8.8),(19,10),(27,9.6),(32.5,5)]),1.3); q.stroke('s',[(33.5,3.5),(34.2,6)],1.0)
    if kind=='line': q.stroke('m',[(17.5,8.4),(26.5,8.4)],1.2)
    if kind=='oh': q.oval('m',c,8.5,3.9,4.6); q.oval('r',c,8.5,2.9,3.6); q.oval('t',c,11,1.9,1.1)
    return q
def brow(kind):
    q=Px(44,20); a={'flat':0,'up':-2.0,'angry':3.6,'sad':-3.4,'low':.6}[kind]; lift={'up':-3.2,'low':1.6}.get(kind,0); p=bez([(4,13+a+lift),(14,9.4+a*.5+lift),(28,7.4-a*.3+lift),(40,12-a*.5+lift)]); w=[(2.7 if HIM else 1.9)*(1-.75*(i/23)**2) for i in range(24)]
    q.poly('b',[(x,y-k) for (x,y),k in zip(p,w)]+[(x,y+k*.6) for (x,y),k in zip(p,w)][::-1]); return q
EYES=['open','half','closed','happy','wide','angry','sad']; MOUTHS=['neutral','smile','open','grin','oh','frown','laugh','shout','grit','smirk','line']; BROWS=['flat','up','angry','sad','low']
# the maker's expressions: eyes (her left, right), brows (left, right), mouth, blush. Each is a row of the sheet.
EXPRESSIONS=dict(neutral=('open','open','flat','flat','neutral',0),happy=('open','open','up','up','smile',0),laugh=('happy','happy','up','up','laugh',1),angry=('angry','angry','angry','angry','grit',0),sad=('sad','sad','sad','sad','frown',0),surprised=('wide','wide','up','up','oh',0),
    smug=('half','half','up','low','smirk',0),wink=('open','happy','up','flat','grin',1),shout=('open','open','angry','angry','shout',0),sleepy=('closed','closed','flat','flat','line',0))
SHEET={k:[EYES.index(l)*24,EYES.index(r)*24,BROWS.index(a)*20,BROWS.index(b)*20,MOUTHS.index(m)*18,f*22] for k,(l,r,a,b,m,f) in EXPRESSIONS.items()}
def faces():
    a=np.zeros((256,256,4),np.uint8)
    for i,k in enumerate(EYES): a[24*i:24*i+24,0:50]=eye(k,-1).out(); a[24*i:24*i+24,52:102]=eye(k,1).out(True)
    for i,k in enumerate(MOUTHS): a[18*i:18*i+18,110:154]=mouth(k).out()
    for i,k in enumerate(BROWS): a[20*i:20*i+20,160:204]=brow(k).out()
    y,x=np.mgrid[:22,:36]; m=((x-17.5)/15)**2+((y-10.5)/7.5)**2; b=np.zeros((22,36,4),np.uint8); b[m<1]=(206,120,88,255) if HIM else (243,164,140,255); b[(m<1)&(m>.3)&((x+y)%2==0)]=0; a[22:44,208:244]=b
    return a
def brighten(c): return c
