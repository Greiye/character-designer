import { rangeLabel, type PersonalityDef, type RollTable } from '../core/personality';
import type { PartRegistry } from '../core/registry';
import type { CharacterRenderer } from '../core/renderer';
import { importCharacter, serializeCharacter } from '../core/schema';
import { CharacterStore } from '../core/store';
import type { CharacterData, PartId, SlotDef, SlotId, TintChannelId } from '../core/types';
import css from './styles.css?inline';

/** Anything that can draw an option preview (the 2D renderer does). */
export interface ThumbnailSource {
  drawThumbnail(target: HTMLCanvasElement, character: CharacterData, slot: SlotId, part: PartId | null): Promise<void>;
}

export interface RendererOption {
  id: string;
  label: string;
  create(): CharacterRenderer | Promise<CharacterRenderer>;
}

export interface DesignerOptions {
  registry: PartRegistry;
  /** Views the user can switch between. The first one opens by default. */
  renderers: RendererOption[];
  /** Draws option thumbnails. Without it, options show their names only. */
  thumbnails?: ThumbnailSource | null;
  store?: CharacterStore;
  /**
   * Personality roll tables. Adds a Personality tab, and Randomize rolls a
   * personality too. Ignored when `store` is given; set them on the store.
   */
  personality?: PersonalityDef;
  /** localStorage key for autosave, or null to turn it off. */
  storageKey?: string | null;
  /** Called after every change, e.g. to sync with another tool. */
  onChange?(character: CharacterData): void;
  /**
   * Offer file downloads for export (default true). Set false where downloads
   * are blocked, e.g. a sandboxed iframe: export then copies JSON and shows
   * the PNG in an in-page dialog, and import also takes pasted JSON.
   */
  download?: boolean;
}

const DEFAULT_STORAGE_KEY = 'character-designer:current';
const PERSONALITY_TAB = '__personality';
const THUMB_SIZE = 144;

/**
 * The editor UI: category tabs, option grids, tint pickers and actions.
 * It only talks to the store and the CharacterRenderer interface, so it
 * works the same with the 2D and 3D renderers.
 */
export class Designer {
  readonly store: CharacterStore;
  private readonly registry: PartRegistry;
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly viewSwitch: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly body: HTMLElement;
  private readonly status: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly fileInput: HTMLInputElement;
  private readonly summary: HTMLElement;
  private readonly personality: PersonalityDef | undefined;
  private renderer: CharacterRenderer | null = null;
  private rendererId: string | null = null;
  private activeCategory: string;
  private unsubscribe: () => void;
  private frame = 0;
  private thumbTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  constructor(
    container: HTMLElement,
    private readonly options: DesignerOptions,
  ) {
    if (!options.renderers.length) throw new Error('Designer needs at least one renderer');
    injectStyles();
    this.registry = options.registry;
    this.store = options.store ?? new CharacterStore(options.registry, undefined, { personality: options.personality });
    this.personality = this.store.personality;
    this.restore();
    if (this.personality && !this.store.get().personality) this.store.rollPersonality();

    this.root = el('div', { class: 'cd-designer' });
    this.stage = el('div', { class: 'cd-stage' });
    this.viewSwitch = el('div', { class: 'cd-view-switch', role: 'group', 'aria-label': 'View' });
    const stageWrap = el('div', { class: 'cd-stage-wrap' }, [this.stage, this.viewSwitch]);

    this.nameInput = el('input', { class: 'cd-name', type: 'text', 'aria-label': 'Character name', maxlength: '60' });
    this.nameInput.addEventListener('change', () => this.store.rename(this.nameInput.value.trim() || 'New character'));
    this.summary = el('p', { class: 'cd-summary', 'aria-live': 'polite' });
    this.summary.hidden = !this.personality;
    this.tabs = el('div', { class: 'cd-tabs', role: 'tablist' });
    this.body = el('div', { class: 'cd-tab-body', role: 'tabpanel' });
    this.status = el('div', { class: 'cd-status', role: 'status', 'aria-live': 'polite' });
    this.fileInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: '' });
    this.fileInput.addEventListener('change', () => void this.importFile());

    const downloads = options.download !== false;
    const actions = el('div', { class: 'cd-actions' }, [
      button('Randomize', () => this.store.randomize(), 'cd-btn cd-btn-primary'),
      button('Reset', () => this.store.reset()),
      downloads
        ? button('Export JSON', () => this.exportJson())
        : button('Copy JSON', () => void this.copyJson()),
      button('Import JSON', () => (downloads ? this.fileInput.click() : this.showImportDialog())),
      downloads
        ? button('Save PNG', () => void this.exportPng())
        : button('View PNG', () => void this.viewPng()),
      this.fileInput,
    ]);
    const panel = el('div', { class: 'cd-panel' }, [this.nameInput, this.summary, this.tabs, this.body, actions, this.status]);
    this.root.append(stageWrap, panel);
    container.appendChild(this.root);

    for (const option of options.renderers) {
      const b = button(option.label, () => void this.useRenderer(option.id), 'cd-view-btn');
      b.dataset.renderer = option.id;
      this.viewSwitch.appendChild(b);
    }
    if (options.renderers.length < 2) this.viewSwitch.hidden = true;

    for (const category of this.registry.categories) {
      if (!this.registry.slotsIn(category.id).length) continue;
      const tab = button(category.label, () => this.showCategory(category.id), 'cd-tab');
      tab.setAttribute('role', 'tab');
      tab.dataset.category = category.id;
      this.tabs.appendChild(tab);
    }
    if (this.personality?.tables.length) {
      const tab = button('Personality', () => this.showCategory(PERSONALITY_TAB), 'cd-tab');
      tab.setAttribute('role', 'tab');
      tab.dataset.category = PERSONALITY_TAB;
      this.tabs.appendChild(tab);
    }
    this.activeCategory = this.registry.categories.find((c) => this.registry.slotsIn(c.id).length)?.id ?? '';

    this.unsubscribe = this.store.subscribe(() => this.onChange());
    this.showCategory(this.activeCategory);
    this.syncName();
    void this.useRenderer(options.renderers[0]!.id);
  }

  /** Switch the preview to another renderer (e.g. '2d' or 'three'). */
  async useRenderer(id: string): Promise<void> {
    const option = this.options.renderers.find((r) => r.id === id);
    if (!option || id === this.rendererId) return;
    const previous = this.rendererId;
    this.renderer?.dispose();
    this.renderer = null;
    this.rendererId = id;
    this.markView();
    try {
      const renderer = await option.create();
      if (this.destroyed || this.rendererId !== id) {
        renderer.dispose();
        return;
      }
      renderer.mount(this.stage);
      this.renderer = renderer;
      await renderer.render(this.store.get());
      this.setStatus('');
    } catch (error) {
      this.rendererId = null;
      this.setStatus(`Couldn't open the ${option.label} view: ${message(error)}`, true);
      if (previous && previous !== id) await this.useRenderer(previous);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.unsubscribe();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.thumbTimer);
    clearTimeout(this.saveTimer);
    this.renderer?.dispose();
    this.root.remove();
  }

  private onChange(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.renderer?.render(this.store.get()).catch((error) => this.setStatus(`Render failed: ${message(error)}`, true));
    });
    this.syncSelection();
    this.syncName();
    clearTimeout(this.thumbTimer);
    this.thumbTimer = setTimeout(() => this.drawThumbnails(), 120);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 300);
    this.options.onChange?.(this.store.get());
  }

  private showCategory(id: string): void {
    this.activeCategory = id;
    for (const tab of this.tabs.querySelectorAll<HTMLElement>('.cd-tab')) {
      const active = tab.dataset.category === id;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    }
    this.body.replaceChildren();
    if (id === PERSONALITY_TAB && this.personality) {
      this.body.appendChild(this.personalitySection(this.personality));
      this.syncSelection();
      return;
    }
    const slots = this.registry.slotsIn(id);
    for (const slot of slots) this.body.appendChild(this.slotSection(slot));
    const channels = [...new Set(slots.flatMap((s) => s.tintChannels ?? []))];
    if (channels.length) this.body.appendChild(this.tintSection(channels));
    this.syncSelection();
    this.drawThumbnails();
  }

  private slotSection(slot: SlotDef): HTMLElement {
    const grid = el('div', { class: 'cd-grid', role: 'radiogroup', 'aria-label': slot.label });
    grid.addEventListener('keydown', (event) => moveFocus(grid, event));
    const options: (PartId | null)[] = [
      ...(slot.optional ? [null] : []),
      ...this.registry.partsFor(slot.id).map((p) => p.id),
    ];
    for (const partId of options) {
      const label = partId ? (this.registry.part(partId)?.label ?? partId) : 'None';
      const tile = button('', () => this.store.setPart(slot.id, partId), 'cd-tile');
      tile.setAttribute('role', 'radio');
      tile.dataset.slot = slot.id;
      tile.dataset.part = partId ?? '';
      tile.title = label;
      if (this.options.thumbnails && partId) {
        const canvas = el('canvas', { class: 'cd-thumb', width: String(THUMB_SIZE), height: String(THUMB_SIZE) });
        tile.appendChild(canvas);
      } else {
        tile.appendChild(el('span', { class: 'cd-thumb cd-thumb-empty' }, [partId ? '' : '∅']));
      }
      tile.appendChild(el('span', { class: 'cd-tile-label' }, [label]));
      grid.appendChild(tile);
    }
    return el('section', { class: 'cd-section' }, [el('h3', {}, [slot.label]), grid]);
  }

  private tintSection(channels: TintChannelId[]): HTMLElement {
    const section = el('section', { class: 'cd-section cd-tints' }, [el('h3', {}, ['Colors'])]);
    for (const channelId of channels) {
      const channel = this.registry.channel(channelId);
      if (!channel) continue;
      const row = el('div', { class: 'cd-tint-row' }, [el('span', { class: 'cd-tint-label' }, [channel.label])]);
      const swatches = el('div', { class: 'cd-swatches' });
      for (const color of channel.palette ?? []) {
        const swatch = button('', () => this.store.setTint(channelId, color), 'cd-swatch');
        swatch.style.background = color;
        swatch.dataset.channel = channelId;
        swatch.dataset.color = color;
        swatch.title = color;
        swatch.setAttribute('aria-label', `${channel.label} ${color}`);
        swatches.appendChild(swatch);
      }
      const picker = el('input', { type: 'color', class: 'cd-picker', 'aria-label': `${channel.label} custom color` });
      picker.dataset.channel = channelId;
      picker.addEventListener('input', () => this.store.setTint(channelId, picker.value));
      swatches.appendChild(picker);
      row.appendChild(swatches);
      section.appendChild(row);
    }
    return section;
  }

  private personalitySection(def: PersonalityDef): HTMLElement {
    const section = el('section', { class: 'cd-section cd-personality' }, [
      el('div', { class: 'cd-roll-head' }, [
        el('h3', {}, ['Roll tables']),
        button('Roll all', () => this.store.rollPersonality(), 'cd-btn cd-btn-small'),
      ]),
    ]);
    for (const table of def.tables) section.appendChild(this.rollRow(table));
    return section;
  }

  private rollRow(table: RollTable): HTMLElement {
    const select = el('select', { class: 'cd-roll-select', 'aria-label': `${table.label}: choose an entry` });
    select.dataset.table = table.id;
    for (const entry of table.entries) {
      const option = el('option', { value: entry.id }, [`${rangeLabel(entry)}. ${entry.text}`]);
      select.appendChild(option);
    }
    select.addEventListener('change', () => this.store.pickTrait(table.id, select.value));
    const reroll = button(`Roll d${table.die}`, () => this.store.rollPersonality([table.id]), 'cd-btn cd-btn-small');
    reroll.dataset.table = table.id;
    const die = el('span', { class: 'cd-roll-die', 'aria-label': `d${table.die} result` });
    die.dataset.table = table.id;
    return el('div', { class: 'cd-roll-row' }, [
      el('div', { class: 'cd-roll-label' }, [el('strong', {}, [table.label]), die]),
      el('div', { class: 'cd-roll-controls' }, [select, reroll]),
    ]);
  }

  private syncPersonality(): void {
    const traits = this.store.get().personality?.traits ?? {};
    for (const select of this.body.querySelectorAll<HTMLSelectElement>('.cd-roll-select')) {
      const trait = traits[select.dataset.table!];
      if (trait && select.value !== trait.entry) select.value = trait.entry;
    }
    for (const die of this.body.querySelectorAll<HTMLElement>('.cd-roll-die')) {
      const trait = traits[die.dataset.table!];
      die.textContent = trait ? `rolled ${trait.roll}` : '';
    }
    if (this.personality) {
      const texts = this.personality.tables.map((t) => traits[t.id]?.text).filter(Boolean);
      this.summary.textContent = texts.slice(0, 3).join(' · ');
      this.summary.title = texts.join('\n');
    }
  }

  private syncSelection(): void {
    this.syncPersonality();
    const character = this.store.get();
    for (const tile of this.body.querySelectorAll<HTMLElement>('.cd-tile')) {
      const slot = tile.dataset.slot!;
      const selected = (character.parts[slot] ?? '') === tile.dataset.part;
      tile.classList.toggle('is-selected', selected);
      tile.setAttribute('aria-checked', String(selected));
      tile.tabIndex = selected ? 0 : -1;
    }
    for (const swatch of this.body.querySelectorAll<HTMLElement>('.cd-swatch')) {
      swatch.classList.toggle('is-selected', character.tints[swatch.dataset.channel!] === swatch.dataset.color);
    }
    for (const picker of this.body.querySelectorAll<HTMLInputElement>('.cd-picker')) {
      const value = character.tints[picker.dataset.channel!];
      if (value && picker.value !== value) picker.value = value;
    }
  }

  private syncName(): void {
    const name = this.store.get().name;
    if (document.activeElement !== this.nameInput && this.nameInput.value !== name) this.nameInput.value = name;
  }

  private drawThumbnails(): void {
    const source = this.options.thumbnails;
    if (!source) return;
    const character = this.store.get();
    for (const canvas of this.body.querySelectorAll<HTMLCanvasElement>('canvas.cd-thumb')) {
      const tile = canvas.parentElement as HTMLElement;
      source
        .drawThumbnail(canvas, character, tile.dataset.slot!, tile.dataset.part || null)
        .catch(() => canvas.classList.add('is-broken'));
    }
  }

  private markView(): void {
    for (const b of this.viewSwitch.querySelectorAll<HTMLElement>('.cd-view-btn')) {
      const active = b.dataset.renderer === this.rendererId;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    }
  }

  private exportJson(): void {
    const character = this.store.get();
    download(
      new Blob([serializeCharacter(character)], { type: 'application/json' }),
      `${slug(character.name)}.character.json`,
    );
    this.setStatus('Exported JSON.');
  }

  private async exportPng(): Promise<void> {
    if (!this.renderer?.exportImage) return this.setStatus('This view has no image export.', true);
    try {
      download(await this.renderer.exportImage(), `${slug(this.store.get().name)}.png`);
      this.setStatus('Saved PNG.');
    } catch (error) {
      this.setStatus(`PNG export failed: ${message(error)}`, true);
    }
  }

  private async copyJson(): Promise<void> {
    const text = serializeCharacter(this.store.get());
    try {
      await navigator.clipboard.writeText(text);
      this.setStatus('Copied JSON to the clipboard.');
    } catch {
      // Clipboard blocked (e.g. iframe permissions): show it to copy by hand.
      const area = el('textarea', { class: 'cd-dialog-text', readonly: '', 'aria-label': 'Character JSON' });
      area.value = text;
      this.openDialog('Character JSON', [area, el('p', { class: 'cd-dialog-hint' }, ['Select all and copy.'])]);
      area.focus();
      area.select();
    }
  }

  private async viewPng(): Promise<void> {
    if (!this.renderer?.exportImage) return this.setStatus('This view has no image export.', true);
    try {
      const url = URL.createObjectURL(await this.renderer.exportImage());
      const img = el('img', { class: 'cd-dialog-img', src: url, alt: this.store.get().name });
      const hint = el('p', { class: 'cd-dialog-hint' }, ['Right-click or long-press the image to save it.']);
      this.openDialog('Character image', [img, hint], () => URL.revokeObjectURL(url));
    } catch (error) {
      this.setStatus(`PNG export failed: ${message(error)}`, true);
    }
  }

  private showImportDialog(): void {
    const area = el('textarea', { class: 'cd-dialog-text', 'aria-label': 'Paste character JSON', placeholder: 'Paste character JSON here' });
    const load = button('Load', () => {
      if (this.importText(area.value)) close();
    }, 'cd-btn cd-btn-primary');
    const pick = button('Choose file…', () => {
      close();
      this.fileInput.click();
    });
    const close = this.openDialog('Import character', [area, el('div', { class: 'cd-actions' }, [load, pick])]);
    area.focus();
  }

  /** In-page dialog; returns a function that closes it. */
  private openDialog(title: string, content: Node[], onClose?: () => void): () => void {
    const closeBtn = button('Close', () => close());
    const box = el('div', { class: 'cd-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
      el('div', { class: 'cd-dialog-head' }, [el('strong', {}, [title]), closeBtn]),
      ...content,
    ]);
    const overlay = el('div', { class: 'cd-overlay' }, [box]);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close();
    });
    document.addEventListener('keydown', onKey);
    this.root.appendChild(overlay);
    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      onClose?.();
    };
    return close;
  }

  private async importFile(): Promise<void> {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = '';
    if (!file) return;
    this.importText(await file.text());
  }

  private importText(text: string): boolean {
    try {
      const { character, warnings } = importCharacter(text, this.registry, { personality: this.personality });
      this.store.set(character);
      this.setStatus(warnings.length ? `Imported with notes: ${warnings.join('; ')}` : `Imported ${character.name}.`);
      return true;
    } catch (error) {
      this.setStatus(`Import failed: ${message(error)}`, true);
      return false;
    }
  }

  private restore(): void {
    const key = this.storageKey();
    if (!key) return;
    try {
      const saved = localStorage.getItem(key);
      if (saved) this.store.set(importCharacter(saved, this.registry, { personality: this.personality }).character);
    } catch {
      // A broken autosave shouldn't block the designer; start fresh.
    }
  }

  private save(): void {
    const key = this.storageKey();
    if (!key) return;
    try {
      localStorage.setItem(key, serializeCharacter(this.store.get()));
    } catch {
      // Storage full or blocked (private mode); autosave is best effort.
    }
  }

  private storageKey(): string | null {
    return this.options.storageKey === undefined ? DEFAULT_STORAGE_KEY : this.options.storageKey;
  }

  private setStatus(text: string, isError = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('is-error', isError);
  }
}

// ---------------------------------------------------------------- helpers

let stylesInjected = false;

function injectStyles(): void {
  if (stylesInjected || typeof document === 'undefined') return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.dataset.characterDesigner = '';
  style.textContent = css;
  document.head.appendChild(style);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function button(label: string, onClick: () => void, className = 'cd-btn'): HTMLButtonElement {
  const b = el('button', { type: 'button', class: className }, label ? [label] : []);
  b.addEventListener('click', onClick);
  return b;
}

/** Arrow keys move between tiles, so a keyboard or gamepad mapping can drive the grid. */
function moveFocus(grid: HTMLElement, event: KeyboardEvent): void {
  const tiles = [...grid.querySelectorAll<HTMLElement>('.cd-tile')];
  const index = tiles.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return;
  const top = tiles[0]?.offsetTop ?? 0;
  const columns = Math.max(1, tiles.filter((t) => t.offsetTop === top).length);
  const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
  const delta = step[event.key];
  if (delta === undefined) return;
  event.preventDefault();
  const next = tiles[Math.min(tiles.length - 1, Math.max(0, index + delta))];
  next?.focus();
  next?.click();
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
