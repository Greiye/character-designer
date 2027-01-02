"""The head: the source's own face points, kept where they are, closed over the top into a bald head; ears as pieces of their own."""
import numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.spatial import ConvexHull, cKDTree
from mesh import Surface, compact, decimate, loops, unit, weld, welded

CENTER = np.array([0, 0.893, 0.0])
HAIR = 0.016  # how thick the hair lies on the skull


def is_ear(p):
    return (np.abs(p[:, 0]) > 0.0435) & (p[:, 2] < 0.0255) & (p[:, 1] > 0.855) & (p[:, 1] < 0.8935)


def is_eye(p):
    return (p[:, 2] > 0.03) & (np.abs(p[:, 0]) > 0.009) & (np.abs(p[:, 0]) < 0.0475) & (p[:, 1] > 0.867) & (p[:, 1] < 0.8945)


def is_brow(p):
    return (p[:, 2] > 0.03) & (np.abs(p[:, 0]) > 0.009) & (np.abs(p[:, 0]) < 0.0415) & (p[:, 1] >= 0.8945) & (p[:, 1] < 0.911)


def connected(tris, seed):
    """The triangles that hang together with the one at `seed`."""
    parent = np.arange(tris.max() + 1)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for a, b, c in tris:
        parent[find(a)] = find(b)
        parent[find(b)] = find(c)
    root = np.array([find(t[0]) for t in tris])
    return root == root[seed]


def feature_of(hair, whole):
    return on_face(hair['points'], hair['tris'], whole)


def features(hair, whole):
    """Splits what was cut off by color into hair, and eyes and brows. Eyes sit on the face; locks hang in front of it."""
    points, tris = welded(hair['points'], hair['tris'])
    return points, tris, on_face(points, tris, whole)


def on_face(points, tris, whole):
    mid = points[tris].mean(1)
    flag = is_eye(mid) | is_brow(mid)
    for i in np.nonzero(flag)[0]:
        d = np.linalg.norm(mid[i] - CENTER)
        hit = whole.first(CENTER, unit(mid[i] - CENTER), 0.3)
        flag[i] = hit is not None and abs(hit - d) < 1e-3
    return flag


def build(mesh, skin, hair, seam, pole=70):
    """`skin`, `hair` = the source cut by color. `seam` = the ring of points at the bottom of the neck."""
    whole = Surface(mesh['points'], mesh['tris'])
    hp, ht, flag = features(hair, whole)
    sp, st = welded(skin['points'], skin['tris'])
    top = sp[st][..., 1].min(1) > 0.79
    st = st[top]
    eyes = ht[flag]
    face = Surface(np.vstack([sp, hp]), np.vstack([st, eyes + len(sp)]))
    locks = Surface(hp, ht[~flag])

    # The source's own points that lie bare on the face, seen from the middle of the head.
    p = mesh['points'][np.unique(weld(mesh['points']), return_index=True)[1]]
    p = p[(p[:, 1] > 0.822) & (p[:, 1] < 0.935) & (p[:, 2] > -0.03)]
    keep = []
    for q in p:
        d = np.linalg.norm(q - CENTER)
        hit = whole.first(CENTER, unit(q - CENTER), 0.3)
        on = face.nearest(q)
        off = locks.nearest(q)
        bare = on and np.linalg.norm(on[0] - q) < 1e-4 and (not off or np.linalg.norm(off[0] - q) > 0.0022)
        keep.append(bool(bare and hit is not None and abs(hit - d) < 4e-4 and not is_ear(q[None])[0]))
    known = p[np.array(keep)]
    # The neck leaves the head along this ring, on the source's crease under the jaw.
    turn = 2 * np.pi * np.arange(20) / 20
    throat = np.stack([0.0245 * np.sin(turn), 0.8395 - 0.0105 * np.cos(turn), 0.006 + 0.029 * np.cos(turn)], 1)
    def reach(q):
        d = face.first(CENTER, unit(q - CENTER), 0.1)
        return d if d and abs(d - np.linalg.norm(q - CENTER)) < 0.012 else None
    throat = np.array([CENTER + unit(q - CENTER) * (reach(q) or np.linalg.norm(q - CENTER)) for q in throat])
    throat = (throat + throat[-np.arange(20) % 20] * [-1, 1, 1]) / 2

    def inside(ways, room=1.25):
        down = np.where(ways[:, 1] < -0.2, -ways[:, 1], 1e-9)
        x, z = ways[:, 0] / down, ways[:, 2] / down
        rim = unit(throat - CENTER)
        rx, rz = rim[:, 0] / -rim[:, 1], rim[:, 2] / -rim[:, 1]
        mid = (rz.max() + rz.min()) / 2
        return (ways[:, 1] < -0.2) & ((x / rx.max()) ** 2 + ((z - mid) / (rz.max() - mid)) ** 2 < room)
    known = known[~inside(unit(known - CENTER))]

    # A smooth radius for the rest: the face where it is known, under the hair elsewhere.
    n = 420
    k = np.arange(n) + 0.5
    phi, theta = np.arccos(1 - 2 * k / n), np.pi * (1 + 5 ** 0.5) * k
    ways = np.stack([np.cos(theta) * np.sin(phi), np.cos(phi), np.sin(theta) * np.sin(phi)], 1)
    ways = np.vstack([ways, ways * [-1, 1, 1]])
    kd, kr = unit(known - CENTER), np.linalg.norm(known - CENTER, axis=1)
    far = cKDTree(np.vstack([kd, kd * [-1, 1, 1]])).query(ways)[0]
    sample, radius = [], []
    for w, f in zip(ways, far):
        if f < 0.45 or w[1] < -0.45:
            continue
        r = locks.last(CENTER, w, 0.3) if w[1] > 0.25 or w[2] < 0 else None
        r = min(r, 0.118) - HAIR if r else None
        if r and w[1] > -0.25:
            sample.append(w)
            radius.append(r)
    # Nape and bun: a plain round back, as deep as the head is high.
    sample, radius = np.array(sample), np.array(radius)
    both = lambda a: np.vstack([a, a * [-1, 1, 1]])
    shape = RBFInterpolator(np.vstack([both(kd), both(sample)]), np.concatenate([kr, kr, radius, radius]), kernel='thin_plate_spline', smoothing=np.concatenate([np.full(len(kd) * 2, 1e-4), np.full(len(sample) * 2, 0.5)]), neighbors=60)

    k = np.arange(pole * 2) + 0.5
    phi, theta = np.arccos(1 - k / pole), np.pi * (1 + 5 ** 0.5) * k
    dome = np.stack([np.cos(theta) * np.sin(phi), np.cos(phi), np.sin(theta) * np.sin(phi)], 1)
    dome = dome[cKDTree(kd).query(dome)[0] > 0.16]
    cap = CENTER + dome * shape(dome)[:, None]
    cap = cap[~inside(dome, 1.5)]
    points = np.vstack([throat, known, cap])
    hull = ConvexHull(unit(points - CENTER)).simplices
    a, b, c = (points[hull[:, i]] for i in range(3))
    flip = np.einsum('ij,ij->i', np.cross(b - a, c - a), (a + b + c) / 3 - CENTER) < 0
    hull[flip] = hull[flip][:, ::-1]
    hull = hull[(hull >= 20).any(1)]  # open where the neck goes in
    tris = settle(points, hull, face, 20 + len(known))
    edge = list(range(20))
    return dict(points=points, tris=tris, edge=edge, known=len(known), shape=shape, eyes=(hp, eyes), eye_tris=hair['tris'][feature_of(hair, whole)], hair=(hp, ht[~flag]), skin=(sp, st), loops=[len(l) for l in loops(tris)])


def settle(points, tris, face, known):
    """Turns edges between face points the way the source's own surface folds."""
    tris = [list(map(int, t)) for t in tris]
    way = unit(points - CENTER)
    gap = lambda a, b: max(np.linalg.norm(face.nearest(points[a] * k + points[b] * (1 - k))[0] - (points[a] * k + points[b] * (1 - k))) for k in (0.3, 0.5, 0.7))
    for _ in range(6):
        edges, turned = {}, 0
        for i, t in enumerate(tris):
            for k in range(3):
                edges[(t[k], t[(k + 1) % 3])] = i
        done = set()
        for (a, b), i in edges.items():
            j = edges.get((b, a))
            if a > b or j is None or i in done or j in done or max(a, b) >= known:
                continue
            c = next(v for v in tris[i] if v not in (a, b))
            d = next(v for v in tris[j] if v not in (a, b))
            if max(c, d) >= known or (c, d) in edges or (d, c) in edges:
                continue
            side = lambda p, q, r: np.dot(np.cross(way[q] - way[p], way[r] - way[p]), way[p])
            if side(c, a, d) <= 1e-5 or side(c, d, b) <= 1e-5 or gap(c, d) > gap(a, b) - 1e-5:
                continue
            tris[i], tris[j] = [c, a, d], [c, d, b]
            done |= {i, j}
            turned += 1
        if not turned:
            break
    return np.array(tris)


def smooth_edge(points, tris, rounds=3, share=0.5):
    """Evens out the open edges of a cut piece."""
    points = points.copy()
    for loop in loops(tris):
        for _ in range(rounds):
            at = points[loop]
            points[loop] = at * (1 - share) + (np.roll(at, 1, 0) + np.roll(at, -1, 0)) / 2 * share
    return points


def close_onto(points, tris, under, deep=0.0015, far=0.03):
    """A shell closed against what lies under it: every open edge gets a wall down to just inside that surface."""
    points, tris = [*points], [tuple(t) for t in tris]
    for loop in loops(np.array(tris)):
        at = np.array([points[v] for v in loop])
        if len(loop) < 3:
            continue
        foot = []
        for p in at:
            got = under.nearest(p, 1.0)
            inward = got[0] - got[1] * deep
            d = np.linalg.norm(inward - p)
            foot.append(inward if d < far else p + (inward - p) * far / d)
        base = len(points)
        points += foot
        n = len(loop)
        for i in range(n):
            a, b = loop[i], loop[(i + 1) % n]
            tris += [(b, a, base + i), (b, base + i, base + (i + 1) % n)]
    return np.array(points), np.array(tris)


def ears(skin, under):
    """Each ear as a shell, its open side pulled a little into the head."""
    points, tris = skin
    out = {}
    for side, s in (('L', 1), ('R', -1)):
        mid = points[tris].mean(1)
        mine = tris[is_ear(mid) & (mid[:, 0] * s > 0)]
        best = max((connected(mine, i) for i in range(0, len(mine), 7)), key=np.sum)
        p, t = compact(points, mine[best])
        out[side] = close_onto(smooth_edge(p, t, 2), t, under, 0.002)
    return out


def hairpiece(points, tris, under, budget=950):
    """The hair as one closed shell over the bald head."""
    mid = points[tris].mean(1)
    tris = tris[~((mid[:, 1] < 0.813) & (mid[:, 2] > -0.045))]  # the straps on the shoulders have its color
    groups, left = [], np.arange(len(tris))
    while len(left):
        g = connected(tris[left], 0)
        if g.sum() > 25:
            groups.append(tris[left[g]])
        left = left[~g]
    points, tris = compact(points, np.vstack(groups))
    points = smooth_edge(points, tris)
    points, tris = decimate(points, tris, budget)
    return close_onto(points, tris, under)
