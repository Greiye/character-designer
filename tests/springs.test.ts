// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { HUMANOID_FACE_LAYOUT } from '../src/content/humanoid';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { SpringBones, markSpringBones, springJoint, type BuildContext } from '../src/renderers/three';

/** A four-joint lock hanging from `root`, under a non-uniformly scaled group like the fitted hair. */
function chain(root: THREE.Object3D): THREE.Group[] {
  const fit = new THREE.Group();
  fit.scale.set(0.25, 0.31, 0.316);
  root.add(fit);
  const joints: THREE.Group[] = [];
  let parent: THREE.Object3D = fit;
  for (let i = 0; i < 4; i++) {
    const joint = springJoint(0.18, { stiffness: 4, drag: 0.25, gravity: 0.6 });
    if (i) joint.position.y = -0.18;
    else joint.position.x = 0.3;
    parent.add(joint);
    joints.push(joint);
    parent = joint;
  }
  return joints;
}

const tip = (root: THREE.Object3D, joints: THREE.Group[]) => {
  root.updateWorldMatrix(true, true);
  return joints[3]!.localToWorld(new THREE.Vector3(0, -0.18, 0));
};

describe('spring bones', () => {
  it('lag behind a turn, then settle back to rest', () => {
    const root = new THREE.Group();
    const joints = chain(root);
    const springs = new SpringBones(root);
    springs.rebuild();
    expect(springs.count).toBe(4);
    springs.update(1 / 60);
    const rest = tip(root, joints).clone();
    // Turn the character a quarter turn quickly; the tip trails behind.
    for (let i = 0; i < 8; i++) {
      root.rotation.y += Math.PI / 2 / 8;
      springs.update(1 / 60);
    }
    const restNow = rest.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    expect(tip(root, joints).distanceTo(restNow)).toBeGreaterThan(0.02);
    for (let i = 0; i < 600; i++) springs.update(1 / 60);
    // Settles within a little gravity sag, bone lengths kept.
    expect(tip(root, joints).distanceTo(restNow)).toBeLessThan(0.02);
    expect(springs.update(1 / 60)).toBe(false);
  });

  it('measures inertia in the given frame (orbiting camera)', () => {
    const root = new THREE.Group();
    const joints = chain(root);
    const springs = new SpringBones(root);
    springs.rebuild();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 0, 2);
    camera.updateMatrixWorld();
    springs.update(1 / 60, camera);
    const rest = tip(root, joints).clone();
    for (let i = 0; i < 8; i++) {
      camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.1);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      springs.update(1 / 60, camera);
    }
    expect(tip(root, joints).distanceTo(rest)).toBeGreaterThan(0.01);
  });

  it('keeps tails out of colliders', () => {
    const root = new THREE.Group();
    const joint = springJoint(0.2, { stiffness: 0, gravity: 1 });
    joint.rotation.z = Math.PI / 2 - 0.2; // nearly sideways: gravity pulls it into the ball below
    root.add(joint);
    const springs = new SpringBones(root);
    springs.colliders = [{ position: [0, -0.2, 0], radius: 0.12 }];
    springs.rebuild();
    springs.update(1 / 60);
    for (let i = 0; i < 300; i++) springs.update(1 / 60);
    root.updateWorldMatrix(true, true);
    const tail = joint.localToWorld(new THREE.Vector3(0, -0.2, 0));
    expect(tail.distanceTo(new THREE.Vector3(0, -0.2, 0))).toBeGreaterThan(0.115);
  });

  it('hold still when their group is off, and swing further with more bounce', () => {
    const swing = (tuning?: { enabled: boolean; bounce: number }) => {
      const root = new THREE.Group();
      const joints = chain(root);
      const springs = new SpringBones(root);
      springs.groupOf = () => 'hair';
      if (tuning) springs.tuning.set('hair', tuning);
      springs.rebuild();
      springs.update(1 / 60);
      const rest = tip(root, joints).clone();
      let total = 0;
      for (let i = 0; i < 60; i++) {
        root.rotation.y = Math.min(1, i / 8);
        springs.update(1 / 60);
        const turned = rest.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), root.rotation.y);
        total += tip(root, joints).distanceTo(turned);
      }
      return total;
    };
    expect(swing({ enabled: false, bounce: 1 })).toBeLessThan(1e-6);
    expect(swing({ enabled: true, bounce: 1 })).toBeCloseTo(swing(), 9);
    expect(swing({ enabled: true, bounce: 0 })).toBeLessThan(swing() * 0.7);
    expect(swing({ enabled: true, bounce: 2 })).toBeGreaterThan(swing());
  });

  it('lean with the wind and come back when it drops', () => {
    const root = new THREE.Group();
    root.rotation.y = 1; // the wind is in world space, whichever way the character faces
    const joints = chain(root);
    const springs = new SpringBones(root);
    springs.rebuild();
    for (let i = 0; i < 300; i++) springs.update(1 / 60);
    const calm = tip(root, joints).clone();
    springs.wind.set(-10, 0, 0);
    let lean = 0;
    for (let i = 0; i < 300; i++) {
      expect(springs.update(1 / 60)).toBe(true);
      if (i >= 100) lean += (tip(root, joints).x - calm.x) / 200;
    }
    expect(lean).toBeLessThan(-0.01);
    springs.wind.set(0, 0, 0);
    for (let i = 0; i < 600; i++) springs.update(1 / 60);
    expect(tip(root, joints).distanceTo(calm)).toBeLessThan(0.002);
  });

  it('marks a hair armature from a model (bones point along +Y)', () => {
    const root = new THREE.Group();
    let parent: THREE.Object3D = root;
    for (let i = 0; i < 3; i++) {
      const bone = new THREE.Bone();
      bone.name = `HairBack${i}`;
      if (i) bone.position.y = 0.1;
      parent.add(bone);
      parent = bone;
    }
    const other = new THREE.Bone();
    other.name = 'Spine';
    root.add(other);
    expect(markSpringBones(root, /^Hair/)).toBe(3);
    const first = root.getObjectByName('HairBack0')!.userData.spring;
    const leaf = root.getObjectByName('HairBack2')!.userData.spring;
    expect(first.axis).toEqual([0, 1, 0]);
    expect(first.length).toBeCloseTo(0.1);
    expect(leaf.length).toBeCloseTo(0.1);
    expect(other.userData.spring).toBeUndefined();
  });
});

describe('Humanoid pack springs and face', () => {
  const registry = new PartRegistry(placeholderRegistry);
  const ctx = (): BuildContext => ({
    character: createCharacter(registry),
    faceMaterial: () => new THREE.MeshBasicMaterial(),
    textureMaterial: () => new THREE.MeshBasicMaterial(),
    material: () => new THREE.MeshBasicMaterial(),
  });

  it('builds hair as spring chains and dangling accessories on spring joints', () => {
    const joints = (id: string) => {
      const binding = placeholderPackThree.parts[id]!;
      if (binding.kind !== 'procedural') throw new Error(id);
      let n = 0;
      binding.build(ctx()).traverse((o) => (n += o.userData.spring ? 1 : 0));
      return n;
    };
    for (const id of ['hair.crop', 'hair.spiky', 'hair.bob', 'hair.long', 'hair.twintails']) expect(joints(id), id).toBeGreaterThan(0);
    expect(joints('hair.long')).toBeGreaterThan(joints('hair.bob'));
    expect(joints('earrings.hoops')).toBe(2);
    expect(joints('neck.pendant')).toBe(1);
    expect(joints('acc.scarf')).toBe(2);
    expect(joints('earrings.studs')).toBe(0);
    expect(placeholderPackThree.springColliders?.length).toBeGreaterThan(0);
  });

  it('uses anime face decals on the Humanoid', () => {
    expect(HUMANOID_FACE_LAYOUT.style).toBe('anime');
  });
});
