# MakeHuman base mesh and shape-target readers.
import numpy as np, re, glob, sys, os
D=os.environ['MAKEHUMAN_DATA'].rstrip('/')+'/'
def obj(p):
    V=[];T=[];F=[];FT=[];G=[];g=''
    for l in open(p):
        s=l.split()
        if not s: continue
        if s[0]=='v': V.append([float(x) for x in s[1:4]])
        elif s[0]=='vt': T.append([float(x) for x in s[1:3]])
        elif s[0]=='g': g=' '.join(s[1:])
        elif s[0]=='f':
            q=[x.split('/') for x in s[1:]]; a=[int(x[0])-1 for x in q]; b=[int(x[1])-1 if len(x)>1 and x[1] else -1 for x in q]
            if len(a)==3: a.append(-1); b.append(-1)
            F.append(a);FT.append(b);G.append(g)
    return np.array(V),np.array(T),np.array(F),np.array(FT),np.array(G)
def target(n):
    d=np.zeros((19158,3))
    for l in open(D+'targets/'+n+'.target'):
        if l[0]=='#' or not l.strip(): continue
        a=l.split(); d[int(a[0])]=[float(x) for x in a[1:4]]
    return d
def body(sex,mus='average',wt='average',race=(1/3,1/3,1/3),age='young',ideal=.5):
    d=sum(w*target(f'macrodetails/{r}-{sex}-{age}') for w,r in zip(race,('caucasian','african','asian')))
    return d+target(f'macrodetails/universal-{sex}-{age}-{mus}muscle-{wt}weight')+ideal*target(f'macrodetails/proportions/{sex}-{age}-{mus}muscle-{wt}weight-idealproportions')
def tri(F): return np.r_[F[:,:3],F[F[:,3]>=0][:,[0,2,3]]]
