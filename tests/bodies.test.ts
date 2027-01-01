// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterStore, PartRegistry, createCharacter, importCharacter, serializeCharacter, type CharacterData } from '../src/core';
import { PLACEHOLDER_SHAPE, placeholderRegistry } from '../src/content/placeholder';
import { BODY_PARTS, BUILDS, bodyKey, heightOf, isFemale, physiqueOf } from '../src/content/placeholder/bodies';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { Warp } from '../src/content/humanoid/physique';
import { HUMANOID_BIND, HUMANOID_BONES } from '../src/content/humanoid/rig';
import { Figure, shapingOf } from '../src/content/lowpoly/figure';
import { lowAnimePack } from '../src/content/lowanime';
import { psxPack } from '../src/content/psx';
import { ThreeRenderer, type ThreePack } from '../src/renderers/three';
import { HumanAsset, type GearMeta, type HumanMeta } from '../src/content/stylized/human';
import { stylizedPack, type StylizedAssets } from '../src/content/stylized/pack';
import { Designer } from '../src/ui';
import { tinyDef } from './helpers';

const registry = new PartRegistry(placeholderRegistry);
const SLIDERS = PLACEHOLDER_SHAPE.filter((d) => d.category === 'body').map((d) => d.id);
const all = (v: number) => Object.fromEntries(SLIDERS.map((id) => [id, v]));
const person = (body: string, shape: Record<string, number> = {}): CharacterData => {
  const c = createCharacter(registry);
  return { ...c, parts: { ...c.parts, body }, shape };
};
/** Every build as it is, and with every slider at both ends. */
const PEOPLE = Object.keys(BUILDS).flatMap((id) => [{}, all(1), all(-1)].map((shape) => person(id, shape)));
const name = (c: CharacterData) => `${c.parts.body} ${JSON.stringify(c.shape)}`;

const file = (path: string) => readFileSync(`${process.cwd()}/public/stylized/${path}`);
const binary = (path: string) => { const b = file(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const human = new HumanAsset(JSON.parse(file('body.json').toString()) as HumanMeta, binary('body.bin'), {
  meta: JSON.parse(file('gear.json').toString()) as GearMeta, buffer: binary('gear.bin'),
}, { meta: JSON.parse(file('wardrobe.json').toString()) as GearMeta, buffer: binary('wardrobe.bin') });

describe('body types', () => {
  it('are male or female, with the same five builds for both and three more female ones', () => {
    const labels = (sex: string) => registry.partsFor('body').filter((p) => p.group === sex).map((p) => p.label);
    expect(labels('male')).toEqual(['Slim', 'Average', 'Athletic', 'Broad', 'Heavy']);
    expect(labels('female')).toEqual([...labels('male'), 'Hourglass', 'Swimmer', 'Kori']);
    expect(registry.partsFor('body')).toHaveLength(BODY_PARTS.length);
    expect(isFemale({ body: 'body.female-heavy' })).toBe(true);
    expect(isFemale({ body: 'body.slim' })).toBe(false);
  });

  it('keep saved characters as they were', () => {
    for (const [id, female] of [['body.slim', false], ['body.average', false], ['body.broad', false], ['body.female', true]] as const) {
      // No body sliders in files from before there were any.
      const { shape: _none, ...old } = person(id);
      const { character, warnings } = importCharacter(serializeCharacter(old), registry, { shape: PLACEHOLDER_SHAPE });
      expect(warnings).toEqual([]);
      expect(character.parts.body).toBe(id);
      expect(isFemale(character.parts)).toBe(female);
      const { warp } = shapingOf(character);
      expect(warp.plain, id).toBe(true);
      expect(warp.floor).toBeCloseTo(0, 9);
    }
  });

  it('save and reload proportions', () => {
    const saved = person('body.female-athletic', { height: 0.5, waist: -0.25, jaw: 0.3 });
    const { character, warnings } = importCharacter(serializeCharacter(saved), registry, { shape: PLACEHOLDER_SHAPE });
    expect(warnings).toEqual([]);
    expect(character.shape).toEqual(saved.shape);
    expect(bodyKey(character)).toBe(bodyKey(saved));
  });

  it('refuse parts in a group their slot does not have', () => {
    const def = structuredClone(tinyDef);
    def.slots[0]!.groups = [{ id: 'one', label: 'One' }];
    def.parts[0]!.group = 'one';
    def.parts[1]!.group = 'two';
    expect(() => new PartRegistry(def)).toThrow(/body\.b.*two/);
    def.parts[1]!.group = 'one';
    expect(() => new PartRegistry(def)).not.toThrow();
  });
});

describe('body shape', () => {
  const joints = Object.fromEntries(HUMANOID_BONES.map((b) => [b, HUMANOID_BIND.joints[b].toArray()]));

  it('moves joints with the mesh, the same on both sides, and leaves the head', () => {
    for (const c of PEOPLE) {
      const warp = new Warp(joints, physiqueOf(c));
      for (const bone of HUMANOID_BONES) {
        const at = warp.joints[bone];
        // The skin around a joint goes where the joint does.
        warp.byBone(bone, joints[bone]!).forEach((v, i) => expect(v, `${name(c)} ${bone}`).toBeCloseTo(at[i]!, 6));
        if (!bone.startsWith('left')) continue;
        const right = warp.joints[bone.replace('left', 'right') as typeof bone];
        expect([-right[0], right[1], right[2]].every((v, i) => Math.abs(v - at[i]!) < 1e-6), `${name(c)} ${bone}`).toBe(true);
      }
      expect(warp.joints.head).toEqual(joints.head);
    }
  });

  it('puts longer legs through the old floor, and shorter ones above it', () => {
    const floor = (v: number) => new Warp(joints, physiqueOf(person('body.average', { legLength: v }))).floor;
    expect(floor(1)).toBeLessThan(-0.05);
    expect(floor(0)).toBeCloseTo(0, 9);
    expect(floor(-1)).toBeGreaterThan(0.05);
  });

  it('is different for every build, and heavier in the order of the names', () => {
    const waist = (id: string) => {
      const { reshape } = shapingOf(person(id));
      return reshape(14, 108, 0)[0];
    };
    for (const sex of ['male', 'female']) {
      const [slim, average, , broad, heavy] = Object.keys(BUILDS).filter((id) => BUILDS[id]!.sex === sex).map(waist);
      expect(slim!).toBeLessThan(average!);
      expect(average!).toBeLessThan(broad!);
      expect(broad!).toBeLessThan(heavy!);
    }
    expect(new Set(Object.keys(BUILDS).map((id) => waist(id).toFixed(3))).size).toBe(BODY_PARTS.length);
  });
});

describe('measured builds', () => {
  const joints = human.meta.bodies['body.female']!.joints;
  /** Leg and arm length, and half the waist and hips: shares of the figure's height, crown to floor. */
  const shares = (id: string) => {
    const c = person(id);
    const warp = new Warp(joints, physiqueOf(c));
    const skin = warp.points(human.floats('pos.female'), human.raw('skinIndex'), human.raw('skinWeight'));
    const tall = human.meta.bodies['body.female']!.top - warp.floor;
    const long = (...bones: (keyof typeof warp.joints)[]) => bones.slice(1).reduce((sum, b, i) => sum + Math.hypot(...warp.joints[b].map((v, k) => v - warp.joints[bones[i]!][k]!)), 0) / tall;
    const half = (from: number, to: number, pick: (...v: number[]) => number) => {
      const rows = Array.from({ length: Math.round((to - from) / 0.02) }, (_, r) => {
        let x = 0;
        for (let i = 0; i < skin.length; i += 3) if (Math.abs(skin[i + 1]! - from - r * 0.02) < 0.012 && skin[i]! < 0.3) x = Math.max(x, skin[i]!);
        return x;
      });
      return pick(...rows) / tall;
    };
    return { tall: tall * heightOf(c), leg: long('leftUpperLeg', 'leftLowerLeg', 'leftFoot'), arm: long('leftUpperArm', 'leftLowerArm', 'leftHand'), waist: half(1.1, 1.3, Math.min), hips: half(0.8, 0.95, Math.max) };
  };

  it('keep the proportions they were measured from', () => {
    const [hourglass, kori] = [shares('body.female-hourglass'), shares('body.female-kori')];
    // Half widths of the reference figure over its height.
    expect(hourglass.waist).toBeCloseTo(0.058, 2);
    expect(hourglass.hips).toBeCloseTo(0.095, 2);
    // The swimmer's waist over her hips.
    const swimmer = shares('body.female-swimmer');
    expect(Math.abs(swimmer.waist / swimmer.hips - 0.121 / 0.248)).toBeLessThan(0.05);
    // Joint to joint on Kori's rig, over the height of its skull.
    expect(Math.abs(kori.leg - 1.348 / 2.8)).toBeLessThan(0.02);
    expect(Math.abs(kori.arm - 0.734 / 2.8)).toBeLessThan(0.02);
    // Long legs, but not a taller character.
    const average = shares('body.female');
    expect(hourglass.leg).toBeGreaterThan(average.leg + 0.02);
    expect(Math.abs(hourglass.tall - average.tall)).toBeLessThan(0.02);
    expect(Math.abs(kori.tall - average.tall)).toBeLessThan(0.02);
  });
});

/** Everything the renderer shows, as world points in the bind pose. */
async function shown(pack: ThreePack, c: CharacterData): Promise<THREE.Box3> {
  const renderer = new ThreeRenderer(registry, pack);
  await renderer.render(c);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  renderer.object.updateMatrixWorld(true);
  renderer.object.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.pose();
    mesh.updateMatrixWorld(true);
    const p = mesh.geometry.getAttribute('position');
    const used = mesh.geometry.getIndex();
    // The low-poly buffers have room to spare at the end.
    const count = Math.min(used?.count ?? p.count, mesh.geometry.drawRange.count);
    if (!mesh.visible) return;
    for (let k = 0; k < count; k++) box.expandByPoint(v.fromBufferAttribute(p, used ? used.getX(k) : k).applyMatrix4(mesh.matrixWorld));
  });
  renderer.dispose();
  return box;
}

describe.each([['low-poly', placeholderPackThree], ['PSX', psxPack], ['low-poly anime', lowAnimePack]] as const)('%s bodies', (_look, pack) => {
  it('stand on the floor in every build and at both ends of the sliders', async () => {
    for (const c of PEOPLE) {
      const box = await shown(pack, c);
      expect([...box.min, ...box.max].every(Number.isFinite), name(c)).toBe(true);
      expect(Math.abs(box.min.y), name(c)).toBeLessThan(0.02);
      expect(box.max.y, name(c)).toBeGreaterThan(1.3);
      expect(box.max.y, name(c)).toBeLessThan(2.4);
    }
  }, 60_000);

  it('grow with the height slider', async () => {
    const tall = await shown(pack, person('body.average', { height: 1 }));
    const same = await shown(pack, person('body.average'));
    expect(tall.max.y / same.max.y).toBeCloseTo(1.12, 2);
  });
});

describe('low-poly figure', () => {
  it('has soft bones on every female build and on no male one', () => {
    for (const [id, { sex }] of Object.entries(BUILDS)) {
      const c = person(id);
      const figure = new Figure(id, new THREE.MeshBasicMaterial(), c.shape);
      figure.update(c);
      expect(figure.mesh.skeleton.bones.filter((b) => /Bust|Glute/.test(b.name)).length, id).toBe(sex === 'female' ? 4 : 0);
    }
  });
});

describe('stylized bodies', () => {
  const pack = stylizedPack({ human } as StylizedAssets);

  it('have a rig on the floor for every build and at both ends of the sliders', () => {
    for (const c of PEOPLE) {
      const { anchors, animations, clipShoulders } = pack.rig!(c);
      expect(Object.values(anchors!).flat().every(Number.isFinite), name(c)).toBe(true);
      expect(animations!.idle!.tracks.every((t) => [...t.values].every(Number.isFinite)), name(c)).toBe(true);
      expect(clipShoulders, name(c)).toBeTruthy();
    }
    // Longer legs lift the head.
    const eyes = (v: number) => pack.rig!(person('body.average', { legLength: v })).anchors!.eyes![1];
    expect(eyes(1)).toBeGreaterThan(eyes(0) + 0.05);
    expect(eyes(-1)).toBeLessThan(eyes(0) - 0.05);
  }, 60_000);
});

describe('body tab', () => {
  const open = () => {
    document.body.innerHTML = '<div id="app"></div>';
    const designer = new Designer(document.getElementById('app')!, {
      registry, storageKey: null, shape: PLACEHOLDER_SHAPE,
      renderers: [{ id: 'a', label: 'A', create: () => ({ kind: 'a', mount() {}, render: async () => {}, dispose() {} }) }],
    });
    document.querySelector<HTMLElement>('.cd-tab[data-category="body"]')!.click();
    return designer;
  };
  const tiles = () => [...document.querySelectorAll<HTMLElement>('.cd-tile[data-slot="body"]')].filter((t) => !t.hidden).map((t) => t.dataset.part);
  const sex = (id: string) => document.querySelector<HTMLElement>(`.cd-chip[data-group="${id}"]`)!;

  it('switches between male and female, keeping the build', () => {
    const { store } = open();
    expect(tiles()).toEqual(BODY_PARTS.filter((p) => p.group === 'male').map((p) => p.id));
    store.setPart('body', 'body.heavy');
    sex('female').click();
    expect(store.get().parts.body).toBe('body.female-heavy');
    expect(tiles()).toEqual(BODY_PARTS.filter((p) => p.group === 'female').map((p) => p.id));
    expect(sex('female').getAttribute('aria-checked')).toBe('true');
    expect([...document.querySelectorAll<HTMLElement>('.cd-option')].filter((o) => !o.hidden && o.querySelector('[data-group]')).length).toBe(tiles().length); // no stars left behind
    sex('male').click();
    expect(store.get().parts.body).toBe('body.heavy');
  });

  it('gives a new woman the preferred build, and leaves the average one to those who pick it', () => {
    const { store } = open();
    store.setPart('body', 'body.average');
    sex('female').click();
    expect(store.get().parts.body).toBe('body.female-swimmer');
    sex('male').click(); // no man has that build
    expect(store.get().parts.body).toBe('body.average');
    store.setPart('body', 'body.female');
    sex('male').click();
    expect(store.get().parts.body).toBe('body.average');
  });

  it('finds bodies of both sexes, with a lock for the proportions', () => {
    const { store } = open();
    expect(document.querySelector('[data-locks="shape:body"]')).not.toBeNull();
    const search = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'broad';
    search.dispatchEvent(new Event('input'));
    expect(tiles()).toEqual(['body.broad', 'body.female-broad']);
    expect([...document.querySelectorAll<HTMLElement>('.cd-tile[data-slot="body"]')].map((t) => t.title)).toEqual(['Male Broad', 'Female Broad']);
    store.setPart('body', 'body.female');
    expect(tiles()).toEqual(['body.broad', 'body.female-broad']);
  });

  it('has the proportion sliders, with a reset that leaves the face alone', () => {
    const { store } = open();
    expect([...document.querySelectorAll<HTMLElement>('.cd-shape-slider')].map((s) => s.dataset.shape)).toEqual(SLIDERS);
    store.setShape('jaw', 0.5);
    store.setShape('hips', 0.5);
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Reset proportions')!.click();
    expect(store.get().shape).toEqual({ jaw: 0.5 });
    store.setShape('hips', 0.5);
    store.resetShape();
    expect(store.get().shape).toEqual({ hips: 0.5 });
  });
});

it('randomize keeps the face and the proportions apart', () => {
  const store = new CharacterStore(registry, undefined, { shape: PLACEHOLDER_SHAPE });
  store.setShape('jaw', 0.5);
  store.setShape('hips', 0.5);
  store.randomize(1, { locks: new Set(['shape:body']) });
  expect(store.get().shape!.jaw).not.toBe(0.5);
  expect(Object.entries(store.get().shape!).filter(([id]) => SLIDERS.includes(id))).toEqual([['hips', 0.5]]);
  store.resetShape();
  store.setShape('jaw', 0.5);
  store.randomize(1, { locks: new Set(['shape']) });
  expect(store.get().shape).toMatchObject({ jaw: 0.5 });
  expect(store.get().shape!.hips).not.toBe(0.5);
  expect(Object.entries(store.get().shape!).filter(([id]) => !SLIDERS.includes(id))).toEqual([['jaw', 0.5]]);
});

it('randomize rolls both sexes', () => {
  const store = new CharacterStore(registry, undefined, { shape: PLACEHOLDER_SHAPE });
  const sexes = Array.from({ length: 30 }, (_, i) => { store.randomize(i); return isFemale(store.get().parts); });
  expect(new Set(sexes).size).toBe(2);
});
