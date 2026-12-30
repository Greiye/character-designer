import { carryEyes } from '../src/content/placeholder/eyes';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterStore, PartRegistry, checkCoverage, createCharacter, importCharacter, serializeCharacter } from '../src/core';
import { PLACEHOLDER_EXPRESSIONS, PLACEHOLDER_SHAPE, placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { BUILDS } from '../src/content/placeholder/bodies';
import { planLayers } from '../src/renderers/layered2d';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { EXPRESSION_UNITS, HumanAsset, STANDARD, addMorph, faceUnits, type GearMeta, type HumanMeta } from '../src/content/stylized/human';
import { CUT_GARMENTS, CutGarments } from '../src/content/stylized/cuts';
import { paintOver } from '../src/content/stylized/skin';
import { shapeEars } from '../src/content/stylized/race';
import { ClothSheet } from '../src/content/stylized/cloth';
import { memoryFaceScans, readFaceScan, type FaceScan } from '../src/content/stylized/likeness';
import { stylizedPack, type StylizedAssets } from '../src/content/stylized/pack';
import { FEMALE_SOFT_BODIES, SoftCage } from '../src/content/stylized/soft';
import { WORN_PARTS, WORN_SLOTS, dress, showsSkin, type BodySpot } from '../src/content/stylized/wear';

const file = (name: string) => readFileSync(new URL(`../public/stylized/${name}`, import.meta.url));
const meta = JSON.parse(file('body.json').toString()) as HumanMeta;
const buffer = (name: string) => {
  const bin = file(name);
  return bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
};
const gear = JSON.parse(file('gear.json').toString()) as GearMeta;
const wardrobe = JSON.parse(file('wardrobe.json').toString()) as GearMeta;
const human = new HumanAsset(meta, buffer('body.bin'), { meta: gear, buffer: buffer('gear.bin') }, { meta: wardrobe, buffer: buffer('wardrobe.bin') });
const registry = new PartRegistry(placeholderRegistry);

const scan: FaceScan = {
  format: 'greiye.face', version: 1, id: 'test', name: 'Test', body: 'body.average',
  shape: { index: 'AAA=', delta: 'AAAAAAAA', scale: 0.001 },
  skin: { image: 'data:image/png;base64,AA==', mean: [0.5, 0.4, 0.3] },
};

describe('stylized asset', () => {
  it('uses the same bones as the low-poly rig', () => {
    expect(meta.bones).toEqual([...HUMANOID_BONES]);
    for (const body of Object.values(meta.bodies)) for (const bone of HUMANOID_BONES) expect(body.joints[bone], bone).toHaveLength(3);
  });

  it('has a body for every body type, standing on the floor', () => {
    // Every build starts from one of the modeled bodies (tests/bodies.test.ts has the builds themselves).
    for (const id of new Set(Object.values(BUILDS).flatMap((b) => [b.base, ...(b.blend ? [b.blend[0]] : [])]))) {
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
    for (const name of [...Object.keys(meta.sections), ...Object.keys(gear.sections)]) {
      if (!/^(teeth|tongue)\.src$|\.ref$|^m\..*\.i$|^(drape|skirt|cage|head)\.idx$|^eye\.[lr]$/.test(name)) continue;
      expect(Array.from<number>(human.raw(name)).reduce((a, b) => Math.max(a, b), 0), name).toBeLessThan(meta.count);
    }
  });

  it('has both ends of every slider, and every slider in the UI list', () => {
    // Body proportions move the skeleton instead (src/content/humanoid/physique.ts).
    const own = PLACEHOLDER_SHAPE.filter((s) => s.category !== 'body').filter((s) => !s.looks || s.looks.includes('stylized'));
    // The fine eye sliders have no shape of their own here: they turn into eye size, openness and tilt.
    const carried = own.filter((s) => JSON.stringify(carryEyes({ [s.id]: 1 })) !== JSON.stringify(carryEyes({})));
    expect(carried).toHaveLength(9);
    const shaped = own.filter((s) => !carried.includes(s));
    expect(meta.sliders.map((s) => s.id).sort()).toEqual(shaped.map((s) => s.id).sort());
    for (const def of shaped) {
      expect(human.morph(`${def.id}+`), def.id).not.toBeNull();
      if ((def.min ?? -1) < 0) expect(human.morph(`${def.id}-`), def.id).not.toBeNull();
    }
  });

  it('knows every expression, using only units in the asset', () => {
    for (const { id } of PLACEHOLDER_EXPRESSIONS) {
      expect(EXPRESSION_UNITS[id], id).toBeDefined();
      for (const mouth of [null, 'a', 'e', 'o', 'closed']) {
        for (const unit of Object.keys(faceUnits({ eyes: 'eyes.round', brows: 'brows.stern', mouth: 'mouth.smile' }, { expression: id, mouth, blink: 1 }))) {
          // Lids are swept over the eyeballs of each body's own mesh.
          if (unit.endsWith('-closure')) for (const on of ['skin.m.x', 'skin.f.x', 'hair.brows.m.x', 'hair.brows.f.x']) expect(human.morph(unit, on), on).not.toBeNull();
          else expect(human.morph(`x.${unit}`), unit).not.toBeNull();
        }
      }
    }
  });

  it.each(Object.keys(meta.bodies))('points only the ears, or lays them flat: %s', (body) => {
    const info = meta.bodies[body]!;
    const rest = human.floats(`pos.${body.slice(5)}`);
    const shaped = (tip: [number, number, number] | null) => {
      const p = rest.slice();
      shapeEars(p, rest, info, tip);
      let [moved, reach] = [0, 0];
      for (let i = 0; i < p.length; i += 3) {
        const d = Math.hypot(p[i]! - rest[i]!, p[i + 1]! - rest[i + 1]!, p[i + 2]! - rest[i + 2]!);
        if (d < 1e-6) continue;
        moved++;
        expect(Math.abs(rest[i]!)).toBeGreaterThan(info.lobe[0] - 0.005);
        reach = Math.max(reach, d);
      }
      return { moved, reach };
    };
    expect(shaped([4, 5, -4]).reach).toBeGreaterThan(0.05);
    expect(shaped([4, 5, -4]).moved).toBeLessThan(1500);
    expect(shaped(null).moved).toBeGreaterThan(50);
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

describe('body meshes', () => {
  it.each(['m', 'f'] as const)('ride on the cage: %s', (sex) => {
    const [points, src, idx, tris] = ['ref', 'src', 'idx', 'tris'].map((n) => human.raw(`skin.${sex}.${n}`)) as [Uint16Array, Uint16Array, Uint16Array, Uint16Array];
    const count = points.length / 3;
    const top = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => Math.max(x, y), 0);
    expect(top(src)).toBeLessThan(count);
    expect(top(tris)).toBeLessThan(count);
    expect(top(idx)).toBeLessThan(src.length);
    const weights = human.raw(`skin.${sex}.b`);
    for (let i = 0; i < weights.length; i += 3) expect(weights[i]! + weights[i + 1]! + weights[i + 2]!).toBe(255);
    for (const [body, info] of Object.entries(meta.bodies)) if (info.sex === sex) expect(human.raw(`skin.${sex}.pos.${body.slice(5)}`), body).toHaveLength(count * 3);
  });

  it('shut the eyes: the upper lid comes down over the pupil', () => {
    for (const sex of ['m', 'f'] as const) {
      const body = sex === 'm' ? 'average' : 'female';
      const { eye, eyeX } = meta.bodies[`body.${body}`]!;
      const p = human.floats(`skin.${sex}.pos.${body}`);
      const upper = () => {
        let low = Infinity;
        for (let i = 0; i < p.length; i += 3) {
          // The lid's edge in front of the pupil, found by its place at rest.
          if (rest[i + 1]! > eye[1] && rest[i + 1]! < eye[1] + 0.012 && Math.abs(rest[i]! - eyeX) < 0.004 && rest[i + 2]! > eye[2] + 0.01) low = Math.min(low, p[i + 1]!);
        }
        return low;
      };
      const rest = p.slice();
      const open = upper();
      addMorph(p, human.morph('eye-left-closure', `skin.${sex}.x`), 1);
      expect(open - upper(), sex).toBeGreaterThan(0.005);
    }
  });
});

describe('clothes', () => {
  const base = createCharacter(registry).parts;
  const sample = { x: 0.1, along: -1, y: 1.2, z: 0 };

  it('dresses in every clothes and armor part of the registry', () => {
    const parts = WORN_SLOTS.flatMap((slot) => registry.partsFor(slot).filter((p) => p.standIn === undefined || WORN_PARTS.includes(p.id)).map(({ id }) => id));
    expect([...WORN_PARTS].sort()).toEqual(parts.sort());
    for (const id of parts) {
      if (id === 'shoes.barefoot') continue;
      const slot = id.split('.')[0]!;
      const body = 'body.female'; // men go without a top in `top.none`
      const without = dress({ ...base, body, [slot]: null }).garments;
      expect(dress({ ...base, body, [slot]: id }).garments.filter((g) => !without.includes(g)), id).not.toEqual([]);
    }
  });

  it('hides the legs under bloused cargo pants, so no skin shows through when they bend', () => {
    const { seen, lined } = dress({ ...base, bottom: 'bottom.cargo', shoes: 'shoes.boots' });
    expect(seen.cargo).toBeDefined();
    expect(lined).toContain('cargo');
    expect(dress({ ...base, bottom: 'bottom.shorts', shoes: 'shoes.boots' }).lined).not.toContain('cargo');
  });

  it('has every garment, with folds, shading and stitching', () => {
    const names = new Set(WORN_PARTS.flatMap((id) => dress({ [id.split('.')[0]!]: id }).garments).filter((name) => !CUT_GARMENTS.includes(name)));
    // The wardrobe has one for each sex.
    const fitted = [...names].flatMap((name) => (human.garment(`g.${name}`) ? [name] : [`${name}.m`, `${name}.f`]));
    for (const name of fitted) {
      const n = human.garment(`g.${name}`)!.verts;
      for (const [key, per] of [['ref', 4], ['w', 4], ['h', 1], ['off', 3], ['ao', 1], ['st', 3], ['uv', 2]] as const) {
        expect(human.raw(`g.${name}.${key}`), `${name}.${key}`).toHaveLength(n * per);
      }
      expect(Math.max(...Array.from(human.raw(`g.${name}.idx`)).slice(0, 5000)), name).toBeLessThan(n);
    }
  });

  it('keeps the coat tails and tall boots clear of what is worn with them', () => {
    const coat = { ...base, top: 'top.laced', bottom: 'bottom.fitted', shoes: 'shoes.leather' };
    expect(dress(coat).garments).toEqual(expect.arrayContaining(['lacedTails', 'corset', 'pouch', 'leatherShaft']));
    expect(dress({ ...coat, bottom: 'bottom.robe' }).garments).not.toContain('lacedTails');
    // Trouser legs hang over the shaft; rolled-up ones show it.
    expect(dress({ ...coat, bottom: 'bottom.pants' }).garments).not.toContain('leatherShaft');
    expect(dress({ ...coat, bottom: 'bottom.patched' }).garments).toContain('leatherShaft');
    // The apron is no armor: the plate suit stays whole under it.
    expect(dress({ ...base, top: 'top.plates', chest: 'chest.apron' }).garments).toEqual(expect.arrayContaining(['chest', 'gorget', 'apronBib']));
  });

  it('wears any top with any bottom and shoes, never bare', () => {
    const chest = ['tee', 'padded', 'vestShirt', 'jacket', 'robeTop', 'under', 'field', 'shirt', 'sweater', 'sweaterLoose', 'hoodie', 'tank', 'swimBand', 'swimBandTrim', 'bikini', 'suit', 'suitTop', 'camisole', 'halter', 'suitJacket', 'tuxJacket', 'lacedCoat', 'coat', 'knit'];
    const hips = ['pants', 'cargo', 'briefs', 'suit', 'trunks', 'denim', 'suitPants', 'pencil', 'gown', 'patched'];
    for (const body of ['body.average', 'body.female']) {
      for (const { id: top } of registry.partsFor('top').filter((p) => p.standIn === undefined)) {
        for (const { id: bottom } of registry.partsFor('bottom').filter((p) => p.standIn === undefined)) {
          const { garments } = dress({ ...base, body, top, bottom });
          expect(new Set(garments).size).toBe(garments.length);
          if (body === 'body.female') expect(garments.some((g) => chest.includes(g)), `${top} ${bottom}`).toBe(true);
          expect(garments.some((g) => hips.includes(g)), `${top} ${bottom}`).toBe(true);
        }
      }
    }
    expect(dress({ ...base, top: 'top.none' }).garments).not.toContain('swimBand');
  });

  describe('cut in the browser', () => {
    const spotY = human.floats('spot.y');
    const spotZ = human.floats('spot.z');
    const rest = human.floats('pos.average');
    const [index, weight] = [human.raw('skinIndex'), human.raw('skinWeight')];
    const spots = Array.from({ length: meta.count }, (_, v): BodySpot => {
      let arm = 0;
      for (let k = 0; k < 4; k++) if (/Arm|Hand/.test(HUMANOID_BONES[index[v * 4 + k]!]!)) arm += weight[v * 4 + k]! / 255;
      return { x: rest[v * 3]!, y: spotY[v]!, z: spotZ[v]!, along: arm > 0.4 ? Math.max(0, (Math.abs(rest[v * 3]!) - 0.192) / 0.491) : -1 };
    });
    const cuts = new CutGarments(human, spots);

    it('lays the cracked chest plate flat, clear of the chest under it', () => {
      for (const sex of ['m', 'f'] as const) {
        const { ref, w, off } = cuts.get('plateFront', sex)!;
        const at = human.floats(`pos.${STANDARD[sex]}`);
        const points = Array.from({ length: ref.length / 4 }, (_, i) => {
          const p = [0, 0, 0];
          for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) p[c] = p[c]! + (at[ref[i * 4 + r]! * 3 + c]! * w[i * 4 + r]!) / 255;
          return { x: p[0]!, under: p[2]!, z: p[2]! + off[i * 3 + 2]! };
        });
        expect(Math.min(...points.map((p) => p.z - p.under)), sex).toBeGreaterThan(-0.002);
        const middle = points.filter((p) => Math.abs(p.x) < 0.03).map((p) => p.z);
        expect(Math.max(...middle) - Math.min(...middle), sex).toBeLessThan(0.006);
      }
    });

    it.each(['m', 'f'] as const)('makes every garment whole: %s', (sex) => {
      for (const name of CUT_GARMENTS) {
        const g = cuts.get(name, sex)!;
        const n = g.h.length;
        expect(g.idx.length, name).toBeGreaterThan(90);
        expect(g.idx.length / 3, name).toBeLessThan(70000);
        expect([g.ref.length, g.w.length, g.off.length, g.uv.length, g.ao.length, g.st.length], name).toEqual([n * 4, n * 4, n * 3, n * 2, n, n * 3]);
        expect(Array.from(g.idx).reduce((a, b) => Math.max(a, b), 0), name).toBeLessThan(n);
        expect(Array.from(g.ref).reduce((a, b) => Math.max(a, b), 0), name).toBeLessThan(meta.count);
        for (let i = 0; i < n; i++) if (g.w[i * 4]! + g.w[i * 4 + 1]! + g.w[i * 4 + 2]! + g.w[i * 4 + 3]! !== 255) throw new Error(`${name}: weights of ${i}`);
        expect([...g.h, ...g.off, ...g.uv].every(Number.isFinite), name).toBe(true);
      }
    }, 30_000);

    it('leaves the skin around it, and hides what is under it', () => {
      const count = (names: string[]) => (cuts.covered(names, 'f') ?? new Uint8Array()).reduce((sum, bits) => sum + bits.toString(2).replace(/0/g, '').length, 0);
      const all = human.raw('skin.f.idx').length / 3;
      expect(count(['bikini'])).toBeGreaterThan(50);
      expect(count(['suit'])).toBeGreaterThan(count(['bikini', 'briefs']));
      expect(count(['suit'])).toBeLessThan(all / 3);
      expect(count(['sweater'])).toBeLessThan(all / 2); // not the head and hands
      expect(cuts.covered(['tee', 'sarong'], 'f')).toBeNull();
    });

    it('covers the chest of the female body with every swim top', () => {
      const at = human.floats('pos.female');
      for (const name of ['bikini', 'suit', 'suitTop', 'swimBand', 'swimBandTrim']) {
        const g = cuts.get(name, 'f')!;
        const heights = Array.from(g.h, (_, i) => i).filter((i) => at[g.ref[i * 4]! * 3 + 2]! > 0.12 && Math.abs(at[g.ref[i * 4]! * 3]! - 0.084) < 0.02).map((i) => at[g.ref[i * 4]! * 3 + 1]!);
        expect(Math.max(...heights), name).toBeGreaterThan(1.36);
        if (name !== 'suit' && name !== 'suitTop') expect(Math.min(...heights), name).toBeLessThan(1.29);
      }
    });
  });

  it('paints over underwear only where swimwear is worn', () => {
    expect(showsSkin(base)).toBe(false);
    for (const set of registry.sets.filter((s) => s.id.startsWith('beach-'))) expect(showsSkin({ ...base, ...set.parts }), set.id).toBe(true);
    const [w, h] = [2, 100];
    const d = new Uint8ClampedArray(w * h * 4).fill(180);
    for (let y = 40; y < 60; y++) d.set([50, 52, 55, 255], (y * w + 1) * 4);
    paintOver(d, w, h);
    for (let y = 0; y < h; y++) expect(d[(y * w + 1) * 4]).toBe(180);
  });

  it('keeps the plate suit of old files, and swaps its pieces for other armor', () => {
    const suit = dress({ ...base, top: 'top.plates' }).garments;
    expect(suit).toEqual(expect.arrayContaining(['under', 'chest', 'gorget', 'paul0', 'bracer', 'tasset', 'greave']));
    const chest = dress({ ...base, top: 'top.plates', chest: 'chest.soldier' }).garments;
    expect(chest).toContain('breast');
    expect(chest).toContain('paul0');
    expect(chest).not.toContain('gorget');
  });

  it('lays clothes flat only under armor', () => {
    expect(dress(base).press(sample)).toBe(0);
    expect(dress({ ...base, chest: 'chest.soldier' }).press(sample)).toBe(1);
    expect(dress({ ...base, legs: 'legs.soldier' }).press(sample)).toBe(0);
    expect(dress({ ...base, legs: 'legs.soldier' }).press({ ...sample, y: 0.52 })).toBe(1);
  });

  /** A strip of cloth hanging from one bone: two columns, ten rows, 4 cm apart. */
  const strip = (inward = 1) => {
    const bone = new THREE.Bone();
    bone.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton([bone]);
    const at: number[] = [];
    const tris: number[] = [];
    for (let r = 0; r < 10; r++) {
      at.push(0, 1 - r * 0.04, 0, 0.04, 1 - r * 0.04, 0);
      if (r) tris.push(r * 2 - 2, r * 2 - 1, r * 2, r * 2 - 1, r * 2 + 1, r * 2);
    }
    const n = at.length / 3;
    const points = Array.from({ length: n }, (_, i) => ({ slack: Math.floor(i / 2) * 0.03, inward }));
    const skin = { index: new Uint8Array(n * 4), weight: Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 255)) };
    const sheet = new ClothSheet(Uint16Array.from({ length: n }, (_, i) => i), Uint16Array.from(tris), points, skin, skeleton, n);
    sheet.setRest(Float32Array.from(at), Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 2 ? 1 : 0)));
    const world = new THREE.Matrix4();
    const run = (seconds: number, move?: (t: number) => void) => {
      let change = 0;
      for (let f = 0; f < seconds * 60; f++) {
        move?.(f / 60);
        bone.updateMatrixWorld(true);
        change = sheet.update(1 / 60 + 1e-6, world);
        sheet.markShown();
      }
      return change;
    };
    return { bone, sheet, run, hem: (n - 1) * 3 };
  };

  it('keeps its shape while the body is still', () => {
    const { sheet, run } = strip();
    run(1);
    expect(Math.max(...sheet.delta.map(Math.abs))).toBeLessThan(1e-4);
  });

  it('trails a moving body within its slack, then settles back', () => {
    const { bone, sheet, run, hem } = strip();
    run(0.1);
    run(0.3, (t) => (bone.position.z = t * 2));
    expect(sheet.delta[hem + 2]).toBeLessThan(-0.05); // left behind
    expect(sheet.delta[2]).toBe(0); // pinned at the top
    for (let i = 0; i < sheet.delta.length; i += 3) {
      expect(Math.hypot(sheet.delta[i]!, sheet.delta[i + 1]!, sheet.delta[i + 2]!)).toBeLessThan(Math.floor(i / 6) * 0.03 + 0.001);
    }
    expect(run(6)).toBeLessThan(0.0002);
    expect(Math.abs(sheet.delta[hem + 2]!)).toBeLessThan(0.003);
  });

  it('ripples in the wind, further when looser', () => {
    const reach = (looseness: number) => {
      const { sheet, run, hem } = strip();
      sheet.looseness = looseness;
      sheet.wind.set(0, 0, 1);
      run(3);
      return sheet.delta[hem + 2]!;
    };
    expect(reach(1)).toBeGreaterThan(0.02);
    expect(reach(1.5)).toBeGreaterThan(reach(0.5));
  });

  it('does not sink into the body', () => {
    const { bone, sheet, run } = strip(0.005);
    run(0.1);
    run(0.3, (t) => (bone.position.z = t * 2));
    for (let i = 2; i < sheet.delta.length; i += 3) expect(sheet.delta[i]).toBeGreaterThan(-0.0055);
  });
});

describe('stylized pack', () => {
  const pack = stylizedPack({ human } as StylizedAssets);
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
    expect(Math.abs(foot.x - info.joints.leftUpperLeg![0])).toBeLessThan(0.035);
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

describe('soft weight', () => {
  const cage = human.floats('pos.female');
  const bones = HUMANOID_BONES.map((name) => Object.assign(new THREE.Bone(), { name }));
  for (const bone of bones) {
    bone.position.set(...meta.bodies['body.female']!.joints[bone.name]!);
    bone.updateMatrixWorld(true);
  }
  const soft = new SoftCage(FEMALE_SOFT_BODIES, new THREE.Skeleton(bones), cage, () => 0);

  it('follows only the chest and the hips, front and back', () => {
    let count = 0;
    for (let v = 0; v < meta.count; v++) {
      if (!soft.moves(v)) continue;
      count++;
      const [y, z] = [cage[v * 3 + 1]!, cage[v * 3 + 2]!];
      expect(y > 1.15 ? z > 0.03 : z < -0.03 && y > 0.75, `${v}`).toBe(true);
    }
    expect(count).toBeGreaterThan(200);
  });

  it('moves the cage by millimetres when the body does, and only there', () => {
    soft.update(1 / 60);
    let most = 0;
    for (let i = 1; i < 60; i++) {
      for (const bone of bones) {
        bone.position.y += (i < 15 ? 1 : i < 30 ? -1 : 0) * 0.015;
        bone.updateMatrixWorld(true);
      }
      soft.update(1 / 60);
      for (let v = 0; v < meta.count; v++) {
        const d = Math.hypot(soft.delta[v * 3]!, soft.delta[v * 3 + 1]!, soft.delta[v * 3 + 2]!);
        if (d) expect(soft.moves(v)).toBe(true);
        most = Math.max(most, d);
      }
    }
    expect(most).toBeGreaterThan(0.004);
    expect(most).toBeLessThan(0.025);
  });

  it('is held by plates, and partly by pack straps', () => {
    const give = (parts: Record<string, string>) => dress(parts).give;
    expect(give({ top: 'top.tee' })).toEqual({ chest: 1, hips: 1 });
    expect(give({ top: 'top.field', chest: 'chest.soldier' }).chest).toBe(0);
    expect(give({ top: 'top.plates' })).toEqual({ chest: 0, hips: 0 });
    expect(give({ top: 'top.tee', back: 'back.pack' }).chest).toBe(0.5);
  });
});
