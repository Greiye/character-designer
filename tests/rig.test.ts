// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { humanoidData } from '../src/content/humanoid';
import { HUMANOID_BONES, HUMANOID_POSES, humanoidClips, humanoidWeights, poseRotations } from '../src/content/humanoid/rig';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import type { BuildContext } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
const ctx = (): BuildContext => ({
  character: createCharacter(registry),
  registry,
  faceMaterial: () => new THREE.MeshBasicMaterial(),
  textureMaterial: () => new THREE.MeshBasicMaterial(),
  material: () => new THREE.MeshBasicMaterial(),
});

describe('Humanoid rig', () => {
  it('skins every vertex with normalized weights on the right side', () => {
    const { positions } = humanoidData();
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
      const weights = humanoidWeights(x, y, z);
      expect(weights.reduce((a, [, w]) => a + w, 0)).toBeCloseTo(1, 5);
      // Clearly one-sided vertices never move with the other side's limbs.
      if (Math.abs(x) > 3) {
        const other = x > 0 ? 'right' : 'left';
        expect(weights.some(([b, w]) => b.startsWith(other) && w > 0)).toBe(false);
      }
    }
    expect(humanoidWeights(70, 110, 0)[0]![0]).toBe('leftHand');
    expect(humanoidWeights(-30, 135, 0)[0]![0]).toBe('rightUpperArm');
    expect(humanoidWeights(20, 4, 10)[0]![0]).toBe('leftFoot');
    expect(humanoidWeights(0, 170, 0)[0]![0]).toBe('head');
  });

  it('builds the body as a skinned mesh with the full skeleton', () => {
    const binding = placeholderPackThree.parts['body.broad']!;
    if (binding.kind !== 'procedural') throw new Error('body');
    const body = binding.build(ctx()) as THREE.SkinnedMesh;
    expect(body.isSkinnedMesh).toBe(true);
    expect(body.skeleton.bones.map((b) => b.name)).toEqual([...HUMANOID_BONES]);
    expect(body.geometry.getAttribute('skinWeight').count).toBe(body.geometry.getAttribute('position').count);
  });

  it('turns aimed poses into rotations that only move the named limbs', () => {
    const idle = poseRotations(HUMANOID_POSES.idle);
    expect(idle.leftUpperArm.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.5);
    expect(idle.head.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
    expect(idle.leftUpperLeg.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
  });

  it('ships idle, action and talk clips, and hangs head parts on bones', () => {
    const clips = humanoidClips();
    for (const name of ['idle', 'jump', 'attack', 'hit', 'cheer', 'talk']) expect(clips[name]!.duration).toBeGreaterThan(0.5);
    expect(placeholderPackThree.idleAnimation).toBe('idle');
    expect(placeholderPackThree.anchors?.head?.bone).toBe('head');
    expect(placeholderPackThree.anchors?.neck?.bone).toBe('neck');
    const hair = placeholderPackThree.parts['hair.long']!;
    expect(hair.kind === 'procedural' && hair.anchor).toBe('head');
  });
});
