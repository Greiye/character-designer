// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VIEW_OPTIONS, PartRegistry, importCharacter, serializeCharacter, type CharacterData, type CharacterRenderer, type ViewOptions } from '../src/core';
import {
  PLACEHOLDER_EXPRESSIONS,
  PLACEHOLDER_POSES,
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

const openTab = (id: string) => document.querySelector<HTMLElement>(`.cd-tab[data-category="${id}"]`)!.click();
const tick = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('Designer', () => {
  it('shows a tab per category and the first tab’s options', () => {
    setup();
    const tabs = [...document.querySelectorAll('.cd-tab')].map((t) => t.textContent);
    expect(tabs).toEqual(['Race', 'Hair', 'Face', 'Outfits', 'Clothes', 'Armor', 'Body Type', 'Accessories']);
    expect(document.querySelector('.cd-tile.is-selected')?.getAttribute('data-part')).toBe('race.human');
    openTab('hair');
    const tiles = [...document.querySelectorAll<HTMLElement>('.cd-tile')].map((t) => t.dataset.part);
    expect(tiles).toEqual(['hair.crop', 'hair.spiky', 'hair.bob', 'hair.long', 'hair.twintails', 'hair.swept', 'hair.halfup', 'hair.updo', 'hair.tousled', 'hair.layered', 'hair.mane', 'hair.afro', 'hair.buzz', 'hair.sidetails', '', 'beard.stubble', 'beard.short', 'beard.full']);
    expect(document.querySelector('.cd-tile.is-selected')?.getAttribute('data-part')).toBe('hair.crop');
  });

  it('groups pages under tabs, with a rail that shows one part at a time', () => {
    document.body.innerHTML = '<div id="app"></div>';
    new Designer(document.getElementById('app')!, {
      registry: new PartRegistry(placeholderRegistry),
      storageKey: null,
      renderers: [{ id: 'a', label: 'A', create: () => new FakeRenderer() }],
      tabs: [
        { id: 'tab.hair', label: 'Hairstyle', pages: ['hair'] },
        { id: 'tab.body', label: 'Body', pages: ['race', 'body'] },
      ],
    });
    const tabs = [...document.querySelectorAll('.cd-tab')].map((t) => t.textContent);
    expect(tabs.slice(0, 2)).toEqual(['Hairstyle', 'Body']);
    expect(tabs).toContain('Clothes'); // a page no tab names keeps its own
    const parts = () => [...document.querySelectorAll<HTMLElement>('.cd-tile')].filter((t) => !t.closest('.is-away')).map((t) => t.dataset.part);
    const rail = () => [...document.querySelectorAll<HTMLElement>('.cd-rail-btn')];
    expect(rail().length).toBeGreaterThan(1);
    expect(parts()).toContain('hair.long');
    expect(parts()).not.toContain('beard.full');
    rail().find((b) => b.dataset.rail === 'beard')!.click();
    expect(parts()).toContain('beard.full');
    expect(parts()).not.toContain('hair.long');
  });

  it('equips a part when its tile is clicked and re-renders', async () => {
    const { designer, views } = setup();
    await tick();
    openTab('hair');
    document.querySelector<HTMLElement>('[data-part="hair.long"]')!.click();
    expect(designer.store.get().parts.hair).toBe('hair.long');
    expect(document.querySelector('.cd-tile.is-selected')?.getAttribute('data-part')).toBe('hair.long');
    await tick();
    expect(views[0]!.rendered.at(-1)?.parts.hair).toBe('hair.long');
  });

  it('offers each race its own skin tones', () => {
    const { designer, registry } = setup();
    const skins = () => [...document.querySelectorAll<HTMLElement>('.cd-section:not(.is-away) .cd-swatch[data-channel="skin"]')].map((s) => s.dataset.color);
    expect(skins()).toEqual(registry.channel('skin')!.palette);
    document.querySelector<HTMLElement>('[data-part="race.orc"]')!.click();
    const orc = registry.part('race.orc')!.palettes!.skin!;
    expect(skins()).toEqual(orc);
    expect(designer.store.get().tints.skin).toBe(orc[0]);
    expect(document.querySelector('.cd-swatch.is-selected[data-channel="skin"]')?.getAttribute('data-color')).toBe(orc[0]);
  });

  it('offers None for optional slots', () => {
    const { designer } = setup();
    document.querySelector<HTMLElement>('[data-category="extras"]')!.click();
    document.querySelector<HTMLElement>('[data-part="acc.scarf"]')!.click();
    expect(designer.store.get().parts.neck).toBe('acc.scarf');
    document.querySelector<HTMLElement>('.cd-tile[data-slot="neck"][data-part=""]')!.click();
    expect(designer.store.get().parts.neck).toBeNull();
  });

  it('puts on a whole set in one step and marks the one worn', () => {
    const { designer } = setup();
    document.querySelector<HTMLElement>('[data-category="armor"]')!.click();
    const chip = (id: string) => document.querySelector<HTMLElement>(`.cd-chip[data-set="${id}"]`)!;
    expect(chip('soldier').getAttribute('aria-pressed')).toBe('false');
    expect(chip('no-armor').getAttribute('aria-pressed')).toBe('true');
    chip('soldier').click();
    expect(designer.store.get().parts).toMatchObject({ hat: 'hat.helmet', chest: 'chest.soldier', top: 'top.field', back: 'back.pack' });
    expect(chip('soldier').getAttribute('aria-pressed')).toBe('true');
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Undo')!.click();
    expect(designer.store.get().parts).toMatchObject({ hat: null, chest: null, top: 'top.jacket' });
    chip('soldier').click();
    document.querySelector<HTMLElement>('.cd-tile[data-slot="shoulders"][data-part=""]')!.click();
    expect(chip('soldier').getAttribute('aria-pressed')).toBe('false');
    chip('no-armor').click();
    expect(designer.store.get().parts).toMatchObject({ hat: null, chest: null, top: 'top.field' });
  });

  it('toggles single armor pieces', () => {
    const { designer } = setup();
    document.querySelector<HTMLElement>('[data-category="armor"]')!.click();
    const chip = (id: string) => document.querySelector<HTMLElement>(`.cd-chip[data-piece="${id}"]`)!;
    expect(chip('shoulders.left').getAttribute('aria-label')).toBe('Shoulders: Left');
    chip('shoulders.left').click();
    expect(chip('shoulders.left').getAttribute('aria-pressed')).toBe('true');
    expect(chip('shoulders.right').getAttribute('aria-pressed')).toBe('false');
    expect(designer.store.get()).toMatchObject({ parts: { shoulders: 'shoulders.soldier' }, piecesOff: ['shoulders.right'] });
    chip('shoulders.left').click();
    expect(designer.store.get().parts.shoulders).toBeNull();
    document.querySelector<HTMLElement>('.cd-chip[data-set="soldier"]')!.click();
    chip('knees.right').click();
    expect(document.querySelector('.cd-chip[data-set="soldier"]')!.getAttribute('aria-pressed')).toBe('false');
    document.querySelector<HTMLElement>('.cd-tile[data-part="legs.soldier"]')!.click();
    expect(chip('knees.right').getAttribute('aria-pressed')).toBe('true');
  });

  it('sets tints from swatches', () => {
    const { designer } = setup();
    openTab('hair');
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

  it('draws option icons in the open view’s style, and plain ones where it has none', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const drawn: string[] = [];
    const disposed: string[] = [];
    const view = (id: string) => ({
      id,
      label: id,
      create: () =>
        Object.assign(new FakeRenderer(), {
          icons: () => ({
            draw: async (_: HTMLCanvasElement, __: CharacterData, slot: string, part: string) => {
              if (part === 'hair.bob') return false;
              drawn.push(`${id} ${part}`);
              return true;
            },
            dispose: () => disposed.push(id),
          }),
        }),
    });
    const designer = new Designer(document.getElementById('app')!, {
      registry: new PartRegistry(placeholderRegistry),
      storageKey: null,
      renderers: [view('a'), view('b')],
      thumbnails: { drawThumbnail: async (_, __, slot, part) => void drawn.push(`plain ${part}`) },
    });
    await tick();
    expect(drawn).toContain('a race.orc');
    expect(drawn.some((d) => d.startsWith('plain'))).toBe(false);
    openTab('hair');
    await tick();
    expect(drawn).toEqual(expect.arrayContaining(['a hair.long', 'plain hair.bob']));
    drawn.length = 0;
    await designer.useRenderer('b');
    await tick();
    expect(disposed).toEqual(['a']);
    expect(drawn).toEqual(expect.arrayContaining(['b hair.long', 'plain hair.bob']));
    expect(drawn.some((d) => d.startsWith('a '))).toBe(false);
    designer.destroy();
    expect(disposed).toEqual(['a', 'b']);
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

  it('undoes reset, randomize and edits, with a dragged slider as one step', () => {
    const { designer } = setup();
    const undo = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Undo')!;
    expect(undo.disabled).toBe(true);
    designer.store.setPart('top', 'top.robe');
    for (let i = 0; i < 5; i++) designer.store.setTint('hair', `#00000${i}`);
    const tinted = designer.store.get();
    designer.store.reset();
    designer.store.randomize(1);
    undo.click();
    undo.click();
    expect(designer.store.get()).toBe(tinted);
    undo.click();
    while (!undo.disabled) undo.click();
    expect(designer.store.get().parts.top).toBe('top.jacket');
  });

  it('moves between tabs with the arrow keys', () => {
    setup();
    const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    const active = () => document.querySelector('.cd-tab[aria-selected="true"]')!;
    (active() as HTMLElement).focus();
    press('ArrowRight');
    expect(active().textContent).toBe('Hair');
    expect(document.activeElement).toBe(active());
    press('End');
    expect(active().textContent).toBe('Accessories');
    press('ArrowRight');
    expect(active().textContent).toBe('Race');
    expect(document.querySelectorAll('.cd-tab[tabindex="0"]')).toHaveLength(1);
  });

  it('shows the options a view supports, applies them, and keeps them for the next visit', async () => {
    localStorage.clear();
    const seen: Partial<ViewOptions>[] = [];
    const open = async () => {
      document.body.innerHTML = '<div id="app"></div>';
      const create = (keys: (keyof ViewOptions)[]) => () =>
        Object.assign(new FakeRenderer(), { viewOptions: keys, setOptions: (o: Partial<ViewOptions>) => void seen.push(o) });
      const designer = new Designer(document.getElementById('app')!, {
        registry: new PartRegistry(placeholderRegistry),
        renderers: [
          { id: 'a', label: 'A', create: create(['wind', 'windStrength', 'hidden']) },
          { id: 'b', label: 'B', create: create(['hidden']) },
          { id: 'c', label: 'C', create: () => new FakeRenderer() },
        ],
      });
      await tick();
      return designer;
    };
    const control = (label: string) =>
      [...document.querySelectorAll<HTMLElement>('.cd-option-row')].find((r) => r.firstElementChild!.textContent === label)?.querySelector('input');
    const main = document.querySelector.bind(document);
    let designer = await open();
    expect(seen).toEqual([DEFAULT_VIEW_OPTIONS]);
    expect(main('.cd-options')!.hasAttribute('hidden')).toBe(true);
    main<HTMLElement>('.cd-options-button')!.click();
    expect(main('.cd-options')!.hasAttribute('hidden')).toBe(false);
    expect(control('Strength')!.disabled).toBe(true);
    control('Wind')!.click();
    expect(control('Strength')!.disabled).toBe(false);
    control('Hairstyle')!.click();
    expect(seen.slice(1)).toEqual([{ wind: true }, { hidden: ['hair'] }]);
    expect(designer.store.get().parts.hair).toBe('hair.crop');

    await designer.useRenderer('b');
    expect(control('Wind')).toBeUndefined();
    expect(seen.at(-1)).toMatchObject({ wind: true, hidden: ['hair'] });
    await designer.useRenderer('c');
    expect(main<HTMLElement>('.cd-options-button')!.hidden).toBe(true);
    designer.destroy();

    designer = await open();
    expect(designer.viewOptions).toMatchObject({ wind: true, hidden: ['hair'] });
    main<HTMLElement>('[aria-label="Reset Wind"]')!.click();
    expect(designer.viewOptions).toMatchObject({ wind: false, hidden: ['hair'] });
    designer.destroy();
    localStorage.clear();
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
  it('offers a game export in the views that have one, and remembers what was picked', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const run = vi.fn(async () => ({ name: 'a.zip', data: new Uint8Array(1), summary: '' }));
    const designer = new Designer(document.getElementById('app')!, {
      registry: new PartRegistry(placeholderRegistry),
      storageKey: null,
      renderers: [
        { id: 'a', label: 'A', create: () => new FakeRenderer(), gameExport: async () => ({ about: 'Files', textureSizes: [512, 256], run }) },
        { id: 'b', label: 'B', create: () => new FakeRenderer() },
      ],
    });
    await tick();
    const button = document.querySelector<HTMLButtonElement>('.cd-export-button')!;
    const select = () => document.querySelector<HTMLSelectElement>('.cd-dialog select')!;
    button.click();
    await tick();
    select().value = '256';
    select().dispatchEvent(new Event('change'));
    [...document.querySelectorAll<HTMLButtonElement>('.cd-dialog button')].find((b) => b.textContent === 'Close')!.click();
    button.click();
    await tick();
    expect(select().value).toBe('256');
    document.querySelector<HTMLButtonElement>('.cd-dialog .cd-btn-primary')!.click();
    expect(run).toHaveBeenCalledWith(designer.store.get(), expect.objectContaining({ textureSize: 256, view: designer.viewOptions }), expect.any(Function));
    await designer.useRenderer('b');
    expect(button.hidden).toBe(true);
    designer.destroy();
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
    const chips = [...document.querySelectorAll<HTMLElement>('.cd-chip[data-expression]')].map((c) => c.dataset.expression);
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
      renderers: [stub('2d'), stub('stylized')],
      shape: [{ id: 'jaw', label: 'Jaw', group: 'Jaw', looks: ['stylized'] }],
      scans: {
        view: 'stylized',
        hair: true,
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

describe('Sidebar', () => {
  const KEY = 'sidebar-test';
  const open = () => {
    document.body.innerHTML = '<div id="app"></div>';
    return new Designer(document.getElementById('app')!, {
      registry: new PartRegistry(placeholderRegistry), storageKey: KEY, poses: PLACEHOLDER_POSES,
      renderers: [{ id: 'a', label: 'A', create: () => new FakeRenderer() }],
    });
  };
  const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
  const press = (label: string) => [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === label)!.click();
  const search = (text: string) => {
    const input = $('.cd-search') as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
  };
  const found = () => [...document.querySelectorAll<HTMLElement>('.cd-tile')].map((t) => t.dataset.part ?? `pose:${t.dataset.pose}`);

  it('closes, and stays closed after a reload', () => {
    localStorage.clear();
    open();
    expect($('.cd-collapse').getAttribute('aria-expanded')).toBe('true');
    $('.cd-collapse').click();
    expect($('.cd-designer').classList.contains('is-collapsed')).toBe(true);
    open();
    expect($('.cd-designer').classList.contains('is-collapsed')).toBe(true);
    $('.cd-collapse').click();
    expect($('.cd-designer').classList.contains('is-collapsed')).toBe(false);
  });

  it('saves outfits and changes in one tap', () => {
    localStorage.clear();
    const { store } = open();
    openTab('__outfits');
    press('Everyday');
    press('Combat');
    store.applySet('soldier');
    $('.cd-outfit-row [data-outfit="everyday"]').click();
    expect(store.get()).toMatchObject({ outfit: 'everyday', parts: { chest: null } });
    expect($('.cd-outfit-row .is-selected').textContent).toBe('Everyday');
    press('Undo');
    expect(store.get()).toMatchObject({ outfit: 'combat', parts: { chest: 'chest.soldier' } });
  });

  it('keeps locked parts when randomizing, also after a reload', () => {
    localStorage.clear();
    open();
    openTab('hair');
    $('[data-locks="slot:hair"]').click();
    const { store } = open();
    store.setPart('hair', 'hair.afro');
    for (let i = 0; i < 15; i++) {
      press('Randomize');
      expect(store.get().parts.hair).toBe('hair.afro');
    }
    press('Unlock all');
    expect($('.cd-lock-line').hidden).toBe(true);
  });

  it('searches every tab at once', () => {
    localStorage.clear();
    const { store } = open();
    search('boots');
    expect(found()).toEqual(['shoes.boots', 'shoes.leather', 'shoes.laced']);
    $('.cd-tile').click();
    expect(store.get().parts.shoes).toBe('shoes.boots');
    search('horse');
    expect(found()).toEqual(['pose:ride']);
    $('.cd-tile').click();
    expect(store.get().pose).toBe('ride');
    search('zzz');
    expect($('.cd-nothing').textContent).toContain('zzz');
    openTab('hair');
    expect(($('.cd-search') as HTMLInputElement).value).toBe('');
    expect(found()).toContain('hair.bob');
  });

  it('collects favorites', () => {
    localStorage.clear();
    open();
    openTab('hair');
    $('[data-favorite="hair.bob"]').click();
    openTab('__poses');
    $('[data-favorite="pose:sit"]').click();
    open();
    $('.cd-favorites').click();
    expect(found()).toEqual(['hair.bob', 'pose:sit']);
    search('bob');
    expect(found()).toEqual(['hair.bob']);
  });
});
