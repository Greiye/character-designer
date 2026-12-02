// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PartRegistry, importCharacter, type CharacterData, type CharacterRenderer } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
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
});
