import { newId } from '../core/character';
import { characterChecksum } from '../core/integrity';
import { createFromPreset, type PresetDef } from '../core/presets';
import type { ImportOptions } from '../core/schema';
import type { CharacterStore } from '../core/store';
import type { CharacterData } from '../core/types';
import { button, el } from './dom';
import type { CharacterLibrary } from './library';

export interface CharactersOptions {
  presets: PresetDef[];
  /** Saved characters, or null where nothing is kept. */
  library: CharacterLibrary | null;
  importOptions(): ImportOptions;
  /** Puts a character in the editor. `view`: the look to open it in. */
  onLoad(character: CharacterData, view?: string): void;
  onFile(): void;
  /** The cards were rebuilt: their pictures need drawing. */
  onList(): void;
}

/** What someone would miss if it was not saved: everything but the time stamps. */
const contentOf = ({ created: _created, updated: _updated, ...rest }: CharacterData) => characterChecksum(JSON.parse(JSON.stringify(rest)) as Record<string, unknown>);

/** The Characters window: load one that ships with the maker or one saved in this browser, and save the current one. */
export class CharactersPanel {
  readonly element = el('div', { class: 'cd-characters' });
  /** What each `canvas.cd-look` shows. */
  readonly pictures = new Map<HTMLCanvasElement, CharacterData>();
  private readonly status = el('div', { class: 'cd-status', role: 'status', 'aria-live': 'polite' });
  private readonly content = el('div', { class: 'cd-characters' });

  constructor(
    private readonly store: CharacterStore,
    private readonly options: CharactersOptions,
  ) {
    this.element.append(this.content, this.status);
    this.sync();
  }

  sync(): void {
    const { library, presets } = this.options;
    this.pictures.clear();
    let saved: CharacterData[] = [];
    try {
      saved = library?.list() ?? [];
    } catch (error) {
      this.say(`Couldn't read saved characters: ${reason(error)}`, true);
    }
    const nodes: HTMLElement[] = [];
    if (library) nodes.push(this.current(saved));
    if (presets.length) nodes.push(el('h3', {}, ['Built in']), el('div', { class: 'cd-outfits' }, presets.map((p) => this.presetCard(p))));
    if (library) {
      nodes.push(
        el('h3', {}, ['Saved in this browser']),
        el('div', { class: 'cd-outfits' }, saved.length ? saved.map((c) => this.savedCard(c)) : [el('p', { class: 'cd-dialog-hint' }, ['None yet.'])]),
      );
    }
    nodes.push(el('div', { class: 'cd-actions' }, [button('Load from a file…', this.options.onFile)]));
    this.content.replaceChildren(...nodes);
    this.options.onList();
  }

  /** The character in the editor, and what saving it would do. */
  private current(saved: CharacterData[]): HTMLElement {
    const now = this.store.get();
    const old = saved.find((c) => c.id === now.id);
    const same = !!old && contentOf(old) === contentOf(now);
    const state = same ? 'is saved.' : old ? 'has changes that are not saved.' : 'is not saved yet.';
    const save = button(old ? 'Save changes' : 'Save this character', () => this.save(now), 'cd-btn cd-btn-primary');
    save.disabled = same;
    return el('section', { class: 'cd-section' }, [
      el('p', { class: 'cd-character-now' }, [el('strong', {}, [now.name]), ` ${state}`]),
      el('div', { class: 'cd-actions' }, [save, ...(old ? [button('Save as new', () => this.saveCopy(saved))] : [])]),
    ]);
  }

  private save(character: CharacterData): boolean {
    return this.change(`Saved ${character.name}.`, (library) => library.put(character));
  }

  private saveCopy(saved: CharacterData[]): void {
    const now = this.store.get();
    const names = new Set(saved.map((c) => c.name));
    const base = now.name.replace(/ \d+$/, '');
    let n = 2;
    while (names.has(`${base} ${n}`)) n++;
    const copy = { ...now, id: newId(), name: `${base} ${n}` };
    if (!this.save(copy)) return;
    this.store.set(copy); // from here on, edits belong to the copy
    this.sync();
  }

  /** Runs a change on the library, and says how it went. */
  private change(done: string, run: (library: CharacterLibrary) => void, rebuild = true): boolean {
    try {
      run(this.options.library!);
    } catch (error) {
      this.say(`Couldn't save: ${reason(error)}. Export JSON keeps the character in a file.`, true);
      return false;
    }
    this.say(done);
    if (rebuild) this.sync();
    return true;
  }

  private presetCard(preset: PresetDef): HTMLElement {
    const make = () => createFromPreset(this.store.registry, preset, this.options.importOptions()).character;
    const card = this.card(make(), preset.name, () => this.options.onLoad(make(), preset.view), [
      el('strong', {}, [preset.name]),
      ...(preset.description ? [el('p', { class: 'cd-dialog-hint' }, [preset.description])] : []),
    ], [], preset.picture);
    card.dataset.preset = preset.id;
    return card;
  }

  private savedCard(saved: CharacterData): HTMLElement {
    let character = saved;
    const { id } = saved;
    const title = el('input', { class: 'cd-roll-select', type: 'text', maxlength: '60', 'aria-label': `Name of ${saved.name}` });
    title.value = saved.name;
    title.addEventListener('change', () => {
      const name = title.value.trim();
      if (!name || name === character.name) return void (title.value = character.name);
      const renamed = { ...character, name };
      // The cards stay as they are: this runs while someone is clicking a button on one.
      if (!this.change(`Renamed to ${name}.`, (library) => library.put(renamed), false)) return void (title.value = character.name);
      character = renamed;
      if (this.store.get().id !== id) return;
      this.store.rename(name);
      this.content.querySelector('.cd-character-now strong')!.textContent = name;
    });
    const remove = button('Delete', () => {
      if (!this.change(`Deleted ${character.name}.`, (library) => library.remove(id))) return;
      this.status.append(' ', button('Bring back', () => this.save(character), 'cd-btn cd-btn-small'));
    }, 'cd-btn cd-btn-small');
    remove.setAttribute('aria-label', `Delete: ${saved.name}`);
    const card = this.card(saved, saved.name, () => this.options.onLoad(character), [title], [remove]);
    card.dataset.character = id;
    card.classList.toggle('is-selected', id === this.store.get().id);
    return card;
  }

  private card(character: CharacterData, name: string, load: () => void, head: HTMLElement[], more: HTMLElement[] = [], image?: string): HTMLElement {
    const picture = button('', load, 'cd-outfit-wear');
    if (image) picture.append(el('img', { class: 'cd-look', src: image, alt: '', loading: 'lazy' }));
    else {
      const canvas = el('canvas', { class: 'cd-look', width: '144', height: '180' });
      const { pose: _pose, ...standing } = character;
      this.pictures.set(canvas, standing);
      picture.append(canvas);
    }
    picture.setAttribute('aria-label', `Load ${name}`);
    const b = button('Load', load, 'cd-btn cd-btn-small cd-character-load');
    b.setAttribute('aria-label', `Load: ${name}`);
    return el('div', { class: 'cd-outfit' }, [picture, el('div', { class: 'cd-outfit-side' }, [...head, el('div', { class: 'cd-actions' }, [b, ...more])])]);
  }

  private say(text: string, isError = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('is-error', isError);
  }
}

function reason(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return "this browser's storage is full";
  return error instanceof Error ? error.message : String(error);
}
