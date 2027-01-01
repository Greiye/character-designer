// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter, type GameExport, type GameExportChoice } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import { garmentSlot } from '../src/content/stylized/wear';
import { vectorFiles } from '../src/export/svg';
import { VECTOR_DIRECTIONS, type Cut, type VectorSet } from '../src/export/vector';
import { GameExportPanel } from '../src/ui/GameExportPanel';

const registry = new PartRegistry(placeholderRegistry);
const cut = (x: number, y: number): Cut => ({ x, y, width: 2, height: 3, pixels: new Uint8ClampedArray(24) });
/** Stands in for the tracer: says what it was given. */
const trace = (_: unknown, width: number, height: number) => `<path d="M0,0h${width}v${height}z" fill="#123456"/>`;

function set(directions: 8 | 16): VectorSet {
  return {
    width: 40, height: 90, origin: { x: 20, y: 85 }, scale: 50,
    shots: VECTOR_DIRECTIONS[directions].map((direction, i) => ({
      direction, turn: (360 * i) / directions, joints: { hips: [20, 40], head: [20, 8] },
      layers: [{ id: 'body', shown: cut(4, 5), whole: cut(3, 4) }, { id: 'hat', shown: cut(10, 0), whole: cut(10, 0) }, { id: 'back', shown: null, whole: cut(8, 20) }],
    })),
  };
}

describe('SVG export', () => {
  const character = { ...createCharacter(registry), name: 'Test Hero' };
  character.parts.hat = 'acc.headband';

  it('writes a figure per direction with each part in a group of its own', async () => {
    const { files, data } = await vectorFiles(set(16), character, trace);
    expect(data.directions.map((d) => d.direction)).toEqual(VECTOR_DIRECTIONS[16]);
    expect(data.directions[4]).toMatchObject({ direction: 'W', turn: 90, file: 'test-hero-W.svg' });
    const figure = files['test-hero-S.svg']!;
    const doc = new DOMParser().parseFromString(figure, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 40 90');
    expect([...doc.documentElement.children].filter((c) => c.tagName === 'g').map((g) => g.id)).toEqual(['body', 'hat', 'back', 'joints']);
    expect(doc.querySelector('#hat')!.getAttribute('data-part')).toBe('acc.headband');
    expect(doc.querySelector('#body > g')!.getAttribute('transform')).toBe('translate(4 5)');
    // Hidden behind the rest from here: an empty group, so every direction has the same ones.
    expect(doc.querySelector('#back')!.children).toHaveLength(0);
    expect(doc.querySelector('#joint-hips')!.getAttribute('cy')).toBe('40');
  });

  it('writes every part whole as a file that lines up with the figure', async () => {
    const { files, data } = await vectorFiles(set(8), character, trace);
    expect(data.directions).toHaveLength(8);
    expect(data.directions[0]!.layers).toEqual([
      { id: 'body', part: character.parts.body, file: 'parts/S/body.svg' },
      { id: 'hat', part: 'acc.headband', file: 'parts/S/hat.svg' },
      { id: 'back', part: null, file: 'parts/S/back.svg' },
    ]);
    const part = files['parts/NE/back.svg']!;
    expect(part).toContain('viewBox="0 0 40 90"');
    expect(part).toContain('<g id="back"><g transform="translate(8 20)">');
    expect(Object.keys(files).filter((f) => f.startsWith('parts/'))).toHaveLength(24);
    expect(JSON.parse(files['test-hero.json']!)).toEqual(data);
  });

  it('puts all directions on a sheet and in a turning figure, with ids that stay apart', async () => {
    const { files, data } = await vectorFiles(set(16), character, trace);
    const sheet = new DOMParser().parseFromString(files[data.sheet]!, 'image/svg+xml');
    expect(sheet.querySelector('parsererror')).toBeNull();
    expect(sheet.documentElement.getAttribute('viewBox')).toBe('0 0 320 180');
    expect(sheet.querySelector('#N')!.getAttribute('transform')).toBe('translate(0 90)');
    const ids = [...sheet.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('SSW-hat');
    const turning = new DOMParser().parseFromString(files[data.turnaround]!, 'image/svg+xml');
    const shows = [...turning.querySelectorAll('animate')].map((a) => a.getAttribute('values')!.split(';'));
    expect(shows).toHaveLength(16);
    // One direction shows at a time.
    for (let step = 0; step < 16; step++) expect(shows.filter((v) => v[step] === 'inline')).toHaveLength(1);
  });

  it('knows which slot a garment of the stylized body belongs to', () => {
    expect(garmentSlot('coatLapel', { top: 'top.coat' })).toBe('top');
    expect(garmentSlot('belt', { top: 'top.robe', belt: null })).toBe('top');
    expect(garmentSlot('bootSole', { shoes: 'shoes.boots' })).toBe('shoes');
    expect(garmentSlot('nothing', {})).toBeUndefined();
  });

  it('offers the drawings in the export window without the settings of 3D files', () => {
    let choice: Omit<GameExportChoice, 'view'> | undefined;
    const source: GameExport = { about: 'A GLB.', formats: ['glb', 'svg8', 'svg16'], clips: { idle: { label: 'Idle', group: 'Basics' } }, textureSizes: [2048, 1024], run: async () => ({ name: 'x', data: new Uint8Array(), summary: '' }) };
    const panel = new GameExportPanel(source, { onChoose: (c) => (choice = c), run: async () => ({ name: 'x', data: new Uint8Array(), summary: '' }), save: () => {} });
    const root = document.createElement('div');
    root.append(...panel.elements);
    const select = root.querySelector('select')!;
    expect([...select.options].map((o) => o.text)).toEqual(['GLB, for games', 'SVG drawings, 8 directions', 'SVG drawings, 16 directions']);
    select.value = 'svg16';
    select.dispatchEvent(new Event('change'));
    expect(choice?.format).toBe('svg16');
    expect(root.querySelector('p')!.textContent).toContain('16 sides');
    expect(root.querySelector<HTMLElement>('.cd-export-animations')!.hidden).toBe(true);
  });
});
