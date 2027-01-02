"""Small mesh helpers for rebuilding characters: rays, planar cuts, loops and strips between loops. Points are in source units (1 = her height)."""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Surface:
    """A mesh to measure: first hit of a ray, last hit of a ray, nearest point."""

    def __init__(self, points, tris):
        self.points, self.tris = np.asarray(points, float), np.asarray(tris, int)
        self.tree = BVHTree.FromPolygons([Vector(p) for p in self.points], [tuple(int(i) for i in t) for t in self.tris])

    def first(self, origin, way, reach=1.0):
        hit = self.tree.ray_cast(Vector(origin), Vector(way), reach)
        return None if hit[0] is None else hit[3]

    def last(self, origin, way, reach=1.0):
        """The outermost hit: looked for from outside, back towards the origin."""
        o, d = np.asarray(origin, float), unit(way)
        hit = self.tree.ray_cast(Vector(o + d * reach), Vector(-d), reach)
        return None if hit[0] is None else reach - hit[3]

    def nearest(self, point, reach=1.0):
        hit = self.tree.find_nearest(Vector(point), reach)
        return None if hit[0] is None else (np.array(hit[0]), np.array(hit[1]), hit[2])


def weld(points, digits=6):
    """Ids of points, the same for points in the same place."""
    _, ids = np.unique(np.round(points, digits), axis=0, return_inverse=True)
    return ids.ravel()


def welded(points, tris, digits=6):
    ids = weld(points, digits)
    first = np.zeros(ids.max() + 1, int)
    first[ids[::-1]] = np.arange(len(ids))[::-1]
    t = ids[tris]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return np.asarray(points)[first], t


def compact(points, tris):
    used, index = np.unique(tris, return_inverse=True)
    return np.asarray(points)[used], index.reshape(-1, 3)


def clip(points, tris, value):
    """The part of a mesh where `value` (one number a point) is above 0, cut straight through the triangles."""
    points, made, out = [*points], {}, []

    def between(a, b):
        key = (min(a, b), max(a, b))
        if key not in made:
            a, b = key
            k = value[a] / (value[a] - value[b])
            points.append(points[a] * (1 - k) + points[b] * k)
            made[key] = len(points) - 1
        return made[key]

    for t in tris:
        inside = [value[v] > 0 for v in t]
        if all(inside):
            out.append(tuple(t))
        elif any(inside):
            i = inside.index(True) if sum(inside) == 1 else inside.index(False)
            a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
            p, q = between(a, b), between(a, c)
            out += [(a, p, q)] if sum(inside) == 1 else [(p, b, c), (p, c, q)]
    points, tris = compact(np.array(points), np.array(out))
    return points, tris


def loops(tris):
    """The open edges of a welded mesh, as closed loops of points, in the direction of their triangles."""
    edges = {(a, b) for t in tris for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
    follow = {}
    for a, b in edges:
        if (b, a) not in edges:
            follow.setdefault(a, []).append(b)
    out = []
    while follow:
        start = next(iter(follow))
        loop, at = [start], start
        while True:
            to = follow[at].pop()
            if not follow[at]:
                del follow[at]
            if to == start:
                break
            loop.append(to)
            at = to
            if at not in follow:
                break
        out.append(loop)
    return out


def strip(a, b):
    """Triangles between two closed rings of points, given as lists of (id, point), that run the same way round."""
    pa, pb = np.array([p for _, p in a]), np.array([p for _, p in b])
    start = int(np.linalg.norm(pb - pa[0], axis=1).argmin())
    b = b[start:] + b[:start]
    pb = np.roll(pb, -start, 0)
    n, m, i, j, out = len(a), len(b), 0, 0, []
    while i < n or j < m:
        one = np.linalg.norm(pa[(i + 1) % n] - pb[j % m]) if i < n else 9
        two = np.linalg.norm(pb[(j + 1) % m] - pa[i % n]) if j < m else 9
        # Keep the two rings in step, so that no side is left with one long fan.
        one += 0.02 * max(0, (i + 1) / n - (j + 1) / m)
        two += 0.02 * max(0, (j + 1) / m - (i + 1) / n)
        if one <= two:
            out.append((a[i % n][0], a[(i + 1) % n][0], b[j % m][0]))
            i += 1
        else:
            out.append((a[i % n][0], b[(j + 1) % m][0], b[j % m][0]))
            j += 1
    return out


def turned(points, tris, ring):
    """Does a ring of ids run the way its strip needs? True when the triangles' open edge runs along it."""
    edges = {(a, b) for t in tris for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
    return sum((ring[i], ring[(i + 1) % len(ring)]) in edges for i in range(len(ring))) > len(ring) / 2


def normals(points, tris):
    p = points[tris]
    n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, tris[:, k], n)
    return unit(out)


def volume(points, tris):
    p = points[tris]
    return np.einsum('ij,ij->i', p[:, 0], np.cross(p[:, 1], p[:, 2])).sum() / 6


def decimate(points, tris, budget):
    """Fewer triangles for the same shape (Blender's collapse). Open edges stay where they are as well as they can."""
    import bpy
    mesh = bpy.data.meshes.new('d')
    mesh.from_pydata([tuple(p) for p in points * 100], [], [tuple(int(i) for i in t) for t in tris])
    thing = bpy.data.objects.new('d', mesh)
    bpy.context.scene.collection.objects.link(thing)
    step = thing.modifiers.new('d', 'DECIMATE')
    step.ratio = min(1, budget / len(tris))
    step.use_collapse_triangulate = True
    got = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    p = np.array([v.co for v in got.vertices]) / 100
    t = np.array([list(f.vertices) for f in got.polygons])
    thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    bpy.data.objects.remove(thing)
    return welded(p, t)


def trim(points, tris, keep):
    """Cuts a mesh along `keep(points) = 0`, a smooth function, so the new edge is the curve itself and not the grid."""
    points, made, out = [*np.asarray(points, float)], {}, []
    value = [*keep(np.array(points))]

    def between(a, b):
        key = (min(a, b), max(a, b))
        if key not in made:
            inside, outside = (a, b) if value[a] > 0 else (b, a)
            lo, hi = points[inside], points[outside]
            for _ in range(24):
                mid = (lo + hi) / 2
                if keep(mid[None])[0] > 0:
                    lo = mid
                else:
                    hi = mid
            points.append(lo)
            value.append(0.0)
            made[key] = len(points) - 1
        return made[key]

    for t in tris:
        t = [int(v) for v in t]
        inside = [value[v] > 0 for v in t]
        if all(inside):
            out.append(tuple(t))
        elif any(inside):
            i = inside.index(True) if sum(inside) == 1 else inside.index(False)
            a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
            p, q = between(a, b), between(a, c)
            out += [(a, p, q)] if sum(inside) == 1 else [(p, b, c), (p, c, q)]
    points, tris = compact(np.array(points), np.array(out))
    # Slivers at the cut: points almost on top of each other become one.
    for _ in range(3):
        e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
        d = np.linalg.norm(points[e[:, 0]] - points[e[:, 1]], axis=1)
        merge, used = np.arange(len(points)), set()
        for i in np.argsort(d):
            if d[i] > 0.0022:
                break
            a, b = e[i]
            if a in used or b in used:
                continue
            used |= {a, b}
            stay, go = (a, b) if abs(keep(points[a][None])[0]) < abs(keep(points[b][None])[0]) else (b, a)
            merge[go] = stay
        if not used:
            break
        tris = merge[tris]
        tris = tris[(tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])]
        points, tris = compact(points, tris)
    return points, tris


def split(points, tris, where):
    """Halves every edge whose two ends are both in `where`, and the triangles with it."""
    points, made, out = [*points], {}, []
    where = [*where]

    def mid(a, b):
        if not (where[a] and where[b]):
            return None
        key = (min(a, b), max(a, b))
        if key not in made:
            points.append((points[a] + points[b]) / 2)
            made[key] = len(points) - 1
        return made[key]
    for t in tris:
        t = [int(v) for v in t]
        m = [mid(t[k], t[(k + 1) % 3]) for k in range(3)]
        cut = sum(v is not None for v in m)
        if cut == 3:
            out += [(t[0], m[0], m[2]), (m[0], t[1], m[1]), (m[2], m[1], t[2]), (m[0], m[1], m[2])]
        elif cut == 1:
            k = next(k for k in range(3) if m[k] is not None)
            a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            out += [(a, m[k], c), (m[k], b, c)]
        else:
            out.append(tuple(t))
    return np.array(points), np.array(out)
