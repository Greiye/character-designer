"""Moves the source's paint onto new parts: every pixel of the new picture takes the color of the nearest place on the source. Nothing is redrawn."""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy import ndimage
from scipy.spatial import cKDTree


class Source:
    """A painted mesh: its triangles, and for a point near it, the spot in its picture."""

    def __init__(self, points, tris, uv, picture, label):
        self.p, self.t, self.uv, self.picture, self.label = points, tris, uv, picture, label
        self.tree = BVHTree.FromPolygons([Vector(p) for p in points], [tuple(int(i) for i in t) for t in tris])

    def spot(self, tri, at):
        a, b, c = self.p[self.t[tri, 0]], self.p[self.t[tri, 1]], self.p[self.t[tri, 2]]
        v0, v1, v2 = b - a, c - a, at - a
        d = lambda x, y: np.einsum('ij,ij->i', x, y)
        den = d(v0, v0) * d(v1, v1) - d(v0, v1) ** 2
        den = np.where(np.abs(den) < 1e-16, 1, den)
        v = (d(v1, v1) * d(v2, v0) - d(v0, v1) * d(v2, v1)) / den
        w = (d(v0, v0) * d(v2, v1) - d(v0, v1) * d(v2, v0)) / den
        k = np.clip(np.stack([1 - v - w, v, w], 1), 0, 1)
        k /= k.sum(1, keepdims=True)
        return np.einsum('ij,ijk->ik', k, self.uv[self.t[tri]])

    def near(self, points):
        tri, at, far = np.zeros(len(points), int), np.zeros((len(points), 3)), np.full(len(points), 9.0)
        find = self.tree.find_nearest
        for i, p in enumerate(points.tolist()):
            got = find(p)
            if got[0] is not None:
                at[i], tri[i], far[i] = got[0], got[2], got[3]
        return self.spot(tri, at), far

    def front(self, points):
        """What a viewer in front sees at x, y."""
        tri, at, hit = np.zeros(len(points), int), np.zeros((len(points), 3)), np.zeros(len(points), bool)
        for i, (x, y) in enumerate(points.tolist()):
            got = self.tree.ray_cast((x, y, 1), (0, 0, -1), 2)
            if got[0] is not None:
                at[i], tri[i], hit[i] = got[0], got[2], True
        return self.spot(tri, at), hit

    def color(self, uv):
        h, w = self.picture.shape[:2]
        return np.stack([ndimage.map_coordinates(self.picture[..., c], [uv[:, 1] * h - 0.5, uv[:, 0] * w - 0.5], order=1, mode='nearest') for c in range(3)], 1).astype(float)

    def read(self, mask, uv):
        h, w = mask.shape
        return mask[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)]


def fill(at, color, good, take=None, k=24, count=90000):
    """Colors for the pixels that are not `good`, from the good ones nearest to them on the body."""
    bad = ~good if take is None else take
    if not bad.any():
        return color
    have = np.nonzero(good)[0]
    have = have[np.random.default_rng(1).permutation(len(have))[:count]]
    _, near = cKDTree(at[have]).query(at[bad], k=k)
    out = color.copy()
    out[bad] = np.median(color[have[near]], 1)
    return out


def finish(shape, where, color, soft=None, sharp=None):
    """Back into a picture, with every island's color carried past its edge. `soft` pixels are smoothed among themselves."""
    picture = np.zeros((*shape, 3))
    picture[where] = color
    valid = np.zeros(shape, bool)
    valid[where] = True
    if soft is not None and soft.any():
        m = np.zeros(shape, bool)
        m[where] = soft
        mix = valid.copy()
        if sharp is not None:
            mix[where] &= ~sharp
        wide = ndimage.binary_dilation(m, iterations=2) & mix
        weight = np.maximum(ndimage.gaussian_filter(mix.astype(float), 2.5), 1e-6)
        blur = np.stack([ndimage.gaussian_filter(picture[..., c] * mix, 2.5) for c in range(3)], -1) / weight[..., None]
        picture[wide] = blur[wide]
    nearest = ndimage.distance_transform_edt(~valid, return_distances=False, return_indices=True)
    return picture[tuple(nearest)].clip(0, 255).astype(np.uint8)


def unwrap(parts, angle=62, margin=0.006):
    """UVs for several (points, tris) parts on one shared picture."""
    import bpy
    points = np.vstack([p for p, _ in parts])
    at = np.cumsum([0] + [len(p) for p, _ in parts])
    tris = np.vstack([t + a for (_, t), a in zip(parts, at)])
    mesh = bpy.data.meshes.new('u')
    mesh.from_pydata([tuple(p) for p in points * 10], [], [tuple(int(i) for i in t) for t in tris])
    thing = bpy.data.objects.new('u', mesh)
    bpy.context.scene.collection.objects.link(thing)
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    mesh.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=margin, area_weight=0.2)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.zeros(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers[0].data.foreach_get('uv', uv)
    loops = np.zeros(len(mesh.loops), int)
    mesh.loops.foreach_get('vertex_index', loops)
    assert (loops.reshape(-1, 3) == tris).all()
    bpy.data.objects.remove(thing)
    uv = uv.reshape(-1, 3, 2).astype(float)
    uv[..., 1] = 1 - uv[..., 1]
    cut = np.cumsum([0] + [len(t) for _, t in parts])
    return [uv[a:b] for a, b in zip(cut, cut[1:])]
