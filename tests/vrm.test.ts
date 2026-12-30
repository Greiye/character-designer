import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter, createFromPreset, importCharacter, randomizeCharacter, resetCharacter, serializeCharacter } from '../src/core';
import { createRng } from '../src/core/rng';
import { aliceChan, placeholderRegistry } from '../src/content/placeholder';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { faceMix } from '../src/content/vrm/face';
import { glbJson, readVrm } from '../src/content/vrm/file';
import { loadVrm, springParams, type VrmModel } from '../src/content/vrm/model';
import { SpringBones, springData } from '../src/renderers/three/springs';

const registry = new PartRegistry(placeholderRegistry);

type Json = Record<string, any>;

function glb(json: Json, bin = new Uint8Array()): ArrayBuffer {
  const pad = (n: number) => Math.ceil(n / 4) * 4;
  const text = new TextEncoder().encode(JSON.stringify(json));
  const [a, b] = [pad(text.length), pad(bin.length)];
  const out = new Uint8Array(28 + a + b);
  const view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, a, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + a);
  out.set(text, 20);
  view.setUint32(20 + a, b, true);
  view.setUint32(24 + a, 0x004e4942, true);
  out.set(bin, 28 + a);
  return out.buffer;
}

/** Alice without her pictures, which Node can't decode. */
function alice(): ArrayBuffer {
  const file = readFileSync('public/models/alice-chan/alice-chan.vrm');
  const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  const json = glbJson(data);
  const start = 20 + new DataView(data).getUint32(12, true) + 8;
  delete json.images;
  delete json.textures;
  delete json.samplers;
  json.materials = json.materials.map((m: Json) => ({ name: m.name }));
  for (const m of json.extensions.VRM.materialProperties) m.textureProperties = {};
  return glb(json, new Uint8Array(data.slice(start)));
}

const REST: Record<string, [string | null, number, number, number]> = {
  hips: [null, 0, 1, 0], spine: ['hips', 0, 1.1, 0], head: ['spine', 0, 1.5, 0],
  leftUpperArm: ['spine', 0.15, 1.35, 0], leftLowerArm: ['leftUpperArm', 0.4, 1.35, 0], leftHand: ['leftLowerArm', 0.65, 1.35, 0],
  rightUpperArm: ['spine', -0.15, 1.35, 0], rightLowerArm: ['rightUpperArm', -0.4, 1.35, 0], rightHand: ['rightLowerArm', -0.65, 1.35, 0],
  leftUpperLeg: ['hips', 0.1, 0.95, 0], leftLowerLeg: ['leftUpperLeg', 0.1, 0.5, 0], leftFoot: ['leftLowerLeg', 0.1, 0.08, 0],
  rightUpperLeg: ['hips', -0.1, 0.95, 0], rightLowerLeg: ['rightUpperLeg', -0.1, 0.5, 0], rightFoot: ['rightLowerLeg', -0.1, 0.08, 0],
  tail: ['hips', 0, 1, -0.1], tailTip: ['tail', 0, 0.8, -0.1],
};

/** A VRM 1.0 avatar of one triangle, without chest and neck, whose bones all have odd rotations at rest. */
function tiny(change: (json: Json) => void = () => {}): ArrayBuffer {
  const names = Object.keys(REST);
  const world = new Map(names.map((n, i) => {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 0.7, i * 1.3, i * 0.4));
    return [n, new THREE.Matrix4().compose(new THREE.Vector3(...REST[n]!.slice(1) as [number, number, number]), turn, new THREE.Vector3(1, 1, 1))] as const;
  }));
  const nodes: Json[] = names.map((name) => {
    const parent = REST[name]![0];
    const local = (parent ? world.get(parent)!.clone().invert() : new THREE.Matrix4()).multiply(world.get(name)!);
    const children = names.flatMap((n, i) => (REST[n]![0] === name ? [i] : []));
    return { name, matrix: local.toArray(), ...(children.length ? { children } : {}) };
  });
  nodes.push({ name: 'mesh', mesh: 0, skin: 0 });
  const at = (n: string) => names.indexOf(n);
  const parts = [
    new Float32Array([0.6, 1.35, 0, 0.7, 1.35, 0, 0, 0.8, -0.1]),
    new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0].slice(0, 9).map((_, i) => (i === 1 ? 0.01 : 0))),
    new Uint16Array([at('leftHand'), 0, 0, 0, at('leftHand'), 0, 0, 0, at('tail'), 0, 0, 0]),
    new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    new Float32Array(names.flatMap((n) => world.get(n)!.clone().invert().toArray())),
  ];
  let offset = 0;
  const bufferViews = parts.map((p) => {
    const view = { buffer: 0, byteOffset: offset, byteLength: p.byteLength };
    offset += p.byteLength;
    return view;
  });
  const bin = new Uint8Array(offset);
  parts.forEach((p, i) => bin.set(new Uint8Array(p.buffer), bufferViews[i]!.byteOffset));
  const json: Json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, names.length] }], nodes, buffers: [{ byteLength: offset }], bufferViews,
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0.8, -0.1], max: [0.7, 1.35, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 3, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: 3, type: 'VEC4' },
      { bufferView: 4, componentType: 5126, count: names.length, type: 'MAT4' },
    ],
    skins: [{ joints: names.map((_, i) => i), inverseBindMatrices: 4 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 2, WEIGHTS_0: 3 }, targets: [{ POSITION: 1 }] }] }],
    extensions: {
      VRMC_vrm: {
        meta: { name: 'Tiny', authors: ['Ann', 'Bo'], licenseUrl: 'https://vrm.dev/licenses/1.0/', references: ['javascript:alert(1)'] },
        humanoid: { humanBones: Object.fromEntries(names.filter((n) => !n.startsWith('tail')).map((n) => [n, { node: at(n) }])) },
        expressions: { preset: { happy: { morphTargetBinds: [{ node: names.length, index: 0, weight: 1 }] } } },
      },
      VRMC_springBone: {
        colliders: [{ node: at('hips'), shape: { capsule: { offset: [0, 0, 0], tail: [0, 0.2, 0], radius: 0.1 } } }],
        colliderGroups: [{ colliders: [0] }],
        springs: [{ joints: [{ node: at('tail'), stiffness: 1, dragForce: 0.4, hitRadius: 0.02 }, { node: at('tailTip') }], colliderGroups: [0] }],
      },
    },
  };
  change(json);
  return glb(json, bin);
}

const at = (model: VrmModel, name: string) => model.bones.find((b) => b.name === name)!.at;

/** Poses a model's bones with a clip, as the renderer's mixer does. */
function pose(model: VrmModel, clip: string, time: number) {
  const root = new THREE.Group();
  const bones = model.bones.map((d) => {
    const b = new THREE.Bone();
    b.name = d.name;
    b.position.copy(d.at);
    if (d.parent >= 0) b.position.sub(model.bones[d.parent]!.at);
    return b;
  });
  model.bones.forEach((d, i) => (d.parent >= 0 ? bones[d.parent]! : root).add(bones[i]!));
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(model.rig.animations![clip]!).play();
  mixer.setTime(time);
  root.updateMatrixWorld(true);
  return (name: string) => root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
}

describe('reading VRM files', () => {
  it('reads Alice: author, license, bones, expressions by face part', () => {
    const file = readFileSync('public/models/alice-chan/alice-chan.vrm');
    const info = readVrm(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    expect(info.credit).toEqual({
      text: 'Alice Chan (Uniform ver) by edisonlee55',
      url: 'https://hub.vroid.com/en/characters/8722809851642259362/models/3746498118724430196',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    });
    expect(Object.keys(info.presets).sort()).toEqual(['aa', 'angry', 'blink', 'blinkLeft', 'blinkRight', 'ee', 'happy', 'ih', 'oh', 'ou', 'relaxed', 'sad', 'surprised']);
    expect(info.presets.happy!.map((b) => b.part)).toEqual([undefined, 'eyes', 'mouth']);
    expect(info.toons.every(Boolean)).toBe(true);
    // Hair relief, a rim light and a sheen are part of her look.
    for (const toon of info.toons) expect(toon!.normalMap).toBeGreaterThanOrEqual(0);
    expect(info.toons.filter((t) => t!.rim)).toHaveLength(9);
    expect(info.toons.filter((t) => t!.matcap)).toHaveLength(15);
  });

  it('reads VRM 1.0, and only links to https addresses', () => {
    expect(readVrm(tiny())).toMatchObject({ version: 1, title: 'Tiny', credit: { text: 'Tiny by Ann, Bo', licenseUrl: 'https://vrm.dev/licenses/1.0/' } });
    expect(readVrm(tiny()).credit.url).toBeUndefined();
  });

  it('says what is wrong with other files', () => {
    expect(() => readVrm(new TextEncoder().encode('{"format":"greiye.character"}').buffer as ArrayBuffer)).toThrow('not a VRM');
    expect(() => readVrm(glb({ asset: { version: '2.0' } }))).toThrow('no VRM character');
    expect(() => readVrm(tiny((j) => delete j.extensions.VRMC_vrm.humanoid.humanBones.leftFoot))).toThrow('leftFoot');
  });
});

describe('Alice on the maker’s rig', () => {
  let model: VrmModel;
  beforeAll(async () => {
    model = await loadVrm(alice());
  });

  it('faces +z in a T-pose with her left at +x, feet on the floor', () => {
    for (const bone of HUMANOID_BONES) expect(at(model, bone), bone).toBeDefined();
    expect(at(model, 'leftHand').x).toBeGreaterThan(0.4);
    expect(at(model, 'leftHand').y).toBeCloseTo(at(model, 'leftUpperArm').y, 1);
    expect(at(model, 'leftToes').z).toBeGreaterThan(at(model, 'leftFoot').z);
    let [low, triangles] = [Infinity, 0];
    for (const { geometry } of model.meshes) {
      geometry.computeBoundingBox();
      low = Math.min(low, geometry.boundingBox!.min.y);
      triangles += geometry.index!.count / 3;
    }
    expect(Math.abs(low)).toBeLessThan(0.01);
    expect(triangles).toBe(43284);
  });

  it('stands with arms down, and steps in a walk without sinking', () => {
    const idle = pose(model, 'idle', 0);
    expect(idle('leftHand').y).toBeLessThan(idle('leftUpperArm').y - 0.3);
    expect(idle('hips').y).toBeCloseTo(at(model, 'hips').y, 3);
    const ankle = at(model, 'leftFoot').y;
    const clip = model.rig.animations!.walk!;
    for (let i = 0; i < 8; i++) {
      const p = pose(model, 'walk', (clip.duration * i) / 8);
      const low = Math.min(p('leftFoot').y, p('rightFoot').y);
      expect(low).toBeGreaterThan(ankle - 0.05);
      expect(low).toBeLessThan(ankle + 0.08);
    }
  });

  it('swings hair and skirt, not the chest or bones nothing hangs on', () => {
    const springs = model.bones.filter((b) => b.spring).map((b) => b.name);
    expect(springs.filter((n) => n.includes('Hair')).length).toBeGreaterThan(50);
    expect(springs).toContain('J_Sec_L_SkirtFront_01');
    expect(springs.some((n) => /Bust|CoatSkirt/.test(n))).toBe(false);
    const groups = new Set(model.rig.springColliders!.map((c) => c.group));
    for (const b of model.bones) for (const g of b.spring?.groups ?? []) expect(groups).toContain(g);
  });

  it('keeps only the morph targets expressions use', () => {
    const face = model.meshes.filter((m) => m.morphs.length);
    expect(face.length).toBeGreaterThan(3);
    for (const { geometry, morphs } of face) {
      expect(new Set(morphs.map((m) => m.influence)).size).toBe(geometry.morphAttributes.position!.length);
      expect(geometry.morphAttributes.position!.length).toBeLessThan(26);
    }
  });
});

describe('any VRM', () => {
  it('straightens rotated bones and adds the chest and neck some files lack', async () => {
    const model = await loadVrm(tiny());
    for (const [name, [, x, y, z]] of Object.entries(REST)) expect(at(model, name).distanceTo(new THREE.Vector3(x, y, z)), name).toBeLessThan(1e-5);
    const parent = (n: string) => model.bones[model.bones.find((b) => b.name === n)!.parent]?.name;
    expect([parent('head'), parent('neck'), parent('chest'), parent('leftUpperArm'), parent('hips')]).toEqual(['neck', 'chest', 'spine', 'chest', undefined]);
    const { geometry, morphs } = model.meshes[0]!;
    expect(geometry.getAttribute('position').getX(1)).toBeCloseTo(0.7);
    expect(morphs).toHaveLength(1);
    expect(model.bones.find((b) => b.name === 'tail')!.spring!.axis![1]).toBeCloseTo(-1);
    expect(model.rig.springColliders!.length).toBeGreaterThan(2); // the capsule, as balls
    const wave = pose(model, 'tPose', 0);
    expect(wave('leftHand').distanceTo(at(model, 'leftHand'))).toBeLessThan(1e-3);
  });
});

describe('faces', () => {
  const all = new Set(['happy', 'angry', 'sad', 'relaxed', 'surprised', 'aa', 'ee', 'oh', 'blink', 'blinkLeft'] as const);
  const mix = (expression: string | null, mouth: string | null = null, blink = 0, has: ReadonlySet<any> = all) => faceMix({ expression, mouth, blink }, has);

  it('gives the mouth to talking and the eyes to blinking', () => {
    expect(mix('laugh')).toEqual({ weights: { happy: 1 }, eyes: 1, mouth: 1 });
    expect(mix('laugh', 'o', 1)).toEqual({ weights: { happy: 1, oh: 1, blink: 1 }, eyes: 0, mouth: 0 });
    expect(mix('shout', 'closed').weights.aa).toBeUndefined();
    expect(mix('angry', 'rest').mouth).toBe(1);
  });

  it('makes do with what an avatar has', () => {
    expect(mix('wink', null, 0, new Set(['happy', 'blink'])).weights).toEqual({ happy: 0.35, blink: 1 });
    expect(mix('surprised', null, 0, new Set()).weights).toEqual({});
  });
});

describe('springs', () => {
  it('turns VRM numbers into the same small swing', () => {
    const [length, stiffness] = [0.08, 0.8];
    // One VRM step from a tail 0.1 rad off: push along the rest direction, then back to length.
    const [x, y] = [Math.sin(0.1) * length, -Math.cos(0.1) * length - stiffness / 60];
    const left = Math.atan2(x, -y) / 0.1;
    expect(1 - springParams(length, stiffness, 0.4, 0).stiffness / 60).toBeCloseTo(left, 2);
  });

  it('collides only with its own groups', () => {
    const settle = (groups: string[]) => {
      const root = new THREE.Group();
      const joint = new THREE.Bone();
      joint.position.y = 1;
      joint.userData.spring = { ...springData(0.5), groups };
      root.add(joint);
      const springs = new SpringBones(root);
      springs.colliders = [{ position: [0.05, 0.5, 0], radius: 0.2, group: 'legs' }];
      springs.rebuild();
      for (let i = 0; i < 60; i++) springs.update(1 / 60);
      return Math.abs(joint.rotation.z);
    };
    expect(settle(['head'])).toBeLessThan(1e-3);
    expect(settle(['legs'])).toBeGreaterThan(0.1);
  });
});

describe('the model of a character', () => {
  it('Alice uses only known parts and colors, and survives a save', () => {
    const { character, warnings } = createFromPreset(registry, aliceChan());
    expect(warnings).toEqual([]);
    expect(Object.keys(aliceChan().character.parts!).sort()).toEqual(registry.slots.map((s) => s.id).sort());
    expect(importCharacter(serializeCharacter(character), registry).character.model).toEqual({ id: 'alice-chan', name: 'Alice Chan' });
  });

  it('goes with Reset, and a broken one is dropped with a note', () => {
    const character = { ...createCharacter(registry), model: { id: 'x', name: 'X' } };
    expect(resetCharacter(registry, character).model).toBeUndefined();
    expect(randomizeCharacter(registry, character, createRng(1)).parts).toBeDefined();
    for (const model of ['x', 5, { name: 'no id' }]) {
      const read = importCharacter({ ...character, model }, registry);
      expect(read.character.model).toBeUndefined();
      expect(read.warnings.join()).toContain('3D model');
    }
  });
});
