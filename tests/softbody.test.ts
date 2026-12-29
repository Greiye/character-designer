import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SoftBody, type SoftBodyDef } from '../src/renderers/three';

const def: SoftBodyDef = {
  name: 'pad', bone: 'chest', center: [0.08, 1.3, 0.06], radii: [0.085, 0.095, 0.085], depth: 0.086, facing: 1, frequency: 3.4, damping: 0.3, limit: 0.024,
};
const DOWN = new THREE.Vector3(0, -1, 0);
const biggest = (b: SoftBody) => {
  let most = 0;
  for (let i = 0; i < b.delta.length; i += 3) most = Math.max(most, Math.hypot(b.delta[i]!, b.delta[i + 1]!, b.delta[i + 2]!));
  return most;
};
/** Moves the bone up by `height(t)` and reports the largest movement and how it ends. */
const run = (body: SoftBody, height: (t: number) => number, seconds: number, fps = 60) => {
  const pose = new THREE.Matrix4();
  let most = 0;
  let [low, high] = [1, 1];
  body.update(1 / fps, pose.makeTranslation(0, height(0), 0), DOWN);
  for (let i = 1; i <= seconds * fps; i++) {
    body.update(1 / fps, pose.makeTranslation(0, height(i / fps), 0), DOWN);
    most = Math.max(most, biggest(body));
    [low, high] = [Math.min(low, body.fullness), Math.max(high, body.fullness)];
  }
  return { most, end: biggest(body), low, high };
};
const hop = (t: number) => (t < 0.5 ? 0.3 * Math.sin((t / 0.5) * Math.PI) : 0);

describe('soft body', () => {
  for (const facing of [1, -1] as const) {
    it(`lags, stays within its limit, keeps its volume and settles (facing ${facing})`, () => {
      const { most, end, low, high } = run(new SoftBody({ ...def, facing }), hop, 3);
      expect(most).toBeGreaterThan(0.005);
      expect(most).toBeLessThanOrEqual(def.limit + 1e-6);
      expect(end).toBeLessThan(5e-4);
      expect(low).toBeGreaterThan(0.93);
      expect(high).toBeLessThan(1.07);
    });
  }

  it('is still at rest, and at a steady speed', () => {
    expect(run(new SoftBody(def), () => 0, 1).most).toBeLessThan(1e-6);
    expect(run(new SoftBody(def), (t) => 5 * t, 3).end).toBeLessThan(5e-4);
  });

  it('is still at rest on a race that is wider than it is tall', () => {
    const body = new SoftBody(def);
    const pose = new THREE.Matrix4().makeScale(1.02, 0.73, 1.02);
    for (let i = 0; i < 120; i++) body.update(1 / 60, pose, DOWN);
    expect(biggest(body)).toBeLessThan(1e-6);
  });

  it('moves about the same at any frame rate', () => {
    const at = (fps: number) => run(new SoftBody(def), hop, 1, fps).most;
    expect(at(30) / at(120)).toBeGreaterThan(0.8);
    expect(at(30) / at(120)).toBeLessThan(1.25);
  });

  it('does not fly off after a teleport or a long pause', () => {
    const body = new SoftBody(def);
    body.update(1 / 60, new THREE.Matrix4(), DOWN);
    body.update(1 / 60, new THREE.Matrix4().makeTranslation(9, 0, 0), DOWN);
    expect(biggest(body)).toBe(0);
    body.update(2, new THREE.Matrix4().makeTranslation(9.3, 0, 0), DOWN);
    expect(biggest(body)).toBe(0);
  });

  it('hangs toward the ground when the body leans over', () => {
    const body = new SoftBody(def);
    const pose = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    for (let i = 0; i < 180; i++) body.update(1 / 60, pose, DOWN);
    const top = new THREE.Vector3().fromArray(body.delta, body.delta.length - 3);
    expect(top.z).toBeGreaterThan(0.004); // facing the floor now
  });

  it('gives a bone the same movement as the cage', () => {
    const body = new SoftBody(def);
    const pose = new THREE.Matrix4();
    for (let i = 0; i < 12; i++) body.update(1 / 60, pose.makeTranslation(0, hop(i / 60), 0), DOWN);
    const top = new THREE.Vector3(0.08, 1.3, 0.06 + 0.086);
    const moved = top.clone().applyMatrix4(body.affine(new THREE.Matrix4())).sub(top);
    const own = new THREE.Vector3().fromArray(body.delta, body.delta.length - 3);
    expect(own.length()).toBeGreaterThan(0.003);
    expect(moved.distanceTo(own)).toBeLessThan(own.length() * 0.5);
  });
});
