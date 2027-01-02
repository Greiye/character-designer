"""Writes one GLB with many skinned parts, several pictures, and sizes as morph targets."""
import io, json, struct
import numpy as np
from PIL import Image
from rig import quaternion


def write(path, parts, bones, pictures, extras=None):
    """
    `parts`: name -> dict(points, normals, uv, tris, joints, weights, picture, morphs {name: offsets}, extras).
    `bones`: [(name, parent, place, rotation)]. `pictures`: name -> dict(image, alpha 'OPAQUE'|'MASK'|'BLEND').
    """
    chunks, views, accessors, size = [], [], [], 0

    def push(raw, target=None):
        nonlocal size
        views.append({'buffer': 0, 'byteOffset': size, 'byteLength': len(raw), **({'target': target} if target else {})})
        raw += b'\0' * (-len(raw) % 4)
        chunks.append(raw)
        size += len(raw)
        return len(views) - 1

    def accessor(data, kind, ctype, target=None, bounds=False):
        data = np.ascontiguousarray(data)
        accessors.append({'bufferView': push(data.tobytes(), target), 'componentType': ctype, 'count': len(data), 'type': kind,
                          **({'min': data.min(0).tolist(), 'max': data.max(0).tolist()} if bounds else {})})
        return len(accessors) - 1

    index = {b[0]: i for i, b in enumerate(bones)}
    world = []
    for _, _, place, r in bones:
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = r, place
        world.append(m)
    nodes = []
    for i, (name, parent, _, _) in enumerate(bones):
        local = world[i] if parent not in index else np.linalg.inv(world[index[parent]]) @ world[i]
        nodes.append({'name': name, 'translation': local[:3, 3].tolist(), 'rotation': quaternion(local[:3, :3]).tolist()})
        if parent in index:
            nodes[index[parent]].setdefault('children', []).append(i)
    inverse = np.array([np.linalg.inv(m).T for m in world], '<f4').reshape(-1, 16)
    skins = [{'joints': list(range(len(bones))), 'skeleton': 0, 'inverseBindMatrices': accessor(inverse, 'MAT4', 5126)}]
    holder = len(nodes)
    nodes.append({'name': 'Armature', 'children': [i for i, b in enumerate(bones) if b[1] not in index]})
    images, textures, materials, number, shared = [], [], [], {}, {}
    for name, p in pictures.items():
        key = p.get('same', name)  # materials that share a picture, each free to move it
        if key not in shared:
            out = io.BytesIO()
            Image.fromarray(p['image']).save(out, 'PNG', optimize=True)
            images.append({'name': key, 'bufferView': push(out.getvalue()), 'mimeType': 'image/png'})
            textures.append({'source': len(images) - 1, 'sampler': 1 if 'same' in p else 0})  # smaller copies of an atlas would mix its cells
            shared[key] = len(textures) - 1
        number[name] = len(materials)
        materials.append({'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': shared[key]}, 'metallicFactor': 0, 'roughnessFactor': 0.9},
                          **({'alphaMode': p['alpha']} if p.get('alpha', 'OPAQUE') != 'OPAQUE' else {}), **({'alphaCutoff': 0.5} if p.get('alpha') == 'MASK' else {})})
    meshes = []
    for name, m in parts.items():
        at = {'POSITION': accessor(m['points'].astype('<f4'), 'VEC3', 5126, 34962, True), 'NORMAL': accessor(m['normals'].astype('<f4'), 'VEC3', 5126, 34962),
              'TEXCOORD_0': accessor(m['uv'].astype('<f4'), 'VEC2', 5126, 34962), 'JOINTS_0': accessor(m['joints'].astype('u1'), 'VEC4', 5121, 34962), 'WEIGHTS_0': accessor(m['weights'].astype('<f4'), 'VEC4', 5126, 34962)}
        prim = {'attributes': at, 'indices': accessor(m['tris'].astype('<u2').reshape(-1, 1), 'SCALAR', 5123, 34963), 'material': number[m['picture']]}
        mesh = {'name': name, 'primitives': [prim]}
        if m.get('morphs'):
            prim['targets'] = [{'POSITION': accessor(o.astype('<f4'), 'VEC3', 5126, 34962, True)} for o in m['morphs'].values()]
            mesh['weights'] = [int(k in m.get('shown', ())) for k in m['morphs']]
            mesh['extras'] = {'targetNames': list(m['morphs'])}
        meshes.append(mesh)
        nodes.append({'name': name, 'mesh': len(meshes) - 1, 'skin': 0, **({'extras': m['extras']} if m.get('extras') else {})})
        nodes[holder]['children'].append(len(nodes) - 1)
    g = {'asset': {'version': '2.0', 'generator': 'character-designer assets-src/character', **(extras or {})}, 'scene': 0, 'scenes': [{'nodes': [holder]}], 'nodes': nodes, 'meshes': meshes, 'skins': skins,
         'materials': materials, 'textures': textures, 'images': images, 'samplers': [{'magFilter': 9729, 'minFilter': 9987}, {'magFilter': 9729, 'minFilter': 9729}], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': size}]}
    text = json.dumps(g, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + size) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', size, b'BIN\0') + b''.join(chunks))
