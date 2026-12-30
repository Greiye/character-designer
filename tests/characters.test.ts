// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { CharacterStore, PartRegistry, createFromPreset, type CharacterRenderer } from '../src/core';
import { PLACEHOLDER_CHARACTERS, PLACEHOLDER_EXPRESSIONS, PLACEHOLDER_POSES, PLACEHOLDER_SHAPE, PLACEHOLDER_SKIN, placeholderPersonality, placeholderRegistry, placeholderStats } from '../src/content/placeholder';
import { Designer } from '../src/ui';

const registry = new PartRegistry(placeholderRegistry);

describe('built-in characters', () => {
  const rules = { personality: placeholderPersonality, stats: placeholderStats, expressions: PLACEHOLDER_EXPRESSIONS, shape: PLACEHOLDER_SHAPE, poses: PLACEHOLDER_POSES, skin: PLACEHOLDER_SKIN };

  it.each(PLACEHOLDER_CHARACTERS.map((c) => [c.id, c] as const))('%s uses only known parts and colors', (_id, preset) => {
    const { character, warnings } = createFromPreset(registry, preset, rules);
    expect(warnings).toEqual([]);
    expect(character.name).toBe(preset.name);
    expect(Object.keys(preset.character.parts!).sort()).toEqual(registry.slots.map((s) => s.id).sort()); // nothing left to the defaults
    expect(new CharacterStore(registry, character, rules).get().parts).toEqual(character.parts);
  });

  it('makes a new copy each time', () => {
    const [a, b] = [0, 0].map(() => createFromPreset(registry, PLACEHOLDER_CHARACTERS[0]!).character);
    expect(a!.id).not.toBe(b!.id);
  });
});

describe('Characters window', () => {
  const KEY = 'characters-test';
  let opened: string[] = [];
  const renderer = (id: string) => ({
    id, label: id, create: () => (opened.push(id), { kind: id, mount() {}, async render() {}, dispose() {} } as unknown as CharacterRenderer),
  });
  const open = (storageKey: string | null = KEY) => {
    document.body.innerHTML = '<div id="app"></div>';
    return new Designer(document.getElementById('app')!, {
      registry, storageKey, personality: placeholderPersonality, characters: PLACEHOLDER_CHARACTERS, renderers: [renderer('stylized'), renderer('psx')],
    });
  };
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
  const press = (label: string, within = document.body) => [...within.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === label)!.click();
  const saved = () => [...document.querySelectorAll<HTMLElement>('[data-character]')];
  const names = () => saved().map((c) => c.querySelector('input')!.value);
  const now = () => $('.cd-character-now').textContent;

  beforeEach(() => {
    localStorage.clear();
    opened = [];
  });

  it('loads a built-in character in its look, and Undo goes back', async () => {
    const { store } = open();
    store.rename('Mine');
    press('Characters');
    press('Load', $('[data-preset="kazka"]'));
    expect($('.cd-dialog')).toBeNull();
    expect(store.get()).toMatchObject({ name: 'Kazka', parts: { race: 'race.fiendkin', chest: 'chest.apron' } });
    expect(store.get().personality).toBeDefined();
    await Promise.resolve();
    expect(opened).toEqual(['stylized', 'psx']);
    press('Undo');
    expect(store.get().name).toBe('Mine');
  });

  it('saves, changes, copies and loads characters, also after a reload', () => {
    let { store } = open();
    press('Characters');
    press('Load', $('[data-preset="kori"]'));
    press('Characters');
    expect(now()).toBe('Kori is not saved yet.');
    press('Save this character');
    expect(now()).toBe('Kori is saved.');
    store.setPart('hair', 'hair.bob');
    press('Close');
    press('Characters');
    expect(now()).toContain('not saved');
    press('Save as new');
    expect(names()).toEqual(['Kori 2', 'Kori']);
    expect(store.get().name).toBe('Kori 2');

    ({ store } = open());
    press('Characters');
    press('Load', saved()[1]);
    expect(store.get()).toMatchObject({ name: 'Kori', parts: { hair: 'hair.swept' } });
    store.setPart('hair', 'hair.afro');
    press('Characters');
    press('Save changes');
    expect(names()).toEqual(['Kori 2', 'Kori']);
    press('Load', saved()[0]);
    expect(store.get().parts.hair).toBe('hair.bob');
  });

  it('renames, deletes and brings back', () => {
    const { store } = open();
    press('Characters');
    press('Save this character');
    const input = saved()[0]!.querySelector('input')!;
    input.value = 'Rook';
    input.dispatchEvent(new Event('change'));
    expect(store.get().name).toBe('Rook');
    expect(now()).toBe('Rook is saved.');
    press('Delete', saved()[0]);
    expect(names()).toEqual([]);
    press('Bring back');
    expect(names()).toEqual(['Rook']);
  });

  it('keeps entries it cannot read, and never writes over a damaged list', () => {
    const future = { format: 'greiye.character', version: 99, id: 'x' };
    localStorage.setItem(`${KEY}:characters`, JSON.stringify([future]));
    open();
    press('Characters');
    press('Save this character');
    expect(names()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(`${KEY}:characters`)!)).toContainEqual(future);
    localStorage.setItem(`${KEY}:characters`, '{oops');
    open();
    press('Characters');
    press('Save this character');
    expect($('.cd-dialog .cd-status').textContent).toContain("Couldn't save");
    expect(localStorage.getItem(`${KEY}:characters`)).toBe('{oops');
  });

  it('offers only the built-in ones when nothing is stored', () => {
    open(null);
    press('Characters');
    expect(document.querySelectorAll('[data-preset]')).toHaveLength(PLACEHOLDER_CHARACTERS.length);
    expect($('.cd-character-now')).toBeNull();
  });

  it('offers the Model view only for characters with a model, and loads VRM files into it', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const add = async (data: ArrayBuffer) => {
      if (!data.byteLength) throw new Error('This is not a VRM file');
      return { id: 'file-1', name: 'Robin' };
    };
    const { store } = new Designer(document.getElementById('app')!, {
      registry, storageKey: KEY, models: { add }, characters: PLACEHOLDER_CHARACTERS,
      renderers: [renderer('stylized'), { ...renderer('model'), shows: (c) => !!c.model, note: 'Own clothes' }],
    });
    const tab = () => $('[data-renderer="model"]');
    const pick = async (name: string, text: string) => {
      const input = $<HTMLInputElement>('input[accept*=".vrm"]');
      const file = Object.assign(new File([text], name), { arrayBuffer: async () => new TextEncoder().encode(text).buffer });
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.value = '';
      input.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 20));
    };
    expect(tab().hidden).toBe(true);
    await pick('bad.vrm', '');
    expect($('.cd-panel .cd-status').textContent).toContain('not a VRM');
    await pick('robin.VRM', 'data');
    expect(store.get()).toMatchObject({ name: 'Robin', model: { id: 'file-1' } });
    expect(tab().hidden).toBe(false);
    expect(opened).toEqual(['stylized', 'model']);
    expect($('.cd-view-note').textContent).toBe('Own clothes');
    store.randomize(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(store.get().model).toBeUndefined();
    expect(tab().hidden).toBe(true);
    expect(opened).toEqual(['stylized', 'model', 'stylized']);
  });

  it('opens a view in place of another, under its button, for the characters it is for', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const opened: string[] = [];
    const renderer = (id: string) => ({ id, label: id, create: () => (opened.push(id), { kind: id, mount() {}, async render() {}, dispose() {} } as unknown as CharacterRenderer) });
    const designer = new Designer(document.getElementById('app')!, {
      registry, storageKey: null,
      renderers: [renderer('stylized'), renderer('anime'), { ...renderer('model'), shows: (c) => !!c.model, replaces: 'anime' }],
    });
    const wait = () => new Promise((r) => setTimeout(r, 20));
    const active = () => $('.cd-view-btn.is-active').dataset.renderer;
    expect([...document.querySelectorAll<HTMLElement>('.cd-view-btn')].map((b) => b.dataset.renderer)).toEqual(['stylized', 'anime']);
    await designer.useRenderer('anime');
    designer.store.set({ ...designer.store.get(), model: { id: 'file-1', name: 'Robin' } });
    await wait();
    expect(opened.at(-1)).toBe('model');
    expect(active()).toBe('anime');
    await designer.useRenderer('stylized');
    expect(active()).toBe('stylized');
    $('[data-renderer="anime"]').click();
    await wait();
    expect(opened.at(-1)).toBe('model');
    designer.store.randomize(1);
    await wait();
    expect(opened.at(-1)).toBe('anime');
    expect(active()).toBe('anime');
  });
});
