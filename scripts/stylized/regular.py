"""Gives the male builds a regular, everyday body: MakeHuman's male (CC0) below the head,
in place of the superhero body the head comes from. Runs on the finished body.bin, after
export.py and textures.py. Head, hands, feet and texture layout stay as they are; the
joints move with the body. The old average cage is kept as pos.modeled, which hair and the
ready-made outfits are measured against."""
import json, os, sys
import numpy as np, scipy.sparse as sp
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cage'))
from mh import D, body, obj, target, tri
from store import Store, i16

OUT = os.environ['STYLIZED_OUT'].rstrip('/') + '/'
DT = dict(i16='i2', u16='u2', u8='u1', i8='i1', u32='u4')
PS = 1 / 16000
meta = json.load(open(OUT + 'body.json')); blob = open(OUT + 'body.bin', 'rb').read(); sec = meta['sections']
if 'pos.modeled' in sec: sys.exit('body.bin already has the regular male: run export.py first')
def raw(n, real=False):
    s = sec[n]; a = np.frombuffer(blob, DT[s['t']], s['n'], s['o'])
    return a * s.get('s', 1) if real else a
ss = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)

V, _, F, _, G = obj(D + '3dobjs/base.obj')
# The vertices the browser gets, as in cage/tailor.py.
used = np.unique(F[np.isin(G, [g for g in np.unique(G) if g == 'body' or g in ('helper-tights', 'helper-skirt', 'helper-l-eye', 'helper-r-eye', 'helper-tongue', 'helper-upper-teeth', 'helper-lower-teeth') or 'lash' in g])]); used = used[used >= 0]
assert len(used) == meta['count'], (len(used), meta['count'])

# Shares of MakeHuman's modeled males: (share, muscle, weight), and single shape targets on top.
MIX = {
    'slim': [(.20, 'average', 'average'), (.40, 'min', 'average'), (.40, 'average', 'min')],
    'average': [(1, 'average', 'average')],
    'broad': [(.15, 'average', 'average'), (.65, 'max', 'average'), (.20, 'max', 'max')],
}
SHAPE = {
    'slim': {'torso/torso-scale-horiz-decr': 1, 'hip/hip-scale-horiz-decr': .2, 'torso/torso-muscle-pectoral-decr': .6, 'torso/torso-muscle-dorsi-decr': 1},
    'average': {'torso/torso-scale-horiz-decr': .35, 'hip/hip-scale-horiz-decr': .1, 'torso/torso-muscle-pectoral-decr': .4, 'torso/torso-muscle-dorsi-decr': .8},
    'broad': {'torso/torso-scale-horiz-incr': .4, 'torso/torso-vshape-incr': .2, 'torso/torso-muscle-dorsi-decr': .5, 'neck/neck-scale-horiz-incr': .3},
}
IDEAL = .7
def human(k):
    X = V + sum(w * body('male', mus=m, wt=t, ideal=IDEAL) for w, m, t in MIX[k]) + sum(w * target(n) for n, w in SHAPE[k].items())
    X = (X - [0, X[:13380, 1].min(), 0]) * .1
    X[:, 1] += RAISE * ss(X[:, 1], 1.05, 1.38)   # a shorter neck
    return X
RAISE = .016

BONES = meta['bones']; ix = BONES.index
si = raw('skinIndex').reshape(-1, 4); sw = raw('skinWeight').reshape(-1, 4) / 255
W = np.zeros((len(used), 17)); np.add.at(W, (np.arange(len(used))[:, None], si), sw); W /= W.sum(1, keepdims=True)
sk = json.load(open(D + 'rigs/default.mhskel')); bo = sk['bones']
RIG = dict(hips='root', spine='spine04', chest='spine02', neck='neck01', head='head')
for s, l in (('left', 'L'), ('right', 'R')):
    RIG |= {s + 'UpperArm': 'upperarm01.' + l, s + 'LowerArm': 'lowerarm01.' + l, s + 'Hand': 'wrist.' + l, s + 'HandTip': 'finger3-1.' + l,
            s + 'UpperLeg': 'upperleg01.' + l, s + 'LowerLeg': 'lowerleg01.' + l, s + 'Foot': 'foot.' + l, s + 'FootTip': 'toe2-1.' + l}
CHILD = dict(hips='spine', spine='chest', chest='neck', neck='head')
for s in ('left', 'right'):
    CHILD |= {s + 'UpperArm': s + 'LowerArm', s + 'LowerArm': s + 'Hand', s + 'Hand': s + 'HandTip', s + 'UpperLeg': s + 'LowerLeg', s + 'LowerLeg': s + 'Foot', s + 'Foot': s + 'FootTip'}

def turn(a, b):
    a, b = unit(a), unit(b); v = np.cross(a, b); K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + a @ b)
def about(n, t):
    K = np.array([[0, -n[2], n[1]], [n[2], 0, -n[0]], [-n[1], n[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K

BACK = -.047   # how far MakeHuman's trunk stands in front of ours

def fitted_joints(X, J, size):
    """Shoulders, hips and knees where this body has them. Arms and legs keep their direction, hands and feet their place on them."""
    at = lambda r: X[sk['joints'][bo[r]['head']]].mean(0) * size + [0, 0, BACK]
    J = {b: np.array(v, float) for b, v in J.items()}
    for s, l, x in (('left', 'L', 1), ('right', 'R', -1)):
        sh = at('upperarm01.' + l) + [-.006 * x, .006, -.004]; d = sh - J[s + 'UpperArm']
        for b in ('UpperArm', 'LowerArm', 'Hand', 'HandTip'): J[s + b] = J[s + b] + d
        hip, knee = at('upperleg01.' + l), at('lowerleg01.' + l); foot = J[s + 'Foot'] + [0, 0, 0]; dx = hip[0] * .97 - foot[0]
        for b in ('Foot', 'FootTip'): J[s + b] = J[s + b] + [dx, 0, 0]
        J[s + 'UpperLeg'] = np.array([hip[0] * .97, hip[1], hip[2] + .008]); J[s + 'LowerLeg'] = np.array([hip[0] * .97, knee[1], (J[s + 'UpperLeg'][2] + foot[2]) / 2 + .014])
    return J

def posed(X, old, J0, J, size):
    """MakeHuman's body from its own relaxed pose into our T-pose. Half of the way it is the pose that gives its own
    shoulders back once the arms hang, half the plain turn, which looks better with the arms up."""
    jm = {b: X[sk['joints'][bo[r]['head']]].mean(0) for b, r in RIG.items()}
    A = np.zeros((17, 3, 3)); o = np.zeros((17, 3))
    for i, b in enumerate(BONES):
        if b not in CHILD or b in ('hips', 'spine', 'chest', 'neck'):   # the trunk stands upright in both
            A[i] = np.eye(3) * size; o[i] = [0, 0, BACK]; continue
        am, aq = jm[CHILD[b]] - jm[b], J[CHILD[b]] - J[b]
        n = unit(am); S = size * np.eye(3) + (np.linalg.norm(aq) / np.linalg.norm(am) - size) * np.outer(n, n)
        R = turn(am, aq); m = unit(aq); w = W[:, i] * (used < 13380); p = (X[used] - jm[b]) @ (R @ S).T; q = old - J0[b]
        p, q = p - np.outer(p @ m, m), q - np.outer(q @ m, m)
        R = about(m, np.arctan2((w * (np.cross(p, q) @ m)).sum(), (w * (p * q).sum(1)).sum())) @ R
        A[i] = R @ S; o[i] = J[b] - A[i] @ jm[b]
    Ai = np.linalg.inv(A); B = np.einsum('vb,bij->vij', W, Ai); c = np.einsum('vb,bi->vi', W, np.einsum('bij,bj->bi', Ai, o))
    hung = np.linalg.solve(B, (X[used] + c)[..., None])[..., 0]
    plain = np.einsum('vb,vbi->vi', W, np.einsum('bij,vj->vbi', A, X[used]) + o)
    return hung * HANG + plain * (1 - HANG)
HANG = .35
PECS = 60
SIZE = 1.031   # our men are 1.82 m tall

def laplace(t, n):
    e = np.unique(np.sort(np.r_[t[:, :2], t[:, 1:], t[:, [2, 0]]], 1), axis=0); A = sp.coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    return sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
def normals(P, t):
    n = np.zeros_like(P); c = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], c)
    return unit(n)

mp = np.full(19158, -1); mp[used] = np.arange(len(used))
BODY, TIGHTS, SKIRT = (mp[tri(F[G == g])] for g in ('body', 'helper-tights', 'helper-skirt'))
isbody = used < 13380; tv = np.unique(TIGHTS); hv = np.unique(np.r_[TIGHTS, SKIRT])

def own(old, J0):
    """1 where the head, hands and feet the maker already has stay."""
    m = ss(old[:, 1], 1.55, 1.62); m = np.maximum(m, ss(W[:, ix('head')], .25, .75))
    for s in ('left', 'right'):
        x = 1 if s == 'left' else -1
        m = np.maximum(m, ss(old[:, 0] * x - J0[s + 'Hand'][0] * x, -.075, -.005) * (old[:, 1] > 1.2))
    return np.maximum(m, 1 - ss(old[:, 1], .10, .17))

def make(k):
    import open3d as o3d
    X = human(k); old = raw('pos.' + k, True).reshape(-1, 3); J0 = {b: np.array(v) for b, v in meta['bodies']['body.' + k]['joints'].items()}
    size = SIZE; J = fitted_joints(X, J0, size)
    keep = own(old, J0); move = np.zeros_like(old)   # hands and feet go along with their joints
    for s in ('left', 'right'):
        side = old[:, 0] > 0 if s == 'left' else old[:, 0] < 0
        for b, zone in (('Hand', (old[:, 1] > 1.2) & (np.abs(old[:, 0]) > .3)), ('Foot', old[:, 1] < .4)): move[side & zone] = J[s + b] - J0[s + b]
    Y = posed(X, old, J0, J, size); m = keep[:, None]; Z = Y * (1 - m) + (old + move) * m
    # Eyes, teeth, tongue and lashes belong to the head.
    face = ~isbody.copy(); face[hv] = False; Z[face] = old[face]
    LB = laplace(BODY, len(used)); near = ss(np.minimum(keep, 1 - keep), .02, .3)[:, None] * .5 * isbody[:, None]
    for _ in range(8): Z += (LB @ Z - Z) * near
    throat = (ss(W[:, ix('neck')], .15, .5) * isbody)[:, None]   # the superhero's neck had cords
    for _ in range(14): Z += (LB @ Z - Z) * throat * .5
    joint = np.max([np.minimum(W[:, ix(s + 'UpperArm')], W[:, ix('chest')]) for s in ('left', 'right')], 0); joint = ss(joint, .04, .3)[:, None] * isbody[:, None]
    for i in range(24): Z += (LB @ Z - Z) * joint * (.5 if i % 2 == 0 else -.4)   # no creases where the arm turned
    x, y = np.abs(Z[:, 0]), Z[:, 1]; chest = (ss(x, .05, .10) * (1 - ss(x, .20, .26)) * ss(y, 1.17, 1.25) * (1 - ss(y, 1.36, 1.43)) * isbody)[:, None]
    for _ in range(PECS): Z += (LB @ Z - Z) * chest * .5   # a chest that runs into the ribs, without an edge under the arm
    # The skin people see: on the cage's rounded surface, plus what the head, hands and feet had on top.
    g = lambda n: raw('skin.m.' + n)
    ref, b = g('ref').reshape(-1, 3).astype(int), g('b').reshape(-1, 3) / 255; P0 = raw('skin.m.pos.' + k, True).reshape(-1, 3)
    N = normals(Z, BODY); flat = (Z[ref] * b[..., None]).sum(1); lift = ((flat[:, None] - Z[ref]) * N[ref]).sum(-1, keepdims=True) * N[ref]
    ks = (np.where(isbody, keep * (1 - throat[:, 0]), keep)[ref] * b).sum(1)[:, None]; P = flat - (lift * b[..., None]).sum(1) * .75 * (1 - ks) + (P0 - (old[ref] * b[..., None]).sum(1)) * ks
    # Its triangles were laid out along other muscles: even out the steps that leaves, without shrinking.
    T = g('tris').reshape(-1, 3).astype(int); LS = laplace(T, len(P)); f = ss(1 - ks, 0, .5)
    for i in range(50): P += (LS @ P - P) * f * (.6 if i % 2 == 0 else -.62)
    # Clothes hang on a base just outside the skin.
    sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(P.astype('f4')), o3d.core.Tensor(T.astype('u4')))
    LT = laplace(TIGHTS, len(used)); free = ((1 - keep) * np.isin(np.arange(len(used)), tv))[hv][:, None]   # the skirt keeps its hem
    for i in range(30):
        Q = LT @ Z; Z[hv] += (Q[hv] - Z[hv]) * .5 * free
        if i % 3 == 2:
            q = o3d.core.Tensor(Z[hv].astype('f4')); d = sc.compute_signed_distance(q).numpy(); c = sc.compute_closest_points(q); low = ~(d >= .003) & (keep[hv] < .99)
            Z[hv[low]] = c['points'].numpy()[low] + c['primitive_normals'].numpy()[low] * .0035
    d = sc.compute_signed_distance(o3d.core.Tensor(Z[hv].astype('f4'))).numpy(); print(k, 'clothing base inside the skin', (d < 0).mean().round(4), 'median gap mm', (np.median(d) * 1000).round(1))
    return Z, P, J, keep, ks[:, 0], T

def light(P, T, n=192, reach=.10):
    """Ambient light per point, as export.py bakes it."""
    import open3d as o3d
    sc = o3d.t.geometry.RaycastingScene(); sc.add_triangles(o3d.core.Tensor(P.astype('f4')), o3d.core.Tensor(T.astype('u4')))
    N = normals(P, T); out = np.zeros(len(P))
    for x in unit(np.random.default_rng(0).normal(size=(n, 3))):
        h = sc.cast_rays(o3d.core.Tensor(np.c_[P + N * .0006, unit(N + x * .98)].astype('f4')))['t_hit'].numpy()
        out += np.where(np.isfinite(h), np.clip(h / reach, 0, 1) ** .7, 1) / n
    return out

def repaint(P, ks, T, Z):
    """The body's skin without the muscles painted on it: its own colors evened out over the surface, then warmth, light and small features for this body."""
    from PIL import Image
    from scipy.ndimage import distance_transform_edt, gaussian_filter as blur
    g = lambda n: raw('skin.m.' + n)
    src = g('src').astype(int); uv = g('uv').reshape(-1, 2) / 65535; F2 = g('idx').reshape(-1, 3).astype(int)
    im = np.asarray(Image.open(OUT + 'skin.m.webp').convert('RGB')).astype(float) / 255; nm = np.asarray(Image.open(OUT + 'skin.m.normal.webp').convert('RGB')).astype(float) / 255; S = len(im)
    px = lambda a: a[(uv[:, 1] * S).astype(int).clip(0, S - 1), (uv[:, 0] * S).astype(int).clip(0, S - 1)]
    soft = np.stack([blur(im[..., c], 2) for c in range(3)], -1); dark = im.max(2) - im.min(2) < .12; dark = blur(dark.astype(float), 2) > .02
    # one color per point: heavily evened out over the mesh, seams and all; the underwear does not count
    n = len(P); w = np.bincount(src, ~px(dark) * 1., n); col = np.stack([np.bincount(src, px(soft)[:, c] * ~px(dark), n) for c in range(3)], 1); L = laplace(T, n); L = L * .5 + sp.eye(n) * .5
    body = 1 - ks > .5; w *= .02 + .98 * body
    col *= (.02 + .98 * body)[:, None]
    for _ in range(260): w, col = L @ w, L @ col
    col /= np.maximum(w, 1e-9)[:, None]; mean = col[body].mean(0); col = mean + (col - mean) * .55
    # warmer where skin is thin or folds, paler on top of the chest
    N = normals(P, T); J = new['average'][2]; warm = np.zeros(n)
    for s in ('left', 'right'):
        for b, r, back in (('LowerArm', .055, True), ('LowerLeg', .06, False), ('UpperArm', .07, None)):
            d = np.linalg.norm(P - J[s + b], axis=1); warm = np.maximum(warm, np.exp(-(d / (r * 1.25)) ** 2) * (1 if back is None else .5 + .5 * np.clip(-N[:, 2] if back else N[:, 2], 0, 1)))
    ao = light(P, T, 128, .14); wide = P.copy()
    for _ in range(60): wide = L @ wide
    form = ((P - wide) * N).sum(1) * body; shade = (1 - .22 * (1 - ao.clip(.3, 1))) * (1 + (form * 14).clip(-.07, .05)); up = N[:, 1].clip(-1, 1)
    for _ in range(6): shade = L @ shade
    col = col * shade[:, None] * (1 + .025 * up)[:, None] * (1 - warm[:, None] * [.0, .055, .06])
    # nipples and navel, where the shape has them
    from mh import target as t_
    front = lambda x, y: (lambda c: c[np.argmax(P[c, 2])])(np.flatnonzero(np.hypot(P[:, 0] - x, P[:, 1] - y) < .012))
    tip = np.linalg.norm(t_('breast/nipple-size-incr'), axis=1)[used]; at = [Z[(tip > tip.max() * .6) & (Z[:, 0] * x > 0)].mean(0) for x in (1, -1)]
    nav = np.linalg.norm(t_('stomach/stomach-navel-in'), axis=1)[used]; navel = Z[nav > nav.max() * .6].mean(0)
    print('nipples', np.round(at, 3).tolist(), 'navel', navel.round(3))
    # per pixel
    out = np.zeros((S, S, 7)); hit = np.zeros((S, S), bool); val = np.c_[col[src], P[src], (1 - ks)[src]]; q = uv * S
    for f in F2:
        a = q[f]; lo = np.floor(a.min(0) - 1).astype(int).clip(0, S - 1); hi = np.ceil(a.max(0) + 1).astype(int).clip(0, S - 1); y, x = np.mgrid[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1] + .5
        d = (a[1, 1] - a[2, 1]) * (a[0, 0] - a[2, 0]) + (a[2, 0] - a[1, 0]) * (a[0, 1] - a[2, 1])
        if abs(d) < 1e-9: continue
        u = ((a[1, 1] - a[2, 1]) * (x - a[2, 0]) + (a[2, 0] - a[1, 0]) * (y - a[2, 1])) / d; v = ((a[2, 1] - a[0, 1]) * (x - a[2, 0]) + (a[0, 0] - a[2, 0]) * (y - a[2, 1])) / d; r = 1 - u - v; m = (u > -.02) & (v > -.02) & (r > -.02); yy, xx = np.nonzero(m)
        out[yy + lo[1], xx + lo[0]] = u[m][:, None] * val[f[0]] + v[m][:, None] * val[f[1]] + r[m][:, None] * val[f[2]]; hit[yy + lo[1], xx + lo[0]] = True
    i = distance_transform_edt(~hit, return_distances=False, return_indices=True); out = out[i[0], i[1]]; paint, at3, m = out[..., :3], out[..., 3:6], ss(out[..., 6], .15, .85)
    for c in at:
        d = np.linalg.norm((at3 - c) * [1, 1.15, .6], axis=-1); paint = paint * (1 - (1 - ss(d, .008, .0145))[..., None] * [.10, .24, .22]) * (1 - (1 - ss(d, .002, .005))[..., None] * .10)
    d = np.hypot((at3[..., 0] - navel[0]) * 1.5, at3[..., 1] - navel[1]) + (at3[..., 2] < 0) * 9; paint = paint * (1 - (1 - ss(d, .002, .010))[..., None] * [.26, .36, .36])
    rng = np.random.default_rng(2); grain = blur(rng.normal(size=(S, S)), 7); grain /= grain.std(); paint = paint * (1 + .012 * grain[..., None])   # a little life, as brushed on
    wear = blur(((im.max(2) - im.min(2) < .12) & (im.max(2) < .5)).astype(float), .7)[..., None]; k = m[..., None]
    done = im * (1 - k) + (paint * (1 - wear) + im * wear) * k
    k = k * (1 - wear * .8); nm = nm * (1 - k) + np.array([.5, .5, 1]) * k
    save = lambda a, n, q: Image.fromarray((a.clip(0, 1) * 255).round().astype('u1')).save(OUT + n + '.webp', quality=q, method=4)
    save(done, 'skin.m', 90); save(nm, 'skin.m.normal', 88)
    real = hit & (done.max(2) - done.min(2) > .12); meta['skinMean']['m'] = [round(float(x), 4) for x in done[real].mean(0)]

if __name__ == '__main__':
    new = {k: make(k) for k in MIX}; S = Store()
    if len(sys.argv) > 1:
        import open3d as o3d
        for k, v in new.items(): o3d.io.write_triangle_mesh(f'{sys.argv[1]}/{k}.new.ply', o3d.geometry.TriangleMesh(o3d.utility.Vector3dVector(v[1]), o3d.utility.Vector3iVector(v[5])))
    Z, P, _, _, ks, T = new['average']; SRC = raw('skin.m.src'); repaint(P, ks, T, Z)
    for n, s in sec.items():
        a = raw(n)
        if n == 'pos.average': S.put('pos.modeled', a, PS)   # what hair and ready-made outfits were made on
        k = n.split('.')[-1]
        if n == 'skin.m.ao': a = np.round((a / 255 * ks[SRC] + light(P, T)[SRC] * (1 - ks[SRC])) * 255).astype('u1')
        if n in ('pos.' + k, 'skin.m.pos.' + k) and k in new: a = i16(new[k][n.startswith('skin')], PS).ravel()
        S.put(n, a, s.get('s'))
    for k, v in new.items(): meta['bodies']['body.' + k]['joints'] = {b: [round(float(x), 4) for x in q] for b, q in v[2].items()}
    meta['sections'] = S.sec; json.dump(meta, open(OUT + 'body.json', 'w'), separators=(',', ':')); open(OUT + 'body.bin', 'wb').write(S.blob)
