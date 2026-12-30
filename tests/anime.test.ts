import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, checkCoverage, createCharacter } from '../src/core';
import { PLACEHOLDER_EXPRESSIONS, placeholderRegistry } from '../src/content/placeholder';
import { FACE_ATLAS, atlasKey, faceCells } from '../src/content/anime/face';
import { creaseAttribute, creases, paintFolds } from '../src/content/anime/folds';
import { ANIME_HAIR, hairGeometry, inkGeometry } from '../src/content/anime/hair';
import { EYE_X, EYE_Y, headGeometry, onSkull } from '../src/content/anime/head';
import { animePhysique, belowHead, headFrame, shadeAnime, slimBody } from '../src/content/anime/look';
import { physiqueOf } from '../src/content/placeholder/bodies';
import { HumanAsset, type HumanMeta } from '../src/content/stylized/human';
import type { LiveState } from '../src/renderers/three/types';
import { stylizedPack, type StylizedAssets } from '../src/content/stylized/pack';

const file = (name: string) => readFileSync(new URL(`../public/stylized/${name}`, import.meta.url));
const meta = JSON.parse(file('body.json').toString()) as HumanMeta;
const bin = file('body.bin');
const human = new HumanAsset(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const registry = new PartRegistry(placeholderRegistry);
const rest: LiveState = { expression: null, mouth: null, blink: 0 };
const bodies = Object.entries(meta.bodies);
const frame = headFrame(meta.bodies['body.average']!);

/** Checks indices and that every number is real. */
function sound(g: THREE.BufferGeometry, label: string): void {
  const count = g.getAttribute('position').count;
  expect(Array.from(g.getIndex()!.array).reduce((m, i) => Math.max(m, i), 0), label).toBeLessThan(count);
  for (const name of Object.keys(g.attributes)) {
    expect(g.getAttribute(name).count, `${label} ${name}`).toBe(count);
    expect(g.getAttribute(name).array.every(Number.isFinite), `${label} ${name}`).toBe(true);
  }
}

describe('anime pack', () => {
  it('has every part of the registry', () => {
    const pack = stylizedPack({ human, images: {} } as unknown as StylizedAssets, { anime: {} });
    expect(checkCoverage(registry, pack)).toEqual({ missing: [], unknown: [] });
  });

  it('puts the head on the neck of every body', () => {
    for (const [id, info] of bodies) {
      const { chin, neck } = headFrame(info);
      expect(chin, id).toBeGreaterThan(info.joints.neck![1]);
      const p = human.floats(`pos.${id.slice(5)}`);
      slimBody(info, p);
      // What is left of the body's own neck ends inside the head's.
      const cut = human.floats(`skin.${info.sex}.pos.${id.slice(5)}`);
      let top = -Infinity;
      for (let i = 0; i < cut.length; i += 3) if (belowHead(info, cut[i + 1]!, cut[i + 2]!)) top = Math.max(top, cut[i + 1]!);
      expect(top, id).toBeGreaterThan(chin - 0.02);
      expect(top, id).toBeLessThan(chin + 0.02);
      expect(neck.r, id).toBeGreaterThan(3);
    }
  });
});

describe('anime hands', () => {
  it('curl toward the palm, both alike', () => {
    for (const [id, info] of bodies) {
      const before = human.floats(`pos.${id.slice(5)}`);
      const after = before.slice();
      slimBody(info, after);
      const reach = (p: Float32Array, side: number) => {
        let [far, low] = [0, 0];
        for (let i = 0; i < p.length; i += 3) if (p[i]! * side > far) [far, low] = [p[i]! * side, p[i + 1]!];
        return [far, low] as const;
      };
      const [flat, bent] = [reach(before, 1), reach(after, 1)];
      expect(bent[0], id).toBeLessThan(flat[0] - 0.005);
      expect(bent[0], id).toBeGreaterThan(flat[0] - 0.06);
      expect(bent[1], id).toBeLessThan(flat[1]); // palms face down in the bind pose
      expect(reach(after, -1)[0], id).toBeCloseTo(bent[0], 2);
    }
  });
});

describe('anime light', () => {
  it('finds its places in the shader of the installed three.js', () => {
    const material = new THREE.MeshStandardMaterial();
    shadeAnime(material, 'skin');
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { vertexShader, fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    for (const piece of ['float lamp = 0.0;', 'lamp = 1.0;\ngetPointLightInfo(', 'lamp = 0.0;\ngetDirectionalLightInfo(', 'if (lamp > 0.5) lit *=']) expect(shader.fragmentShader).toContain(piece);
  });
});

describe('drawn folds', () => {
  it('are for cloth that creases, not for plates and leather', () => {
    expect(creases('field', 'canvas')).toBe('top');
    expect(creases('pants', 'cloth')).toBe('bottom');
    expect(creases('gown', 'cloth')).toBe('skirt');
    expect(creases('boots', 'leather')).toBe('shoes');
    expect(creases('field', 'leather')).toBeUndefined();
    expect(creases('chest', 'plate')).toBeUndefined();
  });

  it('are measured on the trunk or on the arm, never between the two', () => {
    const spots = [{ x: 0.1, y: 1.2, z: 0.05, along: -1 }, { x: 0.4, y: 1.3, z: 0, along: 0.5 }];
    // One vertex mostly on the trunk, one mostly on the arm.
    const crease = creaseAttribute([0, 1, 0, 0, 1, 0, 1, 1], [200, 55, 0, 0, 200, 55, 0, 0], spots, [0, 0, 0.03, 0.04]);
    expect(Array.from(crease.array).map((v) => +v.toFixed(3))).toEqual([0.1, 1.2, 0.05, 0, 0.5, 0.04, 0.03, 1]);
  });

  it('keep what the material already does', () => {
    const material = new THREE.MeshStandardMaterial();
    let before = 0;
    material.onBeforeCompile = () => void before++;
    paintFolds(material, 'bottom');
    const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader as never, null as never);
    expect(before).toBe(1);
    expect(shader.vertexShader).toContain('vCrease = crease;');
    expect(shader.fragmentShader).toContain('legFolds(vec2(');
  });
});

describe('anime head', () => {
  it('is sound at both ends of its sliders', () => {
    for (const v of [-1, 0, 1]) {
      const shape = Object.fromEntries(['faceWidth', 'faceLength', 'jaw', 'chinWidth', 'chinLength', 'chinForward', 'ears', 'eyeSpacing', 'noseDepth', 'noseLength'].map((id) => [id, v]));
      sound(headGeometry(frame, shape), `sliders at ${v}`);
    }
  });

  it('faces outward', () => {
    const g = headGeometry(frame, {});
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    const center = new THREE.Vector3(0, frame.chin + 0.14, frame.z);
    const [at, dir] = [new THREE.Vector3(), new THREE.Vector3()];
    const uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i).sub(center);
      if (at.y < -0.05 || (uv.getX(i) === 0 && uv.getY(i) === 0)) continue; // jaw, neck and ears
      expect(dir.fromBufferAttribute(n, i).dot(at.normalize()), `vertex ${i}`).toBeGreaterThan(0);
    }
  });

  it('widens with the face width slider', () => {
    const width = (shape: Record<string, number>) => {
      const g = headGeometry(frame, shape);
      g.computeBoundingBox();
      return g.boundingBox!.max.x;
    };
    expect(width({ faceWidth: 1 })).toBeGreaterThan(width({}));
  });
});

describe('anime proportions', () => {
  const person = (body: string, shape = {}) => {
    const c = createCharacter(registry);
    return { ...c, parts: { ...c.parts, body }, shape };
  };
  it('makes every build longer in the leg and slimmer, without thinning the slim ones further', () => {
    for (const { id } of registry.partsFor('body')) {
      const [plain, anime] = [physiqueOf(person(id)), animePhysique(person(id))];
      expect(anime.legLength, id).toBeGreaterThanOrEqual(plain.legLength);
      for (const limb of ['arm', 'leg'] as const) {
        expect(anime[limb], id).toBeLessThanOrEqual(plain[limb]);
        expect(anime[limb], id).toBeGreaterThanOrEqual(0.74);
      }
    }
  });
  it('keeps the sliders working', () => {
    for (const [slider, of] of [['legLength', 'legLength'], ['armSize', 'arm']] as const) {
      const [less, more] = [-1, 1].map((v) => animePhysique(person('body.female-kori', { [slider]: v }))[of]);
      expect(more, slider).toBeGreaterThan(less! * 1.2);
    }
  });
  it('stands about seven heads tall', () => {
    const info = meta.bodies['body.average']!;
    const legs = (info.joints.leftUpperLeg![1] - info.joints.leftFoot![1]) * (animePhysique(person('body.average')).legLength - 1);
    const { chin, size = 1 } = headFrame(info);
    const head = (size * 24.2) / 100; // with the hair on it
    expect((chin + head + legs) / head).toBeGreaterThan(6.8);
    expect((chin + head + legs) / head).toBeLessThan(7.05);
  });
});

describe('the drawn line', () => {
  it('uses the points of the shape it goes around', () => {
    for (const g of [headGeometry(frame, {}), hairGeometry('hair.tousled', false, frame)!]) sound(inkGeometry(g), 'ink');
  });
});

describe('anime hair', () => {
  it('has a style for every hairstyle, with and without a hat', () => {
    for (const { id } of registry.partsFor('hair').filter((p) => p.standIn === undefined)) {
      expect(ANIME_HAIR, id).toContain(id);
      for (const hat of [false, true]) sound(hairGeometry(id, hat, frame)!, `${id} ${hat}`);
    }
    expect(hairGeometry('', false, frame)).toBeNull();
  });

  it('stays off the eyes and under 40,000 triangles', () => {
    for (const id of ANIME_HAIR) {
      const g = hairGeometry(id, false, frame)!;
      expect(g.getIndex()!.count / 3, id).toBeLessThan(40000);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [Math.abs(p.getX(i)), p.getY(i) - frame.chin, p.getZ(i) - frame.z].map((v) => (v * 100) / frame.size!) as [number, number, number];
        // Nothing across the middle of the face below the eyes.
        if (z > 7) expect(x < EYE_X && y < EYE_Y - 3, `${id} vertex ${i}`).toBe(false);
      }
    }
  });

  it('lies flat on the skull under a hat', () => {
    const p = hairGeometry('hair.crop', true, frame)!.getAttribute('position');
    const top = onSkull(0, 0, 1.2, 0).p.y;
    for (let i = 0; i < p.count; i++) expect(((p.getY(i) - frame.chin) * 100) / frame.size!).toBeLessThan(top);
  });
});

describe('face atlas', () => {
  it('fits its sheet and names every cell once', () => {
    expect(FACE_ATLAS.names.length).toBeLessThanOrEqual(FACE_ATLAS.columns * FACE_ATLAS.rows);
    expect(new Set(FACE_ATLAS.names).size).toBe(FACE_ATLAS.names.length);
  });

  const character = createCharacter(registry);
  const names = (state: Partial<LiveState>) =>
    faceCells(character, { ...rest, ...state }).map(([, , cell]) => FACE_ATLAS.names[cell]);

  it('picks existing cells for every expression, and a different face for each', () => {
    const faces = PLACEHOLDER_EXPRESSIONS.map(({ id }) => {
      const cells = names({ expression: id });
      expect(cells, id).not.toContain(undefined);
      expect(cells[3], id).toBe(`brow.${id}`);
      return cells.join();
    });
    expect(new Set(faces).size).toBe(faces.length);
  });

  it('blinks and talks by changing cells only', () => {
    expect(names({ blink: 1 }).slice(0, 2)).toEqual(['eye.right.shut', 'eye.left.shut']);
    expect(names({ blink: 0.6 })[0]).toBe('eye.right.low');
    expect(new Set(['a', 'e', 'o', 'closed'].map((mouth) => names({ mouth })[2])).size).toBe(4);
    expect(atlasKey({ ...character, face: { expression: 'angry' } })).toBe(atlasKey(character));
  });

  it('winks with one eye', () => {
    const [right, left] = names({ expression: 'wink' });
    expect(right).toBe('eye.right.open');
    expect(left).toBe('eye.left.happy');
  });
});

describe('the side view', () => {
  /** How far forward the face comes at a height, cm. */
  const profile = (soft: boolean) => {
    const p = headGeometry({ chin: 0, z: 0, neck: { z: 0, r: 4 }, soft }, {}, null).getAttribute('position');
    return (y: number) => {
      let z = -Infinity;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) * 100 - y) < 0.25) z = Math.max(z, p.getZ(i) * 100);
      return z;
    };
  };
  it('has a nose that stands out, over lips and a chin behind it', () => {
    for (const soft of [false, true]) {
      const at = profile(soft);
      const tip = Math.max(...[7, 7.25, 7.5, 7.75, 8].map(at));
      expect(tip - at(10.6), 'bridge').toBeGreaterThan(1.2);
      expect(tip - at(5.1), 'lips').toBeGreaterThan(0.9);
      expect(at(5.1), 'lips over chin').toBeGreaterThan(at(0.8));
    }
  });
});

describe('anime ears', () => {
  const frame = { chin: 1.5, z: 0, neck: { z: 0, r: 4.4 } };
  const width = (tip?: readonly [number, number, number] | null) => {
    const g = headGeometry(frame, {}, tip);
    g.computeBoundingBox();
    return g.boundingBox!.max.x;
  };
  it('show their outside, not their back', () => {
    const [all, none] = [headGeometry(frame, {}), headGeometry(frame, {}, null)];
    const p = all.getAttribute('position');
    const index = Array.from(all.getIndex()!.array).slice(none.getIndex()!.count);
    const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    let out = 0;
    for (let i = 0; i < index.length; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, index[i + k]!));
      out += Math.sign(a.x) * b.sub(a).cross(c.sub(a)).x;
    }
    expect(out).toBeGreaterThan(0);
  });
  it('are round, pointed or left out, depending on the race', () => {
    expect(width([3.4, 5.2, -4.2])).toBeGreaterThan(width() + 0.02);
    expect(width(null)).toBeLessThan(width());
  });
});
