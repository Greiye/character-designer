// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, checkCoverage, createCharacter } from '../src/core';
import { humanoidData } from '../src/content/humanoid';
import { FEMALE_SOFT_BONES, refineFemale } from '../src/content/humanoid/female';
import { HUMANOID_BONES, humanoidClips } from '../src/content/humanoid/rig';
import { placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { humanoidBody, humanoidGeometry, placeholderPackThree } from '../src/content/placeholder/three';
import { SpringBones } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
const build = () => humanoidBody('nonOverlapping', 'body.female', new THREE.MeshBasicMaterial());
const SOFT = FEMALE_SOFT_BONES.map((b) => b.name);

/** Edges (by position) that don't have exactly one partner running the other way. */
function openEdges(position: ArrayLike<number>): number {
  const key = (i: number) => `${position[i * 3]},${position[i * 3 + 1]},${position[i * 3 + 2]}`;
  const edges = new Map<string, number>();
  for (let t = 0; t < position.length / 3; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [key(t + k), key(t + ((k + 1) % 3))];
      if (edges.get(`${b}|${a}`)) edges.set(`${b}|${a}`, edges.get(`${b}|${a}`)! - 1);
      else edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
    }
  }
  return [...edges.values()].reduce((a, n) => a + n, 0);
}

describe('female body', () => {
  it('is a selectable body type in both packs', () => {
    expect(registry.partsFor('body').map((p) => p.id)).toContain('body.female');
    expect(checkCoverage(registry, placeholderPackThree).missing).toEqual([]);
    expect(checkCoverage(registry, placeholderPack2D).missing).toEqual([]);
    expect(createCharacter(registry).parts.body).toBe('body.average');
  });

  it('subdivides without opening cracks, and stays low-poly', () => {
    const { positions, uv } = humanoidData();
    const refined = refineFemale(positions, uv.nonOverlapping);
    const triangles = refined.positions.length / 9;
    expect(triangles).toBeGreaterThan(402);
    expect(triangles).toBeLessThan(900);
    expect(refined.uvs.length).toBe(triangles * 6);
    expect(openEdges(refined.positions)).toBe(openEdges(positions));
    // Left and right are cut alike: every triangle of the trunk has a mirror image.
    const centers = Array.from({ length: triangles }, (_, t) =>
      [0, 1, 2].map((i) => (refined.positions[t * 9 + i]! + refined.positions[t * 9 + 3 + i]! + refined.positions[t * 9 + 6 + i]!) / 3),
    ).filter(([x, y]) => Math.abs(x!) < 18 && y! > 85 && y! < 150);
    const alone = centers.filter((a) => !centers.some((b) => Math.hypot(a[0]! + b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < 0.4));
    expect(alone).toEqual([]);
  });

  it('is symmetric, narrower at the shoulders and waist, and keeps the head', () => {
    const extent = (body: string, y0: number, y1: number) => {
      const p = humanoidGeometry('nonOverlapping', body).getAttribute('position');
      const box = { left: 0, right: 0, front: 0 };
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < y0 || p.getY(i) > y1) continue;
        box.left = Math.max(box.left, p.getX(i));
        box.right = Math.max(box.right, -p.getX(i));
        box.front = Math.max(box.front, p.getZ(i));
      }
      return box;
    };
    for (const [lo, hi] of [[1.48, 1.51], [1.17, 1.19]] as const) {
      expect(extent('body.female', lo, hi).left).toBeLessThan(extent('body.average', lo, hi).left);
    }
    const all = extent('body.female', 0, 2);
    expect(all.left).toBeCloseTo(all.right, 2);
    expect(extent('body.female', 1.55, 2)).toEqual(extent('body.average', 1.55, 2));
  });

  it('keeps the 17 bones in order and adds soft bones only here', () => {
    const body = build();
    expect(body.skeleton.bones.map((b) => b.name)).toEqual([...HUMANOID_BONES, ...SOFT]);
    expect(body.getObjectByName('leftBust')!.parent!.name).toBe('chest');
    expect(body.getObjectByName('rightGlute')!.parent!.name).toBe('hips');
    const average = humanoidBody('nonOverlapping', 'body.average', new THREE.MeshBasicMaterial());
    expect(average.skeleton.bones.map((b) => b.name)).toEqual([...HUMANOID_BONES]);
    // No clip fights the springs.
    for (const clip of Object.values(humanoidClips())) {
      expect(clip.tracks.some((t) => SOFT.includes(t.name.split('.')[0]!))).toBe(false);
    }
  });

  it('gives every vertex normalized weights, and each soft bone its own side', () => {
    const { geometry } = build();
    const [index, weight, position] = ['skinIndex', 'skinWeight', 'position'].map((n) => geometry.getAttribute(n)!) as THREE.BufferAttribute[];
    const strongest = new Map<string, number>();
    for (let i = 0; i < weight!.count; i++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const w = weight!.getComponent(i, k);
        sum += w;
        const bone = SOFT[index!.getComponent(i, k) - HUMANOID_BONES.length];
        if (!bone || !w) continue;
        strongest.set(bone, Math.max(strongest.get(bone) ?? 0, w));
        if (Math.abs(position!.getX(i)) > 0.03) expect(position!.getX(i) > 0).toBe(bone.startsWith('left'));
      }
      expect(sum).toBeCloseTo(1, 5);
    }
    for (const name of SOFT) expect(strongest.get(name), name).toBeGreaterThan(0.4);
  });

  it('springs react to a jump, stay within their limit, and settle', () => {
    const root = new THREE.Group();
    root.add(build());
    const springs = new SpringBones(root);
    springs.rebuild();
    expect(springs.count).toBe(4);
    const mixer = new THREE.AnimationMixer(root);
    const action = mixer.clipAction(humanoidClips().jump!).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    springs.update(1 / 60);
    const rest = new THREE.Quaternion();
    const most = new Map<string, number>();
    for (let i = 0; i < 240; i++) {
      mixer.update(1 / 60);
      springs.update(1 / 60);
      for (const def of FEMALE_SOFT_BONES) {
        const angle = root.getObjectByName(def.name)!.quaternion.angleTo(rest);
        expect(angle).toBeLessThanOrEqual(def.spring.maxAngle! + 1e-4);
        most.set(def.name, Math.max(most.get(def.name) ?? 0, angle));
      }
    }
    for (const name of SOFT) {
      expect(most.get(name), name).toBeGreaterThan(0.02);
      expect(root.getObjectByName(name)!.quaternion.angleTo(rest), name).toBeLessThan(0.005);
    }
  });
});
