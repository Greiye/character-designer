// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter, type CharacterData } from '../src/core';
import { Figure } from '../src/content/lowpoly/figure';
import { placeholderRegistry } from '../src/content/placeholder';
import { ClothSheet } from '../src/content/stylized/cloth';
import { Pinch, SpringBones, castSkinned, jointAt, springJoint, type Grip } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
const FRAME = 1 / 60 + 1e-6;

const figureWearing = (parts: CharacterData['parts']) => {
  const plain = createCharacter(registry);
  const character = { ...plain, parts: { ...plain.parts, ...parts } };
  const figure = new Figure(character.parts.body!, new THREE.MeshBasicMaterial());
  figure.update(character);
  figure.mesh.updateMatrixWorld(true);
  return figure;
};

/** A hit in the middle of the first triangle that passes. */
const hitWhere = (figure: Figure, pass: (middle: THREE.Vector3, bones: Set<string>) => boolean): THREE.Intersection => {
  const { mesh } = figure;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
  for (let i = 0; i < mesh.geometry.drawRange.count; i += 3) {
    const point = new THREE.Vector3();
    const bones = new Set<string>();
    for (let c = i; c < i + 3; c++) {
      point.add(new THREE.Vector3().fromBufferAttribute(position!, c).divideScalar(3));
      for (let k = 0; k < 4; k++) if (skinWeight!.getComponent(c, k) > 0.2) bones.add(mesh.skeleton.bones[skinIndex!.getComponent(c, k)]!.name);
    }
    if (pass(point, bones)) return { distance: 1, point, object: mesh, face: { a: i, b: i + 1, c: i + 2, normal: new THREE.Vector3(), materialIndex: 0 } };
  }
  throw new Error('nothing there');
};

describe('dragging spring bones', () => {
  const lock = () => {
    const root = new THREE.Group();
    const joints = [0, 1, 2].map(() => springJoint(0.1, { stiffness: 6, gravity: 0 }));
    root.add(joints[0]!);
    joints[0]!.add(joints[1]!);
    joints[1]!.add(joints[2]!);
    joints[1]!.position.y = joints[2]!.position.y = -0.1;
    const springs = new SpringBones(root);
    springs.rebuild();
    springs.update(FRAME);
    const tip = () => {
      root.updateWorldMatrix(true, true);
      return joints[2]!.localToWorld(new THREE.Vector3(0, -0.1, 0));
    };
    return { springs, joints, tip };
  };

  it('brings the tip of a chain to the pointer, then lets it swing back', () => {
    const { springs, joints, tip } = lock();
    const rest = tip();
    expect(springs.grab(joints[2]!, rest)).toBe(true);
    const to = new THREE.Vector3(0.18, -0.2, 0.05);
    springs.pull(to);
    for (let i = 0; i < 60; i++) springs.update(FRAME);
    expect(tip().distanceTo(to)).toBeLessThan(0.02);
    springs.release();
    for (let i = 0; i < 600; i++) springs.update(FRAME);
    expect(tip().distanceTo(rest)).toBeLessThan(0.002);
  });

  it('does not jump when taken away from its tip', () => {
    const { springs, joints, tip } = lock();
    const rest = tip();
    springs.grab(joints[2]!, new THREE.Vector3(0.02, -0.24, 0.01));
    for (let i = 0; i < 30; i++) springs.update(FRAME);
    expect(tip().distanceTo(rest)).toBeLessThan(0.002);
  });

  it('lets go when the joints change', () => {
    const { springs, joints, tip } = lock();
    const rest = tip();
    springs.grab(joints[2]!, rest);
    springs.pull(new THREE.Vector3(0.2, -0.1, 0));
    springs.rebuild();
    for (let i = 0; i < 60; i++) springs.update(FRAME);
    expect(tip().distanceTo(rest)).toBeLessThan(0.002);
  });

  it('finds hair, and leaves the soft bones of the body alone', () => {
    const figure = figureWearing({ body: 'body.female', hair: 'hair.long' });
    const hair = hitWhere(figure, (_, bones) => [...bones].some((b) => figure.mesh.skeleton.bones.find((x) => x.name === b)!.userData.spring && !/Bust|Glute/.test(b)));
    expect(jointAt(hair).joint).not.toBeNull();
    for (const soft of ['leftBust', 'rightGlute']) {
      expect(jointAt(hitWhere(figure, (_, bones) => bones.has(soft))), soft).toEqual({ joint: null, blocked: true });
    }
  });
});

describe('finding what is under the pointer', () => {
  it('hits the same spot of a posed character as three.js', () => {
    const figure = figureWearing({ hair: 'hair.long' });
    figure.mesh.position.set(0.1, 0, -0.2);
    figure.mesh.skeleton.bones.find((b) => b.name === 'leftUpperArm')!.rotation.set(0.3, 0.2, 0.5);
    figure.mesh.updateMatrixWorld(true);
    figure.mesh.computeBoundingSphere();
    let hits = 0;
    for (let x = -0.6; x <= 0.8; x += 0.1) {
      for (let y = 0.1; y < 2; y += 0.13) {
        const caster = new THREE.Raycaster(new THREE.Vector3(0.3, 1.2, 4));
        caster.ray.lookAt(new THREE.Vector3(x, y, 0));
        const [theirs] = caster.intersectObject(figure.mesh, false);
        const ours = castSkinned(figure.mesh, caster.ray);
        expect(!!ours).toBe(!!theirs);
        if (!ours || !theirs) continue;
        hits++;
        expect(ours.point.distanceTo(theirs.point)).toBeLessThan(1e-4);
      }
    }
    expect(hits).toBeGreaterThan(20);
  });
});

describe('pinching a surface', () => {
  it('follows within reach, then swings back to exactly nothing', () => {
    const bone = new THREE.Bone();
    let offset = new THREE.Vector3();
    const grip = new Pinch({ bone, inverse: new THREE.Matrix4(), at: new THREE.Vector3(0, 1, 0), reach: 0.1 }, (o) => (offset = o.clone()));
    grip.pull(new THREE.Vector3(0.05, 1, 0));
    for (let i = 0; i < 30; i++) expect(grip.step(FRAME)).toBe(true);
    expect(offset.x).toBeGreaterThan(0.04);
    grip.pull(new THREE.Vector3(5, 1, 0));
    for (let i = 0; i < 30; i++) grip.step(FRAME);
    expect(offset.x).toBeCloseTo(0.1, 3);
    grip.release();
    let low = 0;
    let steps = 0;
    while (grip.step(FRAME) && steps++ < 600) low = Math.min(low, offset.x);
    expect(low).toBeLessThan(-0.01); // overshoots
    expect(steps).toBeLessThan(120);
    expect(offset.length()).toBe(0);
  });

  it('bends low-poly clothes and puts them back, also after a second pull', () => {
    const figure = figureWearing({ top: 'top.jacket', bottom: 'bottom.pants' });
    const position = figure.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const before = [...position.array];
    const moved = () => Math.max(...before.map((v, i) => Math.abs(position.array[i]! - v)));
    const take = (): Grip => {
      const hit = hitWhere(figure, (p, bones) => p.y > 1 && p.y < 1.15 && p.z > 0.05 && !bones.has('leftHand'));
      const grip = figure.grab(hit)!;
      grip.pull(hit.point.clone().add(new THREE.Vector3(0, 0, 0.3)));
      return grip;
    };
    const first = take();
    expect(moved()).toBe(0); // only looking changes nothing
    for (let i = 0; i < 30; i++) first.step(FRAME);
    expect(moved()).toBeGreaterThan(0.06);
    first.release();
    first.step(FRAME);
    const second = take(); // while the first still swings
    for (let i = 0; i < 30; i++) for (const grip of [first, second]) grip.step(FRAME);
    expect(moved()).toBeGreaterThan(0.04);
    second.release();
    for (let i = 0; i < 300; i++) second.step(FRAME);
    expect(moved()).toBeLessThan(1e-6);
  });

  it('leaves skin and armor alone', () => {
    const figure = figureWearing({ chest: 'chest.soldier' });
    expect(figure.grab(hitWhere(figure, (p) => p.y > 1.7))).toBeNull();
    expect(figure.grab(hitWhere(figure, (p, bones) => bones.has('leftHand')))).toBeNull();
  });
});

describe('pulling cloth', () => {
  /** A strip hanging down, two wide, pinned at the top. */
  const strip = (give = 1) => {
    const at: number[] = [];
    const tris: number[] = [];
    for (let r = 0; r < 8; r++) {
      at.push(0, 1 - r * 0.04, 0, 0.04, 1 - r * 0.04, 0);
      if (r) tris.push(r * 2 - 2, r * 2 - 1, r * 2, r * 2 - 1, r * 2 + 1, r * 2);
    }
    const n = at.length / 3;
    const bone = new THREE.Bone();
    bone.updateMatrixWorld(true);
    const points = Array.from({ length: n }, (_, i) => ({ slack: Math.floor(i / 2) * 0.004, inward: 0, give }));
    const skin = { index: new Uint8Array(n * 4), weight: Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 255)) };
    const sheet = new ClothSheet(Uint16Array.from({ length: n }, (_, i) => i), Uint16Array.from(tris), points, skin, new THREE.Skeleton([bone]), n);
    sheet.setRest(Float32Array.from(at), Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 2 ? 1 : 0)));
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) sheet.update(FRAME, new THREE.Matrix4());
    };
    run(2);
    return { sheet, run };
  };
  const from = new THREE.Vector3(0.02, 0.8, 0.03);

  it('goes past its slack while held, then settles back', () => {
    const { sheet, run } = strip();
    const grip = sheet.grab([[10, 1], [11, 1]], from)!;
    grip.pull(from);
    run(20);
    expect(Math.max(...sheet.delta.map(Math.abs))).toBeLessThan(0.002); // no jump on touch
    grip.pull(from.clone().add(new THREE.Vector3(0, 0, 0.3)));
    run(60);
    expect(sheet.delta[10 * 3 + 2]).toBeGreaterThan(0.05);
    grip.release();
    expect(grip.step(FRAME)).toBe(false);
    run(300);
    expect(Math.max(...sheet.delta.map(Math.abs))).toBeLessThan(0.002);
  });

  it('stays put under armor', () => {
    expect(strip(0).sheet.grab([[10, 1]], from)).toBeNull();
  });
});
