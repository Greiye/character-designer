import { MAX_PAINT_LENGTH, type ExpressionDef } from '../core/face';
import { rangeLabel, rollPersonality, type PersonalityDef, type RollTable } from '../core/personality';
import { createRng, randomSeed } from '../core/rng';
import { wearsSet } from '../core/character';
import { wearsPiece } from '../core/pieces';
import type { PartRegistry } from '../core/registry';
import { createCharacter } from '../core/character';
import type { GameExport, GameExportChoice } from '../core/gameExport';
import type { ModelData } from '../core/model';
import type { OptionIcons } from '../core/icons';
import type { CharacterRenderer } from '../core/renderer';
import { importCharacter, serializeCharacter } from '../core/schema';
import { canSetStat, defaultStats, remainingPoints, type StatsDef } from '../core/stats';
import { CharacterStore } from '../core/store';
import type { ShapePresetDef, ShapeSliderDef } from '../core/shape';
import type { CharacterData, PartGroupDef, PartId, PartSetDef, SlotDef, SlotId, TintChannelId } from '../core/types';
import { DEFAULT_VIEW_OPTIONS, hideableSlots, mergeViewOptions, type ViewOptions } from '../core/options';
import { shapeLock, slotLock, tintLock, type LockId } from '../core/locks';
import { wardrobeSlots } from '../core/outfits';
import type { PoseDef, PoseId } from '../core/pose';
import type { PresetDef } from '../core/presets';
import { CharactersPanel } from './CharactersPanel';
import { CharacterLibrary } from './library';
import { button, el } from './dom';
import { GameExportPanel } from './GameExportPanel';
import { icon, partIcon } from './icons';
import { OutfitRow, OutfitsSection, outfitPicture } from './OutfitsPanel';
import { matches, readPrefs, savePrefs, type SidebarPrefs } from './prefs';
import { SkinPanel, type SkinOptions } from './SkinPanel';
import { OptionsPanel } from './OptionsPanel';
import css from './styles.css?inline';

/** Anything that can draw an option preview (the 2D renderer does). */
export interface ThumbnailSource {
  drawThumbnail(target: HTMLCanvasElement, character: CharacterData, slot: SlotId, part: PartId | null): Promise<void>;
}

export interface RendererOption {
  id: string;
  label: string;
  create(): CharacterRenderer | Promise<CharacterRenderer>;
  /**
   * For a view of only some characters, e.g. those with an imported model. It
   * is offered while the character is one of them, and opens for them by itself.
   */
  shows?(character: CharacterData): boolean;
  /** Opens in place of the view with this id, under that view's button, for characters it `shows`. */
  replaces?: string;
  /** A line over the options while this view is open, e.g. which of them it can't show. */
  note?: string;
  /** Adds an "Export for games" button to this view. Called when it is pressed, with the open renderer. */
  gameExport?(renderer: CharacterRenderer): GameExport | Promise<GameExport>;
}

/** Imported 3D models (VRM avatars), kept outside the character file. */
export interface ModelOptions {
  /** Checks and keeps a model file. */
  add(data: ArrayBuffer): Promise<ModelData>;
}

/** Face decals: an expression picker and a paint editor on the Face tab. */
export interface FaceOptions {
  expressions: ExpressionDef[];
  /** Draws the face decals over the whole canvas (same function the 3D pack uses). */
  draw(ctx: CanvasRenderingContext2D, character: CharacterData, options: { expression?: string; background?: boolean }): void;
  /** Category whose tab gets the expression and paint sections (default `face`). */
  category?: string;
}

/** What the designer needs to know about a stored face scan. */
export interface ScanInfo {
  id: string;
  name: string;
  /** Parts and colors that suit the scan in the other looks, applied when it is put on. */
  defaults?: { parts?: Record<SlotId, PartId | null>; tints?: Record<TintChannelId, string> };
}

/** Personal face scans, kept outside the character file. */
export interface ScanOptions {
  /** View that shows scans; the designer switches to it when one is put on. */
  view?: string;
  list(): Promise<ScanInfo[]>;
  /** That view can show a scan's own hair and beard. */
  hair?: boolean;
  /** Reads and stores a scan file. */
  add(text: string): Promise<ScanInfo>;
  remove(id: string): Promise<void>;
}

/** A tab across the top, made of categories and of the maker's own pages, in this order. */
export interface EditorTabDef {
  id: string;
  label: string;
  /** Category ids, or `outfits`, `shape`, `skin`, `poses`, `stats`, `personality`. What isn't there is left out. */
  pages: string[];
}

export interface DesignerOptions {
  registry: PartRegistry;
  /** Views the user can switch between. The first one opens by default. */
  renderers: RendererOption[];
  /**
   * Draws the icons of options the open view can't picture itself
   * (`CharacterRenderer.icons`). Without either, options show their names only.
   */
  thumbnails?: ThumbnailSource | null;
  store?: CharacterStore;
  /**
   * Personality roll tables. Adds a Personality tab, and Randomize rolls a
   * personality too. Ignored when `store` is given; set them on the store.
   */
  personality?: PersonalityDef;
  /** Point-buy stats (cosmetic). Adds a Stats tab. Ignored when `store` is given. */
  stats?: StatsDef;
  /** Expressions and face drawing. Ignored for the store when `store` is given. */
  face?: FaceOptions;
  /** Face sliders. Adds a Face shape tab. Ignored for the store when `store` is given. */
  shape?: ShapeSliderDef[];
  /** Ready-made settings for the sliders of a group. */
  shapePresets?: ShapePresetDef[];
  /** Poses to rest in. Adds a Poses tab. Ignored for the store when `store` is given. */
  poses?: PoseDef[];
  /** Tattoos, scars, freckles, moles and makeup. Adds a Skin tab. Ignored for the store when `store` is given. */
  skin?: SkinOptions;
  /** Lets people put a personal face scan on a character (on the Face shape tab). */
  scans?: ScanOptions;
  /** Lets people load VRM files as characters. Needs a renderer that `shows` them. */
  models?: ModelOptions;
  /** Characters that ship with the content, to load from the Characters window. */
  characters?: PresetDef[];
  /** localStorage key for autosave and saved characters, or null to turn it off. */
  storageKey?: string | null;
  /** Preview settings to start with. People's own choices are saved next to the autosave and win over these. */
  viewOptions?: Partial<ViewOptions>;
  /** Groups the editor's pages under fewer tabs. Without it, and for pages it doesn't name, each page is a tab. */
  tabs?: EditorTabDef[];
  /** Called after every change, e.g. to sync with another tool. */
  onChange?(character: CharacterData): void;
  /**
   * Offer file downloads for export (default true). Set false where downloads
   * are blocked, e.g. a sandboxed iframe: export then copies JSON and shows
   * the PNG in an in-page dialog, and import also takes pasted JSON.
   */
  download?: boolean;
}

/** A button on the rail: a part of the open tab. */
interface RailPart {
  id: string;
  label: string;
  page: string;
}

const DEFAULT_STORAGE_KEY = 'character-designer:current';
const PERSONALITY_TAB = '__personality';
const STATS_TAB = '__stats';
const SHAPE_TAB = '__shape';
const OUTFITS_TAB = '__outfits';
const POSES_TAB = '__poses';
const SKIN_TAB = '__skin';
/** How many steps Undo goes back, and how close together changes count as one (dragging a slider). */
const UNDO_STEPS = 50;
const UNDO_MERGE_MS = 500;
const THUMB_SIZE = 144;
/** Paint layer resolution (square). The 3D face texture scales it to fit. */
const PAINT_SIZE = 256;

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
  private readonly credit: HTMLElement;
  private readonly viewNote: HTMLElement;
  private otherIcons: Promise<OptionIcons | null> | null = null;
  private readonly viewSwitch: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly body: HTMLElement;
  private readonly status: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly fileInput: HTMLInputElement;
  private readonly summary: HTMLElement;
  private readonly personality: PersonalityDef | undefined;
  private readonly stats: StatsDef | undefined;
  private readonly badge: HTMLElement;
  private readonly closeUp: HTMLButtonElement;
  private readonly optionsButton: HTMLButtonElement;
  private readonly undoButton: HTMLButtonElement;
  private readonly panel: OptionsPanel;
  private readonly prefs: SidebarPrefs;
  private readonly collapseButton: HTMLButtonElement;
  private readonly outfitRow: OutfitRow;
  private outfits: OutfitsSection | null = null;
  private readonly search: HTMLInputElement;
  private readonly favoritesButton: HTMLButtonElement;
  private onlyFavorites = false;
  private readonly lockLine: HTMLElement;
  /** Bar under the preview, for a page's own controls. */
  readonly stageFooter: HTMLElement;
  private history: CharacterData[] = [];
  private lastCharacter: CharacterData;
  private lastChange = 0;
  private readonly scanInput: HTMLInputElement;
  private scanList: ScanInfo[] = [];
  private close = false;
  private skinPanel: SkinPanel | null = null;
  private characters: CharactersPanel | null = null;
  private pictureRun = new AbortController();
  private paintCanvas: HTMLCanvasElement | null = null;
  private paintBg: HTMLCanvasElement | null = null;
  private paintCommitted: string | undefined;
  private renderer: CharacterRenderer | null = null;
  private rendererId: string | null = null;
  private readonly gameButton: HTMLButtonElement;
  /** What was last picked in the export window, per view. */
  private readonly gameChoices = new Map<string, Omit<GameExportChoice, 'view'>>();
  /** Icons in the open view's style; null when it has none, undefined while it opens. */
  private icons: OptionIcons | null | undefined = null;
  private iconRun = new AbortController();
  private activeCategory: string;
  private readonly pages: EditorTabDef[] = [];
  /** Tiles to pick from, and the sliders and colors that go with them. */
  private readonly presets = el('div', { class: 'cd-presets' });
  private readonly params = el('div', { class: 'cd-params', role: 'region', 'aria-label': 'Parameters' });
  /** The parts of the open tab, one shown at a time. */
  private readonly rail = el('div', { class: 'cd-rail', role: 'group', 'aria-label': 'Parts' });
  /** The part last open on each tab. */
  private readonly railAt = new Map<string, string>();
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
    this.store =
      options.store ??
      new CharacterStore(options.registry, undefined, {
        personality: options.personality,
        stats: options.stats,
        expressions: options.face?.expressions,
        shape: options.shape,
        poses: options.poses,
        skin: options.skin,
      });
    this.prefs = readPrefs(this.storageKey(), this.registry);
    this.personality = this.store.personality;
    this.stats = this.store.stats;
    this.restore();
    if (this.personality && !this.store.get().personality) this.store.rollPersonality();

    this.lastCharacter = this.store.get();

    this.root = el('div', { class: 'cd-designer' });
    this.stage = el('div', { class: 'cd-stage' });
    this.viewSwitch = el('div', { class: 'cd-view-switch', role: 'group', 'aria-label': 'View' });
    this.closeUp = button('Close-up', () => this.setCloseUp(!this.close), 'cd-close-up');
    this.closeUp.hidden = true;
    this.optionsButton = button('', () => this.showOptions(!!this.panel.element.hidden), 'cd-close-up cd-options-button');
    this.optionsButton.append(el('span', { 'aria-hidden': 'true' }, ['⚙']), el('span', { class: 'cd-options-label' }, ['Options']));
    this.optionsButton.setAttribute('aria-label', 'Options');
    this.optionsButton.setAttribute('aria-expanded', 'false');
    this.optionsButton.hidden = true;
    this.panel = new OptionsPanel(
      this.restoreView(),
      hideableSlots(this.registry),
      (view, changed) => {
        this.renderer?.setOptions?.(changed);
        this.syncBackground();
        this.icons?.setOptions?.(view);
        this.queueThumbnails();
        this.saveView(view);
      },
      () => this.showOptions(false),
    );
    this.panel.element.hidden = true;
    this.panel.element.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.showOptions(false);
    });
    this.stageFooter = el('div', { class: 'cd-stage-footer' });
    this.collapseButton = button('', () => this.setSidebar(this.prefs.collapsed), 'cd-close-up cd-collapse');
    this.collapseButton.append(icon('sidebar'), el('span', { class: 'cd-collapse-label' }, ['Edit']));
    this.collapseButton.setAttribute('aria-controls', 'cd-panel');
    const bar = el('div', { class: 'cd-stage-bar' }, [this.closeUp, this.optionsButton, this.collapseButton]);
    this.credit = el('p', { class: 'cd-credit', hidden: '' });
    this.viewNote = el('p', { class: 'cd-dialog-hint cd-view-note', hidden: '' });
    const stageWrap = el('div', { class: 'cd-stage-wrap' }, [bar, el('div', { class: 'cd-stage-main' }, [this.viewSwitch, this.stage]), this.credit, this.stageFooter, this.panel.element]);
    this.scanInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: '', 'aria-label': 'Face scan file' });
    this.scanInput.addEventListener('change', () => void this.importScan());

    this.nameInput = el('input', { class: 'cd-name', type: 'text', 'aria-label': 'Character name', maxlength: '60' });
    this.nameInput.addEventListener('change', () => this.store.rename(this.nameInput.value.trim() || 'New character'));
    this.badge = el('span', { class: 'cd-badge', title: 'The file did not match its checksum: someone edited it by hand. It loaded anyway.' }, [
      'Edited outside the designer',
    ]);
    this.badge.hidden = true;
    this.summary = el('p', { class: 'cd-summary', 'aria-live': 'polite' });
    this.summary.hidden = !this.personality;
    this.tabs = el('div', { class: 'cd-tabs', role: 'tablist' });
    this.tabs.addEventListener('scroll', () => this.fadeTabs(), { passive: true });
    window.addEventListener('resize', this.fadeTabs);
    this.tabs.addEventListener('keydown', (event) => this.moveTab(event));
    this.body = el('div', { class: 'cd-tab-body', role: 'tabpanel', id: 'cd-tab-body' });
    this.rail.addEventListener('keydown', (event) => moveFocus(this.rail, event));
    this.status = el('div', { class: 'cd-status', role: 'status', 'aria-live': 'polite' });
    this.fileInput = el('input', { type: 'file', accept: `application/json,.json${options.models ? ',.vrm' : ''}`, hidden: '' });
    this.fileInput.addEventListener('change', () => void this.importFile());

    const downloads = options.download !== false;
    this.gameButton = button('Export for games', () => void this.showGameExport(), 'cd-btn cd-export-button');
    this.gameButton.setAttribute('aria-haspopup', 'dialog');
    this.gameButton.hidden = true;
    this.undoButton = button('Undo', () => this.undo());
    this.undoButton.disabled = true;
    const actions = el('div', { class: 'cd-actions cd-main-actions' }, [
      button('Randomize', () => this.store.randomize(undefined, { locks: this.prefs.locks }), 'cd-btn cd-btn-primary'),
      this.undoButton,
      button('Reset', () => this.store.reset()),
      downloads
        ? button('Export JSON', () => this.exportJson())
        : button('Copy JSON', () => void this.copyJson()),
      button('Import JSON', () => (downloads ? this.fileInput.click() : this.showImportDialog())),
      downloads
        ? button('Save PNG', () => void this.exportPng())
        : button('View PNG', () => void this.viewPng()),
      ...(options.models ? [button('Import .vrm', () => this.fileInput.click(), 'cd-btn cd-import-vrm')] : []),
      this.gameButton,
      this.fileInput,
      this.scanInput,
    ]);
    this.outfitRow = new OutfitRow(this.store, () => {
      this.showCategory(OUTFITS_TAB);
      this.body.querySelector<HTMLElement>('.cd-outfit-new input')?.focus({ preventScroll: true });
    });
    this.outfitRow.element.hidden = !wardrobeSlots(this.registry).length;
    this.search = el('input', { type: 'search', class: 'cd-search', placeholder: 'Search clothes, hair, poses…', 'aria-label': 'Search options', enterkeyhint: 'search' });
    this.search.addEventListener('input', () => this.find());
    this.search.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !this.search.value) return;
      event.preventDefault();
      this.search.value = '';
      this.find();
    });
    this.favoritesButton = button('', () => {
      this.onlyFavorites = !this.onlyFavorites;
      this.find();
    }, 'cd-chip cd-favorites');
    this.favoritesButton.append(icon('star'), el('span', {}, ['Favorites']));
    this.favoritesButton.title = 'Favorites';
    this.favoritesButton.setAttribute('aria-label', 'Favorites');
    const finder = el('div', { class: 'cd-finder', role: 'search' }, [this.search, this.favoritesButton]);
    this.lockLine = el('div', { class: 'cd-lock-line' });
    const characters = button('Characters', () => this.showCharacters(), 'cd-btn cd-characters-button');
    characters.title = 'Load or save a character';
    characters.setAttribute('aria-haspopup', 'dialog');
    characters.hidden = !options.characters?.length && !this.storageKey();
    const top = el('div', { class: 'cd-top' }, [
      el('div', { class: 'cd-name-row' }, [this.nameInput, characters]), this.tabs, actions,
    ]);
    this.body.append(
      el('div', { class: 'cd-left' }, [this.badge, finder, this.viewNote, this.presets, this.outfitRow.element, this.lockLine]),
      el('div', { class: 'cd-right' }, [el('h2', { class: 'cd-params-title' }, ['Parameters']), this.params, this.summary, this.status]),
    );
    const panel = el('div', { class: 'cd-panel', id: 'cd-panel' }, [top, this.rail, this.body]);
    this.root.append(stageWrap, panel);
    container.appendChild(this.root);

    const listed = options.renderers.filter((r) => !r.replaces);
    for (const option of listed) {
      const b = button(option.label, () => void this.useRenderer(option.id), 'cd-view-btn');
      b.dataset.renderer = option.id;
      this.viewSwitch.appendChild(b);
    }
    if (listed.length < 2) this.viewSwitch.hidden = true;

    this.pages.push(...this.groupPages(this.allPages()));
    for (const { id, label } of this.pages) {
      const tab = button(label, () => this.showCategory(id), 'cd-tab');
      tab.setAttribute('role', 'tab');
      tab.dataset.category = id;
      this.tabs.appendChild(tab);
    }
    this.activeCategory = this.pages[0]?.id ?? '';

    this.setSidebar(!this.prefs.collapsed);
    this.syncLocks();
    this.unsubscribe = this.store.subscribe(() => this.onChange());
    this.showCategory(this.activeCategory);
    this.syncName();
    this.syncBackground();
    this.syncViews();
    void this.useRenderer(this.viewFor(this.store.get()) ?? this.generalView.id);
  }

  /** Every page there is something for, in the order of the plain tabs. */
  private allPages(): { id: string; label: string }[] {
    const { options } = this;
    const pages: { id: string; label: string }[] = [];
    const face = options.face?.category ?? 'face';
    let outfits = false;
    for (const category of this.registry.categories) {
      if (!this.registry.slotsIn(category.id).length) continue;
      if (category.wardrobe && !outfits) {
        pages.push({ id: OUTFITS_TAB, label: 'Outfits' });
        outfits = true;
      }
      pages.push({ id: category.id, label: category.label });
    }
    const afterFace = [
      ...(options.shape?.some((d) => !d.category) || options.scans ? [{ id: SHAPE_TAB, label: 'Face shape' }] : []),
      ...(options.skin && this.store.skin ? [{ id: SKIN_TAB, label: 'Skin' }] : []),
    ];
    const at = pages.findIndex((p) => p.id === face);
    pages.splice(at < 0 ? pages.length : at + 1, 0, ...afterFace);
    if (options.poses?.length) pages.push({ id: POSES_TAB, label: 'Poses' });
    if (this.stats) pages.push({ id: STATS_TAB, label: 'Stats' });
    if (this.personality?.tables.length) pages.push({ id: PERSONALITY_TAB, label: 'Personality' });
    return pages;
  }

  private groupPages(all: { id: string; label: string }[]): EditorTabDef[] {
    const own: Record<string, string> = { outfits: OUTFITS_TAB, shape: SHAPE_TAB, skin: SKIN_TAB, poses: POSES_TAB, stats: STATS_TAB, personality: PERSONALITY_TAB };
    const left = new Map(all.map((p) => [p.id, p]));
    const groups = (this.options.tabs ?? []).map((tab) => ({ ...tab, pages: tab.pages.map((p) => own[p] ?? p).filter((p) => left.delete(p)) }));
    return [...groups.filter((g) => g.pages.length), ...[...left.values()].map((p) => ({ ...p, pages: [p.id] }))];
  }

  /** The first view that shows every character. */
  private get generalView(): RendererOption {
    return this.options.renderers.find((r) => !r.shows) ?? this.options.renderers[0]!;
  }

  /** The view made for this kind of character, if there is one. */
  private viewFor(character: CharacterData): string | undefined {
    return this.options.renderers.find((r) => r.shows?.(character))?.id;
  }

  /** The view to open for `id`: another one may take its place for this character. */
  private resolveView(id: string): RendererOption | undefined {
    const character = this.store.get();
    return this.options.renderers.find((r) => r.replaces === id && r.shows?.(character)) ?? this.options.renderers.find((r) => r.id === id);
  }

  /** Offers the views that can show the character, and leaves one that can't or that another takes the place of. */
  private syncViews(): void {
    const character = this.store.get();
    for (const { id, shows, replaces } of this.options.renderers) {
      if (shows && !replaces) this.viewSwitch.querySelector<HTMLElement>(`[data-renderer="${id}"]`)!.hidden = !shows(character);
    }
    const open = this.options.renderers.find((r) => r.id === this.rendererId);
    if (!open) return;
    const fits = !open.shows || open.shows(character);
    const next = fits ? this.resolveView(open.id)! : this.resolveView(open.replaces ?? this.generalView.id)!;
    if (next !== open) void this.useRenderer(next.id);
  }

  /** Who made what is on stage. Call it when a view starts showing someone else's work by itself. */
  syncCredit(): void {
    const credit = this.renderer?.credit?.(this.store.get()) ?? null;
    this.credit.hidden = !credit;
    if (!credit) return;
    const part = (text: string, href?: string) => (href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, [text]) : text);
    this.credit.replaceChildren(part(credit.text, credit.url), ...(credit.license ? [' · ', part(credit.license, credit.licenseUrl)] : []));
  }

  /** Switch the preview to another renderer (e.g. '2d' or 'three'). */
  async useRenderer(id: string): Promise<void> {
    const option = this.resolveView(id);
    if (!option || option.id === this.rendererId) return;
    id = option.id;
    const previous = this.rendererId;
    this.renderer?.dispose();
    this.renderer = null;
    this.dropIcons();
    this.closeUp.hidden = this.optionsButton.hidden = this.credit.hidden = true;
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
      renderer.setOptions?.(this.panel.options);
      await renderer.render(this.store.get());
      if (this.renderer !== renderer) return; // another view was picked meanwhile
      this.syncCredit();
      this.icons = renderer.icons?.() ?? null;
      this.icons?.setOptions?.(this.panel.options);
      if (this.icons) this.icons.changed = () => this.queueThumbnails();
      this.drawThumbnails();
      this.closeUp.hidden = !renderer.focus;
      this.panel.show(renderer.viewOptions ?? [], renderer);
      this.optionsButton.hidden = !renderer.viewOptions?.length;
      if (this.optionsButton.hidden) this.showOptions(false);
      if (this.close) renderer.focus?.('head');
      this.skinPanel?.sync();
      this.markSliders();
      this.markPoses();
      this.setStatus('');
    } catch (error) {
      this.rendererId = null;
      this.icons = null;
      this.drawThumbnails();
      this.setStatus(`Couldn't open the ${option.label} view: ${message(error)}`, true);
      const next = previous && this.resolveView(previous)?.id !== id ? previous : this.generalView.id;
      if (next === id) return;
      const text = this.status.textContent!;
      await this.useRenderer(next);
      this.setStatus(text, true); // why it isn't the view that was asked for
    }
  }

  /** Opens or closes the sidebar, leaving the whole page to the character. Remembered in this browser. */
  setSidebar(open: boolean): void {
    this.prefs.collapsed = !open;
    savePrefs(this.storageKey(), this.prefs);
    this.root.classList.toggle('is-collapsed', !open);
    const label = open ? 'Hide the sidebar' : 'Show the sidebar';
    this.collapseButton.setAttribute('aria-label', label);
    this.collapseButton.setAttribute('aria-expanded', String(open));
    this.collapseButton.title = label;
    if (open) {
      this.fadeTabs();
      this.queueThumbnails();
    }
  }

  /** Settings of the preview: physics, wind, light, camera and so on. Kept in this browser, not in the character. */
  get viewOptions(): ViewOptions {
    return this.panel.options;
  }

  setViewOptions(options: Partial<ViewOptions>): void {
    this.panel.set(options);
  }

  private showOptions(open: boolean): void {
    const had = this.panel.element.contains(document.activeElement);
    this.panel.element.hidden = !open;
    this.optionsButton.classList.toggle('is-active', open);
    this.optionsButton.setAttribute('aria-expanded', String(open));
    if (open) this.panel.element.querySelector<HTMLElement>('.cd-options-close')?.focus({ preventScroll: true });
    else if (had) this.optionsButton.focus({ preventScroll: true });
  }

  /** The 2D canvas doesn't fill the stage, so the stage takes the color too. */
  private syncBackground(): void {
    this.stage.closest<HTMLElement>('.cd-stage-wrap')!.style.background = this.panel.options.background ?? '';
  }

  /** Steps back through every change, Reset, Randomize and imports included. */
  undo(): void {
    const previous = this.history.pop();
    if (!previous) return;
    this.lastCharacter = previous; // so this step isn't recorded as a change
    this.lastChange = 0;
    this.store.set(previous);
    this.setStatus('Undone.');
  }

  private remember(next: CharacterData): void {
    if (next !== this.lastCharacter) {
      const now = Date.now();
      if (now - this.lastChange > UNDO_MERGE_MS || !this.sameKind(next)) this.history.push(this.lastCharacter);
      if (this.history.length > UNDO_STEPS) this.history.shift();
      this.lastChange = now;
      this.lastCharacter = next;
    }
    this.undoButton.disabled = !this.history.length;
  }

  /** Whether a change is only a slider or a color, as while dragging one. */
  private sameKind(next: CharacterData): boolean {
    const { parts, name, face, personality, stats, likeness, model, skin, pose, outfit, outfits } = this.lastCharacter;
    const names = (list: CharacterData['outfits']) => JSON.stringify(list?.map((o) => [o.id, o.name]));
    return next.parts === parts && next.name === name && next.face === face
      && next.personality === personality && next.stats === stats && next.likeness === likeness && next.model?.id === model?.id
      && next.skin?.details?.length === skin?.details?.length
      && next.pose === pose && next.outfit === outfit && names(next.outfits) === names(outfits);
  }

  /** Fades the ends of the tab row that have more tabs past them. */
  private readonly fadeTabs = (): void => {
    const { scrollLeft, scrollWidth, clientWidth } = this.tabs;
    this.tabs.classList.toggle('has-left', scrollLeft > 2);
    this.tabs.classList.toggle('has-right', scrollLeft + clientWidth < scrollWidth - 2);
  };

  private moveTab(event: KeyboardEvent): void {
    const tabs = [...this.tabs.querySelectorAll<HTMLElement>('.cd-tab')];
    const at = tabs.findIndex((t) => t.dataset.category === this.activeCategory);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const tab = tabs[(to + tabs.length) % tabs.length]!;
    this.showCategory(tab.dataset.category!);
    tab.focus({ preventScroll: true });
  }

  destroy(): void {
    this.destroyed = true;
    window.removeEventListener('resize', this.fadeTabs);
    this.unsubscribe();
    this.skinPanel?.destroy();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.thumbTimer);
    clearTimeout(this.saveTimer);
    this.renderer?.dispose();
    this.dropIcons();
    this.root.remove();
  }

  private onChange(): void {
    this.remember(this.store.get());
    this.syncViews();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.renderer?.render(this.store.get()).then(
        () => this.syncCredit(),
        (error) => this.setStatus(`Render failed: ${message(error)}`, true),
      );
    });
    this.syncSelection();
    this.syncName();
    this.queueThumbnails();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 300);
    this.options.onChange?.(this.store.get());
  }

  /** Opens a tab, by its id or by that of a page on it. */
  private showCategory(id: string): void {
    const open = this.pages.find((t) => t.id === id) ?? this.pages.find((t) => t.pages.includes(id));
    if (!open) return;
    this.activeCategory = open.id;
    this.search.value = '';
    this.onlyFavorites = false;
    this.markFinder();
    for (const tab of this.tabs.querySelectorAll<HTMLElement>('.cd-tab')) {
      const active = tab.dataset.category === open.id;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.setAttribute('aria-controls', 'cd-tab-body');
      tab.tabIndex = active ? 0 : -1;
      // Only the row scrolls, not the page.
      if (active) this.tabs.scrollLeft = tab.offsetLeft - this.tabs.offsetLeft - (this.tabs.clientWidth - tab.offsetWidth) / 2;
    }
    this.fadeTabs();
    this.clearBody();
    for (const page of open.pages) this.addPage(page);
    this.syncSelection();
    this.markSliders();
    this.markPoses();
    const parts = [...this.rail.querySelectorAll<HTMLElement>('.cd-rail-btn')];
    this.rail.hidden = parts.length < 2;
    const wanted = open.id === id ? this.railAt.get(open.id) : parts.find((b) => b.dataset.page === id)?.dataset.rail;
    const part = parts.find((b) => b.dataset.rail === wanted) ?? parts[0];
    if (part) this.showPart(part.dataset.rail!);
    else this.drawThumbnails();
  }

  /** Shows one part of the open tab: its tiles on one side, its sliders and colors on the other. */
  private showPart(id: string): void {
    this.railAt.set(this.activeCategory, id);
    for (const b of this.rail.querySelectorAll<HTMLElement>('.cd-rail-btn')) {
      const on = b.dataset.rail === id;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
      if (on) this.rail.scrollLeft = b.offsetLeft - this.rail.offsetLeft - (this.rail.clientWidth - b.offsetWidth) / 2;
    }
    for (const section of this.body.querySelectorAll<HTMLElement>('[data-part-of]')) section.classList.toggle('is-away', section.dataset.partOf !== id);
    this.presets.scrollTop = this.params.scrollTop = 0;
    this.markEmpty();
    this.drawThumbnails();
  }

  private markEmpty(): void {
    const shows = (side: HTMLElement) => [...side.children].some((c) => !c.classList.contains('is-away'));
    this.presets.classList.toggle('is-empty', !shows(this.presets));
    this.params.classList.toggle('is-empty', !shows(this.params));
  }

  /** Puts sections on the open tab, sliders and colors under Parameters. With a part, they show when it is picked on the rail. */
  private put(part: RailPart | null, ...sections: HTMLElement[]): void {
    if (part && !this.rail.querySelector(`[data-rail="${part.id}"]`)) {
      const b = button('', () => this.showPart(part.id), 'cd-rail-btn');
      b.append(partIcon(part.id), el('span', {}, [part.label]));
      b.dataset.rail = part.id;
      b.dataset.page = part.page;
      b.title = part.label;
      this.rail.appendChild(b);
    }
    for (const section of sections) {
      if (part) section.dataset.partOf = part.id;
      (section.matches('.cd-shape, .cd-tints, .cd-shape-head') ? this.params : this.presets).appendChild(section);
    }
  }

  private addPage(page: string): void {
    if (page === OUTFITS_TAB) {
      this.outfits = new OutfitsSection(this.store, { onList: () => this.queueThumbnails(), say: (text, isError) => this.setStatus(text, isError) });
      return this.put({ id: 'outfits', label: 'Outfits', page }, this.outfits.element);
    }
    if (page === POSES_TAB) return this.put({ id: 'poses', label: 'Poses', page }, ...this.poseSections(this.options.poses ?? []));
    if (page === SKIN_TAB) {
      this.skinPanel = new SkinPanel(this.store, this.options.skin!, this.stage, () => this.renderer, this.lockButton(['skin'], 'the skin details'));
      return this.put({ id: 'skin', label: 'Skin', page }, this.skinPanel.element);
    }
    if (page === SHAPE_TAB) return this.addShape();
    if (page === STATS_TAB) return this.put({ id: 'stats', label: 'Stats', page }, this.statsSection(this.stats!));
    if (page === PERSONALITY_TAB) return this.put({ id: 'personality', label: 'Personality', page }, this.personalitySection(this.personality!));

    const face = this.options.face;
    const faceTab = !!face && page === (face.category ?? 'face');
    const category = this.registry.categories.find((c) => c.id === page);
    const slots = this.registry.slotsIn(page);
    const sets = this.registry.sets.filter((s) => s.category === page);
    if (sets.length) this.put({ id: `sets.${page}`, label: 'Sets', page }, this.setSection(sets));
    if (faceTab) this.put({ id: 'expression', label: 'Expression', page }, this.expressionSection(face));
    for (const slot of slots) {
      const part = { id: slot.id, label: slot.label, page };
      this.put(part, this.slotSection(slot));
      if (slot.tintChannels?.length) this.put(part, this.tintSection(slot.tintChannels));
    }
    if (slots.some((s) => this.registry.partsFor(s.id).some((p) => p.pieces))) this.put({ id: `pieces.${page}`, label: 'Pieces', page }, this.piecesSection(slots));
    this.addSliders((this.options.shape ?? []).filter((d) => d.category === page), page, page);
    if (faceTab) this.put({ id: 'paint', label: 'Paint', page }, this.paintSection());
    const locks = this.categoryLocks(page);
    if (category && locks.length > 2) this.put(null, this.lockAll(category.label, faceTab ? [...locks, 'expression'] : locks));
  }

  private clearBody(): void {
    this.presets.replaceChildren();
    this.params.replaceChildren();
    this.rail.replaceChildren();
    this.outfits = null;
    this.skinPanel?.destroy();
    this.skinPanel = null;
    this.paintCanvas = null;
    this.paintBg = null;
  }

  // -------------------------------------------------------------- search and favorites

  private markFinder(): void {
    this.favoritesButton.classList.toggle('is-selected', this.onlyFavorites);
    this.favoritesButton.setAttribute('aria-pressed', String(this.onlyFavorites));
  }

  /** Shows what the search and the favorites filter leave, from every tab at once. */
  private find(): void {
    const query = this.search.value.trim();
    if (!query && !this.onlyFavorites) return this.showCategory(this.activeCategory);
    this.markFinder();
    for (const tab of this.tabs.querySelectorAll<HTMLElement>('.cd-tab')) {
      tab.classList.remove('is-active');
      tab.setAttribute('aria-selected', 'false');
    }
    this.clearBody();
    this.rail.hidden = true;
    const { favorites } = this.prefs;
    const liked = (id: string) => !this.onlyFavorites || favorites.has(id);
    for (const category of this.registry.categories) {
      const sets = this.onlyFavorites ? [] : this.registry.sets.filter((s) => s.category === category.id && matches(query, s.label, 'set'));
      if (sets.length) this.put(null, this.setSection(sets));
      for (const slot of this.registry.slotsIn(category.id)) {
        const found = this.registry.partsFor(slot.id).filter((p) => liked(p.id) && matches(query, p.label, slot.groups?.find((g) => g.id === p.group)?.label ?? '', slot.label, category.label, ...(p.tags ?? [])));
        if (found.length) this.put(null, this.slotSection(slot, found.map((p) => p.id)));
      }
    }
    const poses = (this.options.poses ?? []).filter((p) => liked(`pose:${p.id}`) && matches(query, p.label, p.group, 'pose'));
    this.put(null, ...this.poseSections(poses, false));
    if (query && !this.onlyFavorites) {
      const channels = this.registry.tintChannels.filter((c) => this.registry.slots.some((s) => s.tintChannels?.includes(c.id)) && matches(query, c.label, 'color'));
      if (channels.length) this.put(null, this.tintSection(channels.map((c) => c.id)));
      const sliders = (this.options.shape ?? []).filter((d) => matches(query, d.label, d.group));
      if (sliders.length) this.put(null, el('section', { class: 'cd-section cd-shape' }, [el('h3', {}, ['Sliders']), ...sliders.map((d) => this.sliderRow(d))]));
    }
    const skin = this.onlyFavorites || !this.store.skin ? [] : [
      ...this.store.skin.designs.map((d) => ({ label: d.label, found: matches(query, d.label, d.kind, 'skin') })),
      ...this.store.skin.makeup.map((m) => ({ label: m.label, found: matches(query, m.label, 'makeup', 'skin') })),
    ].filter((s) => s.found);
    if (skin.length && this.options.skin) {
      const chips = skin.map(({ label }) => button(label, () => this.showCategory(SKIN_TAB), 'cd-chip'));
      this.put(null, el('section', { class: 'cd-section' }, [el('h3', {}, ['On the Skin tab']), el('div', { class: 'cd-chips' }, chips)]));
    }
    if (!this.presets.childElementCount && !this.params.childElementCount) {
      this.put(null, el('p', { class: 'cd-dialog-hint cd-nothing' }, [
        query ? `Nothing${this.onlyFavorites ? ' in your favorites' : ''} matches “${query}”.` : 'No favorites yet. Tap the star on an option to keep it here.',
      ]));
    }
    this.presets.scrollTop = this.params.scrollTop = 0;
    this.markEmpty();
    this.syncSelection();
    this.markSliders();
    this.markPoses();
    this.queueThumbnails();
  }

  /** A tile with its star. */
  private option(tile: HTMLElement, id: string | null, label: string): HTMLElement {
    const box = el('div', { class: 'cd-option' }, [tile]);
    if (!id) return box;
    const star = button('', () => {
      const { favorites } = this.prefs;
      if (!favorites.delete(id)) favorites.add(id);
      savePrefs(this.storageKey(), this.prefs);
      mark();
    }, 'cd-star');
    star.append(icon('star'));
    star.dataset.favorite = id;
    const mark = () => {
      const on = this.prefs.favorites.has(id);
      star.classList.toggle('is-on', on);
      star.setAttribute('aria-pressed', String(on));
      star.setAttribute('aria-label', `Favorite: ${label}`);
      star.title = on ? 'Remove from favorites' : 'Add to favorites';
    };
    mark();
    box.appendChild(star);
    return box;
  }

  // -------------------------------------------------------------- locks

  /** What Randomize could change on a tab: its slots and the colors it shows. */
  private categoryLocks(id: string): LockId[] {
    const slots = this.registry.slotsIn(id);
    const channels = [...new Set(slots.flatMap((s) => s.tintChannels ?? []))];
    const sliders = this.options.shape?.some((d) => d.category === id) ? [shapeLock(id)] : [];
    return [...slots.map((s) => slotLock(s.id)), ...sliders, ...channels.map(tintLock)];
  }

  private toggleLocks(ids: readonly LockId[]): void {
    const { locks } = this.prefs;
    const on = !ids.every((id) => locks.has(id));
    for (const id of ids) {
      if (on) locks.add(id);
      else locks.delete(id);
    }
    savePrefs(this.storageKey(), this.prefs);
    this.syncLocks();
  }

  private lockButton(ids: readonly LockId[], label: string): HTMLButtonElement {
    const b = button('', () => this.toggleLocks(ids), 'cd-lock');
    b.append(icon('lock'), icon('unlock'));
    b.dataset.locks = ids.join(' ');
    b.setAttribute('aria-label', `Keep ${label} when randomizing`);
    this.markLock(b);
    return b;
  }

  private lockAll(label: string, ids: readonly LockId[]): HTMLElement {
    const b = this.lockButton(ids, `everything in ${label}`);
    b.classList.add('cd-lock-all');
    b.append(el('span', {}, [`Keep all of ${label}`]));
    return b;
  }

  private markLock(b: HTMLElement): void {
    const on = b.dataset.locks!.split(' ').every((id) => this.prefs.locks.has(id as LockId));
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Randomize keeps this' : 'Randomize may change this';
  }

  private syncLocks(): void {
    for (const b of this.body.querySelectorAll<HTMLElement>('.cd-lock')) this.markLock(b);
    const count = this.prefs.locks.size;
    this.lockLine.hidden = !count;
    this.lockLine.replaceChildren(
      icon('lock'),
      el('span', {}, [`Randomize keeps ${count} locked ${count === 1 ? 'thing' : 'things'}.`]),
      button('Unlock all', () => {
        this.prefs.locks.clear();
        savePrefs(this.storageKey(), this.prefs);
        this.syncLocks();
      }, 'cd-options-reset'),
    );
  }

  private heading(label: string, locks: readonly LockId[]): HTMLElement {
    return el('div', { class: 'cd-heading' }, [el('h3', {}, [label]), this.lockButton(locks, label)]);
  }

  // -------------------------------------------------------------- poses

  /** `all`: the Poses tab itself, which can also go back to standing. */
  private poseSections(poses: readonly PoseDef[], all = true): HTMLElement[] {
    const sections = [...new Set(poses.map((p) => p.group))].map((group, i) => {
      const grid = el('div', { class: 'cd-grid', role: 'group', 'aria-label': all ? group : `Poses: ${group}` });
      grid.addEventListener('keydown', (event) => moveFocus(grid, event));
      if (all && i === 0) grid.appendChild(this.poseTile(null, 'Relaxed'));
      for (const pose of poses.filter((p) => p.group === group)) grid.appendChild(this.poseTile(pose.id, pose.label));
      return el('section', { class: 'cd-section' }, [el('h3', {}, [all ? group : `Poses: ${group}`]), grid]);
    });
    if (sections.length) sections[0]!.prepend(el('p', { class: 'cd-dialog-hint cd-pose-note' }, ['This view shows no poses. They show in the 3D views and in 2D.']));
    return sections;
  }

  private poseTile(id: PoseId | null, label: string): HTMLElement {
    const picture = el('canvas', { class: 'cd-look', width: '144', height: '180' });
    picture.dataset.pose = id ?? '';
    const tile = button('', () => this.store.setPose(id), 'cd-tile');
    tile.dataset.pose = id ?? '';
    tile.title = label;
    tile.append(picture, el('span', { class: 'cd-tile-label' }, [label]));
    return this.option(tile, id && `pose:${id}`, label);
  }

  /** Says so when the open view can't show poses. The choice still saves with the character. */
  private markPoses(): void {
    const note = this.body.querySelector<HTMLElement>('.cd-pose-note');
    if (note) note.hidden = this.renderer?.poses !== false;
  }

  /** One-tap sets: each fills several slots at once. */
  private setSection(sets: PartSetDef[]): HTMLElement {
    const row = el('div', { class: 'cd-chips' });
    for (const set of sets) {
      const chip = button(set.label, () => this.store.applySet(set.id), 'cd-chip');
      chip.dataset.set = set.id;
      row.appendChild(chip);
    }
    return el('section', { class: 'cd-section' }, [el('h3', {}, ['Sets']), row]);
  }

  /** A switch for every piece of the parts in these slots, a row per kind: left and right elbow, left and right knee... */
  private piecesSection(slots: SlotDef[]): HTMLElement {
    const section = el('section', { class: 'cd-section cd-pieces' }, [
      el('h3', {}, ['Pieces']),
      el('p', { class: 'cd-dialog-hint' }, ['Tap to put on or take off. Left and right are the character’s own.']),
    ]);
    for (const slot of slots) {
      for (const part of this.registry.partsFor(slot.id)) {
        const rows = new Map<string, HTMLElement>();
        for (const piece of part.pieces ?? []) {
          const group = piece.group ?? slot.label;
          let chips = rows.get(group);
          if (!chips) {
            rows.set(group, (chips = el('div', { class: 'cd-chips', role: 'group', 'aria-label': group })));
            const row = el('div', { class: 'cd-piece-row' }, [el('span', { class: 'cd-tint-label' }, [group]), chips]);
            row.dataset.slot = slot.id;
            row.dataset.part = part.id;
            section.appendChild(row);
          }
          const chip = button(piece.label, () => this.store.setPiece(piece.id, !wearsPiece(this.registry, this.store.get(), piece.id)), 'cd-chip');
          chip.dataset.piece = piece.id;
          chip.setAttribute('aria-label', piece.label.includes(group) ? piece.label : `${group}: ${piece.label}`);
          chips.appendChild(chip);
        }
      }
    }
    return section;
  }

  private syncPieces(): void {
    const character = this.store.get();
    for (const row of this.body.querySelectorAll<HTMLElement>('.cd-piece-row')) {
      // The part that is on, or the first one the slot could have.
      const slot = row.dataset.slot!;
      const shown = character.parts[slot] ?? this.registry.partsFor(slot).find((p) => p.pieces)?.id;
      row.hidden = row.dataset.part !== shown;
    }
    for (const chip of this.body.querySelectorAll<HTMLElement>('.cd-chip[data-piece]')) {
      const on = wearsPiece(this.registry, character, chip.dataset.piece!);
      chip.classList.toggle('is-selected', on);
      chip.setAttribute('aria-pressed', String(on));
    }
  }

  /** `only`: parts a search found; without it, all of them and None. */
  private slotSection(slot: SlotDef, only?: readonly PartId[]): HTMLElement {
    const grid = el('div', { class: 'cd-grid', role: 'radiogroup', 'aria-label': slot.label });
    grid.addEventListener('keydown', (event) => moveFocus(grid, event));
    // A search shows the parts of every group side by side.
    const switcher = !only && slot.groups ? this.groupSwitch(slot, slot.groups) : null;
    const options: (PartId | null)[] = only ? [...only] : [
      ...(slot.optional ? [null] : []),
      ...this.registry.partsFor(slot.id).map((p) => p.id),
    ];
    for (const partId of options) {
      const def = partId ? this.registry.part(partId) : undefined;
      const group = def && slot.groups?.find((g) => g.id === def.group);
      const label = partId ? [only && group?.label, def?.label ?? partId].filter(Boolean).join(' ') : 'None';
      const tile = button('', () => this.store.setPart(slot.id, partId), 'cd-tile');
      tile.setAttribute('role', 'radio');
      tile.dataset.slot = slot.id;
      tile.dataset.part = partId ?? '';
      if (group && !only) tile.dataset.group = group.id;
      tile.title = label;
      if (partId) {
        const canvas = el('canvas', { class: 'cd-thumb', width: String(THUMB_SIZE), height: String(THUMB_SIZE) });
        tile.appendChild(canvas);
      } else {
        tile.appendChild(el('span', { class: 'cd-thumb cd-thumb-empty' }, [partId ? '' : '∅']));
      }
      tile.appendChild(el('span', { class: 'cd-tile-label' }, [label]));
      grid.appendChild(this.option(tile, partId, label));
    }
    return el('section', { class: 'cd-section' }, [this.heading(slot.label, [slotLock(slot.id)]), ...(switcher ? [switcher] : []), grid]);
  }

  /** Buttons for the groups of a slot. Another group puts on its part with the same label: a broad man becomes a broad woman. */
  private groupSwitch(slot: SlotDef, groups: PartGroupDef[]): HTMLElement {
    const row = el('div', { class: 'cd-chips cd-groups', role: 'radiogroup', 'aria-label': `${slot.label} group` });
    row.addEventListener('keydown', (event) => moveFocus(row, event));
    for (const group of groups) {
      const chip = button(group.label, () => {
        const worn = this.registry.part(this.store.get().parts[slot.id] ?? '');
        if (worn?.group === group.id) return;
        const parts = this.registry.partsFor(slot.id).filter((p) => p.group === group.id);
        const like = (id: PartId | undefined) => parts.find((p) => p.id === id);
        const next = (worn?.id === slot.defaultPart ? like(group.preferred) : undefined) ?? parts.find((p) => p.label === worn?.label) ?? like(slot.defaultPart) ?? parts[0];
        if (next) this.store.setPart(slot.id, next.id);
      }, 'cd-chip');
      chip.setAttribute('role', 'radio');
      chip.dataset.groupSlot = slot.id;
      chip.dataset.group = group.id;
      row.appendChild(chip);
    }
    return row;
  }

  private tintSection(channels: TintChannelId[]): HTMLElement {
    const section = el('section', { class: 'cd-section cd-tints' }, [el('h3', {}, ['Colors'])]);
    for (const channelId of channels) {
      const channel = this.registry.channel(channelId);
      if (!channel) continue;
      const row = el('div', { class: 'cd-tint-row' }, [el('span', { class: 'cd-tint-label' }, [channel.label])]);
      const swatches = el('div', { class: 'cd-swatches' });
      swatches.dataset.swatches = channelId;
      const picker = el('input', { type: 'color', class: 'cd-picker', 'aria-label': `${channel.label} custom color` });
      picker.dataset.channel = channelId;
      picker.addEventListener('input', () => this.store.setTint(channelId, picker.value));
      swatches.appendChild(picker);
      row.append(swatches, this.lockButton([tintLock(channelId)], `the ${channel.label.toLowerCase()} color`));
      section.appendChild(row);
    }
    return section;
  }

  /** Fills in a color row's swatches; they change with parts that bring their own (races). */
  private syncSwatches(): void {
    for (const row of this.body.querySelectorAll<HTMLElement>('.cd-swatches[data-swatches]')) {
      const channelId = row.dataset.swatches!;
      const palette = this.registry.paletteFor(channelId, this.store.get().parts);
      if (row.dataset.palette === palette.join()) continue;
      row.dataset.palette = palette.join();
      for (const old of row.querySelectorAll('.cd-swatch')) old.remove();
      row.prepend(...palette.map((color) => {
        const swatch = button('', () => this.store.setTint(channelId, color), 'cd-swatch');
        swatch.style.background = color;
        swatch.dataset.channel = channelId;
        swatch.dataset.color = color;
        swatch.title = color;
        swatch.setAttribute('aria-label', `${this.registry.channel(channelId)?.label ?? channelId} ${color}`);
        return swatch;
      }));
    }
  }

  /** Moves the camera to the face, or back to the whole figure. */
  setCloseUp(on: boolean): void {
    this.close = on;
    this.closeUp.classList.toggle('is-active', on);
    this.closeUp.setAttribute('aria-pressed', String(on));
    this.renderer?.focus?.(on ? 'head' : 'body');
  }

  private addShape(): void {
    const defs = (this.options.shape ?? []).filter((d) => !d.category);
    this.addSliders(defs, SHAPE_TAB);
    if (this.options.scans) {
      this.put({ id: 'scan', label: 'Face scan', page: SHAPE_TAB }, el('section', { class: 'cd-section cd-scans' }));
      void this.refreshScans();
    }
    if (!defs.length) return;
    this.put(null, el('div', { class: 'cd-roll-head cd-shape-head' }, [
      el('h3', {}, ['Whole face']),
      this.lockButton(['shape'], 'the face shape'),
      button('Reset face', () => this.store.resetShape(), 'cd-btn cd-btn-small'),
    ]));
  }

  /** `category`: the tab they are on, which gives them a lock and a reset of their own. */
  private addSliders(defs: ShapeSliderDef[], page: string, category?: string): void {
    // Sliders of a part go with its tiles, where those are on the same tab.
    const home = (def: ShapeSliderDef) => (def.slot && this.rail.querySelector(`[data-rail="${def.slot}"]`) ? def.slot : `shape.${def.group}`);
    for (const id of [...new Set(defs.map(home))]) {
      const own = defs.filter((d) => home(d) === id);
      const { group } = own[0]!;
      const name = group.toLowerCase();
      const title = el('h3', {}, [group]);
      const head = category
        ? el('div', { class: 'cd-roll-head' }, [title, this.lockButton([shapeLock(category)], `the ${name}`), button(`Reset ${name}`, () => this.store.resetShape(category), 'cd-btn cd-btn-small')])
        : title;
      this.put({ id, label: group, page }, el('section', { class: 'cd-section cd-shape' }, [head, ...own.map((d) => this.sliderRow(d))]));
      const values = category ? [] : (this.options.shapePresets ?? []).filter((p) => p.group === group);
      if (values.length && id === `shape.${group}`) this.put({ id, label: group, page }, this.shapePresetSection(group, own, values));
    }
  }

  /** Ready-made slider settings for one part of the face. */
  private shapePresetSection(group: string, defs: ShapeSliderDef[], presets: ShapePresetDef[]): HTMLElement {
    const row = el('div', { class: 'cd-chips' });
    for (const preset of [{ group, label: 'Plain', values: {} as Record<string, number> }, ...presets]) {
      row.appendChild(button(preset.label, () => {
        for (const { id } of defs) this.store.setShape(id, preset.values[id] ?? 0);
      }, 'cd-chip'));
    }
    return el('section', { class: 'cd-section' }, [el('h3', {}, [group]), row]);
  }

  private sliderRow(def: ShapeSliderDef): HTMLElement {
    const min = String(def.min ?? -1);
    const input = el('input', { type: 'range', class: 'cd-shape-slider', min, max: '1', step: '0.01', 'aria-label': def.label });
    input.dataset.shape = def.id;
    input.addEventListener('input', () => {
      const value = Number(input.value);
      this.store.setShape(def.id, Math.abs(value) < 0.03 ? 0 : value); // easy to land on the middle
    });
    input.addEventListener('dblclick', () => this.store.setShape(def.id, 0));
    const number = el('input', { type: 'number', class: 'cd-shape-value', min, max: '1', step: '0.01', 'aria-label': `${def.label}, number` });
    number.dataset.shape = def.id;
    number.addEventListener('change', () => {
      this.store.setShape(def.id, Number(number.value) || 0);
      number.value = (this.store.get().shape?.[def.id] ?? 0).toFixed(2); // a number past the end is brought back
    });
    const row = el('div', { class: 'cd-shape-row' }, [el('span', {}, [def.label]), number, input]);
    if (def.looks) row.dataset.looks = def.looks.join(' ');
    return row;
  }

  /** Dims sliders the open view can't show. They still save with the character. */
  private markSliders(): void {
    const label = (id: string) => this.options.renderers.find((r) => r.id === id)?.label ?? id;
    for (const row of this.body.querySelectorAll<HTMLElement>('.cd-shape-row[data-looks]')) {
      const looks = row.dataset.looks!.split(' ');
      const off = !!this.rendererId && !looks.includes(this.rendererId);
      row.classList.toggle('is-off', off);
      row.title = off ? `Shows in ${looks.map(label).join(' and ')}` : '';
    }
  }

  private syncShape(): void {
    const shape = this.store.get().shape ?? {};
    for (const input of this.body.querySelectorAll<HTMLInputElement>('.cd-shape-slider')) {
      const value = shape[input.dataset.shape!] ?? 0;
      if (Math.abs(Number(input.value) - value) > 0.031 || (value === 0 && document.activeElement !== input)) input.value = String(value);
    }
    for (const input of this.body.querySelectorAll<HTMLInputElement>('.cd-shape-value')) {
      if (document.activeElement !== input) input.value = (shape[input.dataset.shape!] ?? 0).toFixed(2);
    }
    const on = this.store.get().likeness;
    for (const chip of this.body.querySelectorAll<HTMLElement>('.cd-chip[data-scan]')) {
      const selected = chip.dataset.scan === (on?.id ?? '');
      chip.classList.toggle('is-selected', selected);
      chip.setAttribute('aria-checked', String(selected));
    }
    const hair = this.body.querySelector<HTMLInputElement>('.cd-scan-hair');
    if (hair) {
      hair.checked = on?.hair !== false;
      hair.parentElement!.hidden = !on;
    }
    const forget = this.body.querySelector<HTMLElement>('.cd-scan-forget');
    if (forget) forget.hidden = !on;
    const missing = this.body.querySelector<HTMLElement>('.cd-scan-missing');
    if (missing) {
      missing.hidden = !on || this.scanList.some((s) => s.id === on.id);
      missing.textContent = on ? `This character wears “${on.name}”, which is not in this browser. Add its file to see it.` : '';
    }
  }

  private async refreshScans(): Promise<void> {
    const scans = this.options.scans;
    if (!scans) return;
    try {
      this.scanList = await scans.list();
    } catch (error) {
      this.setStatus(`Couldn't read face scans: ${message(error)}`, true);
    }
    const section = this.body.querySelector<HTMLElement>('.cd-scans');
    if (!section) return;
    const row = el('div', { class: 'cd-chips', role: 'radiogroup', 'aria-label': 'Face' });
    const chip = (id: string, label: string, pick: () => void) => {
      const c = button(label, pick, 'cd-chip');
      c.setAttribute('role', 'radio');
      c.dataset.scan = id;
      row.appendChild(c);
    };
    chip('', 'Sliders only', () => this.store.setLikeness(null));
    for (const scan of this.scanList) chip(scan.id, scan.name, () => this.wearScan(scan));
    const hair = el('input', { type: 'checkbox', class: 'cd-scan-hair' });
    hair.addEventListener('change', () => {
      const on = this.store.get().likeness;
      if (on) this.store.setLikeness({ id: on.id, name: on.name, ...(hair.checked ? {} : { hair: false }) });
    });
    const missing = el('p', { class: 'cd-dialog-hint cd-scan-missing' });
    section.replaceChildren(
      el('h3', {}, ['Face scan']),
      row,
      ...(scans.hair ? [el('label', { class: 'cd-paint-tool' }, [hair, ' Use the scan’s own hair and beard'])] : []),
      missing,
      el('div', { class: 'cd-actions' }, [
        button('Add scan file', () => this.scanInput.click(), 'cd-btn cd-btn-small'),
        ...(this.scanList.length ? [button('Forget this scan', () => void this.forgetScan(), 'cd-btn cd-btn-small cd-scan-forget')] : []),
      ]),
      el('p', { class: 'cd-dialog-hint' }, ['Scans you add stay in this browser. Exported characters only carry the scan’s name.']),
    );
    this.syncShape();
  }

  /** Puts a scan on, with the parts and colors that suit it in the other views. */
  private wearScan(scan: ScanInfo): void {
    const parts = Object.entries(scan.defaults?.parts ?? {}).filter(([slot, part]) => part === null || this.registry.part(part)?.slot === slot);
    const tints = Object.entries(scan.defaults?.tints ?? {}).filter(([channel, color]) => this.registry.channel(channel) && /^#[0-9a-f]{6}$/i.test(color));
    const now = this.store.get();
    this.store.set({
      ...now,
      parts: { ...now.parts, ...Object.fromEntries(parts) },
      tints: { ...now.tints, ...Object.fromEntries(tints) },
      shape: Object.fromEntries(Object.entries(now.shape ?? {}).filter(([id]) => this.options.shape?.find((d) => d.id === id)?.category)), // the scan replaces the face, not the body
      likeness: { id: scan.id, name: scan.name },
      updated: new Date().toISOString(),
    });
    const view = this.options.scans?.view;
    if (view) void this.useRenderer(view);
  }

  private async importScan(): Promise<void> {
    const file = this.scanInput.files?.[0];
    this.scanInput.value = '';
    if (!file || !this.options.scans) return;
    try {
      const scan = await this.options.scans.add(await file.text());
      await this.refreshScans();
      this.wearScan(scan);
      this.setStatus(`Added ${scan.name}. It stays in this browser.`);
    } catch (error) {
      this.setStatus(`Couldn't add the scan: ${message(error)}`, true);
    }
  }

  private async forgetScan(): Promise<void> {
    const on = this.store.get().likeness;
    if (!on) return this.setStatus('Pick the scan to forget first.');
    await this.options.scans?.remove(on.id);
    this.store.setLikeness(null);
    await this.refreshScans();
    this.setStatus(`Removed ${on.name} from this browser.`);
  }

  private statsSection(def: StatsDef): HTMLElement {
    const left = el('span', { class: 'cd-stat-left', 'aria-live': 'polite' });
    const section = el('section', { class: 'cd-section cd-stats' }, [
      el('div', { class: 'cd-roll-head' }, [
        el('h3', {}, ['Stats']),
        this.lockButton(['stats'], 'the stats'),
        left,
        button('Reset stats', () => this.store.resetStats(), 'cd-btn cd-btn-small'),
      ]),
      el('p', { class: 'cd-dialog-hint' }, [`Spend ${def.pool} points. Cosmetic only: games show them as flavor.`]),
    ]);
    for (const stat of def.stats) {
      const value = el('output', { class: 'cd-stat-value' });
      value.dataset.stat = stat.id;
      const minus = button('−', () => this.bumpStat(stat.id, -1), 'cd-btn cd-btn-small cd-stat-btn');
      const plus = button('+', () => this.bumpStat(stat.id, 1), 'cd-btn cd-btn-small cd-stat-btn');
      minus.dataset.stat = plus.dataset.stat = stat.id;
      minus.dataset.step = '-1';
      plus.dataset.step = '1';
      minus.setAttribute('aria-label', `Lower ${stat.label}`);
      plus.setAttribute('aria-label', `Raise ${stat.label}`);
      const row = el('div', { class: 'cd-stat-row', title: stat.description ?? '' }, [
        el('strong', { class: 'cd-stat-abbr' }, [stat.abbr]),
        el('span', { class: 'cd-stat-label' }, [stat.label]),
        minus,
        value,
        plus,
      ]);
      section.appendChild(row);
    }
    return section;
  }

  private bumpStat(stat: string, step: number): void {
    const def = this.stats;
    if (!def) return;
    const values = this.store.get().stats ?? defaultStats(def);
    const next = (values[stat] ?? def.base) + step;
    if (canSetStat(def, values, stat, next)) this.store.setStat(stat, next);
  }

  private syncStats(): void {
    const def = this.stats;
    if (!def) return;
    const values = this.store.get().stats ?? defaultStats(def);
    const left = this.body.querySelector<HTMLElement>('.cd-stat-left');
    if (left) {
      const points = remainingPoints(def, values);
      left.textContent = `${points} point${points === 1 ? '' : 's'} left`;
      left.classList.toggle('is-error', points < 0);
    }
    for (const out of this.body.querySelectorAll<HTMLElement>('.cd-stat-value')) {
      out.textContent = String(values[out.dataset.stat!] ?? def.base);
    }
    for (const b of this.body.querySelectorAll<HTMLButtonElement>('.cd-stat-btn')) {
      const stat = b.dataset.stat!;
      b.disabled = !canSetStat(def, values, stat, (values[stat] ?? def.base) + Number(b.dataset.step));
    }
  }

  private expressionSection(face: FaceOptions): HTMLElement {
    const grid = el('div', { class: 'cd-chips', role: 'radiogroup', 'aria-label': 'Expression' });
    for (const expression of face.expressions) {
      const chip = button(expression.label, () => this.store.setExpression(expression.id), 'cd-chip');
      chip.setAttribute('role', 'radio');
      chip.dataset.expression = expression.id;
      grid.appendChild(chip);
    }
    return el('section', { class: 'cd-section' }, [this.heading('Default expression', ['expression']), grid]);
  }

  private paintSection(): HTMLElement {
    const bg = el('canvas', { class: 'cd-paint-bg', width: String(PAINT_SIZE * 2), height: String(PAINT_SIZE * 2) });
    const layer = el('canvas', {
      class: 'cd-paint-layer',
      width: String(PAINT_SIZE),
      height: String(PAINT_SIZE),
      'aria-label': 'Face paint canvas',
    });
    this.paintBg = bg;
    this.paintCanvas = layer;
    const color = el('input', { type: 'color', class: 'cd-picker', value: '#c0392b', 'aria-label': 'Paint color' });
    const size = el('input', { type: 'range', min: '2', max: '28', value: '6', class: 'cd-paint-size', 'aria-label': 'Brush size' });
    const erase = el('input', { type: 'checkbox', class: 'cd-paint-erase', 'aria-label': 'Eraser' });
    const tools = el('div', { class: 'cd-paint-tools' }, [
      color,
      el('label', { class: 'cd-paint-tool' }, ['Size ', size]),
      el('label', { class: 'cd-paint-tool' }, [erase, ' Eraser']),
      button('Clear paint', () => {
        const ctx = layer.getContext('2d');
        ctx?.clearRect(0, 0, PAINT_SIZE, PAINT_SIZE);
        this.paintCommitted = undefined;
        this.store.setPaint(null);
      }, 'cd-btn cd-btn-small'),
    ]);

    let last: { x: number; y: number } | null = null;
    const point = (event: PointerEvent) => {
      const rect = layer.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * PAINT_SIZE,
        y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * PAINT_SIZE,
      };
    };
    const stroke = (to: { x: number; y: number }) => {
      const ctx = layer.getContext('2d');
      if (!ctx || !last) return;
      ctx.globalCompositeOperation = erase.checked ? 'destination-out' : 'source-over';
      ctx.strokeStyle = color.value;
      ctx.lineWidth = Number(size.value);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(to.x + 0.01, to.y);
      ctx.stroke();
      last = to;
    };
    layer.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      layer.setPointerCapture?.(event.pointerId);
      last = point(event);
      stroke(last);
    });
    layer.addEventListener('pointermove', (event) => {
      if (last) stroke(point(event));
    });
    const end = () => {
      if (!last) return;
      last = null;
      this.commitPaint();
    };
    layer.addEventListener('pointerup', end);
    layer.addEventListener('pointercancel', end);

    const section = el('section', { class: 'cd-section cd-paint' }, [
      el('h3', {}, ['Face paint']),
      el('p', { class: 'cd-dialog-hint' }, ['Paint over the face decals: freckles, scars, war paint. Saved with the character.']),
      el('div', { class: 'cd-paint-stage' }, [bg, layer]),
      tools,
    ]);
    this.loadPaint(true);
    return section;
  }

  /** Reads the paint canvas into the store. */
  private commitPaint(): void {
    const layer = this.paintCanvas;
    const ctx = layer?.getContext('2d');
    if (!layer || !ctx) return;
    const pixels = ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE).data;
    let empty = true;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i]) {
        empty = false;
        break;
      }
    }
    const url = empty ? null : layer.toDataURL('image/png');
    if (url && url.length > MAX_PAINT_LENGTH) {
      this.setStatus('Face paint is too detailed to save. Clear some of it.', true);
      return;
    }
    this.paintCommitted = url ?? undefined;
    this.store.setPaint(url);
  }

  /** Puts the stored paint on the paint canvas when it changed outside the editor (import, reset). */
  private loadPaint(force = false): void {
    const layer = this.paintCanvas;
    const paint = this.store.get().face?.paint;
    if (!layer || (!force && paint === this.paintCommitted)) return;
    this.paintCommitted = paint;
    const ctx = layer.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, PAINT_SIZE, PAINT_SIZE);
    if (!paint) return;
    const image = new Image();
    image.onload = () => {
      if (this.paintCanvas !== layer || this.store.get().face?.paint !== paint) return;
      ctx.clearRect(0, 0, PAINT_SIZE, PAINT_SIZE);
      ctx.drawImage(image, 0, 0, PAINT_SIZE, PAINT_SIZE);
    };
    image.src = paint;
  }

  private syncFace(): void {
    const face = this.options.face;
    if (!face) return;
    const character = this.store.get();
    const current = character.face?.expression;
    for (const chip of this.body.querySelectorAll<HTMLElement>('.cd-chip[data-expression]')) {
      const selected = chip.dataset.expression === current;
      chip.classList.toggle('is-selected', selected);
      chip.setAttribute('aria-checked', String(selected));
    }
    const ctx = this.paintBg?.getContext('2d');
    if (ctx && this.paintBg) {
      ctx.clearRect(0, 0, this.paintBg.width, this.paintBg.height);
      face.draw(ctx, character, { background: true });
    }
    this.loadPaint();
  }

  private personalitySection(def: PersonalityDef): HTMLElement {
    const section = el('section', { class: 'cd-section cd-personality' }, [
      el('div', { class: 'cd-roll-head' }, [
        el('h3', {}, ['Roll tables']),
        this.lockButton(['personality'], 'the personality'),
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
      el('div', { class: 'cd-roll-label' }, [el('strong', {}, [table.label]), die, reroll]),
      select,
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
    this.syncStats();
    this.syncShape();
    this.syncFace();
    this.syncSwatches();
    this.syncPieces();
    this.outfitRow.sync();
    this.outfits?.sync();
    this.skinPanel?.sync();
    const character = this.store.get();
    for (const tile of this.body.querySelectorAll<HTMLElement>('.cd-tile[data-pose]')) {
      const selected = tile.dataset.pose === (character.pose ?? '');
      tile.classList.toggle('is-selected', selected);
      tile.setAttribute('aria-pressed', String(selected));
    }
    for (const tile of this.body.querySelectorAll<HTMLElement>('.cd-tile[data-slot]')) {
      const slot = tile.dataset.slot!;
      const selected = (character.parts[slot] ?? '') === tile.dataset.part;
      tile.classList.toggle('is-selected', selected);
      const { group } = tile.dataset;
      if (group) tile.hidden = tile.parentElement!.hidden = group !== this.groupOf(slot); // with its star
      tile.setAttribute('aria-checked', String(selected));
      tile.tabIndex = selected ? 0 : -1;
    }
    for (const chip of this.body.querySelectorAll<HTMLElement>('.cd-chip[data-group-slot]')) {
      const on = this.groupOf(chip.dataset.groupSlot!) === chip.dataset.group;
      chip.classList.toggle('is-selected', on);
      chip.setAttribute('aria-checked', String(on));
      chip.tabIndex = on ? 0 : -1;
    }
    for (const chip of this.body.querySelectorAll<HTMLElement>('.cd-chip[data-set]')) {
      const worn = wearsSet(this.registry, character, chip.dataset.set!);
      chip.classList.toggle('is-selected', worn);
      chip.setAttribute('aria-pressed', String(worn));
    }
    for (const swatch of this.body.querySelectorAll<HTMLElement>('.cd-swatch[data-channel]')) {
      swatch.classList.toggle('is-selected', character.tints[swatch.dataset.channel!] === swatch.dataset.color);
    }
    for (const picker of this.body.querySelectorAll<HTMLInputElement>('.cd-picker')) {
      const value = character.tints[picker.dataset.channel!];
      if (value && picker.value !== value) picker.value = value;
    }
  }

  /** The group a slot shows: that of the part in it, or the first. */
  private groupOf(slot: SlotId): string | undefined {
    return this.registry.part(this.store.get().parts[slot] ?? '')?.group ?? this.registry.slot(slot)?.groups?.[0]?.id;
  }

  private syncName(): void {
    const name = this.store.get().name;
    if (document.activeElement !== this.nameInput && this.nameInput.value !== name) this.nameInput.value = name;
  }

  private dropIcons(): void {
    this.iconRun.abort();
    this.icons?.dispose();
    this.icons = undefined;
    this.otherIcons?.then((icons) => icons?.dispose(), () => {});
    this.otherIcons = null;
  }

  private queueThumbnails(): void {
    clearTimeout(this.thumbTimer);
    this.thumbTimer = setTimeout(() => this.drawThumbnails(), 120);
  }

  /** Pictures every option, in the open view's style where it can. Icons it hasn't redrawn yet keep their old picture. */
  private drawThumbnails(): void {
    this.drawCharacters();
    this.iconRun.abort();
    if (this.icons === undefined || this.prefs.collapsed) return;
    const { signal } = (this.iconRun = new AbortController());
    const character = this.store.get();
    const { icons } = this;
    const { thumbnails } = this.options;
    for (const canvas of this.body.querySelectorAll<HTMLCanvasElement>('canvas.cd-thumb')) {
      const tile = canvas.parentElement as HTMLElement;
      if (tile.hidden || canvas.closest('.is-away')) continue; // drawn once they show
      const { slot, part } = tile.dataset as { slot: string; part: string };
      const draw = async () => {
        if (await icons?.draw(canvas, character, slot, part, signal)) return;
        if (!signal.aborted) await thumbnails?.drawThumbnail(canvas, character, slot, part);
      };
      draw().then(
        () => canvas.classList.remove('is-broken'),
        () => canvas.classList.add('is-broken'),
      );
    }
    for (const canvas of this.body.querySelectorAll<HTMLCanvasElement>('canvas.cd-look')) {
      if (canvas.closest('.is-away')) continue;
      const { outfit, pose } = canvas.dataset;
      const { pose: _own, ...standing } = character;
      const shown = outfit !== undefined ? outfitPicture(this.store, outfit) : pose ? { ...standing, pose } : standing;
      const draw = outfit === undefined && this.renderer?.poses === false ? Promise.resolve(false) : (icons?.drawLook?.(canvas, shown, signal) ?? Promise.resolve(false));
      draw.then(
        (drawn) => canvas.classList.toggle('is-broken', !drawn),
        () => canvas.classList.add('is-broken'),
      );
    }
  }

  /** Pictures of characters the open view doesn't show, in the first general view's style. Kept until the view changes. */
  private generalIcons(): Promise<OptionIcons | null> {
    return (this.otherIcons ??= Promise.resolve(this.generalView.create()).then((renderer) => {
      const icons = renderer.icons?.() ?? null;
      renderer.dispose();
      return icons;
    }));
  }

  /** Pictures in the Characters window, in the open view's style. */
  private drawCharacters(): void {
    this.pictureRun.abort();
    if (!this.characters || this.icons === undefined) return;
    const { signal } = (this.pictureRun = new AbortController());
    const shows = this.options.renderers.find((r) => r.id === this.rendererId)?.shows;
    for (const [canvas, character] of this.characters.pictures) {
      const icons = !shows || shows(character) ? Promise.resolve(this.icons) : this.generalIcons();
      icons.then((from) => (signal.aborted ? false : (from?.drawLook?.(canvas, character, signal) ?? false))).then(
        (drawn) => canvas.classList.toggle('is-broken', !drawn),
        () => canvas.classList.add('is-broken'),
      );
    }
  }

  private markView(): void {
    const { note, replaces, gameExport } = this.options.renderers.find((r) => r.id === this.rendererId) ?? {};
    // Sandboxed frames can't save files.
    this.gameButton.hidden = !gameExport || this.options.download === false;
    this.viewNote.textContent = note ?? '';
    this.viewNote.hidden = !note;
    for (const b of this.viewSwitch.querySelectorAll<HTMLElement>('.cd-view-btn')) {
      const active = b.dataset.renderer === (replaces ?? this.rendererId);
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
    this.badge.hidden = true;
    this.setStatus('Exported JSON.');
  }

  /** The window that writes the character, in the open view's look, as files for a game. */
  private async showGameExport(): Promise<void> {
    const { renderer, rendererId: id } = this;
    const option = this.options.renderers.find((r) => r.id === id);
    if (!renderer || !option?.gameExport) return;
    this.gameButton.disabled = true;
    try {
      const source = await option.gameExport(renderer);
      if (this.destroyed || this.renderer !== renderer) return;
      const panel = new GameExportPanel(source, {
        chosen: this.gameChoices.get(option.id),
        onChoose: (choice) => this.gameChoices.set(option.id, choice),
        run: (choice, progress) => source.run(this.store.get(), { ...choice, view: this.panel.options }, progress),
        save: (file) => download(new Blob([file.data], { type: file.name.endsWith('.zip') ? 'application/zip' : 'application/octet-stream' }), file.name),
      });
      this.openDialog(`Export for games: ${option.label}`, panel.elements);
    } catch (error) {
      this.setStatus(`Couldn't open the export: ${message(error)}`, true);
    } finally {
      this.gameButton.disabled = false;
    }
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

  /** The window to load a built-in or saved character, and to save this one. */
  private showCharacters(): void {
    const key = this.storageKey();
    this.nameInput.blur(); // a name being typed counts
    const panel = (this.characters = new CharactersPanel(this.store, {
      presets: this.options.characters ?? [],
      library: key ? new CharacterLibrary(`${key}:characters`, this.registry, () => this.importOptions()) : null,
      importOptions: () => this.importOptions(),
      onLoad: (character, view) => {
        close();
        this.loadCharacter(character, view);
      },
      onFile: () => {
        close();
        if (this.options.download !== false) this.fileInput.click();
        else this.showImportDialog();
      },
      onList: () => this.drawCharacters(),
    }));
    const close = this.openDialog('Characters', [panel.element], () => {
      this.characters = null;
      this.pictureRun.abort();
    });
    this.drawCharacters();
    this.root.querySelector<HTMLElement>('.cd-dialog-head .cd-btn')?.focus({ preventScroll: true });
  }

  private loadCharacter(character: CharacterData, view?: string): void {
    const before = this.store.get().name;
    const personality = character.personality ?? (this.personality && rollPersonality(this.personality, createRng(randomSeed())));
    this.store.set({ ...character, ...(personality ? { personality } : {}) });
    this.badge.hidden = true;
    this.setStatus(`Loaded ${character.name}. Undo brings ${before} back.`);
    const best = view ?? this.viewFor(character);
    if (best && this.options.renderers.some((r) => r.id === best)) void this.useRenderer(best);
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
    if (this.options.models && /\.vrm$/i.test(file.name)) await this.importModel(file, this.options.models);
    else this.importText(await file.text());
  }

  /** Loads a VRM file as a character of its own. */
  private async importModel(file: File, models: ModelOptions): Promise<void> {
    this.setStatus(`Reading ${file.name}…`);
    try {
      const model = await models.add(await file.arrayBuffer());
      this.loadCharacter({ ...createCharacter(this.registry, { name: model.name }), model });
    } catch (error) {
      this.setStatus(`Couldn't load ${file.name}: ${message(error)}`, true);
    }
  }

  private importText(text: string): boolean {
    try {
      const { character, warnings, integrity } = importCharacter(text, this.registry, this.importOptions());
      this.store.set(character);
      const view = this.viewFor(character);
      if (view) void this.useRenderer(view);
      this.badge.hidden = integrity !== 'modified';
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
      if (saved) this.store.set(importCharacter(saved, this.registry, this.importOptions()).character);
    } catch {
      // A broken autosave shouldn't block the designer; start fresh.
    }
  }

  private importOptions() {
    return { personality: this.personality, stats: this.stats, expressions: this.store.expressions, shape: this.store.shape, poses: this.store.poses, skin: this.store.skin };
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

  private restoreView(): ViewOptions {
    const start = mergeViewOptions(DEFAULT_VIEW_OPTIONS, this.options.viewOptions);
    const key = this.storageKey();
    if (!key) return start;
    try {
      return mergeViewOptions(start, JSON.parse(localStorage.getItem(`${key}:view`) ?? '{}'));
    } catch {
      return start;
    }
  }

  private saveView(view: ViewOptions): void {
    const key = this.storageKey();
    if (!key) return;
    try {
      localStorage.setItem(`${key}:view`, JSON.stringify(view));
    } catch {
      // Best effort, as for the character.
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

/** Arrow keys move between tiles, so a keyboard or gamepad mapping can drive the grid. */
function moveFocus(grid: HTMLElement, event: KeyboardEvent): void {
  const tiles = [...grid.querySelectorAll<HTMLElement>('.cd-tile, .cd-chip')].filter((t) => !t.hidden);
  const index = tiles.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return;
  const row = (tile: HTMLElement) => tile.parentElement!.offsetTop;
  const top = tiles[0] ? row(tiles[0]) : 0;
  const columns = Math.max(1, tiles.filter((t) => row(t) === top).length);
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
