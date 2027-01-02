import { inflateSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { colorOf, encodePng, hexOf, ModelParts, Paper, partOfBone, Patches, repeat, type ModelSliders } from '../src/renderers/models';
import { patchGlb, type GltfJson } from '../src/renderers/models/patch';

/** A made-up figure: a column of three points per bone, a face piece hidden by a zero scale, and a clip that moves the hips. */
const NODES = [
  { name: 'Armature', children: [1, 10] },
  { name: 'pelvis', translation: [0, 1, 0], children: [2, 5, 7] },
  { name: 'spine', translation: [0, 0.2, 0], children: [3] },
  { name: 'chest', translation: [0, 0.2, 0], children: [4] },
  { name: 'head', translation: [0, 0.3, 0], children: [9] },
  { name: 'thigh.l', translation: [0.1, 0, 0], rotation: [1, 0, 0, 0], children: [6] },
  { name: 'foot.l', translation: [0, 1, 0] },
  { name: 'thigh.r', translation: [-0.1, 0, 0], rotation: [1, 0, 0, 0], children: [8] },
  { name: 'foot.r', translation: [0, 1, 0] },
  { name: 'eye', translation: [0, 0.1, 0.1], scale: [0, 0, 0], mesh: 1 },
  { name: 'Body', mesh: 0, skin: 0 },
];
const JOINTS = [1, 2, 3, 4, 5, 6, 7, 8];

function figure(): ArrayBuffer {
  const world: THREE.Matrix4[] = [];
  const visit = (i: number, parent: THREE.Matrix4) => {
    const { translation = [0, 0, 0], rotation = [0, 0, 0, 1], children = [] } = NODES[i]! as { translation?: number[]; rotation?: number[]; children?: number[] };
    world[i] = parent.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...translation), new THREE.Quaternion(...rotation), new THREE.Vector3(1, 1, 1)));
    children.forEach((c) => visit(c, world[i]!));
  };
  visit(0, new THREE.Matrix4());
  const [position, joints, weights]: [number[], number[], number[]] = [[], [], []];
  JOINTS.forEach((node, j) => {
    for (const p of [[0.05, 0, 0], [-0.05, 0, 0], [0, 0.05, 0.05]]) {
      position.push(...new THREE.Vector3(...p).applyMatrix4(world[node]!).toArray());
      joints.push(j, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
  });
  const chunks: Uint8Array[] = [];
  const json: Record<string, unknown> & { bufferViews: object[]; accessors: object[] } = { asset: { version: '2.0' }, bufferViews: [], accessors: [] } as never;
  let length = 0;
  const add = (values: Float32Array | Uint16Array, type: string, size: number, more = {}) => {
    const bytes = new Uint8Array(values.buffer);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    chunks.push(bytes);
    length += bytes.length;
    return json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: values instanceof Float32Array ? 5126 : 5123, count: values.length / size, type, ...more }) - 1;
  };
  const bounds = { min: [-2, -2, -2], max: [2, 2, 2] };
  Object.assign(json, {
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: NODES,
    meshes: [
      { primitives: [{ attributes: { POSITION: add(Float32Array.from(position), 'VEC3', 3, bounds), JOINTS_0: add(Uint16Array.from(joints), 'VEC4', 4), WEIGHTS_0: add(Float32Array.from(weights), 'VEC4', 4) } }] },
      { primitives: [{ attributes: { POSITION: add(Float32Array.from([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0]), 'VEC3', 3, bounds) } }] },
    ],
    skins: [{ joints: JOINTS, inverseBindMatrices: add(Float32Array.from(JOINTS.flatMap((n) => world[n]!.clone().invert().elements)), 'MAT4', 16) }],
    animations: [{ name: 'Bob', samplers: [{ input: add(Float32Array.from([0, 1]), 'SCALAR', 1, { min: [0], max: [1] }), output: add(Float32Array.from([0, 1, 0, 0, 1.5, 0]), 'VEC3', 3) }], channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }] }],
    buffers: [{ byteLength: length }],
  });
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(28 + padded + length).fill(32);
  const view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, padded, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
  out.set(text, 20);
  view.setUint32(20 + padded, length, true);
  view.setUint32(24 + padded, 0x004e4942, true);
  let at = 28 + padded;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out.buffer;
}

const open = async (data: ArrayBuffer = figure()) => {
  const { scene, animations, parser } = await new GLTFLoader().parseAsync(data, '');
  return { scene, animations, parser, parts: new ModelParts(scene, animations) };
};
const spot = (scene: THREE.Object3D, name: string) => scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
/** Every corner of the skin where its bones hold it. */
const corners = (scene: THREE.Object3D) => {
  scene.updateMatrixWorld(true);
  const mesh = scene.getObjectByName('Body') as THREE.SkinnedMesh;
  mesh.skeleton.update();
  return Array.from({ length: mesh.geometry.attributes.position!.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
};
const LEGS: ModelSliders = { bones: { 'legs.l': { length: 1.5 }, 'legs.r': { length: 1.5 }, head: { size: 2 }, chest: { thickness: 1.4 } }, pieces: { 1: { up: 0.1 } } };

describe('part sliders', () => {
  it('knows the bones of common skeletons', () => {
    const of = (name: string) => Object.values(partOfBone(name) ?? {}).join('.');
    expect(['mixamorigLeftUpLeg', 'mixamorigLeftForeArm', 'mixamorigHips', 'mixamorigRightToeBase'].map(of)).toEqual(['legs.l', 'arms.l', 'hips.', 'feet.r']);
    expect(['calf_r', 'clavicle_l', 'lowerarm_l', 'spine_02', 'ball_l'].map(of)).toEqual(['legs.r', 'shoulders.l', 'arms.l', 'waist.', 'feet.l']);
    expect(['J_Bip_L_UpperArm', 'J_Bip_C_Neck', 'J_Bip_R_Hand', 'DEF-shin.L', 'Armature'].map(of)).toEqual(['arms.l', 'neck.', 'hands.r', 'legs.l', '']);
  });

  it('lists the parts of a body, and the pieces that hang on it', async () => {
    const { parts } = await open();
    expect(parts.bones.map((b) => [b.id, b.pair])).toEqual([['head', false], ['chest', false], ['waist', false], ['hips', false], ['legs', true], ['feet', true]]);
    expect(parts.pieces.map((p) => p.label)).toEqual(['eye']);
  });

  it('makes legs longer and keeps the feet on the floor', async () => {
    const { scene, parts } = await open();
    const before = corners(scene);
    parts.apply(LEGS);
    const after = corners(scene);
    expect(Math.min(...after.map((p) => p.y))).toBeCloseTo(Math.min(...before.map((p) => p.y)));
    expect(spot(scene, 'thighl').y - spot(scene, 'footl').y).toBeCloseTo(1.5);
    // The head's points are twice as far from its joint.
    expect(after[9]!.distanceTo(after[10]!)).toBeCloseTo(0.2);
    expect(after[6]!.distanceTo(after[7]!)).toBeCloseTo(0.14);
  });

  it('goes back exactly', async () => {
    const { scene, animations, parts } = await open();
    const before = corners(scene).map((p) => p.toArray());
    parts.apply(LEGS);
    parts.apply({ bones: {}, pieces: {} });
    corners(scene).forEach((p, i) => p.toArray().forEach((v, k) => expect(v).toBeCloseTo(before[i]![k]!, 6)));
    expect([...animations[0]!.tracks[0]!.values]).toEqual([0, 1, 0, 0, 1.5, 0]);
    expect(parts.moved.size + parts.reshaped.size).toBe(0);
  });

  it('writes a file that opens the same way, clips and hidden pieces included', async () => {
    const data = figure();
    const { scene, animations, parser, parts } = await open(data);
    parts.apply(LEGS);
    const nodeOf = (o: THREE.Object3D) => (parser.associations.get(o) as { nodes: number }).nodes;
    const out = patchGlb(data, {
      moved: new Map([...parts.moved].map(([o, m]) => [nodeOf(o), { ...m, position: parts.placeOf(o).toArray() }])),
      shapes: new Map([...parts.reshaped].map((m) => [nodeOf(m), new Map([[0, { position: m.geometry.attributes.position!.array as Float32Array, morphs: [] }]])])),
      skins: new Map([[0, Float32Array.from((scene.getObjectByName('Body') as THREE.SkinnedMesh).skeleton.boneInverses.flatMap((m) => m.elements))]]),
      images: new Map(),
    });
    const again = await open(out.buffer);
    const [a, b] = [corners(scene), corners(again.scene)];
    a.forEach((p, i) => expect(p.distanceTo(b[i]!)).toBeLessThan(1e-5));
    again.animations[0]!.tracks[0]!.values.forEach((v, i) => expect(v).toBeCloseTo(animations[0]!.tracks[0]!.values[i]!, 5));
    expect(animations[0]!.tracks[0]!.values[1]).toBeCloseTo(1.5);
    const eye = (s: THREE.Object3D) => [...(s.getObjectByName('eye') as THREE.Mesh).geometry.attributes.position!.array];
    eye(scene).forEach((v, i) => expect(eye(again.scene)[i]).toBeCloseTo(v));
    expect(eye(scene)[3]! - eye(scene)[0]!).toBeCloseTo(0.2); // grows with the head
  });

  it('leaves a file alone when nothing changed', () => {
    const data = figure();
    const json = (d: ArrayBuffer) => JSON.parse(new TextDecoder().decode(new Uint8Array(d, 20, new DataView(d).getUint32(12, true)))) as GltfJson;
    expect(json(patchGlb(data, { moved: new Map(), shapes: new Map(), skins: new Map(), images: new Map() }).buffer)).toEqual(json(data));
  });

  it('puts a painted picture in the place of the old one', () => {
    const data = figure();
    const png = Uint8Array.of(1, 2, 3, 4, 5);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, new DataView(data).getUint32(12, true)))) as GltfJson;
    json.images = [{ mimeType: 'image/jpeg', bufferView: 0 }];
    const text = new TextEncoder().encode(JSON.stringify(json));
    const file = new Uint8Array(20 + text.length);
    const view = new DataView(file.buffer);
    [0x46546c67, 2, file.length, text.length, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
    file.set(text, 20);
    const out = patchGlb(file.buffer, { moved: new Map(), shapes: new Map(), skins: new Map(), images: new Map([[0, png]]) });
    const length = new DataView(out.buffer).getUint32(12, true);
    const now = JSON.parse(new TextDecoder().decode(out.subarray(20, 20 + length))) as GltfJson;
    expect(now.images![0]).toEqual({ mimeType: 'image/png', bufferView: 0 });
    expect([...out.subarray(28 + length, 33 + length)]).toEqual([...png]);
  });
});

describe('pixel painting', () => {
  const red = colorOf('#ff0000');
  const paper = (w = 8, h = 8) => new Paper(0, 'test', w, h, new Uint8Array(w * h * 4));
  const map = (p: Paper) => Array.from({ length: p.height }, (_, y) => Array.from({ length: p.width }, (_, x) => (p.color(x, y) ? '#' : '.')).join(''));

  it('paints whole pixels and nothing else', () => {
    const p = paper(4, 4);
    p.stamp(1, 1, 1, red);
    expect(map(p)).toEqual(['....', '.#..', '....', '....']);
    p.stamp(3, 3, 2, red);
    expect(map(p)).toEqual(['....', '.#..', '....', '...#']);
    expect([...p.data.subarray(20, 24)]).toEqual([255, 0, 0, 255]);
    expect(hexOf(red)).toBe('#ff0000');
  });

  it('has no gaps in fast strokes', () => {
    const p = paper(5, 3);
    p.line(0, 0, 4, 2, 1, red);
    expect(map(p).join('').match(/#/g)).toHaveLength(5);
  });

  it('fills touching pixels of one color, erases, undoes and repeats', () => {
    const p = paper(4, 2);
    p.line(2, 0, 2, 1, 1, red);
    p.begin();
    p.fill(0, 0, colorOf('#00ff00'));
    const stroke = p.end()!;
    expect(stroke.at).toHaveLength(4);
    expect(p.color(3, 0)).toBe(0);
    repeat(stroke, true);
    expect(map(p)).toEqual(['..#.', '..#.']);
    repeat(stroke, false);
    expect(map(p)).toEqual(['###.', '###.']);
    p.stamp(0, 0, 16, null);
    expect(p.painted).toBe(false);
  });

  it('keeps only what was painted', () => {
    const p = paper();
    p.stamp(4, 4, 3, red);
    const other = paper();
    other.restore(p.changes());
    expect(p.changes().at).toHaveLength(9);
    expect(other.pixels).toEqual(p.pixels);
  });

  it('stays on the patch it touches', () => {
    const patches = new Patches(8, 8);
    // Two squares with an empty column between them.
    const square = (x: number) => [x, 0, x + 3, 0, x, 8, x + 3, 0, x + 3, 8, x, 8];
    const [left] = patches.add([...square(0), ...square(5)]);
    const p = paper();
    p.stamp(2, 3, 16, red, patches.within(left!));
    expect(map(p)[3]).toBe('####....');
  });

  it('draws thick lines as if the whole brush was stamped at every pixel', () => {
    const [fast, slow] = [paper(20, 20), paper(20, 20)];
    fast.line(3, 15, 16, 4, 4, red);
    slow.line(3, 15, 16, 4, 1, red);
    const spots = [...slow.pixels.keys()].filter((i) => slow.pixels[i]);
    for (const i of spots) slow.stamp(i % 20, Math.floor(i / 20), 4, red);
    expect(map(fast)).toEqual(map(slow));
  });

  it('draws a rectangle from any corner, as an outline or filled', () => {
    const p = paper(5, 4);
    p.rect(4, 3, 1, 0, 1, red);
    expect(map(p)).toEqual(['.####', '.#..#', '.#..#', '.####']);
    const filled = paper(5, 4);
    filled.rect(3, 2, -5, 1, 1, red, true);
    expect(map(filled)).toEqual(['.....', '####.', '####.', '.....']);
  });

  it('takes the stroke so far back, to draw a shape anew while it is dragged', () => {
    const p = paper(4, 2);
    p.stamp(0, 0, 1, red);
    p.begin();
    p.line(0, 0, 3, 0, 1, colorOf('#00ff00'));
    p.rewind();
    expect(map(p)).toEqual(['#...', '....']);
    expect(p.color(0, 0)).toBe(red);
    p.line(0, 1, 1, 1, 1, red);
    expect([...p.end()!.at]).toEqual([4, 5]);
  });

  it('mirrors across an upright or level axis, between pixels or through one', () => {
    const p = paper(6, 3);
    p.mirror = 'x';
    p.stamp(0, 0, 1, red);
    p.axis.x = 2.5; // through the third pixel
    p.stamp(1, 1, 1, red);
    p.stamp(5, 2, 1, red); // its twin would lie outside
    expect(map(p)).toEqual(['#....#', '.#.#..', '.....#']);
    const level = paper(3, 4);
    level.mirror = 'y';
    level.line(0, 0, 1, 1, 1, red);
    expect(map(level)).toEqual(['#..', '.#.', '.#.', '#..']);
  });

  it('mirrors wide brushes exactly, and undoes both sides as one', () => {
    const p = paper(9, 4);
    p.mirror = 'x';
    p.begin();
    p.stamp(1, 1, 2, red);
    const stroke = p.end()!;
    expect(map(p)).toEqual(['.........', '.##...##.', '.##...##.', '.........']);
    repeat(stroke, true);
    expect(p.painted).toBe(false);
  });

  it('mirrors a fill to the area on the other side', () => {
    const p = paper(7, 1);
    p.line(2, 0, 4, 0, 1, red);
    p.mirror = 'x';
    p.fill(0, 0, colorOf('#00ff00'));
    expect(map(p)).toEqual(['#######']);
    expect(p.color(3, 0)).toBe(red);
  });

  it('mirrors from a patch onto its twin, and nowhere else', () => {
    const left = (i: number) => i % 8 < 2;
    const p = paper(8, 1);
    p.mirror = 'x';
    p.stamp(1, 0, 3, red, left);
    expect(map(p)).toEqual(['##....##']);
    const filled = paper(8, 1);
    filled.mirror = 'x';
    filled.fill(0, 0, red, left);
    expect(map(filled)).toEqual(['##....##']);
  });

  it('mirrors a fill only where the patch has a twin', () => {
    const p = paper(8, 1);
    p.mirror = 'x';
    p.axis.x = 2;
    p.fill(0, 0, red, (i) => i < 1); // also true for the -1 of a missing twin
    expect(map(p)).toEqual(['#..#....']);
    const open = paper(8, 1);
    open.mirror = 'x';
    open.axis.x = 2;
    open.fill(0, 0, red, (i) => i < 4);
    expect(map(open)).toEqual(['####....']);
  });

  it('writes the exact pixels, see-through ones included', async () => {
    const data = Uint8Array.of(200, 100, 50, 0, 1, 2, 3, 4);
    const png = await encodePng(2, 1, data);
    const size = new DataView(png.buffer).getUint32(33);
    expect(new TextDecoder().decode(png.subarray(37, 41))).toBe('IDAT');
    expect([...inflateSync(png.subarray(41, 41 + size))]).toEqual([0, ...data]);
  });
});
