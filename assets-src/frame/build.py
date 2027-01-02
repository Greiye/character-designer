"""
Builds the frame: one standard body, and outfits cut off other characters and
fitted on it. Writes GLB files, skin masks and frame.json into public/frame.

    python -I assets-src/frame/build.py <folder with the source .glb files> public/frame

The source characters are by Vault Models (CC BY 4.0); see public/frame/README.md.
"""
import base64, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

import cut as cutting
import glb

# The maker's bones, and the bones of the source rigs that go onto each.
BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
         'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot']
PARENT = {'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'leftUpperArm': 'chest', 'leftLowerArm': 'leftUpperArm', 'leftHand': 'leftLowerArm',
          'rightUpperArm': 'chest', 'rightLowerArm': 'rightUpperArm', 'rightHand': 'rightLowerArm', 'leftUpperLeg': 'hips', 'leftLowerLeg': 'leftUpperLeg',
          'leftFoot': 'leftLowerLeg', 'rightUpperLeg': 'hips', 'rightLowerLeg': 'rightUpperLeg', 'rightFoot': 'rightLowerLeg'}
JOINT = {'hips': 'Hips', 'spine': 'Spine', 'chest': 'Chest', 'neck': 'Neck', 'head': 'Head'}
ONTO = {'Root': 'hips', 'Hips': 'hips', 'Spine': 'spine', 'Chest': 'chest', 'Neck': 'neck', 'Head': 'head', 'Hair': 'head', 'HairEnd': 'head', 'Cape': 'chest', 'CapeEnd': 'chest',
        'Tabard': 'hips', 'Tail': 'hips', 'TailTip': 'hips'}
for side, s in (('left', 'L'), ('right', 'R')):
    JOINT.update({f'{side}UpperArm': f'UpperArm.{s}', f'{side}LowerArm': f'Forearm.{s}', f'{side}Hand': f'Hand.{s}', f'{side}UpperLeg': f'Thigh.{s}', f'{side}LowerLeg': f'Shin.{s}', f'{side}Foot': f'Foot.{s}'})
    ONTO.update({f'Clavicle.{s}': 'chest', f'UpperArm.{s}': f'{side}UpperArm', f'Forearm.{s}': f'{side}LowerArm', f'Hand.{s}': f'{side}Hand', f'Fingers.{s}': f'{side}Hand', f'Thumb.{s}': f'{side}Hand',
                 f'Thigh.{s}': f'{side}UpperLeg', f'Shin.{s}': f'{side}LowerLeg', f'Foot.{s}': f'{side}Foot', f'Toe.{s}': f'{side}Foot'})

# Soft parts: a bone each, moved by a soft body in the maker. Sizes in the source's units (1 = the character's height).
SOFT = [
    dict(name='leftBust', bone='chest', side=1, facing=1, rx=0.05, up=0.055, down=0.05, depth=0.05, most=0.85, frequency=3.4, damping=0.3, limit=0.024),
    dict(name='rightBust', bone='chest', side=-1, facing=1, rx=0.05, up=0.055, down=0.05, depth=0.05, most=0.85, frequency=3.4, damping=0.3, limit=0.024),
    dict(name='leftGlute', bone='hips', side=1, facing=-1, rx=0.06, up=0.06, down=0.065, depth=0.05, most=0.75, frequency=4.6, damping=0.36, limit=0.013),
    dict(name='rightGlute', bone='hips', side=-1, facing=-1, rx=0.06, up=0.06, down=0.065, depth=0.05, most=0.75, frequency=4.6, damping=0.36, limit=0.013),
]
METRES = 1.66  # the standard body's height with her hair
NECK = ('Neck', 'Head', 0.5)  # heads come off halfway up the neck
HEAD = {'bones': ['Head', 'Neck'], 'above': NECK, 'y': [0.72, 1.0]}
LEGS = ['Hips', 'Spine', 'Thigh.L', 'Shin.L', 'Foot.L', 'Thigh.R', 'Shin.R', 'Foot.R']
FEET = ['Shin.L', 'Shin.R', 'Foot.L', 'Foot.R', 'Toe.L', 'Toe.R']
CREDIT = {'author': 'Vault Models', 'license': 'CC BY 4.0', 'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/', 'changes': 'Cut into parts, fitted to one body and repainted by the character designer.'}

STANDARD = {
    'file': 'vault-3d-fee3ad3d', 'name': 'standard', 'url': 'https://sketchfab.com/Vault_Models',
    'parts': [
        {'id': 'hair.updo', 'slot': 'hair', **HEAD},
        # Her painted swimsuit becomes skin. A band and briefs of it are kept as pieces of their own, worn when nothing else is.
        {'id': 'under.band', 'y': [0.672, 0.726], 'not_bones': ['Head']},
        {'id': 'under.briefs', 'y': [0.4, 0.555], 'not_bones': ['Head']},
        {'id': 'suit', 'merge': True, 'y': [0.4, 0.8]},
    ],
}
NOT_LEGS = ['Thigh.L', 'Thigh.R', 'Shin.L', 'Shin.R', 'Foot.L', 'Foot.R', 'Toe.L', 'Toe.R']
HANDS = ['Hand.L', 'Hand.R', 'Fingers.L', 'Fingers.R', 'Thumb.L', 'Thumb.R']
URL = 'https://sketchfab.com/Vault_Models'


def donor(file, name, *parts, **more):
    return {'file': file, 'name': name, 'url': URL, 'parts': list(parts), **more}


def head(id, **more):
    return {'id': id, 'slot': 'hair', **HEAD, **more}


def top(id, y=(0.50, 0.82), core=(0.62, 0.72), bust=0.8, **more):
    return {'id': id, 'slot': 'top', 'y': list(y), 'not_bones': NOT_LEGS + HANDS, 'core': list(core), 'soft': {'bust': bust}, **more}


def bottom(id, y=(0.13, 0.68), core=(0.25, 0.45), glutes=0.6, cover=True, **more):
    return {'id': id, 'slot': 'bottom', 'cover': cover, 'y': list(y), 'bones': LEGS, 'core': list(core), 'soft': {'glutes': glutes}, **more}


def shoes(id, y=(0, 0.16), core=(0, 0.08), **more):
    return {'id': id, 'slot': 'shoes', 'y': list(y), 'bones': FEET + ['Thigh.L', 'Thigh.R'], 'core': list(core), **more}


DONORS = [
    donor('vault-3d-07f11b69', '07f11b69', head('hair.tousled'), top('top.tank'), bottom('bottom.cargo', glutes=0.45), shoes('shoes.boots')),
    donor('vault-3d-14fc84d3', '14fc84d3', head('hair.spiky'), top('top.sweater', y=(0.45, 0.82), bust=0.6), bottom('bottom.shorts', y=(0.45, 0.62), core=(0.5, 0.56), glutes=0.8), shoes('shoes.basic', y=(0, 0.08), core=(0, 0.05))),
    donor('vault-3d-5a3891fa', '5a3891fa', head('hair.bob'), top('top.shirt'), bottom('bottom.pants', y=(0.05, 0.66)), shoes('cleats', y=(0, 0.07), core=(0, 0.04), drop=True)),
    donor('vault-3d-9604f604', '9604f604', head('hair.mane'), top('top.tied', y=(0.62, 0.82), core=(0.68, 0.74)), bottom('bottom.fitted', y=(0.05, 0.62)), shoes('sneakers', y=(0, 0.07), core=(0, 0.04), drop=True)),
    donor('vault-3d-069dd379', '069dd379', head('hair.layered'), top('top.jacket', y=(0.45, 0.84), bust=0.4), bottom('bottom.skirt', y=(0.455, 0.58), core=(0.47, 0.52), cover=False), shoes('shoes.laced', y=(0, 0.455), core=(0, 0.2))),
    donor('sweater-girl', 'sweater-girl', head('hair.halfup'), top('top.hoodie', y=(0.38, 0.84), core=(0.55, 0.72), bust=0.5), shoes('shoes.leather', y=(0, 0.14))),
]


def dense(part, names):
    out = np.zeros((len(part['points']), len(names)))
    np.add.at(out, (np.arange(len(out))[:, None], part['bones']), part['weights'])
    return out


def onto_maker(weights, names):
    """Weights on the source's bones as weights on the maker's."""
    out = np.zeros((len(weights), len(BONES)))
    for i, name in enumerate(names):
        out[:, BONES.index(ONTO.get(name, 'hips'))] += weights[:, i]
    return out


def normals(points, tris):
    p = points[tris]
    n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def welded(points):
    _, ids = np.unique(np.round(points, 6), axis=0, return_inverse=True)
    return ids.ravel()


def point_normals(points, tris):
    ids = welded(points)
    p = points[tris]
    area = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    out = np.zeros((ids.max() + 1, 3))
    for k in range(3):
        np.add.at(out, ids[tris[:, k]], area)
    out = out[ids]
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def refit(mesh, joints):
    """Moves a character onto the standard's joints: every point goes with its bones."""
    delta = np.array([joints.get(n, mesh['joints'][n]) - mesh['joints'][n] for n in mesh['names']])
    w = np.zeros((len(mesh['points']), len(mesh['names'])))
    np.add.at(w, (np.arange(len(w))[:, None], mesh['bones']), mesh['weights'])
    mesh['points'] = mesh['points'] + w @ delta
    mesh['joints'] = {n: joints.get(n, mesh['joints'][n]) for n in mesh['names']}


AXIS = {'Hips': 'Spine', 'Spine': 'Chest', 'Chest': 'Neck', 'Neck': 'Head'}
for s_ in 'LR':
    AXIS.update({f'Clavicle.{s_}': f'UpperArm.{s_}', f'UpperArm.{s_}': f'Forearm.{s_}', f'Forearm.{s_}': f'Hand.{s_}', f'Thigh.{s_}': f'Shin.{s_}', f'Shin.{s_}': f'Foot.{s_}', f'Foot.{s_}': f'Toe.{s_}'})


def over(part, body, names, margin=0.007):
    """
    Pushes a garment out where the body would come through it. Each point moves
    straight away from the bones it follows, to just past the body's surface, so
    a tight top takes the body's shape and loose trousers stay as they are.
    """
    w = dense(part, names)
    p = part['points']
    moved, total = np.zeros_like(p), np.zeros(len(p))
    for k, name in enumerate(names):
        mine = np.nonzero(w[:, k] > 0.04)[0]
        if not len(mine):
            continue
        q = p[mine]
        if name in AXIS:
            a, b = body['joints'][name], body['joints'][AXIS[name]]
            along = (q - a) @ (b - a) / ((b - a) @ (b - a))
            t = np.clip(along, 0, 1)
            # Past the end of a bone the point is not around it: only the hips reach down past their joint.
            beside = (along > -0.15) & (along < 1.15) | (name == 'Hips')
            base = a + t[:, None] * (b - a)
            r = np.linalg.norm(q - base, axis=1)
            away = (q - base) / np.maximum(r, 1e-9)[:, None]
            skin = ray_first(base, away, body['points'], body['tris'])
            q = base + away * np.where(np.isfinite(skin) & beside & (r > 1e-6) & (skin < r + (0.08 if name in ('Hips', 'Spine', 'Chest') else 0.03)), np.maximum(r, skin + margin), r)[:, None]
        np.add.at(moved, mine, q * w[mine, k][:, None])
        np.add.at(total, mine, w[mine, k])
    part['points'] = np.where(total[:, None] > 0, moved / np.maximum(total, 1e-9)[:, None], p)


def ray_first(origins, directions, points, tris):
    """For each ray: how far to the mesh (inf when it misses)."""
    a, b, c = (points[tris[:, k]] for k in range(3))
    e1, e2 = b - a, c - a
    out = np.full(len(origins), np.inf)
    for s in range(0, len(origins), 400):
        o, d = origins[s:s + 400, None], directions[s:s + 400, None]
        h = np.cross(d, e2[None])
        det = np.einsum('rtk,tk->rt', h, e1)
        ok = np.abs(det) > 1e-12
        inv = 1 / np.where(ok, det, 1)
        t0 = o - a[None]
        u = np.einsum('rtk,rtk->rt', t0, h) * inv
        q = np.cross(t0, e1[None])
        v = np.einsum('rtk,rtk->rt', np.broadcast_to(d, q.shape), q) * inv
        t = np.einsum('rtk,tk->rt', q, e2) * inv
        out[s:s + 400] = np.where(ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-6), t, np.inf).min(1)
    return out


def ray_hits(origins, directions, points, tris, reach):
    """For each ray: does it meet the mesh within `reach`?"""
    return ray_first(origins, directions, points, tris) < reach


def hidden(body, part, out=0.09, back=0.012):
    """The body's triangles that a garment covers whole: their corners and middle all lie under it."""
    n = normals(body['points'], body['tris'])
    p = body['points'][body['tris']]
    spots = np.concatenate([p.mean(1)[:, None], p * 0.9 + p.mean(1)[:, None] * 0.1], 1)  # t, 4, 3
    lo, hi = part['points'].min(0) - out, part['points'].max(0) + out
    near = ((p.mean(1) > lo) & (p.mean(1) < hi)).all(1)
    covered = np.zeros(len(n), bool)
    o = spots[near].reshape(-1, 3)
    d = np.repeat(n[near], 4, 0)
    hit = ray_hits(o, d, part['points'], part['tris'], out) | ray_hits(o, -d, part['points'], part['tris'], back)
    covered[near] = hit.reshape(-1, 4).sum(1) >= 3
    return covered


def loop(part, low, high):
    """Points on the open edge of a part between two heights."""
    ids = welded(part['points'])
    t = ids[part['tris']]
    edges = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    uniq, count = np.unique(edges, axis=0, return_counts=True)
    first = np.zeros(ids.max() + 1, int)
    first[ids] = np.arange(len(ids))
    on = np.unique(uniq[count == 1])
    points = part['points'][first[on]]
    return points[(points[:, 1] > low) & (points[:, 1] < high)]


def join_neck(head, body, line, blend=0.03):
    """Brings the open end of a head's neck onto the body's."""
    ring, target = loop(head, line - 0.012, line + 0.012), loop(body, line - 0.012, line + 0.012)
    if not len(ring) or not len(target):
        return
    # The body's ring as many points along its edge.
    dense_target = np.vstack([target] + [target * (1 - k) + target[cKDTree(target).query(target, k=2)[1][:, 1]] * k for k in (0.25, 0.5, 0.75)])
    move = dense_target[cKDTree(dense_target).query(ring)[1]] - ring
    d, i = cKDTree(ring).query(head['points'])
    k = np.clip(1 - (head['points'][:, 1] - line) / blend, 0, 1) * (d < blend * 1.5)
    head['points'] = head['points'] + move[i] * k[:, None]


def soft_places(body):
    """Where the soft parts sit, found on the standard body."""
    p = body['points']
    j = body['joints']
    mid = j['Chest'][2]
    front = (np.abs(p[:, 0]) > 0.02) & (np.abs(p[:, 0]) < 0.09) & (p[:, 1] > j['Chest'][1] - 0.01) & (p[:, 1] < j['Chest'][1] + 0.08)
    apex = p[front][p[front][:, 2].argmax()]
    back = (np.abs(p[:, 0]) > 0.02) & (np.abs(p[:, 0]) < 0.1) & (p[:, 1] > j['Hips'][1] - 0.05) & (p[:, 1] < j['Hips'][1] + 0.06)
    seat = p[back][p[back][:, 2].argmin()]
    out = []
    for s in SOFT:
        tip = apex if s['facing'] > 0 else seat
        out.append({**s, 'x': abs(tip[0]), 'y': tip[1], 'z': tip[2] - s['facing'] * s['depth'], 'mid': mid})
    return out


def soft_weights(points, maker, places):
    """Share of each point that follows each soft bone: a mound around its place, on the torso and the thighs only."""
    limbs = maker[:, [BONES.index(b) for b in BONES if 'Arm' in b or 'Hand' in b or b in ('head', 'neck', 'leftLowerLeg', 'rightLowerLeg')]].sum(1)
    out = np.zeros((len(points), len(places)))
    for k, s in enumerate(places):
        dx = (points[:, 0] - s['side'] * s['x']) / s['rx']
        dy = points[:, 1] - s['y']
        dy = dy / np.where(dy > 0, s['up'], s['down'])
        m = np.clip(1 - dx * dx - dy * dy, 0, 1)
        z = np.clip((points[:, 2] - s['mid']) * s['facing'] / 0.045, 0, 1)
        out[:, k] = s['most'] * m * m * (3 - 2 * m) * z * z * (3 - 2 * z) * (1 - np.clip(limbs * 2, 0, 1))
    # The two sides overlap a little in the middle: the nearer one has the point.
    for a, b in ((0, 1), (2, 3)):
        both = out[:, a] + out[:, b]
        scale = np.where(both > 0, np.maximum(out[:, a], out[:, b]) / np.maximum(both, 1e-9), 1)
        out[:, a] *= scale
        out[:, b] *= scale
    return out


def finish(part, names, places):
    """A cut part in the maker's terms: metres, its bones, four weights a point."""
    maker = onto_maker(dense(part, names), names)
    soft = soft_weights(part['points'], maker, places)
    both = np.hstack([maker * (1 - soft.sum(1, keepdims=True)), soft])
    top = np.argsort(-both, 1)[:, :4]
    best = np.take_along_axis(both, top, 1)
    return dict(points=part['points'] * METRES, uv=part['uv'], tris=part['tris'], bones=top, weights=best / best.sum(1, keepdims=True))


def repaint(picture, notes, recipe, mesh):
    """The standard body wears a painted swimsuit. It becomes skin, so other clothes can go on."""
    ids = [p['id'] for p in recipe['parts']]
    suit = np.isin(notes['painted'], [ids.index(i) + 1 for i in ('under.band', 'under.briefs', 'suit')]) & notes['valid']
    at = notes['at']
    fill = ndimage.binary_dilation(suit, iterations=8) & notes['valid'] & (notes['painted'] != 1)
    skin = notes['is_skin'] & ~ndimage.binary_dilation(suit, iterations=12) & (at[..., 1] < mesh['joints']['Neck'][1]) & (at[..., 1] > 0.3)
    ys, xs = np.nonzero(skin)
    pick = np.random.default_rng(1).choice(len(ys), min(len(ys), 120000), replace=False)
    tree = cKDTree(at[ys[pick], xs[pick]])
    fy, fx = np.nonzero(fill)
    out = picture.copy()
    for s in range(0, len(fy), 200000):
        _, near = tree.query(at[fy[s:s + 200000], fx[s:s + 200000]], k=24)
        out[fy[s:s + 200000], fx[s:s + 200000]] = np.median(picture[ys[pick][near], xs[pick][near]], 1)
    # Soften the filled skin a little, within itself.
    blurred = np.stack([ndimage.gaussian_filter(np.where(fill, out[..., c], 0).astype(float), 3) for c in range(3)], -1) / np.maximum(ndimage.gaussian_filter(fill.astype(float), 3), 1e-6)[..., None]
    out[fill] = blurred[fill].clip(0, 255).astype(np.uint8)
    return cutting.pad(out, notes['valid']), notes['is_skin'] | fill


def joined(parts):
    """Several pieces as one mesh, one after the other."""
    at = np.cumsum([0] + [len(p['points']) for p in parts])
    return {**{k: np.concatenate([p[k] for p in parts]) for k in ('points', 'uv', 'bones', 'weights')}, 'tris': np.concatenate([p['tris'] + a for p, a in zip(parts, at)])}


def skin_mask(path, skin, valid):
    """Where a picture is skin, for the maker's skin colors. Spread a little past the islands' edges."""
    nearest = ndimage.distance_transform_edt(~valid, return_distances=False, return_indices=True)
    Image.fromarray((skin[tuple(nearest)] * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(path, optimize=True)


def srgb(lab_color):
    l, a, b = lab_color
    fy = (l + 16) / 116
    f = np.array([fy + a / 500, fy, fy - b / 200])
    xyz = np.where(f > 0.2069, f ** 3, (f - 16 / 116) / 7.787) * [0.9505, 1.0, 1.089]
    rgb = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]]) @ xyz
    rgb = np.where(rgb > 0.0031308, 1.055 * np.clip(rgb, 0, None) ** (1 / 2.4) - 0.055, 12.92 * rgb)
    return [round(float(v), 4) for v in np.clip(rgb, 0, 1)]


def cached(mesh, recipe):
    """A cut, kept between runs in $FRAME_CACHE while the recipe and the cutting code stay the same."""
    folder = os.environ.get('FRAME_CACHE')
    if not folder:
        return cutting.cut(mesh, recipe)
    import hashlib, pickle
    key = hashlib.sha1((json.dumps(recipe, sort_keys=True) + open(cutting.__file__).read() + str(mesh['points'].sum())).encode()).hexdigest()[:16]
    path = f'{folder}/{recipe["name"]}-{key}.pkl'
    if not os.path.exists(path):
        os.makedirs(folder, exist_ok=True)
        pickle.dump(cutting.cut(mesh, recipe), open(path, 'wb'))
    return pickle.load(open(path, 'rb'))


def main(source, out):
    os.makedirs(out, exist_ok=True)
    mesh = glb.read(f'{source}/{STANDARD["file"]}.glb')
    parts, plain, _, notes = cached(mesh, STANDARD)
    picture, skin = repaint(plain, notes, STANDARD, mesh)
    under = {'under.band': parts[2], 'under.briefs': parts[3]}
    # The body is whole under its underwear: the same triangles, painted as skin.
    body, head = {**joined([parts[0], parts[2], parts[3]]), 'joints': mesh['joints']}, parts[1]
    places = soft_places(body)
    joints = {b: mesh['joints'][JOINT[b]] for b in BONES}
    line = mesh['joints'][NECK[0]][1] * (1 - NECK[2]) + mesh['joints'][NECK[1]][1] * NECK[2]
    skeleton = [(b, PARENT.get(b), (joints[b] * METRES).tolist()) for b in BONES] + [(s['name'], s['bone'], [s['side'] * s['x'] * METRES, s['y'] * METRES, s['z'] * METRES]) for s in places]
    manifest = {
        'version': 1, 'unit': 'metre', 'bones': [b[0] for b in skeleton],
        'joints': {b: [round(v, 5) for v in at] for b, _, at in skeleton},
        'tips': {
            'head': [0, round(float(mesh['points'][:, 1].max() - 0.03) * METRES, 5), round(float(joints['head'][2]) * METRES, 5)],
            **{f'{side}Hand': [round(float(v) * METRES, 5) for v in mesh['joints'][f'Hand.{s}'] + (mesh['joints'][f'Fingers.{s}'] - mesh['joints'][f'Hand.{s}']) * 1.8] for side, s in (('left', 'L'), ('right', 'R'))},
            **{f'{side}Foot': [round(float(v) * METRES, 5) for v in mesh['joints'][f'Toe.{s}'] * [1, 0, 1] + [0, 0.01, 0.03]] for side, s in (('left', 'L'), ('right', 'R'))},
        },
        'soft': [{'name': s['name'], 'bone': s['bone'], 'part': 'bust' if s['facing'] > 0 else 'glutes',
                  'center': [round(v * METRES, 5) for v in (s['side'] * s['x'], s['y'], s['z'])],
                  'radii': [round(s[k] * METRES, 5) for k in ('rx', 'up', 'down')], 'depth': round(s['depth'] * METRES, 5), 'facing': s['facing'],
                  'frequency': s['frequency'], 'damping': s['damping'], 'limit': s['limit']} for s in places],
        'files': {}, 'parts': {},
    }

    def save(recipe, meshes, picture, skin, valid, tone):
        name = recipe['name']
        glb.write(f'{out}/{name}.glb', meshes, picture, skeleton, extras={'credit': CREDIT['author'], 'license': CREDIT['license']})
        skin_mask(f'{out}/{name}.skin.png', skin, valid)
        manifest['files'][name] = {'model': f'{name}.glb', 'skin': f'{name}.skin.png', 'skinColor': srgb(tone), 'source': recipe['file'], 'credit': {**CREDIT, 'url': recipe['url']}}

    done = {'body': finish(body, mesh['names'], places), 'hair_updo': finish(head, mesh['names'], places)}
    save(STANDARD, done, picture, skin, notes['valid'], notes['skin'])
    manifest['body'] = {'file': 'standard', 'mesh': 'body', 'triangles': len(body['tris'])}
    manifest['parts']['hair.updo'] = {'slot': 'hair', 'file': 'standard', 'mesh': 'hair_updo', 'triangles': len(head['tris'])}
    # Underwear: lifted a hair off the skin, with the swimsuit's own paint. Worn when the slot it stands in for is empty.
    done, manifest['under'] = {}, []
    for (name, part), slot, soft in zip(under.items(), ('top', 'bottom'), ({'bust': 1}, {'glutes': 1})):
        part['points'] = part['points'] + point_normals(part['points'], part['tris']) * 0.0015
        done[name.replace('.', '_')] = finish(part, mesh['names'], places)
        manifest['under'].append({'unless': slot, 'file': 'underwear', 'mesh': name.replace('.', '_'), 'triangles': len(part['tris']), 'soft': soft})
    save({**STANDARD, 'name': 'underwear'}, done, plain, np.zeros_like(skin), notes['valid'], notes['skin'])

    for recipe in DONORS:
        donor = glb.read(f'{source}/{recipe["file"]}.glb')
        refit(donor, mesh['joints'])
        parts, picture, label, notes = cached(donor, recipe)
        done = {}
        for spec, part in zip(recipe['parts'], parts[1:]):
            if not len(part['tris']) or spec.get('drop'):
                continue
            entry = {'slot': spec['slot'], 'file': recipe['name'], 'mesh': spec['id'].replace('.', '_'), 'triangles': len(part['tris'])}
            if spec['slot'] == 'hair':
                join_neck(part, body, line)
            else:
                # Layers: shoes and stockings lie under trousers and skirts, and tops hang over those.
                over(part, body, donor['names'], {'shoes': 0.004, 'bottom': 0.008, 'top': 0.012}[spec['slot']])
                covered = hidden(body, part)
                if spec.get('cover'):
                    # Trousers close around the hips and legs: everything of those between waist and hem is under them.
                    lead = onto_maker(dense(body, mesh['names']), mesh['names']).argmax(1)[body['tris']]
                    lower = np.isin(lead, [BONES.index(b) for b in BONES if 'Leg' in b or b == 'hips']).all(1)
                    y = body['points'][body['tris']][..., 1]
                    covered |= lower & (y.min(1) > part['points'][:, 1].min() + 0.012) & (y.max(1) < part['points'][:, 1].max() - 0.012)
                entry['hides'] = base64.b64encode(np.packbits(covered, bitorder='little').tobytes()).decode()
                entry['hidden'] = int(covered.sum())
                entry['soft'] = spec.get('soft', {})
            done[entry['mesh']] = finish(part, donor['names'], places)
            manifest['parts'][spec['id']] = entry
            print(spec['id'], entry['triangles'], entry.get('hidden'))
        heads = np.isin(label, [k + 1 for k, s in enumerate(recipe['parts']) if s['slot'] == 'hair'])
        save(recipe, done, picture, notes['is_skin'] & heads, notes['valid'], notes['skin'])
    json.dump(manifest, open(f'{out}/frame.json', 'w'), separators=(',', ':'))
    print({k: (v['triangles']) for k, v in manifest['parts'].items()}, manifest['body'])


if __name__ == '__main__':
    main(*sys.argv[1:3])
