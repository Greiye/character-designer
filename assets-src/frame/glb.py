"""Reads and writes the GLB files of the frame: skinned meshes that share one skeleton and one texture."""
import io, json, struct
import numpy as np
from PIL import Image

_T = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1', 5120: 'i1', 5122: '<i2'}
_N = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def _local(node):
    if 'matrix' in node:
        return np.array(node['matrix'], float).reshape(4, 4).T
    m = np.eye(4)
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                          [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(node.get('scale', [1, 1, 1]))
    m[:3, 3] = node.get('translation', [0, 0, 0])
    return m


def read(path):
    """One mesh in its rest pose: points, uv, triangles, the bones' names and joints, weights per point, the picture."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    g = json.loads(raw[20:20 + n])
    blob = raw[20 + n + 8:]

    def acc(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        d = np.dtype(_T[a['componentType']])
        k = _N[a['type']]
        out = np.ndarray((a['count'], k), d, blob, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride') or d.itemsize * k, d.itemsize)).astype(float)
        return out / np.iinfo(d).max if a.get('normalized') else out

    nodes = g['nodes']
    world = {}

    def walk(i, parent):
        world[i] = parent @ _local(nodes[i])
        for c in nodes[i].get('children', []):
            walk(c, world[i])

    for i in g['scenes'][g.get('scene', 0)]['nodes']:
        walk(i, np.eye(4))
    points, uvs, tris, bones, weights, names, joints, parents = [], [], [], [], [], [], {}, {}
    offset = 0
    for i, node in enumerate(nodes):
        if 'mesh' not in node:
            continue
        skin = g['skins'][node['skin']] if 'skin' in node else None
        if skin and not names:
            names = [nodes[j].get('name') for j in skin['joints']]
            inverse = acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
            pose = np.array([world[j] @ inverse[k] for k, j in enumerate(skin['joints'])])
            joints = {nodes[j].get('name'): world[j][:3, 3] for j in skin['joints']}
            for j in skin['joints']:
                for c in nodes[j].get('children', []):
                    parents[nodes[c].get('name')] = nodes[j].get('name')
        for prim in g['meshes'][node['mesh']]['primitives']:
            at = prim['attributes']
            p = np.c_[acc(at['POSITION']), np.ones(g['accessors'][at['POSITION']]['count'])]
            if skin:
                j, w = acc(at['JOINTS_0']).astype(int), acc(at['WEIGHTS_0'])
                w = w / w.sum(1, keepdims=True)
                p = np.einsum('nk,nkij,nj->ni', w, pose[j], p)
                bones.append(j)
                weights.append(w)
            else:
                p = p @ world[i].T
            points.append(p[:, :3])
            uvs.append(acc(at['TEXCOORD_0']))
            tris.append(acc(prim['indices']).astype(int).reshape(-1, 3) + offset)
            offset += len(p)
    view = g['bufferViews'][g['images'][g['textures'][g['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['bufferView']]
    image = np.asarray(Image.open(io.BytesIO(blob[view.get('byteOffset', 0):][:view['byteLength']])).convert('RGB'))
    return dict(points=np.vstack(points), uv=np.vstack(uvs), tris=np.vstack(tris), bones=np.vstack(bones) if bones else None,
                weights=np.vstack(weights) if weights else None, names=names, joints=joints, parents=parents, image=image)


def write(path, meshes, image, bones=None, quality=90, extras=None):
    """`meshes`: name -> dict(points, uv, tris[, bones, weights]). `bones`: list of (name, parent or None, joint) in skin order."""
    chunks, views, accessors = [], [], []

    def push(data, target=None):
        data = np.ascontiguousarray(data)
        at = sum(len(c) for c in chunks)
        raw = data.tobytes()
        chunks.append(raw + b'\0' * (-len(raw) % 4))
        views.append({'buffer': 0, 'byteOffset': at, 'byteLength': len(raw), **({'target': target} if target else {})})
        return len(views) - 1

    def accessor(data, kind, ctype, target=None, bounds=False):
        view = push(data, target)
        accessors.append({'bufferView': view, 'componentType': ctype, 'count': len(data), 'type': kind,
                          **({'min': data.min(0).tolist(), 'max': data.max(0).tolist()} if bounds else {})})
        return len(accessors) - 1

    nodes, gl_meshes, skins = [], [], []
    if bones:
        index = {name: i for i, (name, _, _) in enumerate(bones)}
        for name, parent, joint in bones:
            rest = np.array(joint, float) - (np.array(bones[index[parent]][2], float) if parent else 0)
            nodes.append({'name': name, 'translation': rest.tolist(), 'children': []})
        for i, (name, parent, _) in enumerate(bones):
            if parent:
                nodes[index[parent]]['children'].append(i)
        inverse = np.tile(np.eye(4, dtype='<f4'), (len(bones), 1, 1))
        for i, (_, _, joint) in enumerate(bones):
            inverse[i, 3, :3] = -np.array(joint)  # column-major
        skins.append({'joints': list(range(len(bones))), 'inverseBindMatrices': accessor(inverse.reshape(-1, 16), 'MAT4', 5126)})
        for node in nodes:
            if not node['children']:
                del node['children']
    roots = [i for i, (_, parent, _) in enumerate(bones or []) if not parent]
    for name, m in meshes.items():
        at = {'POSITION': accessor(m['points'].astype('<f4'), 'VEC3', 5126, 34962, True), 'TEXCOORD_0': accessor(m['uv'].astype('<f4'), 'VEC2', 5126, 34962)}
        if bones and m.get('weights') is not None:
            at['JOINTS_0'] = accessor(m['bones'].astype('u1'), 'VEC4', 5121, 34962)
            at['WEIGHTS_0'] = accessor(m['weights'].astype('<f4'), 'VEC4', 5126, 34962)
        gl_meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': accessor(m['tris'].astype('<u4').reshape(-1, 1), 'SCALAR', 5125, 34963), 'material': 0}]})
        nodes.append({'name': name, 'mesh': len(gl_meshes) - 1, **({'skin': 0} if 'JOINTS_0' in at else {})})
        roots.append(len(nodes) - 1)
    out = io.BytesIO()
    Image.fromarray(image).save(out, 'JPEG', quality=quality)
    picture = push(np.frombuffer(out.getvalue(), 'u1'))
    gltf = {
        'asset': {'version': '2.0', 'generator': 'character-designer assets-src/frame', **({'extras': extras} if extras else {})},
        'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': gl_meshes, **({'skins': skins} if skins else {}),
        'materials': [{'name': 'painted', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}, 'extensions': {'KHR_materials_unlit': {}}}],
        'extensionsUsed': ['KHR_materials_unlit'],
        'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'images': [{'bufferView': picture, 'mimeType': 'image/jpeg'}],
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': sum(len(c) for c in chunks)}],
    }
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    body = b''.join(chunks)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(body)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(body), b'BIN\0') + body)
