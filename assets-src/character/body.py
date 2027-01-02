"""The base body: torso, arms and legs as grids of rings laid on the source body, with the same ring on both sides of every seam."""
import numpy as np
from scipy.spatial import cKDTree
from mesh import Surface, clip, loops, strip, unit, welded, compact

AROUND = 20        # points around the torso; 0 is the front, 5 her left, 10 the back
ARM, LEG = 10, 14  # points around an arm and a leg
MIRROR = np.array([-1, 1, 1])
ROWS = [None, 0.560, 0.585, 0.610, 0.635, 0.658, 0.678, 0.698, 0.718, 0.738, 0.757, 0.775, 0.792]
NECK = 0.8130      # the seam of the neck
HOLE = [(5, 12), (4, 12), (4, 11), (4, 10), (4, 9), (5, 9), (6, 9), (6, 10), (6, 11), (6, 12)]  # torso points around the arm: top, front, bottom, back


def ring(surface, center, normal, up, count, start=0.0, turn=1, reach=0.12, angles=None):
    """Points where rays from a center, in the plane across `normal`, leave the surface. The first goes along `up`."""
    normal = unit(normal)
    u = unit(np.asarray(up, float) - normal * np.dot(up, normal))
    v = np.cross(normal, u) * turn
    out = []
    for k in range(count):
        a = start + 2 * np.pi * k / count if angles is None else angles[k]
        way = u * np.cos(a) + v * np.sin(a)
        d = surface.first(center, way, reach)
        out.append(center + way * (np.nan if d is None else d))
    out = np.array(out)
    bad = np.isnan(out[:, 0])
    if bad.any():  # a ray that slipped through takes the radius of its neighbours
        r = np.linalg.norm(out - center, axis=1)
        good = np.nonzero(~bad)[0]
        for k in np.nonzero(bad)[0]:
            near = good[np.argsort(np.minimum((good - k) % count, (k - good) % count))[:2]]
            a = start + 2 * np.pi * k / count if angles is None else angles[k]
            out[k] = center + (u * np.cos(a) + v * np.sin(a)) * r[near].mean()
    return out


def slice_center(points, tris, y, keep):
    p = points[tris]
    a, b = p, np.roll(p, -1, 1)
    cross = (a[..., 1] - y) * (b[..., 1] - y) < 0
    k = (y - a[..., 1]) / np.where(cross, b[..., 1] - a[..., 1], 1)
    at = (a + (b - a) * k[..., None])[cross]
    at = at[keep(at)]
    lo, hi = at.min(0), at.max(0)
    return (lo + hi) / 2


class Parts(dict):
    def add(self, name, points, tris):
        self[name] = compact(np.asarray(points, float), np.asarray(tris, int))


def names_at(points, tris, names):
    out = np.full(len(points), '', dtype=names.dtype)
    for t, n in zip(tris, names):
        out[t] = n
    return out


def build(mesh, skin, lead):
    """`skin` = (points, tris) of the source body, `lead` = the bone each triangle follows most."""
    points, tris = skin
    joints = mesh['joints']
    limb = np.char.find(lead.astype(str), 'Arm') >= 0
    for n in ('Forearm', 'Hand', 'Fingers', 'Thumb'):
        limb |= np.char.startswith(lead.astype(str), n)
    whole = Surface(mesh['points'], mesh['tris'])  # with the head: the neck is there
    trunk = Surface(points, tris[~limb])
    arms = Surface(points, tris)

    # Arms (her left; the right is its mirror).
    shoulder, elbow, wrist, fingers = (joints[f'{n}.L'] for n in ('UpperArm', 'Forearm', 'Hand', 'Fingers'))
    upper, lower = unit(elbow - shoulder), unit(wrist - elbow)
    way = unit(upper + np.array([1.6, 0.1, 0]))  # the cut at the shoulder leans, as a sleeve does
    rings = []
    root = shoulder + np.array([0.004, -0.008, 0])
    arm_steps = [(root, way), (shoulder + upper * 0.010, unit(upper * 0.5 + way)), (shoulder + upper * 0.026, unit(upper * 1.5 + way * 0.5)), *[(shoulder + upper * s, upper) for s in (0.048, 0.072, 0.096)],
                 (elbow, unit(upper + lower)), *[(elbow + lower * s, lower) for s in (0.018, 0.042, 0.072, 0.104)], (wrist - lower * 0.006, lower)]
    for i, (center, normal) in enumerate(arm_steps):
        # The joint is not always the middle of the limb: further down, a few passes find it.
        for _ in range(1 if i < 4 else 4):
            got = ring(arms, center, normal, [0, 1, 0], ARM)
            center = (got.max(0) + got.min(0)) / 2
        rings.append(got)
    arm = np.array(rings)

    # Torso.
    torso = np.full((len(ROWS), AROUND, 3), np.nan)
    for r, y in enumerate(ROWS):
        if y is None:
            continue
        center = np.array([0, y, slice_center(points, tris[~limb], y, lambda p: np.abs(p[:, 0]) < 0.03)[2]])
        for k in range(AROUND // 2 + 1):
            a = 2 * np.pi * k / AROUND
            d = unit([np.sin(a) * 1.25, 0, np.cos(a)])
            got = trunk.first(center, d, 0.2)
            if got is not None:
                torso[r, k] = center + d * got
    for (k, r), at in zip(HOLE, arm[0]):
        torso[r, k] = at
    # The bottom of the torso: the line where the legs start, from the front over the hip to the back.
    hip = joints['Thigh.L']
    line = {0: 0.512, 1: 0.518, 2: 0.527, 3: 0.535, 4: 0.541, 5: 0.543, 6: 0.540, 7: 0.530, 8: 0.518, 9: 0.508, 10: 0.504}
    for k, y in line.items():
        center = np.array([0, y, 0.006])
        a = 2 * np.pi * k / AROUND
        d = unit([np.sin(a) * 1.25, 0, np.cos(a)])
        torso[0, k] = center + d * trunk.first(center, d, 0.2)
    torso[:, 0, 0] = torso[:, 10, 0] = 0
    # Under the body, from the front to the back.
    under = []
    for z in (0.35, 0.0, -0.35):
        x = np.array([0, 0.45, hip[2] + z * 0.07])
        got = whole.tree.ray_cast(x, (0, 1, 0), 0.2)
        under.append(np.array([0, got[0][1] if got[0] is not None else 0.492, x[2]]))
    under = np.array(under)

    # The neck's seam, and a ring between it and the shoulders.
    center = np.array([0, NECK, slice_center(mesh['points'], mesh['tris'], NECK, lambda p: (np.abs(p[:, 0]) < 0.02) & (np.abs(p[:, 2]) < 0.06))[2]])
    seam = ring(whole, center, [0, 1, 0], [0, 0, 1], AROUND, reach=0.08)
    seam = fill(seam)
    base = seam * 0.55 + torso[12] * 0.45
    torso = np.concatenate([torso, [base, seam]])
    for r in range(1, len(torso)):
        for k in range(AROUND // 2 + 1):
            if np.isnan(torso[r, k, 0]) and not inside_hole(r, k):
                near = [torso[r, q] for q in (k - 1, k + 1) if not np.isnan(torso[r, q, 0])]
                torso[r, k] = np.mean(near, 0) if near else (torso[r - 1, k] + torso[r + 1, k]) / 2

    # Her left leg: fourteen columns, the last three between the legs.
    ankle = joints['Foot.L']
    legs = [np.concatenate([torso[0, :11], under[::-1]])]
    first = legs[0]
    heights = [0.478, 0.450, 0.415, 0.380, 0.350, 0.325, 0.305, 0.283, 0.255, 0.222, 0.185, 0.145, 0.110, 0.088]
    bare = Surface(points, tris[(points[tris][..., 0] > 0.0005).all(1)])
    even = np.radians(90 + (np.arange(LEG) - 5) * 360 / LEG)
    for i, y in enumerate(heights):
        c = slice_center(points, tris, y, lambda p: p[:, 0] > 0.001)
        bent = np.unwrap(np.arctan2(first[:, 0] - c[0], first[:, 2] - c[2]))
        bent += 2 * np.pi * np.round((even[5] - bent[5]) / (2 * np.pi))
        k = min(1, (i + 1) / 4)
        legs.append(fill(ring(bare, c, [0, 1, 0], [0, 0, 1], LEG, angles=bent * (1 - k) + even * k)))
    return assemble(torso, arm, np.array(legs), whole)


def inside_hole(r, k):
    return k == 5 and r in (10, 11)


def fill(ring):
    """Gaps in a closed ring, filled from both sides."""
    good = np.nonzero(~np.isnan(ring[:, 0]))[0]
    n = len(ring)
    at = np.concatenate([good - n, good, good + n])
    return np.stack([np.interp(np.arange(n), at, np.tile(ring[good, c], 3)) for c in range(3)], 1)


def assemble(torso, arm, legs, surface):
    """One closed-up mesh of quads (as triangles), each with the name of its part."""
    points, index, tris, names, cells = [], {}, [], [], []

    def put(key, at):
        if key not in index:
            index[key] = len(points)
            points.append(at)
        return index[key]

    def quad(a, b, c, d, name, cell):  # counter-clockwise from outside
        if len({a, b, c, d}) < 4:
            return
        # Across the shorter way, so that a bent quad folds where the body does.
        p = [points[i] for i in (a, b, c, d)]
        short = np.linalg.norm(p[0] - p[2]) <= np.linalg.norm(p[1] - p[3])
        tris.extend([(a, b, c), (a, c, d)] if short else [(a, b, d), (b, c, d)])
        names.extend([name, name])
        cells.extend([cell, cell])

    def t(r, k, side):
        k = k if side > 0 or k in (0, 10) else -k
        return put(('t', r, k), torso[r, abs(k)] * (1 if k >= 0 else MIRROR))

    hole = {at: i for i, at in enumerate(HOLE)}
    for side in (1, -1):
        m = 1 if side > 0 else MIRROR
        s = 'L' if side > 0 else 'R'
        face = lambda a, b, c, d, n, cell: quad(*((a, b, c, d) if side > 0 else (a, d, c, b)), n, cell)
        for r in range(len(torso) - 1):
            for k in range(AROUND // 2):
                if k in (4, 5) and 9 <= r < 12:
                    continue
                face(t(r, k, side), t(r, k + 1, side), t(r + 1, k + 1, side), t(r + 1, k, side), 'torso', ('torso', s, r, k))
        back = {i: at for at, i in hole.items()}
        a = lambda r, i: t(back[i][1], back[i][0], side) if r == 0 else put(('a', s, r, i), arm[r, i] * m)
        for r in range(len(arm) - 1):
            for i in range(ARM):
                face(a(r, (i + 1) % ARM), a(r + 1, (i + 1) % ARM), a(r + 1, i), a(r, i), f'arm.{s}', ('arm', s, r, i))
        g = lambda r, i: (t(0, i, side) if i <= 10 else put(('u', i), legs[0, i])) if r == 0 else put(('l', s, r, i), legs[r, i] * m)
        for r in range(len(legs) - 1):
            for i in range(LEG):
                face(g(r + 1, i), g(r + 1, (i + 1) % LEG), g(r, (i + 1) % LEG), g(r, i), f'leg.{s}', ('leg', s, r, i))
    points, tris, names = np.array(points), np.array(tris), np.array(names)
    fixed = {v for key, v in index.items() if (key[0] == 't' and key[1] == len(torso) - 1) or (key[0] == 'a' and key[2] == len(arm) - 1) or (key[0] == 'l' and key[2] == len(legs) - 1)}
    points = relax(points, tris, fixed, surface)
    # Where the legs join, the rings pinch: even them out in front into one smooth hip, like a doll's.
    near = [set() for _ in points]
    for t in tris:
        for v in t:
            near[v] |= set(t) - {v}
    soft = np.clip(1 - np.abs(points[:, 1] - 0.487) / 0.058, 0, 1) ** 0.5 * (np.char.find(names_at(points, tris, names), 'arm') < 0) * np.clip((points[:, 2] + 0.012) / 0.03, 0, 1)  # only in front: behind it is her own shape
    for _ in range(14):
        mean = np.array([points[list(n)].mean(0) for n in near])
        points = points + (mean - points) * (0.5 * soft)[:, None]
        mean = np.array([points[list(n)].mean(0) for n in near])
        points = points - (mean - points) * (0.47 * soft)[:, None]  # and back out, so that it does not get thinner
    return dict(points=points, tris=tris, names=names, index=index, cells=cells, size=(len(torso), len(arm), len(legs)))


def relax(points, tris, fixed, surface, rounds=6, share=0.35):
    """Evens the grid out while it stays on the source's surface. Both sides stay mirrors of each other."""
    near = [set() for _ in points]
    for a, b, c in tris:
        near[a] |= {b, c}
        near[b] |= {a, c}
        near[c] |= {a, b}
    other = cKDTree(points).query(points * MIRROR)[1]
    left = [i for i in range(len(points)) if points[i, 0] >= 0]
    for _ in range(rounds):
        mean = np.array([points[list(n)].mean(0) for n in near])
        moved = points.copy()
        for i in left:
            if i not in fixed:
                to = points[i] * (1 - share) + mean[i] * share
                got = surface.nearest(to, 0.03)
                moved[i] = got[0] if got else to
            if other[i] == i:
                moved[i, 0] = 0
            else:
                moved[other[i]] = moved[i] * MIRROR
        points = moved
    return points
