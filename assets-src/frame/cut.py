"""
Cuts a painted, fused character into parts along its paint.

The hems are found in the texture picture, where skin turns into cloth, and the
triangles are then cut along that line, so a hem follows the paint and not the
zigzag of the mesh. Scraps are given back to what surrounds them.
"""
import numpy as np
from PIL import Image
from scipy import ndimage

BODY = 0


def lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    xyz = c @ np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]).T / np.array([0.9505, 1.0, 1.089])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def texels(mesh, size):
    """For every pixel of the texture: the triangle drawn there (-1 for none) and where in it."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), np.float32)
    uv = mesh['uv'][mesh['tris']] * size
    for t, (a, b, c) in enumerate(uv):
        lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
        hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x0, y0, x1, y1 = max(lo[0], 0), max(lo[1], 0), min(hi[0], size), min(hi[1], size)
        if x1 <= x0 or y1 <= y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        u = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
        v = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
        w = 1 - u - v
        inside = (u >= -0.02) & (v >= -0.02) & (w >= -0.02)
        if not inside.any():
            continue
        view = tri[y0:y1, x0:x1]
        # A pixel inside wins over one that only touches the edge.
        strict = (u >= 0) & (v >= 0) & (w >= 0)
        take = inside & ((view < 0) | strict)
        view[take] = t
        bary[y0:y1, x0:x1][take] = np.stack([u, v, w], -1)[take]
    return tri, bary


def skin_tone(mesh, maps, picture, where):
    """The lit skin color: the most common color on the cheeks."""
    tri, bary = maps
    at = np.einsum('hwk,hwkc->hwc', bary, mesh['points'][mesh['tris'][np.maximum(tri, 0)]])
    region = (tri >= 0) & where(at)
    colors = lab(picture[region].astype(float))
    keys = np.round(colors / 6).astype(int)
    _, inverse, counts = np.unique(keys, axis=0, return_inverse=True, return_counts=True)
    return np.median(colors[inverse.ravel() == counts.argmax()], 0), at


def classify(mesh, maps, picture, recipe):
    """A part number for every pixel of the texture: 0 is the body."""
    tri, _ = maps
    valid = tri >= 0
    head = mesh['joints']['Head']
    base, at = skin_tone(mesh, maps, picture, lambda p: (np.abs(p[..., 0]) < 0.035) & (p[..., 1] > head[1] + 0.008) & (p[..., 1] < head[1] + 0.04) & (p[..., 2] > head[2] + 0.035))
    colors = lab(picture.astype(float))
    hue = lambda c: np.degrees(np.arctan2(c[..., 2], c[..., 1]))
    chroma = lambda c: np.hypot(c[..., 1], c[..., 2])
    rule = {'hue': 16, 'dark': 34, 'light': 14, 'chroma': [0.55, 2.4], **recipe.get('skin', {})}
    turn = np.abs((hue(colors) - hue(base) + 180) % 360 - 180)
    skin = (turn < rule['hue']) & (colors[..., 0] > base[0] - rule['dark']) & (colors[..., 0] < base[0] + rule['light']) & (chroma(colors) > rule['chroma'][0] * chroma(base)) & (chroma(colors) < rule['chroma'][1] * chroma(base))
    # The bone each pixel follows most.
    dense = np.zeros((len(mesh['points']), len(mesh['names'])))
    np.add.at(dense, (np.arange(len(dense))[:, None], mesh['bones']), mesh['weights'])
    lead = dense.argmax(1)[mesh['tris'][np.maximum(tri, 0)]]  # h, w, 3
    lead = np.take_along_axis(lead, maps[1].argmax(-1)[..., None], -1)[..., 0]
    height = (at[..., 1] - mesh['points'][:, 1].min()) / np.ptp(mesh['points'][:, 1])
    parts = recipe['parts']
    may, refs, solid = [], [], []
    for part in parts:
        ok = valid & ~skin
        if 'y' in part:
            ok &= (height >= part['y'][0]) & (height <= part['y'][1])
        if 'bones' in part:
            ok &= np.isin(lead, [mesh['names'].index(b) for b in part['bones'] if b in mesh['names']])
        if 'not_bones' in part:
            ok &= ~np.isin(lead, [mesh['names'].index(b) for b in part['not_bones'] if b in mesh['names']])
        always = np.zeros_like(valid)
        if 'above' in part:  # everything above a height between two joints, skin too: a head
            low, high, share = part['above']
            line = mesh['joints'][low][1] * (1 - share) + mesh['joints'][high][1] * share
            always = valid & (at[..., 1] > line) & np.isin(lead, [mesh['names'].index(b) for b in part['bones'] if b in mesh['names']])
            # Just above the line, cloth on the shoulders (a strap) is not the head's: it goes by its color.
            always &= skin | (lead == mesh['names'].index('Head')) | (at[..., 1] > line + 0.03)
        solid.append(always)
        may.append(ok)
        core = ok & (height >= part['core'][0]) & (height <= part['core'][1]) if 'core' in part else ok
        refs.append(np.array(part['lab']) if 'lab' in part else np.median(colors[core], 0) if core.any() else np.zeros(3))
    distance = np.stack([np.where(always, 0, np.where(ok, np.linalg.norm((colors - ref) * [0.6, 1, 1], axis=-1) + 1, 1e9)) for ok, ref, always in zip(may, refs, solid)])
    label = np.where(distance.min(0) < 1e8, distance.argmin(0) + 1, BODY).astype(np.uint8)
    label[~valid] = 255
    # Smooth the hems: every pixel takes what most of its neighbors are.
    for _ in range(recipe.get('smooth', 2)):
        votes = np.stack([ndimage.uniform_filter(((label == k) & valid).astype(np.float32), 9) for k in range(len(parts) + 1)])
        label = np.where(valid, votes.argmax(0), 255).astype(np.uint8)
    # Pixels between the islands of the texture take the nearest part, so a sample that lands there reads right.
    nearest = ndimage.distance_transform_edt(~valid, return_distances=False, return_indices=True)
    painted = label[tuple(nearest)]
    merged = painted.copy()
    for k, part in enumerate(parts):
        if part.get('merge'):  # painted on the body and left there
            merged[merged == k + 1] = BODY
    return merged, {'skin': base.tolist(), 'refs': [r.tolist() for r in refs], 'painted': painted, 'is_skin': skin & valid, 'valid': valid, 'at': at}


def bleed(picture, label, valid, reach=4):
    """Near a hem the paint of the two sides runs together. Every part takes its own color right up to its edge."""
    out = picture.copy()
    for k in np.unique(label[valid]):
        mine = label == k
        core = ndimage.binary_erosion(mine, iterations=reach)
        if not core.any():
            continue
        edge = mine & ~core & ndimage.binary_dilation(core, iterations=reach * 2)
        nearest = ndimage.distance_transform_edt(~core, return_distances=False, return_indices=True)
        out[edge] = picture[nearest[0][edge], nearest[1][edge]]
    return out


def pad(picture, valid):
    """Around each island of the texture, its own edge color: a blended sample at the edge then reads right."""
    nearest = ndimage.distance_transform_edt(~valid, return_distances=False, return_indices=True)
    return picture[tuple(nearest)]


class Cutter:
    def __init__(self, mesh, label):
        self.points = [*mesh['points']]
        self.uv = [*mesh['uv']]
        dense = np.zeros((len(mesh['points']), len(mesh['names'])))
        np.add.at(dense, (np.arange(len(dense))[:, None], mesh['bones']), mesh['weights'])
        self.weights = [*dense]
        self.tris = [tuple(t) for t in mesh['tris']]
        self.label = label
        self.size = label.shape[0]
        self.made = {}

    def read(self, uv):
        x, y = (np.clip(np.asarray(uv) % 1 * self.size, 0, self.size - 1)).astype(int)
        return int(self.label[y, x])

    def between(self, a, b, t=0.5):
        """A point on the edge from a to b. The same one for both triangles on the edge."""
        key = (a, b, t) if a < b else (b, a, 1 - t)
        if key not in self.made:
            a, b, t = key
            self.points.append(self.points[a] * (1 - t) + self.points[b] * t)
            self.uv.append(self.uv[a] * (1 - t) + self.uv[b] * t)
            self.weights.append(self.weights[a] * (1 - t) + self.weights[b] * t)
            self.made[key] = len(self.points) - 1
        return self.made[key]

    def welded(self):
        _, ids = np.unique(np.round(np.array(self.points), 6), axis=0, return_inverse=True)
        return ids.ravel()

    def inset(self, tri, corner, by=0.12):
        uv = np.array([self.uv[v] for v in tri])
        return uv[corner] * (1 - by) + uv.mean(0) * by

    def refine(self):
        """Smaller triangles where the paint changes, cut the same way on both sides of every edge."""
        weld = self.welded()
        split = set()
        for tri in self.tris:
            uv = np.array([self.uv[v] for v in tri])
            mid = uv.mean(0)
            seen = {self.read(uv[i] * 0.88 + mid * 0.12) for i in range(3)} | {self.read((uv[i] + uv[(i + 1) % 3]) * 0.44 + mid * 0.12) for i in range(3)} | {self.read(mid)}
            if len(seen) > 1:
                for i in range(3):
                    a, b = weld[tri[i]], weld[tri[(i + 1) % 3]]
                    split.add((min(a, b), max(a, b)))
        out = []
        for tri in self.tris:
            cut = [(min(weld[tri[i]], weld[tri[(i + 1) % 3]]), max(weld[tri[i]], weld[tri[(i + 1) % 3]])) in split for i in range(3)]
            mids = [self.between(tri[i], tri[(i + 1) % 3]) if cut[i] else None for i in range(3)]
            n = sum(cut)
            if n == 0:
                out.append(tri)
            elif n == 3:
                out += [(tri[0], mids[0], mids[2]), (mids[0], tri[1], mids[1]), (mids[2], mids[1], tri[2]), (mids[0], mids[1], mids[2])]
            elif n == 1:
                i = cut.index(True)
                a, b, c = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]
                out += [(a, mids[i], c), (mids[i], b, c)]
            else:
                i = cut.index(False)  # the whole edge is from a to b
                a, b, c = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]
                mbc, mca = mids[(i + 1) % 3], mids[(i + 2) % 3]
                out += [(a, b, mbc), (a, mbc, mca), (mca, mbc, c)]
        self.tris = out

    def march(self):
        """Cuts every triangle whose corners are of different parts, where the paint changes along its edges."""
        weld = self.welded()
        votes = {}
        for tri in self.tris:
            for i, v in enumerate(tri):
                votes.setdefault(weld[v], []).append(self.read(self.inset(tri, i)))
        of = {w: max(set(v), key=v.count) for w, v in votes.items()}
        crossing = {}

        def cross(tri, i):
            a, b = tri[i], tri[(i + 1) % 3]
            key = (min(weld[a], weld[b]), max(weld[a], weld[b]))
            if key not in crossing:
                first = a if weld[a] == key[0] else b
                last = b if first == a else a
                uv = np.array([self.uv[v] for v in tri])
                mid = uv.mean(0)
                lo, hi = 0.0, 1.0
                for _ in range(9):
                    t = (lo + hi) / 2
                    if self.read((self.uv[first] * (1 - t) + self.uv[last] * t) * 0.94 + mid * 0.06) == of[key[0]]:
                        lo = t
                    else:
                        hi = t
                crossing[key] = min(0.97, max(0.03, (lo + hi) / 2))
            t = crossing[key]
            return self.between(a, b, t if weld[a] == key[0] else 1 - t)

        out, labels = [], []
        for tri in self.tris:
            la = [of[weld[v]] for v in tri]
            if la[0] == la[1] == la[2]:
                out.append(tri)
                labels.append(la[0])
                continue
            if len(set(la)) == 3:
                p = [cross(tri, i) for i in range(3)]
                self.points.append(sum(self.points[v] for v in tri) / 3)
                self.uv.append(sum(self.uv[v] for v in tri) / 3)
                self.weights.append(sum(self.weights[v] for v in tri) / 3)
                g = len(self.points) - 1
                for i in range(3):
                    out += [(tri[i], p[i], g), (tri[i], g, p[(i + 2) % 3])]
                    labels += [la[i], la[i]]
                continue
            i = next(i for i in range(3) if la[i] != la[(i + 1) % 3] and la[i] != la[(i + 2) % 3])
            a, b, c = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]
            p, q = cross(tri, i), cross(tri, (i + 2) % 3)
            out += [(a, p, q), (p, b, c), (p, c, q)]
            labels += [la[i], la[(i + 1) % 3], la[(i + 1) % 3]]
        self.tris = out
        return np.array(labels)

    def tidy(self, labels, scrap, island):
        """Scraps go to the part they touch most. So do small islands in the body: eyes, brows and mouths stay on the face."""
        weld = self.welded()
        tris = weld[np.array(self.tris)]
        p = np.array(self.points)[np.array(self.tris)]
        area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / 2
        edges = {}
        for t, tri in enumerate(tris):
            for i in range(3):
                a, b = tri[i], tri[(i + 1) % 3]
                edges.setdefault((min(a, b), max(a, b)), []).append(t)
        pairs = np.array([(v[0], v[1]) for v in edges.values() if len(v) == 2])
        for _ in range(4):
            same = labels[pairs[:, 0]] == labels[pairs[:, 1]]
            parent = np.arange(len(tris))

            def find(x):
                while parent[x] != x:
                    parent[x] = parent[parent[x]]
                    x = parent[x]
                return x

            for a, b in pairs[same]:
                ra, rb = find(a), find(b)
                if ra != rb:
                    parent[ra] = rb
            root = np.array([find(t) for t in range(len(tris))])
            size = np.bincount(root, area, len(tris))
            whole = np.bincount(np.maximum(labels, 0), area)
            touch = {}
            for a, b in pairs[~same]:
                for x, y in ((a, b), (b, a)):
                    touch.setdefault(root[x], {}).setdefault(labels[y], 0)
                    touch[root[x]][labels[y]] += 1
            changed = False
            for r, near in touch.items():
                small = size[r] < scrap * max(whole[labels[r]], 1e-9) or size[r] < 6e-5
                enclosed = labels[r] != BODY and set(near) == {BODY} and size[r] < island
                if small or enclosed:
                    labels[root == r] = max(near, key=near.get)
                    changed = True
            if not changed:
                break
        # Loose bits that touch nothing (a stray sliver of the source mesh) are left out.
        for r in np.unique(root):
            if r not in touch and labels[r] >= 0 and size[r] < 0.01 * whole[labels[r]]:
                labels[root == r] = -1
        return labels

    def parts(self, labels, count):
        points, uv, weights = np.array(self.points), np.array(self.uv), np.array(self.weights)
        tris = np.array(self.tris)
        out = []
        for k in range(count):
            mine = tris[labels == k]
            used, index = np.unique(mine, return_inverse=True)
            w = weights[used]
            top = np.argsort(-w, 1)[:, :4]
            best = np.take_along_axis(w, top, 1)
            out.append(dict(points=points[used], uv=uv[used], tris=index.reshape(-1, 3), bones=top, weights=best / best.sum(1, keepdims=True)))
        return out


def cut(mesh, recipe, size=2048):
    picture = np.asarray(Image.fromarray(mesh['image']).resize((size, size), Image.LANCZOS)) if mesh['image'].shape[0] != size else mesh['image']
    maps = texels(mesh, size)
    label, notes = classify(mesh, maps, picture, recipe)
    picture = pad(bleed(picture, label, notes['valid']), notes['valid'])
    cutter = Cutter(mesh, label)
    for _ in range(recipe.get('refine', 0)):
        cutter.refine()
    labels = cutter.march()
    labels = cutter.tidy(labels, recipe.get('scrap', 0.003), recipe.get('island', 0.0012))
    parts = cutter.parts(labels, len(recipe['parts']) + 1)
    return parts, picture, label, notes
