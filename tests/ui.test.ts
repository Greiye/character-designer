// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  PartRegistry,
  importCharacter,
  serializeCharacter,
  type CharacterData,
  type CharacterRenderer,
  type ViewOptionGroupId,
  type ViewOptionsPatch,
} from '../src/core';
import {
  PLACEHOLDER_EXPRESSIONS,
  drawFace,
  placeholderPersonality,
  placeholderRegistry,
  placeholderStats,
} from '../src/content/placeholder';
import { Designer } from '../src/ui';

class FakeRenderer implements CharacterRenderer {
  readonly kind = 'fake';
  rendered: CharacterData[] = [];
  mounted = false;
  disposed = false;
  mount(container: HTMLElement) {
    this.mounted = true;
    container.appendChild(document.createElement('div'));
  }
  async render(character: CharacterData) {
    this.rendered.push(character);
  }
  dispose() {
    this.disposed = true;
  }
}

beforeAll(() => {
  globalThis.requestAnimationFrame ??= (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number;
  globalThis.cancelAnimationFrame ??= (id: number) => clearTimeout(id);
});

function setup() {
  document.body.innerHTML = '<div id="app"></div>';
  const registry = new PartRegistry(placeholderRegistry);
  const views: FakeRenderer[] = [];
  const designer = new Designer(document.getElementById('app')!, {
    registry,
    storageKey: null,
    renderers: [
      { id: 'a', label: 'A', create: () => { const r = new FakeRenderer(); views.push(r); return r; } },
      { id: 'b', label: 'B', create: () => { const r = new FakeRenderer(); views.push(r); return r; } },
    ],
  });
  return { designer, registry, views };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('Designer', () => {
  it('shows a tab per category and the first tab’s options', () => {
    setup();
    const tabs = [...document.querySelectorAll('.cd-tab')].map((t) => t.textContent);
    expect(tabs).toEqual(['Hair', 'Face', 'Outfit', 'Body Type', 'Accessories']);
    const tiles = [...document.querySelectorAll<HTMLElement>('.cd-tile')].map((t) => t.dataset.part);
    expect(tiles).toEqual(['hair.crop', 'hair.spiky', 'hair.bob', 'hair.long', 'hair.twintails', '', 'beard.stubble', 'beard.short', 'beard.full']);
    expect(document.querySelector('.cd-tile.is-selected')?.getAttribute('data-part')).toBe('hair.crop');
  });

  it('equips a part when its tile is clicked and re-renders', async () => {
    const { designer, views } = setup();
    await tick();
    document.querySelector<HTMLElement>('[data-part="hair.long"]')!.click();
    expect(designer.store.get().parts.hair).toBe('hair.long');
    expect(document.querySelector('.cd-tile.is-selected')?.getAttribute('data-part')).toBe('hair.long');
    await tick();
    expect(views[0]!.rendered.at(-1)?.parts.hair).toBe('hair.long');
  });

  it('offers None for optional slots', () => {
    const { designer } = setup();
    document.querySelector<HTMLElement>('[data-category="extras"]')!.click();
    document.querySelector<HTMLElement>('[data-part="acc.scarf"]')!.click();
    expect(designer.store.get().parts.neck).toBe('acc.scarf');
    document.querySelector<HTMLElement>('.cd-tile[data-slot="neck"][data-part=""]')!.click();
    expect(designer.store.get().parts.neck).toBeNull();
  });

  it('sets tints from swatches', () => {
    const { designer } = setup();
    document.querySelector<HTMLElement>('.cd-swatch[data-channel="hair"][data-color="#c0392b"]')!.click();
    expect(designer.store.get().tints.hair).toBe('#c0392b');
    expect(document.querySelector('.cd-swatch.is-selected')?.getAttribute('data-color')).toBe('#c0392b');
  });

  it('switches renderers and disposes the old one', async () => {
    const { designer, views } = setup();
    await tick();
    await designer.useRenderer('b');
    expect(views[0]!.disposed).toBe(true);
    expect(views[1]!.mounted).toBe(true);
    expect(views[1]!.rendered.length).toBe(1);
  });

  it('randomize and reset go through the store', () => {
    const { designer, registry } = setup();
    const before = JSON.stringify(designer.store.get().parts);
    const randomize = vi.spyOn(designer.store, 'randomize');
    [...document.querySelectorAll<HTMLElement>('.cd-btn')].find((b) => b.textContent === 'Randomize')!.click();
    expect(randomize).toHaveBeenCalled();
    [...document.querySelectorAll<HTMLElement>('.cd-btn')].find((b) => b.textContent === 'Reset')!.click();
    expect(JSON.stringify(designer.store.get().parts)).toBe(before);
    expect(importCharacter(designer.store.get(), registry).warnings).toEqual([]);
  });

  it('autosaves and restores from localStorage', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    localStorage.clear();
    const registry = new PartRegistry(placeholderRegistry);
    const renderers = [{ id: 'a', label: 'A', create: () => new FakeRenderer() }];
    const first = new Designer(document.getElementById('app')!, { registry, renderers, storageKey: 'test-key' });
    first.store.setPart('hair', 'hair.bob');
    await new Promise((resolve) => setTimeout(resolve, 350));
    first.destroy();
    const second = new Designer(document.getElementById('app')!, { registry, renderers, storageKey: 'test-key' });
    expect(second.store.get().parts.hair).toBe('hair.bob');
    second.destroy();
  });
  describe('without downloads (sandboxed frame)', () => {
    function setupFramed() {
      document.body.innerHTML = '<div id="app"></div>';
      const registry = new PartRegistry(placeholderRegistry);
      class ImageRenderer extends FakeRenderer {
        async exportImage() {
          return new Blob(['png'], { type: 'image/png' });
        }
      }
      const designer = new Designer(document.getElementById('app')!, {
        registry,
        storageKey: null,
        download: false,
        renderers: [{ id: 'a', label: 'A', create: () => new ImageRenderer() }],
      });
      return { designer, registry };
    }
    const btn = (label: string) =>
      [...document.querySelectorAll<HTMLElement>('.cd-btn')].find((b) => b.textContent === label);

    it('offers copy and view instead of downloads', () => {
      setupFramed();
      expect(btn('Copy JSON')).toBeTruthy();
      expect(btn('View PNG')).toBeTruthy();
      expect(btn('Export JSON')).toBeUndefined();
      expect(btn('Save PNG')).toBeUndefined();
    });

    it('copies JSON, or shows it in a dialog when the clipboard is blocked', async () => {
      const { designer } = setupFramed();
      const writeText = vi.fn().mockRejectedValue(new Error('blocked'));
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      btn('Copy JSON')!.click();
      await tick();
      expect(writeText).toHaveBeenCalled();
      const area = document.querySelector<HTMLTextAreaElement>('.cd-dialog textarea')!;
      expect(JSON.parse(area.value).parts).toEqual(designer.store.get().parts);
      btn('Close')!.click();
      expect(document.querySelector('.cd-overlay')).toBeNull();

      writeText.mockResolvedValue(undefined);
      btn('Copy JSON')!.click();
      await tick();
      expect(document.querySelector('.cd-overlay')).toBeNull();
      expect(document.querySelector('.cd-status')!.textContent).toMatch(/Copied/);
    });

    it('shows the PNG in a dialog', async () => {
      URL.createObjectURL ??= () => 'blob:test';
      URL.revokeObjectURL ??= () => {};
      setupFramed();
      await tick();
      btn('View PNG')!.click();
      await tick();
      expect(document.querySelector('.cd-dialog img')).toBeTruthy();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(document.querySelector('.cd-overlay')).toBeNull();
    });

    it('imports pasted JSON', () => {
      const { designer, registry } = setupFramed();
      const other = new Designer(document.createElement('div'), {
        registry,
        storageKey: null,
        renderers: [{ id: 'x', label: 'X', create: () => new FakeRenderer() }],
      });
      other.store.setPart('hair', 'hair.twintails');
      const json = JSON.stringify(other.store.get());
      other.destroy();
      btn('Import JSON')!.click();
      const area = document.querySelector<HTMLTextAreaElement>('.cd-dialog textarea')!;
      area.value = 'not json';
      btn('Load')!.click();
      expect(document.querySelector('.cd-status')!.classList.contains('is-error')).toBe(true);
      expect(document.querySelector('.cd-overlay')).toBeTruthy();
      area.value = json;
      btn('Load')!.click();
      expect(designer.store.get().parts.hair).toBe('hair.twintails');
      expect(document.querySelector('.cd-overlay')).toBeNull();
    });
  });
  describe('personality tab', () => {
    function setupWithTables() {
      document.body.innerHTML = '<div id="app"></div>';
      const registry = new PartRegistry(placeholderRegistry);
      const designer = new Designer(document.getElementById('app')!, {
        registry,
        storageKey: null,
        personality: placeholderPersonality,
        renderers: [{ id: 'a', label: 'A', create: () => new FakeRenderer() }],
      });
      document.querySelector<HTMLElement>('[data-category="__personality"]')!.click();
      return designer;
    }

    it('starts with a rolled personality and shows a row per table', () => {
      const designer = setupWithTables();
      expect(Object.keys(designer.store.get().personality!.traits)).toHaveLength(7);
      const rows = [...document.querySelectorAll('.cd-roll-row strong')].map((n) => n.textContent);
      expect(rows).toEqual(['Demeanor', 'Drive', 'Quirk', 'Flaw', 'Bond', 'Accent', 'Under pressure']);
      const select = document.querySelector<HTMLSelectElement>('.cd-roll-select[data-table="demeanor"]')!;
      expect(select.value).toBe(designer.store.get().personality!.traits.demeanor!.entry);
      expect(document.querySelector('.cd-summary')!.textContent).toContain(designer.store.get().personality!.traits.demeanor!.text);
    });

    it('picks by hand, rerolls one table, and rolls all', () => {
      const designer = setupWithTables();
      const select = document.querySelector<HTMLSelectElement>('.cd-roll-select[data-table="flaw"]')!;
      select.value = 'grudges';
      select.dispatchEvent(new Event('change'));
      expect(designer.store.get().personality!.traits.flaw).toEqual({ roll: 3, entry: 'grudges', text: 'Holds grudges for years' });
      const roll = vi.spyOn(designer.store, 'rollPersonality');
      document.querySelector<HTMLElement>('.cd-btn[data-table="quirk"]')!.click();
      expect(roll).toHaveBeenLastCalledWith(['quirk']);
      [...document.querySelectorAll<HTMLElement>('.cd-btn')].find((b) => b.textContent === 'Roll all')!.click();
      expect(roll).toHaveBeenLastCalledWith();
      expect(document.querySelector('.cd-roll-die[data-table="drive"]')!.textContent).toMatch(/^rolled \d+$/);
    });
  });

  it('lets the player spend stat points within the pool', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const registry = new PartRegistry(placeholderRegistry);
    const designer = new Designer(document.getElementById('app')!, {
      registry,
      storageKey: null,
      stats: { ...placeholderStats, pool: 2 },
      renderers: [{ id: 'a', label: 'A', create: () => new FakeRenderer() }],
    });
    document.querySelector<HTMLElement>('[data-category="__stats"]')!.click();
    const raise = (stat: string) => document.querySelector<HTMLButtonElement>(`.cd-stat-btn[data-stat="${stat}"][data-step="1"]`)!;
    expect(document.querySelector('.cd-stat-left')?.textContent).toBe('2 points left');
    raise('str').click();
    raise('luck').click();
    expect(designer.store.get().stats).toMatchObject({ str: 6, luck: 6 });
    expect(document.querySelector('.cd-stat-left')?.textContent).toBe('0 points left');
    expect(raise('int').disabled).toBe(true);
    document.querySelector<HTMLElement>('.cd-stat-btn[data-stat="dex"][data-step="-1"]')!.click();
    expect(raise('int').disabled).toBe(false);
  });

  it('picks the default expression and offers face paint on the Face tab', () => {
    document.body.innerHTML = '<div id="app"></div>';
    const registry = new PartRegistry(placeholderRegistry);
    const designer = new Designer(document.getElementById('app')!, {
      registry,
      storageKey: null,
      face: { expressions: PLACEHOLDER_EXPRESSIONS, draw: drawFace },
      renderers: [{ id: 'a', label: 'A', create: () => new FakeRenderer() }],
    });
    document.querySelector<HTMLElement>('[data-category="face"]')!.click();
    const chips = [...document.querySelectorAll<HTMLElement>('.cd-chip')].map((c) => c.dataset.expression);
    expect(chips).toEqual(PLACEHOLDER_EXPRESSIONS.map((e) => e.id));
    document.querySelector<HTMLElement>('.cd-chip[data-expression="wink"]')!.click();
    expect(designer.store.get().face?.expression).toBe('wink');
    expect(document.querySelector('.cd-chip.is-selected')?.getAttribute('data-expression')).toBe('wink');
    expect(document.querySelector('.cd-paint-layer')).not.toBeNull();
  });

  it('tags imported files that were edited by hand', () => {
    const { designer } = setup();
    const badge = document.querySelector<HTMLElement>('.cd-badge')!;
    expect(badge.hidden).toBe(true);
    const file = JSON.parse(serializeCharacter(designer.store.get()));
    file.name = 'Hacked';
    (designer as unknown as { importText(t: string): boolean }).importText(JSON.stringify(file));
    expect(designer.store.get().name).toBe('Hacked');
    expect(badge.hidden).toBe(false);
  });

  it('edits face sliders and wears a face scan', async () => {
    document.body.innerHTML = '';
    const registry = new PartRegistry(placeholderRegistry);
    const host = document.body.appendChild(document.createElement('div'));
    const stub = (id: string) => ({ id, label: id, create: () => ({ kind: id, mount() {}, render: async () => {}, dispose() {} }) });
    const designer = new Designer(host, {
      registry,
      storageKey: null,
      renderers: [stub('2d'), stub('realistic')],
      shape: [{ id: 'jaw', label: 'Jaw', group: 'Jaw', looks: ['realistic'] }],
      scans: {
        view: 'realistic',
        list: async () => [{ id: 'me', name: 'Me', defaults: { parts: { hair: 'hair.spiky', beard: 'nope' }, tints: { skin: '#906d52' } } }],
        add: async () => ({ id: 'me', name: 'Me' }),
        remove: async () => {},
      },
    });
    await tick();
    [...document.querySelectorAll<HTMLElement>('.cd-tab')].find((t) => t.textContent === 'Face shape')!.click();
    await tick();
    expect(document.querySelector('.cd-shape-row')!.classList.contains('is-off')).toBe(true);
    const slider = document.querySelector<HTMLInputElement>('.cd-shape-slider')!;
    slider.value = '0.5';
    slider.dispatchEvent(new Event('input'));
    expect(designer.store.get().shape).toEqual({ jaw: 0.5 });
    document.querySelector<HTMLElement>('[data-scan="me"]')!.click();
    await tick();
    const c = designer.store.get();
    expect(c.likeness).toEqual({ id: 'me', name: 'Me' });
    expect([c.parts.hair, c.parts.beard, c.tints.skin]).toEqual(['hair.spiky', null, '#906d52']);
    expect(document.querySelector('.cd-shape-row')!.classList.contains('is-off')).toBe(false);
    const hair = document.querySelector<HTMLInputElement>('.cd-scan-hair')!;
    hair.checked = false;
    hair.dispatchEvent(new Event('change'));
    expect(designer.store.get().likeness?.hair).toBe(false);
    designer.destroy();
  });
});

describe('Options panel', () => {
  class OptionsRenderer extends FakeRenderer {
    options: ViewOptionsPatch[] = [];
    constructor(readonly optionGroups: ViewOptionGroupId[]) {
      super();
    }
    setOptions(options: ViewOptionsPatch) {
      this.options.push(options);
    }
  }

  const open = async (extra: { storageKey?: string | null; viewOptionsKey?: string | null } = { storageKey: null }) => {
    document.body.innerHTML = '<div id="app"></div>';
    const full = new OptionsRenderer(['hair', 'cloth', 'wind', 'show', 'background']);
    const flat = new OptionsRenderer(['show', 'background']);
    const designer = new Designer(document.getElementById('app')!, {
      registry: new PartRegistry(placeholderRegistry),
      renderers: [
        { id: 'full', label: 'Full', create: () => full },
        { id: 'flat', label: 'Flat', create: () => flat },
        { id: 'plain', label: 'Plain', create: () => new FakeRenderer() },
      ],
      ...extra,
    });
    await tick();
    return { designer, full, flat };
  };
  const panel = () => document.querySelector<HTMLElement>('.cd-options')!;
  const optionsButton = () => [...document.querySelectorAll<HTMLButtonElement>('.cd-close-up')].find((b) => b.textContent === 'Options')!;
  const input = (option: string) => document.querySelector<HTMLInputElement>(`[data-option="${option}"]`)!;
  const change = (option: string, value: boolean | string) => {
    const node = input(option);
    if (typeof value === 'boolean') node.checked = value;
    else node.value = value;
    node.dispatchEvent(new Event(node.type === 'checkbox' ? 'change' : 'input'));
  };
  const groups = () => [...document.querySelectorAll<HTMLElement>('.cd-options-group')].filter((g) => !g.hidden).map((g) => g.dataset.group);

  it('opens from its button, closes with Escape, and shows what each look can use', async () => {
    const { designer } = await open();
    expect(panel().hidden).toBe(true);
    optionsButton().click();
    expect(panel().hidden).toBe(false);
    expect(groups()).toEqual(['hair', 'cloth', 'wind', 'show', 'background']);
    await designer.useRenderer('flat');
    expect(groups()).toEqual(['show', 'background']);
    panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel().hidden).toBe(true);
    await designer.useRenderer('plain');
    expect(optionsButton().hidden).toBe(true);
    designer.destroy();
  });

  it('applies changes at once, carries them to the next look and never edits the character', async () => {
    const { designer, full, flat } = await open();
    const before = serializeCharacter(designer.store.get());
    expect(input('wind.strength').disabled).toBe(true);
    change('wind.on', true);
    change('wind.strength', '1.5');
    change('show.hair', false);
    expect(input('wind.strength').disabled).toBe(false);
    expect(full.options.at(-1)).toMatchObject({ wind: { on: true, strength: 1.5 }, show: { hair: false } });
    await designer.useRenderer('flat');
    expect(flat.options.at(-1)).toMatchObject({ show: { hair: false } });
    change('show.hair', true); // named again, or the renderer would keep it hidden
    expect(flat.options.at(-1)!.show).toEqual({ hair: true });
    expect(serializeCharacter(designer.store.get())).toBe(before);
    designer.destroy();
  });

  it('says why wind does nothing when all physics is off', async () => {
    const { designer } = await open();
    const note = document.querySelector<HTMLElement>('.cd-options-note')!;
    designer.setViewOptions({ wind: { on: true } });
    expect(note.hidden).toBe(true);
    designer.setViewOptions({ hair: { physics: false }, cloth: { physics: false } });
    expect(note.hidden).toBe(false);
    designer.destroy();
  });

  it('resets one group or everything', async () => {
    const { designer, full } = await open();
    const reset = (group: string) => document.querySelector<HTMLButtonElement>(`[data-group="${group}"] .cd-options-reset`)!;
    expect(reset('wind').disabled).toBe(true);
    designer.setViewOptions({ wind: { on: true }, background: { custom: true, color: '#112233' }, show: { hat: false } });
    reset('wind').click();
    expect(designer.viewOptions.wind.on).toBe(false);
    expect(designer.viewOptions.background.color).toBe('#112233');
    [...panel().querySelectorAll('button')].find((b) => b.textContent === 'Reset all')!.click();
    expect(designer.viewOptions.background.custom).toBe(false);
    expect(full.options.at(-1)!.show).toEqual({ hat: true });
    expect(input('show.hat').checked).toBe(true);
    designer.destroy();
  });

  it('remembers settings between visits, and survives a broken save', async () => {
    const keys = { storageKey: null, viewOptionsKey: 'test:view' };
    const first = await open(keys);
    first.designer.setViewOptions({ cloth: { looseness: 1.6 } });
    first.designer.destroy();
    const second = await open(keys);
    expect(second.full.options[0]).toMatchObject({ cloth: { looseness: 1.6 } });
    second.designer.destroy();
    localStorage.setItem('test:view', '{oops');
    const third = await open(keys);
    expect(third.designer.viewOptions.cloth.looseness).toBe(1);
    third.designer.destroy();
    localStorage.removeItem('test:view');
  });
});
