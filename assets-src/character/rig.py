"""KORI's skeleton from Artheria: Project Delver, on this body: the same bones, turned the same way, so her clips play on it."""
import numpy as np
from mesh import unit

P = 'mixamorig:'
# KORI's rest pose: each bone's own x and y direction (from demo/models/kori.glb).
FRAME = {
    'Hips': ((1, 0, 0), (0, 1, 0)), 'Spine': ((1, 0, 0), (0, 1, -0.04)), 'Spine1': ((1, 0, 0), (0, 1, -0.04)), 'Spine2': ((1, 0, 0), (0, 1, -0.04)),
    'Neck': ((1, 0, 0), (0, 1, 0)), 'Head': ((1, 0, 0), (0, 1, 0)), 'HeadTop_End': ((1, 0, 0), (0, 1, 0)),
}


def turn(a, b):
    """The smallest rotation that brings direction a onto b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def quaternion(m):
    from scipy.spatial.transform import Rotation
    return Rotation.from_matrix(m).as_quat()


def skeleton(kori, joints, soft, chains):
    """
    `kori` = name -> (parent, 3x3 rest rotation, place) read from her file, `joints` = where this body's bones sit.
    Returns [(name, parent, place, rotation)], parents first.
    """
    child = {'LeftShoulder': 'LeftArm', 'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand', 'LeftUpLeg': 'LeftLeg', 'LeftLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase', 'LeftToeBase': 'LeftToe_End'}
    child.update({k.replace('Left', 'Right'): v.replace('Left', 'Right') for k, v in child.items()})
    out = []
    for name, (parent, rest, _) in kori.items():
        plain = name.replace(P, '')
        if plain not in joints:
            continue
        r = rest
        if plain in child:
            r = turn(rest[:, 1], joints[child[plain]] - joints[plain]) @ rest
        elif plain.endswith('Hand'):
            r = next(b[3] for b in out if b[0] == P + plain.replace('Hand', 'ForeArm'))
        out.append((name, parent, np.array(joints[plain], float), r))
    for name, parent, place in soft:
        out.append((name, parent, np.array(place, float), np.eye(3)))
    for name, parent, a, b in chains:
        # A chain's bones point along it, so a spring swings it about its root.
        out.append((name, parent, np.array(a, float), turn([0, 1, 0], np.array(b, float) - a)))
    return out
