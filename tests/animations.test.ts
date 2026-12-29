// @vitest-environment jsdom
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { HUMANOID_ANIMATIONS } from '../src/content/humanoid/animations';
import { GRIPS, RIFLE } from '../src/content/humanoid/grips';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree as pack } from '../src/content/placeholder/three';
import { ThreeRenderer } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
const clips = pack.animations!;

async function character(body = 'body.average') {
  const data = createCharacter(registry);
  data.parts.body = body;
  const renderer = new ThreeRenderer(registry, pack);
  await renderer.render(data);
  const bone = (name: string) => renderer.object.getObjectByName(name)!;
  const at = (name: string, local: THREE.Vector3Tuple = [0, 0, 0]) => {
    renderer.object.updateMatrixWorld(true);
    return bone(name).localToWorld(new THREE.Vector3(...local));
  };
  const advance = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 30) renderer.update(1 / 30);
  };
  return { renderer, data, bone, at, advance };
}

describe('Animation library', () => {
  it('describes every clip, and every clip it names exists', () => {
    expect(Object.keys(HUMANOID_ANIMATIONS).sort()).toEqual(Object.keys(clips).sort());
    for (const info of Object.values(HUMANOID_ANIMATIONS)) {
      if (info.next) expect(clips[info.next]).toBeDefined();
      for (const prop of info.props ?? []) expect(pack.props![prop]).toBeDefined();
    }
  });

  it('has a sane track for every bone in every clip', () => {
    for (const [name, clip] of Object.entries(clips)) {
      expect(clip.duration, name).toBeGreaterThan(0.1);
      expect(clip.tracks.length, name).toBe(HUMANOID_BONES.length + 1);
      for (const track of clip.tracks) {
        expect(track.validate(), `${name} ${track.name}`).toBe(true);
        if (!track.name.endsWith('quaternion')) continue;
        for (let i = 0; i < track.values.length; i += 4) {
          expect(Math.hypot(...track.values.slice(i, i + 4)), `${name} ${track.name}`).toBeCloseTo(1, 2);
        }
      }
    }
  });

  it('loops without a jump', () => {
    for (const [name, info] of Object.entries(HUMANOID_ANIMATIONS)) {
      if (!info.loop) continue;
      for (const track of clips[name]!.tracks) {
        if (!track.name.endsWith('quaternion')) continue;
        const first = new THREE.Quaternion().fromArray(track.values, 0);
        const last = new THREE.Quaternion().fromArray(track.values, track.values.length - 4);
        expect(first.angleTo(last), `${name} ${track.name}`).toBeLessThan(0.12);
      }
    }
  });
});

describe('Holding things', () => {
  let average: number;
  /** Left palm to the rifle's handguard while aiming. */
  const gap = async (body: string) => {
    const { renderer, at, advance } = await character(body);
    renderer.setProps(['rifle']);
    void renderer.play('rifleAim');
    advance(1);
    const support = at('prop:rifle', RIFLE.support);
    return at('leftHand', [0.0588, -0.0464, 0]).distanceTo(support);
  };
  beforeAll(async () => {
    average = await gap('body.average');
  });

  it('keeps the left hand on the rifle for every body type', async () => {
    expect(average).toBeLessThan(0.01);
    for (const body of ['body.slim', 'body.broad', 'body.female']) expect(await gap(body), body).toBeLessThan(0.015);
  });

  it('points the barrel forward when aiming', async () => {
    for (const [clip, prop] of [['pistolAim', 'pistol'], ['rifleAim', 'rifle'], ['bowAim', 'bow']] as const) {
      const { renderer, at, advance } = await character();
      renderer.setProps([prop]);
      void renderer.play(clip);
      advance(1);
      const barrel = at(`prop:${prop}`, [0, 0, 1]).sub(at(`prop:${prop}`));
      expect(barrel.normalize().z, clip).toBeGreaterThan(0.98);
    }
  });

  it('shows props on their bones, swaps them, and keeps them when the body changes', async () => {
    const { renderer, data, bone } = await character();
    renderer.setProps(['sword', 'shield']);
    expect(bone('prop:sword').parent!.name).toBe(GRIPS.blade.bone);
    renderer.setProps(['pistol']);
    expect(bone('prop:sword')).toBeUndefined();
    await renderer.render({ ...data, parts: { ...data.parts, body: 'body.broad' } });
    expect(bone('prop:pistol').parent!.name).toBe('rightHand');
    renderer.setProps([]);
    expect(bone('prop:pistol')).toBeUndefined();
  });
});

describe('play', () => {
  it('loops, follows up, holds and goes back to idle', async () => {
    const { renderer, advance } = await character();
    expect(renderer.playing).toBe('idle');
    let ended = false;
    void renderer.play('walk').then(() => (ended = true));
    advance(5);
    expect(renderer.playing).toBe('walk');
    void renderer.play('sitDown');
    await Promise.resolve();
    expect(ended).toBe(true);
    advance(2);
    expect(renderer.playing).toBe('sit');
    void renderer.play('death');
    advance(6);
    expect(renderer.playing).toBe('death');
    renderer.stop();
    expect(renderer.playing).toBe('idle');
    void renderer.play('wave');
    advance(3);
    expect(renderer.playing).toBe('idle');
  });
});

describe('Resting in a pose', () => {
  it('takes the idle clip’s place, with its props, and other clips come back to it', async () => {
    const { renderer, data, bone, at, advance } = await character('body.average');
    const standing = at('head').y;
    await renderer.render({ ...data, pose: 'sit' });
    advance(0.5);
    expect(renderer.playing).toBe('sit');
    expect(bone('prop:chair')).toBeDefined();
    expect(at('head').y).toBeLessThan(standing - 0.2);
    void renderer.play('jump');
    expect(bone('prop:chair')).toBeUndefined();
    advance(2);
    expect(renderer.playing).toBe('sit');
    expect(bone('prop:chair')).toBeDefined();
    await renderer.render(data);
    advance(0.5);
    expect(renderer.playing).toBe('idle');
    expect(bone('prop:chair')).toBeUndefined();
  });
});
