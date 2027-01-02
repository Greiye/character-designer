import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FRAME_SLOTS, bodyShown, softnessOf, underOf, wornOf, type FrameManifest } from '../src/content/frame';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { DEFAULT_VIEW_OPTIONS, mergeViewOptions } from '../src/core/options';
import { PLACEHOLDER_SHAPE } from '../src/content/placeholder/shape';
import { placeholderRegistry } from '../src/content/placeholder/registry';

const frame = JSON.parse(readFileSync('public/frame/frame.json', 'utf8')) as FrameManifest;
const glb = (name: string) => {
  const raw = readFileSync(`public/frame/${name}`);
  return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()) as { meshes: { name: string }[]; skins: { joints: number[] }[]; nodes: { name: string }[] };
};

describe('the frame', () => {
  it('has the maker\'s bones first, then one for each soft part', () => {
    expect(frame.bones.slice(0, HUMANOID_BONES.length)).toEqual([...HUMANOID_BONES]);
    expect(frame.bones.slice(HUMANOID_BONES.length)).toEqual(frame.soft.map((s) => s.name));
    for (const bone of frame.bones) expect(frame.joints[bone], bone).toHaveLength(3);
    // Left is +x, and she stands on the floor at about a person's height.
    expect(frame.joints.leftUpperArm![0]).toBeGreaterThan(0);
    expect(frame.tips.head![1]).toBeGreaterThan(1.5);
    expect(frame.tips.head![1]).toBeLessThan(1.8);
  });

  it('names pieces the registry knows, in files that hold them on the same bones', () => {
    for (const [id, part] of Object.entries(frame.parts)) {
      expect(placeholderRegistry.parts.find((p) => p.id === id)?.slot, id).toBe(part.slot);
      expect(FRAME_SLOTS as readonly string[], id).toContain(part.slot);
      const file = glb(frame.files[part.file]!.model);
      expect(file.meshes.map((m) => m.name), id).toContain(part.mesh);
      expect(file.skins[0]!.joints.map((j) => file.nodes[j]!.name)).toEqual(frame.bones);
    }
    expect(glb(frame.files[frame.body.file]!.model).meshes.map((m) => m.name)).toContain(frame.body.mesh);
  });

  it('credits every file', () => {
    for (const file of Object.values(frame.files)) {
      expect(file.credit.author).toBe('Vault Models');
      expect(file.credit.license).toBe('CC BY 4.0');
    }
  });

  it('always has a head, and dresses a slot it has no piece for in the piece it has', () => {
    expect(wornOf(frame, { parts: { body: 'body.female-swimmer' } }).map(([id]) => id)).toEqual(['hair.updo']);
    expect(wornOf(frame, { parts: { hair: 'hair.tousled', top: 'top.tshirt', shoes: 'shoes.boots' } }).map(([id]) => id)).toEqual(['hair.tousled', 'top.tank', 'shoes.boots']);
  });

  it('leaves out the body under what is worn, and nothing under a head', () => {
    const of = (...ids: string[]) => bodyShown(frame, ids.map((id) => frame.parts[id]!)).reduce((sum, v) => sum + v, 0);
    expect(of('hair.updo')).toBe(frame.body.triangles);
    const [top, both] = [of('top.tank'), of('top.tank', 'bottom.cargo')];
    expect(top).toBeLessThan(frame.body.triangles * 0.9);
    expect(both).toBeLessThan(top);
    // Arms, hands and the neck still show in a tank top.
    expect(top).toBeGreaterThan(frame.body.triangles * 0.5);
  });

  it('wears its underwear only where nothing else is worn', () => {
    const under = (...ids: string[]) => underOf(frame, ids.map((id) => frame.parts[id]!)).map((u) => u.unless);
    expect(under('hair.updo')).toEqual(['top', 'bottom']);
    expect(under('top.tank')).toEqual(['bottom']);
    expect(under('top.tank', 'bottom.cargo')).toEqual([]);
    for (const piece of frame.under!) expect(glb(frame.files[piece.file]!.model).meshes.map((m) => m.name)).toContain(piece.mesh);
  });

  it('has at least five pieces for tops and heads, so there is something to mix', () => {
    const count = (slot: string) => Object.values(frame.parts).filter((p) => p.slot === slot).length;
    expect(count('hair')).toBeGreaterThanOrEqual(7);
    expect(count('top')).toBeGreaterThanOrEqual(6);
    expect(count('bottom')).toBeGreaterThanOrEqual(5);
    expect(count('shoes')).toBeGreaterThanOrEqual(4);
  });

  it('lets the stiffest cloth over a soft part decide how it moves', () => {
    expect(softnessOf([])).toEqual({ bust: 1, glutes: 1 });
    const worn = softnessOf([frame.parts['top.tank']!, frame.parts['bottom.cargo']!]);
    expect(worn.bust).toBeLessThan(1);
    expect(worn.glutes).toBeLessThan(worn.bust);
  });

  it('has sliders for the bust, glutes and thighs in this section only', () => {
    for (const id of ['bust', 'glutes', 'thighs']) expect(PLACEHOLDER_SHAPE.find((s) => s.id === id)?.looks, id).toEqual(['low-anime']);
  });
});

describe('the rig bones view option', () => {
  it('is off until asked for', () => {
    expect(DEFAULT_VIEW_OPTIONS.bones).toBe(false);
    expect(mergeViewOptions(DEFAULT_VIEW_OPTIONS, { bones: true }).bones).toBe(true);
  });
});
