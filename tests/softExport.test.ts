// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { FEMALE_SOFT_BONES } from '../src/content/humanoid/female';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree as pack } from '../src/content/placeholder/three';
import { Figure } from '../src/content/lowpoly/figure';
import { ClipMaker } from '../src/export/motion';
import { ExportRig } from '../src/export/skeleton';
import { SoftMotion, nearestTurn } from '../src/export/soft';

const registry = new PartRegistry(placeholderRegistry);
/** Where the last body's bones are at rest, from their parents. */
const rest = new Map<string, THREE.Vector3>();
const PARTS = ['leftBust', 'rightBust', 'leftGlute', 'rightGlute'];

/** Clips of a body as the game export writes them. */
function exporter(body: string, { chest = null, softness = 1 }: { chest?: string | null; softness?: number } = {}) {
  const figure = new Figure(body, new THREE.MeshBasicMaterial());
  const character = createCharacter(registry);
  figure.update({ ...character, parts: { ...character.parts, body, chest } });
  figure.setSoftness(softness);
  const root = new THREE.Group().add(figure.mesh);
  const rig = new ExportRig(root);
  const maker = new ClipMaker(rig, undefined);
  const soft = new SoftMotion(rig, maker, (dt) => void figure.simulate(dt));
  const write = (name: string) => {
    const info = pack.animationInfo![name]!;
    const clip = pack.animations![name]!;
    const out = maker.write(name, clip, info);
    soft.add(out, clip, !!info.loop);
    return out;
  };
  for (const { name, at, parent } of rig.bones) if (parent >= 0) rest.set(name, at.clone().sub(rig.bones[parent]!.at));
  return { write };
}
const track = (clip: THREE.AnimationClip, name: string) => clip.tracks.find((t) => t.name === name)!;
/** How far the middle of a soft part’s moving points gets from its place at rest, in meters. */
function reach(clip: THREE.AnimationClip, name: string): number {
  const { depth, facing } = FEMALE_SOFT_BONES.find((b) => b.name === name)!.body;
  const middle = new THREE.Vector3(0, 0, facing * depth * 0.8);
  const [position, quaternion, scale] = ['position', 'quaternion', 'scale'].map((what) => track(clip, `${name}.${what}`).values);
  const home = rest.get(name)!;
  let most = 0;
  for (let i = 0; i < position!.length / 3; i++) {
    const now = middle.clone().multiply(new THREE.Vector3().fromArray(scale!, i * 3)).applyQuaternion(new THREE.Quaternion().fromArray(quaternion!, i * 4)).add(new THREE.Vector3().fromArray(position!, i * 3));
    most = Math.max(most, now.distanceTo(home.clone().add(middle)));
  }
  return most;
}

describe('soft chest and hips in exported clips', () => {
  it('moves with the body, more in a run than in a walk, and loops', () => {
    const { write } = exporter('body.female');
    const [walk, run] = [write('walk'), write('run')];
    for (const name of PARTS) {
      expect(reach(walk, name), name).toBeGreaterThan(0.001);
      expect(reach(run, name), name).toBeGreaterThan(reach(walk, name));
      expect(reach(run, name), name).toBeLessThan(0.025);
      for (const clip of [walk, run]) {
        for (const what of ['position', 'quaternion', 'scale']) {
          const { times, values } = track(clip, `${name}.${what}`);
          const size = values.length / times.length;
          expect([...values.slice(-size)]).toEqual([...values.slice(0, size)]);
          // Going round is no bigger a step than any other.
          const step = (i: number) => Math.hypot(...Array.from({ length: size }, (_, k) => values[i * size + k]! - values[(i - 1) * size + k]!));
          const steps = Array.from({ length: times.length - 1 }, (_, i) => step(i + 1));
          expect(steps.at(-1)!).toBeLessThanOrEqual(Math.max(...steps.slice(0, -1)) * 1.1);
        }
      }
    }
  });

  it('writes the same clip whatever was written before it', () => {
    const alone = exporter('body.female').write('walk');
    const after = exporter('body.female');
    after.write('run');
    const walk = after.write('walk');
    alone.tracks.forEach((t, i) => t.values.forEach((v, k) => expect(walk.tracks[i]!.values[k]).toBeCloseTo(v, 3)));
  });

  it('holds still under a chest plate, when it is off, and on bodies without soft parts', () => {
    const plated = exporter('body.female', { chest: registry.partsFor('chest')[0]!.id }).write('run');
    expect(track(plated, 'leftBust.position').times).toHaveLength(1);
    expect(track(plated, 'leftGlute.position').times.length).toBeGreaterThan(1);
    const off = exporter('body.female', { softness: 0 }).write('run');
    for (const name of PARTS) expect([...track(off, `${name}.scale`).values]).toEqual([1, 1, 1]);
    expect(exporter('body.average').write('run').tracks.some((t) => /Bust|Glute/.test(t.name))).toBe(false);
  });

  it('stays within bounds in the wildest clips', () => {
    const { write } = exporter('body.female');
    for (const name of ['jump', 'swordHeavy', 'swordCombo', 'knockback', 'shieldBreak', 'hook', 'death', 'attack']) {
      const clip = write(name);
      for (const t of clip.tracks) expect(t.values.every(Number.isFinite), `${name} ${t.name}`).toBe(true);
      for (const part of PARTS) {
        expect(reach(clip, part), `${name} ${part}`).toBeLessThan(0.025);
        expect(Math.min(...track(clip, `${part}.scale`).values), name).toBeGreaterThanOrEqual(0.699);
        expect(Math.max(...track(clip, `${part}.scale`).values), name).toBeLessThanOrEqual(1.401);
      }
    }
  });

  it('finds the turn in a matrix that also stretches', () => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, -0.5, 0.2));
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q).multiply(new THREE.Matrix4().makeScale(1.2, 0.8, 1));
    const found = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().setFromMatrix3(nearestTurn(m)));
    expect(found.angleTo(q)).toBeLessThan(1e-6);
  });
});
