"""Clothes over the base body: a tank top made from the body's own grid, and trousers and boots from the source with new, closed hems."""
import numpy as np
from scipy.spatial import cKDTree
from head import close_onto, smooth_edge
from mesh import Surface, compact, decimate, loops, normals, split, trim, unit, welded

HEM = 0.593


def tank_edge(p):
    """Above 0 inside the tank top: a hem, two armholes and a scooped neck, all smooth curves."""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    front = np.clip((z - 0.005) / 0.03, 0, 1)
    scoop = np.sqrt((x / 0.0365) ** 2 + ((y - 0.818) / (0.036 + 0.014 * front)) ** 2) - 1
    arm = np.sqrt(((x - 0.1005) / 0.046) ** 2 + ((y - 0.780) / 0.054) ** 2) - 1
    return np.minimum(np.minimum(scoop * 0.036, arm * 0.046), y - HEM)


def tank(base, donor):
    """`base` = the body's whole grid; `donor` = the source's top, for how far it stands off the waist."""
    tris = base['tris'][np.isin(base['names'], ['torso'])]
    points, tris = compact(base['points'], tris)
    n = normals(base['points'], base['tris'])[np.unique(base['tris'][np.isin(base['names'], ['torso'])])]
    cloth = Surface(*donor)
    low = np.clip((0.668 - points[:, 1]) / 0.05, 0, 1)
    out = np.empty(len(points))
    for i, p in enumerate(points):
        hit = cloth.last(p - n[i] * 0.02, n[i], 0.05)
        out[i] = 0.0042 + 0.0045 * low[i]
        if hit is not None:
            out[i] = np.clip(hit - 0.02, out[i], 0.0042 + 0.013 * low[i])
    # Both sides the same, and no fold between the breasts: cloth spans it.
    other = cKDTree(points).query(points * [-1, 1, 1])[1]
    out = (out + out[other]) / 2
    got = points + n * out[:, None]
    near = [set() for _ in got]
    for a, b, c in tris:
        near[a] |= {b, c}
        near[b] |= {a, c}
        near[c] |= {a, b}
    for _ in range(3):
        for i in np.nonzero((np.abs(points[:, 0]) < 0.024) & (points[:, 2] > 0.05) & (points[:, 1] < 0.75) & (points[:, 1] > 0.66))[0]:
            mean = got[list(near[i])].mean(0)
            got[i, 2] = max(got[i, 2], mean[2])
    got, tris = split(got, tris, got[:, 1] > 0.738)  # finer where the straps and the neck are cut
    got, tris = trim(got, tris, tank_edge)
    return close_onto(got, tris, Surface(base['points'], base['tris']), deep=0.0008, far=0.008)



def clear(points, tris, body, low, high, gap=0.0035, rounds=8, most=0.011):
    """Moves cloth that lies just under the skin out over it, straight along the skin's own direction."""
    n = normals(body['points'], body['tris'])
    mid = body['points'][body['tris']]
    k = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]], float)
    k /= k.sum(1, keepdims=True)
    spots, ways = np.einsum('ka,taj->tkj', k, mid).reshape(-1, 3), unit(np.einsum('ka,taj->tkj', k, n[body['tris']]).reshape(-1, 3))
    on = (spots[:, 1] > low) & (spots[:, 1] < high) & ((np.abs(spots[:, 0]) > 0.026) | (spots[:, 1] > 0.5))  # between the thighs there is no room
    start = points
    for _ in range(rounds):
        cloth, move = Surface(points, tris), np.zeros((len(points), 3))
        far = np.zeros(len(points))
        for s, w in zip(spots[on], ways[on]):
            over = cloth.tree.ray_cast(tuple(s + w * gap * 0.9), tuple(w), 0.06)
            if over[0] is not None:
                continue
            under = cloth.tree.ray_cast(tuple(s + w * gap * 0.9), tuple(-w), 0.03)
            if under[0] is None:
                continue
            for v in tris[under[2]]:
                if under[3] > far[v]:
                    far[v], move[v] = under[3], w * under[3]
        if not far.any():
            break
        moved = points + move - start
        points = start + moved * np.minimum(1, most / np.maximum(np.linalg.norm(moved, axis=1), 1e-9))[:, None]
    print('cloth cleared in', _ + 1, 'rounds, last', int((far > 0).sum()))
    return points


def off(points, body, gap, reach=0.04, rounds=2):
    """Moves points that lie too close to the body, or in it, out to `gap`."""
    points = points.copy()
    for _ in range(rounds):
        for i, p in enumerate(points):
            got = body.nearest(p, reach)
            if got:
                d = np.dot(p - got[0], got[1])
                if d < gap:
                    points[i] = p + got[1] * (gap - d)
    return points


def cover(points, tris, base, low, high, gap=0.003, rounds=8):
    """Moves a garment out wherever the body, between two heights, would come through its triangles."""
    p, t = base['points'], base['tris']
    c = p[t]
    spots = np.vstack([p, c.mean(1), (c[:, 0] + c[:, 1]) / 2, (c[:, 1] + c[:, 2]) / 2, (c[:, 2] + c[:, 0]) / 2])
    spots = spots[(np.abs(spots[:, 0]) < 0.13) & (spots[:, 1] > low) & (spots[:, 1] < high)]
    for _ in range(rounds):
        cloth, move = Surface(points, tris), np.zeros(len(points))
        way = np.zeros_like(points)
        for s in spots:
            got = cloth.nearest(s, 0.05)
            if got is None:
                continue
            d = np.dot(s - got[0], got[1]) + gap
            for v in tris[got[2]] if d > 0 else ():
                if d > move[v]:
                    move[v], way[v] = d, got[1]
        if not move.any():
            break
        points = points + way * move[:, None]
    return points


def cargo(donor, base, budget=1250):
    body = Surface(base['points'], base['tris'][~np.char.startswith(base['names'], 'arm')])
    points, tris = welded(donor['points'], donor['tris'])
    # Flat cuts just inside the ragged ones.
    points, tris = trim(points, tris, lambda p: 0.5895 - p[:, 1])
    points = smooth_edge(points, tris, 4)
    points, tris = decimate(points, tris, budget)
    points = off(points, body, 0.005)
    legs = {'points': base['points'], 'tris': base['tris'][~np.char.startswith(base['names'], 'arm')]}
    legs['points'], legs['tris'] = compact(legs['points'], legs['tris'])
    points = clear(points, tris, legs, 0.20, 0.585)  # no skin through the cloth, even where a viewer shows the covered parts
    points, tris = [*points], [tuple(t) for t in tris]
    for loop in loops(np.array(tris)):
        at = np.array([points[v] for v in loop])
        n = len(loop)
        if at[:, 1].mean() > 0.4:  # the waist: up under the top, close to the body
            rows = []
            for y in (0.604, 0.618):
                row = []
                for p in at:
                    c = np.array([0, y, 0.018])
                    d = unit(np.array([p[0], 0, p[2] - c[2]]))
                    row.append(c + d * (body.first(c, d, 0.2) + 0.0035))
                rows.append(row)
            c = np.array([0, 0.617, 0.018])
            rows.append([c + (np.array(p) - c) * 0.93 for p in rows[-1]])
        else:  # the cuffs: rounded in, and up inside the leg
            m = at.mean(0)
            rows = [[m + (p - m) * k + np.array([0, h, 0]) for p in at] for k, h in ((0.86, -0.004), (0.74, 0.010))]
        last = loop
        for row in rows:
            new = list(range(len(points), len(points) + n))
            points += list(row)
            for i in range(n):
                a, b = last[i], last[(i + 1) % n]
                tris += [(b, a, new[i]), (b, new[i], new[(i + 1) % n])]
            last = new
    return np.array(points), np.array(tris)


def boots(donor, base, budget=640):
    points, tris = welded(donor['points'], donor['tris'])
    points, tris = trim(points, tris, lambda p: 0.1505 - p[:, 1])
    points = smooth_edge(points, tris, 4)
    points, tris = decimate(points, tris, budget)
    points = off(points, Surface(base['points'], base['tris']), 0.004, 0.03, 3)
    points = cover(points, tris, base, 0.088, 0.148)
    points, tris = [*points], [tuple(t) for t in tris]
    for loop in loops(np.array(tris)):
        at = np.array([points[v] for v in loop])
        m = at.mean(0)
        last, n = loop, len(loop)
        for k, y in ((1.0, 0.172), (0.9, 0.174), (0.86, 0.150)):
            new = list(range(len(points), len(points) + n))
            points += [np.array([m[0] + (p[0] - m[0]) * k, y, m[2] + (p[2] - m[2]) * k]) for p in at]
            for i in range(n):
                a, b = last[i], last[(i + 1) % n]
                tris += [(b, a, new[i]), (b, new[i], new[(i + 1) % n])]
            last = new
    return np.array(points), np.array(tris)
