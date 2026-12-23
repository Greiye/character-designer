import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterStore, PartRegistry, checkCoverage, importCharacter, serializeCharacter } from '../src/core';
import { PLACEHOLDER_EXPRESSIONS, PLACEHOLDER_SHAPE, placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { planLayers } from '../src/renderers/layered2d';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { EXPRESSION_UNITS, HumanAsset, addMorph, faceUnits, type HumanMeta } from '../src/content/realistic/human';
import { memoryFaceScans, readFaceScan, type FaceScan } from '../src/content/realistic/likeness';
import { realisticPack, type RealisticAssets } from '../src/content/realistic/pack';

const file = (name: string) => readFileSync(new URL(`../public/realistic/${name}`, import.meta.url));
const meta = JSON.parse(file('human.json').toString()) as HumanMeta;
const bin = file('human.bin');
const human = new HumanAsset(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const registry = new PartRegistry(placeholderRegistry);

const scan: FaceScan = {
  format: 'greiye.face', version: 1, id: 'test', name: 'Test', body: 'body.average',
  shape: { index: 'AAA=', delta: 'AAAAAAAA', scale: 0.001 },
  skin: { image: 'data:image/png;base64,AA==', mean: [0.5, 0.4, 0.3] },
};

describe('realistic asset', () => {
  it('uses the same bones as the low-poly rig', () => {
    expect(meta.bones).toEqual([...HUMANOID_BONES]);
    for (const body of Object.values(meta.bodies)) for (const bone of HUMANOID_BONES) expect(body.joints[bone], bone).toHaveLength(3);
  });

  it('has a body for every body type, standing on the floor', () => {
    for (const { id } of registry.partsFor('body')) {
      const p = human.floats(`pos.${id.slice(5)}`);
      let low = Infinity, high = -Infinity;
      for (let i = 1; i < p.length; i += 3) {
        low = Math.min(low, p[i]!);
        high = Math.max(high, p[i]!);
      }
      expect(Math.abs(low), id).toBeLessThan(0.03);
      expect(high, id).toBeGreaterThan(1.5);
      expect(high, id).toBeLessThan(1.9);
    }
  });

  it('keeps every index inside the mesh', () => {
    for (const name of Object.keys(meta.sections)) {
      if (!/^(skin|lashes|teeth|tongue)\.src$|\.ref$|^m\..*\.i$|^(drape|skirt)\.idx$/.test(name)) continue;
      expect(Array.from<number>(human.raw(name)).reduce((a, b) => Math.max(a, b), 0), name).toBeLessThan(meta.count);
    }
  });

  it('has both ends of every slider, and every slider in the UI list', () => {
    expect(meta.sliders.map((s) => s.id).sort()).toEqual(PLACEHOLDER_SHAPE.map((s) => s.id).sort());
    for (const def of PLACEHOLDER_SHAPE) {
      expect(human.morph(`${def.id}+`), def.id).not.toBeNull();
      if ((def.min ?? -1) < 0) expect(human.morph(`${def.id}-`), def.id).not.toBeNull();
    }
  });

  it('knows every expression, using only units in the asset', () => {
    for (const { id } of PLACEHOLDER_EXPRESSIONS) {
      expect(EXPRESSION_UNITS[id], id).toBeDefined();
      for (const mouth of [null, 'a', 'e', 'o', 'closed']) {
        for (const unit of Object.keys(faceUnits({ eyes: 'eyes.round', mouth: 'mouth.smile' }, { expression: id, mouth, blink: 1 }))) {
          expect(human.morph(`x.${unit}`), unit).not.toBeNull();
        }
      }
    }
  });

  it('widens the jaw with the jaw slider', () => {
    const p = human.floats('pos.average');
    const before = p.slice();
    addMorph(p, human.morph('jaw+'), 1);
    let out = 0;
    for (let i = 0; i < p.length; i += 3) out += Math.abs(p[i]!) - Math.abs(before[i]!);
    expect(out).toBeGreaterThan(0);
  });
});

describe('realistic pack', () => {
  const pack = realisticPack({ human } as RealisticAssets);
  it('covers every registry part', () => {
    expect(checkCoverage(registry, pack)).toEqual({ missing: [], unknown: [] });
  });

  it('stands with the feet under the hips and level with the floor', () => {
    const store = new CharacterStore(registry);
    const { animations } = pack.rig!(store.get());
    const info = meta.bodies['body.average']!;
    const at = (bone: string) => animations!.idle!.tracks.find((t) => t.name === `${bone}.quaternion`)!.values;
    const q = (bone: string) => new THREE.Quaternion().fromArray(at(bone));
    const v = (b: string) => new THREE.Vector3(...info.joints[b]!);
    const hip = q('hips');
    const upper = hip.clone().multiply(q('leftUpperLeg'));
    const lower = upper.clone().multiply(q('leftLowerLeg'));
    const foot = v('hips')
      .add(v('leftUpperLeg').sub(v('hips')).applyQuaternion(hip))
      .add(v('leftLowerLeg').sub(v('leftUpperLeg')).applyQuaternion(upper))
      .add(v('leftFoot').sub(v('leftLowerLeg')).applyQuaternion(lower));
    expect(foot.x).toBeLessThan(info.joints.leftFoot![0]);
    expect(Math.abs(foot.y - info.joints.leftFoot![1])).toBeLessThan(0.012);
  });
});

describe('one profile for every look', () => {
  const store = () => new CharacterStore(registry, undefined, { shape: PLACEHOLDER_SHAPE });

  it('saves and reloads sliders and the scan reference, never the scan', () => {
    const s = store();
    s.setShape('jaw', 0.4);
    s.setShape('eyeSpacing', -3);
    s.setLikeness({ id: 'test', name: 'Test' });
    const text = serializeCharacter(s.get());
    expect(text).not.toContain('data:image');
    const { character, warnings, integrity } = importCharacter(text, registry, { shape: PLACEHOLDER_SHAPE });
    expect(warnings).toEqual([]);
    expect(integrity).toBe('ok');
    expect(character.shape).toEqual({ jaw: 0.4, eyeSpacing: -1 });
    expect(character.likeness).toEqual({ id: 'test', name: 'Test' });
  });

  it('drops bad sliders with a warning', () => {
    const raw = { ...store().get(), shape: { jaw: 9, nope: 1, lips: 'x' } };
    const { character, warnings } = importCharacter(raw, registry, { shape: PLACEHOLDER_SHAPE });
    expect(character.shape).toEqual({ jaw: 1 });
    expect(warnings).toHaveLength(2);
  });

  it('randomize picks a face and takes the scan off', () => {
    const s = store();
    s.setLikeness({ id: 'test', name: 'Test' });
    s.randomize(3);
    expect(s.get().likeness).toBeUndefined();
    expect(Object.keys(s.get().shape!).length).toBeGreaterThan(5);
  });

  it('moves 2D eyes with the shared sliders', () => {
    const s = store();
    const eyes = () => planLayers(registry, placeholderPack2D, s.get()).filter((l) => l.slot === 'eyes');
    expect(eyes().every((l) => !l.moves)).toBe(true);
    s.setShape('eyeSpacing', 1);
    const [left, right] = eyes()[0]!.moves!;
    expect(left!.offset![0]).toBeLessThan(0);
    expect(right!.offset![0]).toBeGreaterThan(0);
  });
});

describe('face scans', () => {
  it('reads valid files and refuses others', () => {
    expect(readFaceScan(JSON.stringify(scan)).id).toBe('test');
    expect(() => readFaceScan('{}')).toThrow(/Not a face scan/);
    expect(() => readFaceScan({ ...scan, version: 2 })).toThrow(/version/);
    expect(() => readFaceScan({ ...scan, skin: { ...scan.skin, image: 'https://example.com/a.png' } })).toThrow(/incomplete/);
  });

  it('stores them and bumps the revision', async () => {
    const scans = memoryFaceScans();
    const before = scans.revision;
    await scans.put(scan);
    expect(scans.revision).toBeGreaterThan(before);
    expect(await scans.list()).toEqual([{ id: 'test', name: 'Test' }]);
    await scans.remove('test');
    expect(await scans.get('test')).toBeNull();
  });
});
