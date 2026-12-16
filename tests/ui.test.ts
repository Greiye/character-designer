// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PartRegistry, importCharacter, type CharacterData, type CharacterRenderer } from '../src/core';
import { placeholderPersonality, placeholderRegistry } from '../src/content/placeholder';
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
    expect(tabs).toEqual(['Hair', 'Face', 'Outfit', 'Body Type', 'Extras']);
    const tiles = [...document.querySelectorAll<HTMLElement>('.cd-tile')].map((t) => t.dataset.part);
    expect(tiles).toEqual(['hair.crop', 'hair.spiky', 'hair.bob', 'hair.long', 'hair.twintails']);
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
    expect(designer.store.get().parts.accessory).toBe('acc.scarf');
    document.querySelector<HTMLElement>('.cd-tile[data-part=""]')!.click();
    expect(designer.store.get().parts.accessory).toBeNull();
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
});
