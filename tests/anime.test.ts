import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, checkCoverage, createCharacter } from '../src/core';
import { PLACEHOLDER_EXPRESSIONS, placeholderRegistry } from '../src/content/placeholder';
import { FACE_ATLAS, atlasKey, faceCells } from '../src/content/anime/face';
import { ANIME_HAIR, hairGeometry } from '../src/content/anime/hair';
import { EYE_X, EYE_Y, headGeometry, onSkull } from '../src/content/anime/head';
import { belowHead, headFrame, slimBody } from '../src/content/anime/look';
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
    const center = new THREE.Vector3(0, frame.chin + 0.13, frame.z);
    const [at, dir] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i).sub(center);
      if (at.y < -0.05 || at.length() < 0.06 || Math.abs(at.x) > 0.075) continue; // jaw, neck and ears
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
        const [x, y, z] = [Math.abs(p.getX(i)) * 100, (p.getY(i) - frame.chin) * 100, (p.getZ(i) - frame.z) * 100];
        // Nothing across the middle of the face below the eyes.
        if (z > 7) expect(x < EYE_X && y < EYE_Y - 3, `${id} vertex ${i}`).toBe(false);
      }
    }
  });

  it('lies flat on the skull under a hat', () => {
    const p = hairGeometry('hair.crop', true, frame)!.getAttribute('position');
    const top = onSkull(0, 0, 1.2, 0).p.y;
    for (let i = 0; i < p.count; i++) expect((p.getY(i) - frame.chin) * 100).toBeLessThan(top);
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

describe('anime ears', () => {
  const frame = { chin: 1.5, z: 0, neck: { z: 0, r: 4.4 } };
  const width = (tip?: readonly [number, number, number] | null) => {
    const g = headGeometry(frame, {}, tip);
    g.computeBoundingBox();
    return g.boundingBox!.max.x;
  };
  it('are round, pointed or left out, depending on the race', () => {
    expect(width([3.4, 5.2, -4.2])).toBeGreaterThan(width() + 0.02);
    expect(width(null)).toBeLessThan(width());
  });
});
