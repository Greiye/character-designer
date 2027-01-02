"""
Rebuilds one character in separate parts: clean body, bald head, face layers, hair and clothes, on KORI's skeleton.

    FRAME_CACHE=<folder> python -I assets-src/character/build.py <folder with the source .glb files> <kori.glb> <out.glb>

Needs bpy, numpy, scipy and pillow. The sources are by Vault Models (CC BY 4.0).
"""
import importlib.util, json, os, pickle, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'frame')]
import bpy  # noqa: F401  (first: mathutils comes with it)
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

import cut as cutting
import glb
import gltf
import body, face, head, outfit, paint, rig
from mesh import Surface, clip, compact, decimate, loops, normals, strip, unit, weld, welded

spec = importlib.util.spec_from_file_location('frame_build', os.path.join(HERE, '..', 'frame', 'build.py'))
frame = importlib.util.module_from_spec(spec)
spec.loader.exec_module(frame)

HAIR_CUT = {'file': 'vault-3d-fee3ad3d', 'name': 'hair', 'parts': [{'id': 'hair', 'y': [0.78, 1], 'bones': ['Head', 'Neck', 'Chest', 'Clavicle.L', 'Clavicle.R', 'Spine'], 'core': [0.9, 1.0]}]}
TO_KORI = {'Root': 'Hips', 'Hips': 'Hips', 'Spine': 'Spine', 'Neck': 'Neck', 'Head': 'Head'}
for s, side in (('L', 'Left'), ('R', 'Right')):
    TO_KORI.update({f'Clavicle.{s}': side + 'Shoulder', f'UpperArm.{s}': side + 'Arm', f'Forearm.{s}': side + 'ForeArm', f'Hand.{s}': side + 'Hand', f'Fingers.{s}': side + 'HandMiddle1',
                    f'Thumb.{s}': side + 'HandThumb1', f'Thigh.{s}': side + 'UpLeg', f'Shin.{s}': side + 'Leg', f'Foot.{s}': side + 'Foot', f'Toe.{s}': side + 'ToeBase'})
# Hair that swings: root, middle and tip of each lock, how wide it is, and how much of the swing it takes.
LOCKS = {
    'Hair_bun': ((-0.030, 0.862, -0.048), (-0.042, 0.835, -0.075), (-0.050, 0.800, -0.100), 0.050, 0.45),
    'Hair_right': ((-0.032, 0.945, 0.088), (-0.047, 0.900, 0.088), (-0.036, 0.845, 0.068), 0.030, 1),
    'Hair_left': ((0.034, 0.935, 0.076), (0.052, 0.895, 0.058), (0.046, 0.858, 0.040), 0.022, 1),
    'Hair_side': ((0.047, 0.866, 0.004), (0.045, 0.842, 0.006), (0.037, 0.816, 0.010), 0.018, 0.6),
}
# Loose cloth on a leg: from where to where along thigh or shin, and the way it faces (out, front).
FOLDS = {'thigh': ('UpLeg', 'Leg', (1, 0.1)), 'shin_front': ('Leg', 'Foot', (0.3, 1)), 'shin_back': ('Leg', 'Foot', (0.3, -1)), 'shin_in': ('Leg', 'Foot', (-1, 0))}
CREDIT = {'copyright': 'Vault Models, CC BY 4.0, https://sketchfab.com/Vault_Models. Rebuilt in parts, fitted and repainted by the character designer.'}
MIRROR = np.array([-1, 1, 1])


def kori_rest(path):
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    nodes = json.loads(raw[20:20 + n])['nodes']
    parent = {c: i for i, x in enumerate(nodes) for c in x.get('children', [])}
    world = lambda i: (world(parent[i]) if i in parent else np.eye(4)) @ glb._local(nodes[i])
    out = {}
    for i, x in enumerate(nodes):
        if x.get('name', '').startswith(rig.P):
            m = world(i)
            out[x['name']] = (nodes[parent[i]]['name'], m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0), m[:3, 3])
    return out


def places(source, kori):
    """Where the joints go: the source's, with the spine spread as KORI's and the feet turned as hers."""
    j = {}
    for a, b in TO_KORI.items():
        if a not in ('Root', 'Spine', 'Hips'):
            j[b] = source[a].copy()
    k = {n.replace(rig.P, ''): v[2] for n, v in kori.items()}
    z = lambda y: np.interp(y, [0.515, 0.60, 0.66, 0.78], [0.006, 0.014, 0.006, -0.002])
    for name, y in (('Hips', 0.545), ('Spine', 0.592), ('Spine1', 0.640), ('Spine2', 0.695), ('Neck', 0.792)):
        j[name] = np.array([0, y, z(y)])
    j['Head'], j['HeadTop_End'] = np.array([0, 0.842, 0.004]), np.array([0, 0.965, 0.010])
    for s in ('Left', 'Right'):
        m = 1 if s == 'Left' else -1
        j[s + 'Leg'][1:] = (0.318, 0.004)
        way = unit(k[s + 'ToeBase'] - k[s + 'Foot'])
        foot = j[s + 'Foot']
        j[s + 'ToeBase'] = foot + way * ((foot[1] - 0.0015) / -way[1])
        j[s + 'Toe_End'] = j[s + 'ToeBase'] + unit(k[s + 'Toe_End'] - k[s + 'ToeBase']) * 0.034
        hand, tip = j[s + 'Hand'], j[s + 'HandMiddle1']
        j[s + 'HandMiddle1'] = hand + (tip - hand) * 0.95
        j[s + 'HandMiddle2'] = hand + (tip - hand) * 1.45
        j[s + 'HandThumb2'] = j[s + 'HandThumb1'] + np.array([0.002 * m, -0.014, 0.004])
    return j


def limb_end(mesh, skin, lead, ring, center, normal, names, budget):
    """A hand or a foot: the source's own, cut flat and sewn to the body's ring."""
    points, tris = skin
    mine = tris[np.isin(lead, names)]
    p, t = welded(*compact(points, mine))
    p, t = clip(p, t, (p - center) @ normal)
    groups, left = [], np.arange(len(t))
    while len(left):
        g = head.connected(t[left], 0)
        groups.append(left[g])
        left = left[~g]
    p, t = compact(p, t[max(groups, key=len)])
    p, t = decimate(p, t, budget)
    loop = max(loops(t), key=len)
    n = len(p)
    p = np.vstack([p, ring])
    a = [(n + i, q) for i, q in enumerate(ring)]
    b = [(i, p[i]) for i in loop]
    c = ring.mean(0)
    sense = lambda ids: np.sign(sum(np.dot(np.cross(p[ids[i]] - c, p[ids[(i + 1) % len(ids)]] - c), normal) for i in range(len(ids))))
    if sense([i for i, _ in a]) != sense([i for i, _ in b]):
        a = a[::-1]
    s = np.array(strip(a, b))
    made = np.cross(p[s[:, 1]] - p[s[:, 0]], p[s[:, 2]] - p[s[:, 0]])
    if (made * (p[s].mean(1) - c)).sum() < 0:
        s = s[:, ::-1]
    return p, np.vstack([t, s])


def dense_weights(mesh, names):
    w = np.zeros((len(mesh['points']), len(mesh['names'])))
    np.add.at(w, (np.arange(len(w))[:, None], mesh['bones']), mesh['weights'])
    out = np.zeros((len(w), len(names)))
    chest = np.zeros(len(w))
    for i, n in enumerate(mesh['names']):
        if n in TO_KORI:
            out[:, names.index(TO_KORI[n])] += w[:, i]
        elif n == 'Chest':
            chest += w[:, i]
        else:
            out[:, names.index('Head')] += w[:, i]
    up = np.clip((mesh['points'][:, 1] - 0.645) / 0.05, 0, 1)
    out[:, names.index('Spine2')] += chest * up
    out[:, names.index('Spine1')] += chest * (1 - up)
    return out


class Follow:
    """Anything on a mesh, read at the nearest place to a point."""

    def __init__(self, points, tris, values):
        self.source = paint.Source(points, tris, values, np.zeros((1, 1, 3)), None)

    def __call__(self, points):
        return self.source.near(points)[0]


def shape_moves(points, arms, soft_at, edge):
    """What each size slider does to a point on the body, as offsets for 'one step bigger'."""
    x, y, z = points.T
    side = np.sign(x)
    keep = (1 - arms)[:, None]
    bump = lambda v, mid, wide: np.exp(-((v - mid) / wide) ** 2)
    out = {}
    for name, a, facing in (('breasts', soft_at[0], 1), ('glutes', soft_at[2], -1)):
        c = np.array([a['x'], a['y'], a['z']])
        m = np.clip(1 - ((np.abs(x) - c[0]) / (a['rx'] * 1.05)) ** 2 - ((y - c[1]) / np.where(y > c[1], a['up'], a['down'])) ** 2, 0, 1) * np.clip((z * facing - 0.0) / 0.03, 0, 1) * edge[name]
        way = unit(np.stack([(np.abs(x) - c[0]) * side * 0.8, (y - c[1]) * 0.7, np.full(len(x), 0.045 * facing)], 1))
        out[name] = way * (m ** 0.7 * 0.020)[:, None] * keep
    trunk = np.stack([x, np.zeros(len(x)), z - 0.006], 1)
    out['hips'] = trunk * np.array([1, 0, 0.35]) * (0.16 * np.exp(-np.abs((y - 0.53) / 0.062) ** 2.4))[:, None] * keep
    out['waist'] = trunk * np.array([1, 0, 0.8]) * (0.16 * bump(y, 0.640, 0.032))[:, None] * keep
    leg = np.stack([x - side * 0.068, np.zeros(len(x)), z - 0.006], 1)
    window = np.clip((0.505 - y) / 0.05, 0, 1) * np.clip((y - 0.335) / 0.07, 0, 1)
    out['thighs'] = leg * (0.17 * window * np.clip(np.abs(x) / 0.02, 0, 1))[:, None] * keep
    return out


def crease_normals(points, tris, group_points=None, group_tris=None, limit=55):
    """A normal for every corner: smooth over soft edges, sharp over hard ones. Neighbouring parts count, so seams do not show."""
    gp, gt = (points, tris) if group_points is None else (group_points, group_tris)
    ids = weld(np.vstack([gp, points]), 5)
    flat = lambda p, t: np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    area = flat(gp, gt)
    way = unit(area)
    of = {}
    for i, t in enumerate(ids[gt]):
        for v in t:
            of.setdefault(v, []).append(i)
    mine = unit(flat(points, tris))
    out = np.zeros((len(tris), 3, 3))
    low = np.cos(np.radians(limit))
    for i, t in enumerate(ids[len(gp):][tris]):
        for k, v in enumerate(t):
            f = np.array(of.get(v, []), int)
            f = f[way[f] @ mine[i] > low] if len(f) else f
            out[i, k] = unit(area[f].sum(0)) if len(f) else mine[i]
    return out


def corners(part):
    """Splits a part's points where its picture or its normals have an edge."""
    t = part['tris']
    rows = np.concatenate([t.reshape(-1, 1).astype(float), np.round(part['uv'].reshape(-1, 2), 6), np.round(part['normals'].reshape(-1, 3), 3)], 1)
    _, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
    at = t.reshape(-1)[first]
    out = {**part, 'points': part['points'][at], 'uv': part['uv'].reshape(-1, 2)[first], 'normals': part['normals'].reshape(-1, 3)[first], 'tris': index.reshape(-1, 3), 'weights': part['weights'][at]}
    out['morphs'] = {k: v[at] for k, v in part.get('morphs', {}).items()}
    return out


def texels(parts, size):
    """The pixels of a shared picture and where they are on the parts."""
    points = np.vstack([p['points'] for p in parts])
    at = np.cumsum([0] + [len(p['points']) for p in parts])
    tris = np.vstack([p['tris'] + a for p, a in zip(parts, at)])
    uv = np.concatenate([p['uv'] for p in parts])
    flat = {'uv': uv.reshape(-1, 2), 'tris': np.arange(len(uv) * 3).reshape(-1, 3)}
    tri, bary = cutting.texels(flat, size)
    where = tri >= 0
    k = np.clip(bary[where], 0, 1)
    return where, np.einsum('nk,nkc->nc', k / k.sum(1, keepdims=True), points[tris[tri[where]]]), tri[where]


def main(folder, kori_path, out):
    # The sources, cut by color.
    mesh = glb.read(f'{folder}/{frame.STANDARD["file"]}.glb')
    parts, _, _, notes = frame.cached(mesh, frame.STANDARD)
    skin_cut, _, hair_label, hair_notes = frame.cached(mesh, HAIR_CUT)
    donor = glb.read(f'{folder}/{frame.DONORS[0]["file"]}.glb')
    frame.refit(donor, mesh['joints'])
    donor_parts, _, donor_label, donor_notes = frame.cached(donor, frame.DONORS[0])
    kori = kori_rest(kori_path)

    # Shapes.
    bare = frame.joined([parts[0], parts[2], parts[3]])
    w = frame.dense(bare, mesh['names'])
    lead = np.array(mesh['names'])[w[bare['tris']].sum(1).argmax(1)]
    base = body.build(mesh, (bare['points'], bare['tris']), lead)
    skull = head.build(mesh, *skin_cut, None)
    under = Surface(skull['points'], skull['tris'])
    ear = head.ears(skull['skin'], under)
    hair = head.hairpiece(*skull['hair'], under)
    tank = outfit.tank(base, (donor_parts[2]['points'], donor_parts[2]['tris']))
    cargo, boots = outfit.cargo(donor_parts[3], base), outfit.boots(donor_parts[4], base)

    # The body in pieces.
    points, tris, kind, index = base['points'], base['tris'], base['names'], base['index']
    last_t, last_a, last_l = (n - 1 for n in base['size'])
    pieces = {}
    for name in dict.fromkeys(segment(*c) for c in base['cells']):
        pieces[name] = compact(points, tris[np.array([segment(*c) == name for c in base['cells']])])
    seam = np.array([points[index[('t', last_t, k if k <= 10 else k - 20)]] for k in range(20)])
    throat = skull['points'][:20]
    middle = (seam + throat) / 2
    around = Surface(skin_cut[0]['points'], skin_cut[0]['tris'])
    for i, p in enumerate(middle):
        got = around.nearest(p, 0.01)
        middle[i] = got[0] if got else p
    middle = (middle + middle[-np.arange(20) % 20] * MIRROR) / 2
    rows = np.vstack([seam, middle, throat])
    pieces['Body_Neck'] = rows, np.array([t for r in (0, 20) for k in range(20) for t in ((r + k, r + (k + 1) % 20, r + 20 + (k + 1) % 20), (r + k, r + 20 + (k + 1) % 20, r + 20 + k))])
    skin = (bare['points'], bare['tris'])
    for s, m in (('L', 1), ('R', -1)):
        wrist = np.array([points[index[('a', s, last_a, i)]] for i in range(body.ARM)])
        ankle = np.array([points[index[('l', s, last_l, i)]] for i in range(body.LEG)])
        along = unit(mesh['joints'][f'Hand.{s}'] - mesh['joints'][f'Forearm.{s}'])
        pieces[f'Body_Hand_{s}'] = limb_end(mesh, skin, lead, wrist, wrist.mean(0) + along * 0.007, along, [f'{n}.{s}' for n in ('Hand', 'Fingers', 'Thumb', 'Forearm')], 300)
        pieces[f'Body_Foot_{s}'] = limb_end(mesh, skin, lead, ankle, ankle.mean(0) - [0, 0.008, 0], np.array([0, -1.0, 0]), [f'{n}.{s}' for n in ('Foot', 'Toe', 'Shin')], 220)
    pieces['Head'] = skull['points'], skull['tris']
    pieces['Ear_L'], pieces['Ear_R'] = ear['L'], ear['R']

    # Skeleton.
    joints = places(mesh['joints'], kori)
    soft = frame.soft_places({**bare, 'joints': mesh['joints']})
    chest = [(n, rig.P + b, [s['side'] * s['x'], s['y'], s['z']]) for n, b, s in zip(('LeftChest', 'RightChest', 'LeftGlute', 'RightGlute'), ('Spine2', 'Spine2', 'Hips', 'Hips'), soft)]
    chains = [c for n, (a, b, c, *_) in LOCKS.items() for c in ((n + '_0', rig.P + 'Head', a, b), (n + '_1', n + '_0', b, c))]
    folds = {}
    for side, m, l in (('Left', 1, 'L'), ('Right', -1, 'R')):
        for n, (top, low, (aside, ahead)) in FOLDS.items():
            a, b = np.array(joints[side + top]), np.array(joints[side + low])
            way = unit(np.array([aside * m, 0, ahead]))
            folds[f'Cloth_{n}_{l}'] = a, b, way, rig.P + side + top
    chains += [c for n, (a, b, way, parent) in folds.items() for c in ((n + '_0', parent, a + way * 0.03 + (b - a) * 0.05, a + way * 0.03 + (b - a) * 0.75), (n + '_1', n + '_0', a + way * 0.03 + (b - a) * 0.75, a + way * 0.03 + b - a))]
    bones = rig.skeleton(kori, joints, chest, chains)
    names = [b[0].replace(rig.P, '') for b in bones]

    # Weights: the source's on the body, the same on both sides, and everything worn reads them off the body under it.
    source = Follow(mesh['points'], mesh['tris'], dense_weights(mesh, names))
    flip = [names.index(n.replace('Left', '#').replace('Right', 'Left').replace('#', 'Right')) if not n.startswith('Hair') else i for i, n in enumerate(names)]

    def body_weights(p):
        left = np.where(p[:, :1] < 0, p * MIRROR, p)
        got = source(left)
        got = np.where(p[:, :1] < 0, got[:, flip], got)
        center = np.abs(p[:, 0]) < 1e-5
        got[center] = (got[center] + got[center][:, flip]) / 2
        # The head and neck: one clean step from chest to head.
        y = p[:, 1]
        arm = got[:, [i for i, n in enumerate(names) if 'Arm' in n or 'Hand' in n]].sum(1)
        high = (y > 0.800) & (arm < 0.05) & (np.abs(p[:, 0]) < 0.045)
        k = np.clip((y - 0.800) / 0.026, 0, 1)[:, None]
        neck = np.zeros_like(got)
        neck[:, names.index('Neck')] = 1
        got = np.where(high[:, None], got * (1 - k) + neck * k, got)
        # Soft parts.
        plain = np.zeros((len(p), len(frame.BONES)))
        plain[:, frame.BONES.index('head')] = arm
        give = frame.soft_weights(p, plain, soft)
        ids = [names.index(n) for n, _, _ in chest]
        got = got * (1 - give.sum(1, keepdims=True))
        got[:, ids] += give
        return got / got.sum(1, keepdims=True)

    grid_w = body_weights(points)
    near = [set() for _ in points]
    for t in tris:
        for v in t:
            near[v] |= set(t)
    for _ in range(2):  # even out the steps between bones along the grid
        grid_w = np.array([grid_w[list(n)].mean(0) * 0.5 + grid_w[i] * 0.5 for i, n in enumerate(near)])
    at_grid = cKDTree(points)
    on_body = Follow(points, tris, grid_w)
    on_legs = Follow(points, tris[~np.char.startswith(kind, 'arm')], grid_w)
    arm_ids = [i for i, n in enumerate(names) if 'Arm' in n or 'Hand' in n]
    patch = {}
    for name in ('Body_Breasts', 'Body_Glutes'):  # the borders of these two never move with their slider
        rim = np.unique(np.concatenate(loops(pieces[name][1])))
        d = cKDTree(pieces[name][0][rim]).query(points)[0]
        inside = cKDTree(pieces[name][0]).query(points)[0] < 1e-6
        patch[name] = np.where(inside, np.clip(d / 0.02, 0, 1), 0)
    moves = shape_moves(points, np.clip(grid_w[:, arm_ids].sum(1) * 2, 0, 1), soft, {'breasts': patch['Body_Breasts'], 'glutes': patch['Body_Glutes']})
    order = list(moves)
    on_moves = Follow(points, tris, np.concatenate([moves[k] for k in order], 1))

    def lock_weights(p):
        got = np.zeros((len(p), len(names)))
        got[:, names.index('Head')] = 1
        for n, (a, b, c, wide, most) in LOCKS.items():
            a, b, c = map(np.array, (a, b, c))
            la, lb = np.linalg.norm(b - a), np.linalg.norm(c - b)
            ta, tb = np.clip((p - a) @ (b - a) / la ** 2, 0, 1), np.clip((p - b) @ (c - b) / lb ** 2, 0, 1)
            d = np.minimum(np.linalg.norm(p - a - ta[:, None] * (b - a), axis=1), np.linalg.norm(p - b - tb[:, None] * (c - b), axis=1))
            run = (ta * la + tb * lb) / (la + lb)
            k = np.clip(1.5 - d / wide, 0, 1) * np.clip(run * 2.2, 0, 1) * most
            second = np.clip(run * 2 - 0.5, 0, 1)
            got *= (1 - k)[:, None]
            got[:, names.index(n + '_0')] += k * (1 - second)
            got[:, names.index(n + '_1')] += k * second
        return got

    made = {}
    for name, (p, t) in pieces.items():
        part = {'points': p, 'tris': t, 'picture': 'head' if name[0] in 'HE' else 'body'}
        if part['picture'] == 'head':
            part['weights'] = np.tile(np.eye(len(names))[names.index('Head')], (len(p), 1))
            part['weights'][np.linalg.norm(p[:, None] - throat, axis=2).min(1) < 1e-6] = (np.eye(len(names))[names.index('Head')] + np.eye(len(names))[names.index('Neck')]) / 2
        else:
            d, i = at_grid.query(p)
            on = d < 1e-6
            part['weights'] = np.where(on[:, None], grid_w[i], body_weights(p))
            if name == 'Body_Neck':
                part['weights'][40:] = (np.eye(len(names))[names.index('Head')] + np.eye(len(names))[names.index('Neck')]) / 2
            part['morphs'] = {k: np.where(on[:, None], moves[k][i], 0) for k in order}
        made[name] = part
    for name, (p, t), picture in (('Top_Tank', tank, 'top_tank'), ('Bottom_Cargo', cargo, 'bottom_cargo'), ('Shoes_Boots', boots, 'shoes_boots')):
        m = on_moves(p) if name != 'Shoes_Boots' else np.zeros((len(p), 3 * len(order)))
        made[name] = {'points': p, 'tris': t, 'picture': picture, 'weights': (on_legs if name == 'Bottom_Cargo' else on_body)(p), 'morphs': {k: m[:, 3 * i:3 * i + 3] for i, k in enumerate(order)}}
    made['Bottom_Cargo']['weights'] = loose(made['Bottom_Cargo']['points'], made['Bottom_Cargo']['weights'], folds, names, Surface(points, tris[~np.char.startswith(kind, 'arm')]))
    b = made['Shoes_Boots']  # soles and shafts are stiff
    b['weights'] = np.zeros_like(b['weights'])
    for s, m in (('Left', 1), ('Right', -1)):
        mine, y, z = b['points'][:, 0] * m > 0, b['points'][:, 1], b['points'][:, 2]
        leg = np.clip((y - 0.070) / 0.035, 0, 1)
        toe = np.clip((z - joints[s + 'ToeBase'][2] + 0.012) / 0.024, 0, 1) * (1 - leg)
        b['weights'][mine, names.index(s + 'Leg')] = leg[mine]
        b['weights'][mine, names.index(s + 'ToeBase')] = toe[mine]
        b['weights'][mine, names.index(s + 'Foot')] = (1 - leg - toe)[mine]
    made['Hair'] = {'points': hair[0], 'tris': hair[1], 'picture': 'hair', 'weights': lock_weights(hair[0])}
    made['Top_Tank']['extras'] = {'slot': 'top', 'hides': ['Body_LowerTorso']}
    made['Bottom_Cargo']['extras'] = {'slot': 'bottom', 'hides': ['Body_Pelvis', 'Body_Glutes', 'Body_Thigh_L', 'Body_Thigh_R', 'Body_Knee_L', 'Body_Knee_R']}
    made['Shoes_Boots']['extras'] = {'slot': 'shoes', 'hides': ['Body_Foot_L', 'Body_Foot_R']}
    made['Hair']['extras'] = {'slot': 'hair', 'hides': []}

    # Skin under clothes is drawn in, well clear of the cloth, by a shape of its own that is on from the start.
    # A game hides these parts anyway, and turns it off (`tucked` = 0) for an outfit that shows them.
    for name in {h for p in made.values() for h in (p.get('extras') or {}).get('hides', [])}:
        p = made[name]
        if 'Foot' in name:
            mid = (p['points'].min(0) + p['points'].max(0)) / 2
            p['morphs']['tucked'] = (mid - p['points']) * [0.35, 0.3, 0.3] + [0, 0.012, 0]
        else:
            inward = -normals(points, tris)[at_grid.query(p['points'])[1]]
            p['morphs']['tucked'] = inward * np.where(name == 'Body_LowerTorso', 0.008, 0.020)
            low = np.clip((0.535 - p['points'][:, 1]) / 0.03, 0, 1)[:, None]  # the legs, toward their own bones, and the fork between them up
            for m, side in ((1, 'Left'), (-1, 'Right')):
                mine = p['points'][:, 0] * m >= 0 if name[-2:] not in ('_L', '_R') else np.full(len(p['points']), name.endswith('_' + side[0]))
                top, end = np.array(joints[side + 'UpLeg']), np.array(joints[side + 'Leg'])
                k = np.clip((p['points'][:, 1] - end[1]) / (top[1] - end[1]), 0, 1.1)[:, None]
                away = (end + (top - end) * k - p['points']) * [0.42, 0, 0.36]
                away[:, 1] = 0.05 * np.clip(1 - np.abs(p['points'][:, 0]) / 0.05, 0, 1) * np.clip((p['points'][:, 1] - 0.38) / 0.06, 0, 1)
                p['morphs']['tucked'] = np.where(mine[:, None], p['morphs']['tucked'] * (1 - low) + away * low, p['morphs']['tucked'])
        p['shown'] = ['tucked']

    # Paint.
    big = mesh['image']
    painted, valid = notes['painted'], notes['valid']
    ids = [p['id'] for p in frame.STANDARD['parts']]
    suit = np.isin(painted, [ids.index(i) + 1 for i in ('under.band', 'under.briefs', 'suit')]) & valid
    locks = (hair_label == 1) & hair_notes['valid']
    whole = {**skin_cut[0]}
    eyes_t = skull['eye_tris']
    on_face = paint.Source(np.vstack([whole['points'], skin_cut[1]['points']]), np.vstack([whole['tris'], eyes_t + len(whole['points'])]), np.vstack([whole['uv'], skin_cut[1]['uv']]), big, None)
    pictures = {}

    def group(picture):
        return [p for p in made.values() if p['picture'] == picture]

    for picture in ('body', 'head', 'hair', 'top_tank', 'bottom_cargo', 'shoes_boots'):
        g = group(picture)
        for p, uv in zip(g, paint.unwrap([(p['points'], p['tris']) for p in g], margin=0.004)):
            p['uv'] = uv
    spread = lambda mask, n: ndimage.binary_dilation(mask, iterations=n)
    # Body: plain, smooth skin all over, like a doll's. Clothes do the covering.
    where, at, _ = texels(group('body'), 1024)
    uv, far = on_face.near(at)
    color = on_face.color(uv)
    dirty = on_face.read(spread(suit, 20) | spread(locks, 7), uv) | (far > 0.006)
    color = paint.fill(np.abs(at) * [1, 1, 0] + at * [0, 0, 1], color, ~dirty, dirty, 80, 20000)
    pictures['body'] = {'image': paint.finish(where.shape, where, color, dirty)}
    # Head: the face as it was, without eyes, brows and mouth, and skin under the hair.
    fx, fy = face.grid()
    fuv, _ = on_face.front(np.stack([fx.ravel(), fy.ravel()], 1))
    front = on_face.color(fuv).reshape(*fx.shape, 3)
    where, at, _ = texels(group('head'), 1024)
    uv, far = on_face.near(at)
    color = on_face.color(uv)
    mouth = (np.abs(at[:, 0]) < 0.0115) & (np.abs(at[:, 1] - 0.8445) < 0.0035) & (at[:, 2] > 0.04)
    moving = face.under(front, at)  # what an eye, a brow or the mouth may uncover
    dark = color.sum(1) < 330  # a lock's shadow or a stray bit of hair
    dirty = on_face.read(spread(locks, 9), uv) | (far > 0.0035) | mouth | dark | moving
    sums = color.sum(1)
    usual = np.median(sums[~dirty])
    dirty |= (sums < usual * 0.93) & (at[:, 2] > 0.01) & ((at[:, 1] > 0.9035) | ((np.abs(at[:, 0]) > 0.0405) & (at[:, 1] > 0.872) & (at[:, 2] > 0.028)))  # the locks' shadow
    dirty |= (sums < usual * 0.80) & head.is_eye(at)
    lit = color.sum(1) > np.median(color[~dirty].sum(1)) * 0.97
    scalp = far > 0.0035
    color = paint.fill(at, color, ~dirty & lit, scalp & dirty, 200, 8000)
    color = paint.fill(at, color, ~dirty, dirty & ~scalp & ~moving)
    color = paint.fill(at, color, ~dirty, moving & ~scalp, 160, 20000)
    pictures['head'] = {'image': paint.finish(where.shape, where, color, dirty)}
    # Hair, top, trousers and boots keep their paint.
    sources = {'hair': (skin_cut[1], big, hair_label == 1, hair_notes['valid'], 512, 0.02)}
    for k, n in ((2, 'top_tank'), (3, 'bottom_cargo'), (4, 'shoes_boots')):
        sources[n] = (donor_parts[k], donor['image'], donor_label == k, donor_notes['valid'], 1024 if k == 3 else 512, 0.012)
    for name, (p, image, label, ok, size, reach) in sources.items():
        s = paint.Source(p['points'], p['tris'], p['uv'], image, None)
        where, at, _ = texels(group(name), size)
        uv, far = s.near(at)
        color = s.color(uv)
        good = s.read(ndimage.binary_erosion(label, iterations=5), uv) & (far < reach)
        tone = cutting.lab(color)
        good &= np.linalg.norm(tone - np.median(tone[good], 0), axis=1) < {'hair': 17, 'bottom_cargo': 40}.get(name, 26)  # not the skin beside it
        color = paint.fill(at, color, good)
        pictures[name] = {'image': paint.finish(where.shape, where, color, ~good)}

    # Face layers: patches of the head itself, a hair in front of it, with the source's paint.
    hp, ht = skull['points'], skull['tris']
    hn = normals(hp, ht)
    smooth = Follow(hp, ht, hn)
    on_normals = lambda q: unit(smooth(q))
    picture, places_ = face.atlas(front)
    for slot in face.SLOTS:
        pictures[slot.lower()] = {'image': picture, 'alpha': 'BLEND' if slot == 'Mouth' else 'MASK', 'same': 'face'}
        x0, x1, y0, y1 = face.box(slot)
        ax, ay = face.painted(picture, places_, slot)
        p = hp[ht]
        front_ = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))[:, 2] > 0.12
        box = (p[..., 0].max(1) > x0) & (p[..., 0].min(1) < x1) & (p[..., 1].max(1) > y0) & (p[..., 1].min(1) < y1) & front_ & (p[..., 2].min(1) > 0.01)
        box &= np.array([b and ((ax > q[:, 0].min()) & (ax < q[:, 0].max()) & (ay > q[:, 1].min()) & (ay < q[:, 1].max())).any() for b, q in zip(box, p)])
        q, t = compact(hp + hn * 0.00045, ht[box])
        near_ = 0.0006
        for axis, edge_, way in ((0, ax.min() - near_, 1), (0, ax.max() + near_, -1), (1, ay.min() - near_, 1), (1, ay.max() + near_, -1)):  # no wider than its paint
            q, t = clip(q, t, (q[:, axis] - edge_) * way + 1e-7)
        made[slot] = {'points': q, 'tris': t, 'picture': slot.lower(), 'weights': np.tile(np.eye(len(names))[names.index('Head')], (len(q), 1)),
                      'uv': face.uv(slot, places_, q[t]), 'normals': on_normals(q[t].reshape(-1, 3)).reshape(-1, 3, 3), 'extras': {'slot': slot.lower()}}

    # One smooth surface over all the body's pieces.
    skins = [p for p in made.values() if p['picture'] in ('body', 'head')]
    at = np.cumsum([0] + [len(p['points']) for p in skins])
    gp, gt = np.vstack([p['points'] for p in skins]), np.vstack([p['tris'] + a for p, a in zip(skins, at)])
    for p in made.values():
        if 'normals' not in p:
            p['normals'] = crease_normals(p['points'], p['tris'], gp, gt, 70) if p['picture'] in ('body', 'head') else crease_normals(p['points'], p['tris'])

    # KORI's size: the hips of both are equally high, so her clips put these feet on the ground too.
    scale = kori[rig.P + 'LeftUpLeg'][2][1] / joints['LeftUpLeg'][1]
    final = {}
    for name, p in made.items():
        p = corners(p)
        top = np.argsort(-p['weights'], 1)[:, :4]
        best = np.take_along_axis(p['weights'], top, 1)
        best[best < 0.01] = 0
        p['joints'], p['weights'] = np.where(best > 0, top, 0), best / best.sum(1, keepdims=True)
        p['points'] = p['points'] * scale
        p['morphs'] = {k: v * scale for k, v in p['morphs'].items() if np.abs(v).max() > 1e-5}
        final[name] = p
    bones = [(n, parent, place * scale, r) for n, parent, place, r in bones]
    with open(out.replace('.glb', '.face.json'), 'w') as f:
        json.dump(face.sheet(places_), f, indent=1)
    covered = {h for p in final.values() for h in (p.get('extras') or {}).get('hides', [])}
    credit = {'copyright': CREDIT['copyright']}
    gltf.write(out, {k: p for k, p in final.items() if k not in covered}, bones, pictures, credit)  # as she is dressed, for any viewer
    gltf.write(out.replace('.glb', '-parts.glb'), final, bones, pictures, credit)  # every part, for a game that reads `hides`
    pickle.dump({'parts': {k: {a: b for a, b in v.items() if a != 'extras'} for k, v in final.items()}, 'scale': scale}, open(out + '.pkl', 'wb')) if os.environ.get('KEEP') else None
    count = {k: len(v['tris']) for k, v in final.items()}
    worn = {h for v in final.values() for h in (v.get('extras') or {}).get('hides', [])}
    print(json.dumps(count))
    print('all', sum(count.values()), 'dressed', sum(v for k, v in count.items() if k not in worn), 'height', round(float(scale * 1.0), 3), 'bones', len(bones), 'MB', round(os.path.getsize(out) / 1e6, 2))


def loose(p, weights, folds, names, skin):
    """Hands the cloth that stands off the leg to its fold's bone: most where it hangs free, nothing at knee, waist and cuff."""
    weights = weights.copy()
    gap = np.array([np.linalg.norm(q - got[0]) if (got := skin.nearest(q, 0.1)) else 0.1 for q in p])
    free = np.clip((gap - 0.006) / 0.016, 0, 1)
    give, take = {}, np.zeros(len(p))
    for n, (a, b, way, _) in folds.items():
        along = (p - a) @ (b - a) / ((b - a) @ (b - a))
        beside = p - a - along[:, None] * (b - a)
        facing = np.clip(unit(beside) @ way * 1.3, 0, 1)
        hang = np.sin(np.pi * np.clip((along - 0.12) / 0.72, 0, 1)) ** 0.7
        give[n] = 0.6 * free * hang * facing * (np.sign(p[:, 0]) == np.sign(a[0]))
        take += give[n]
    over = np.maximum(take / 0.85, 1)
    weights *= (1 - take / over)[:, None]
    for n, w in give.items():
        weights[:, names.index(n + '_0')] += w / over
    print('cloth on fold bones', int((take > 0.2).sum()), 'of', len(p))
    return weights


def segment(kind, side, r, k):
    """Which piece of the body a cell of the grid belongs to."""
    if kind == 'torso':
        if 5 <= r <= 8 and k <= 3:
            return 'Body_Breasts'
        if r <= 2 and k >= 6:
            return 'Body_Glutes'
        return 'Body_Pelvis' if r <= 2 else 'Body_LowerTorso' if r <= 5 else 'Body_UpperTorso'
    if kind == 'arm':
        return f'Body_Shoulder_{side}' if r <= 2 else f'Body_Bicep_{side}' if r <= 5 else f'Body_Forearm_{side}'
    if r <= 1 and 6 <= k <= 9:
        return 'Body_Glutes'
    return f'Body_Thigh_{side}' if r <= 4 else f'Body_Knee_{side}' if r <= 8 else f'Body_Calf_{side}'


if __name__ == '__main__':
    main(*sys.argv[1:4])
