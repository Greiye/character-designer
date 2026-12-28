// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, checkCoverage, createCharacter } from '../src/core';
import { FEMALE_SOFT_BONES } from '../src/content/humanoid/female';
import { HUMANOID_BONES, humanoidClips } from '../src/content/humanoid/rig';
import { placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { Figure } from '../src/content/lowpoly/figure';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { SpringBones } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
const build = (body = 'body.female') => {
  const figure = new Figure(body, new THREE.MeshBasicMaterial());
  const character = createCharacter(registry);
  // Bare, so only the body itself is measured.
  figure.update({ ...character, parts: { body } });
  return figure.mesh;
};
const SOFT = FEMALE_SOFT_BONES.map((b) => b.name);

describe('female body', () => {
  it('is a selectable body type in both packs', () => {
    expect(registry.partsFor('body').map((p) => p.id)).toContain('body.female');
    expect(checkCoverage(registry, placeholderPackThree).missing).toEqual([]);
    expect(checkCoverage(registry, placeholderPack2D).missing).toEqual([]);
    expect(createCharacter(registry).parts.body).toBe('body.average');
  });

  it('is symmetric, narrower at the shoulders and waist, and keeps the head', () => {
    const extent = (body: string, y0: number, y1: number) => {
      const p = build(body).geometry.getAttribute('position');
      const box = { left: 0, right: 0, front: 0 };
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < y0 || p.getY(i) > y1) continue;
        box.left = Math.max(box.left, p.getX(i));
        box.right = Math.max(box.right, -p.getX(i));
        box.front = Math.max(box.front, p.getZ(i));
      }
      return box;
    };
    for (const [lo, hi] of [[1.43, 1.44], [1.07, 1.09]] as const) {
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
    const average = build('body.average');
    expect(average.skeleton.bones.map((b) => b.name)).toEqual([...HUMANOID_BONES]);
    // No clip fights the springs.
    for (const clip of Object.values(humanoidClips())) {
      expect(clip.tracks.some((t) => SOFT.includes(t.name.split('.')[0]!))).toBe(false);
    }
  });

  it('gives every vertex normalized weights, and each soft bone its own side', () => {
    const { geometry } = build();
    const used = geometry.drawRange.count;
    const [index, weight, position] = ['skinIndex', 'skinWeight', 'position'].map((n) => geometry.getAttribute(n)!) as THREE.BufferAttribute[];
    const strongest = new Map<string, number>();
    for (let i = 0; i < used; i++) {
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
