import { MAX_OUTFITS, MAX_OUTFIT_NAME, wearOutfit } from '../core/outfits';
import type { CharacterStore } from '../core/store';
import type { CharacterData } from '../core/types';
import { button, el } from './dom';

/** Names offered for a new outfit, until they are taken. */
const IDEAS = ['Everyday', 'Combat', 'Beach', 'Formal', 'Sleep'];

/** The character in one of its outfits, standing: the picture on its card. */
export function outfitPicture(store: CharacterStore, id: string): CharacterData {
  const { pose: _pose, ...character } = wearOutfit(store.registry, store.get(), id);
  return character;
}

/** The row over the tabs: one tap changes clothes. */
export class OutfitRow {
  readonly element = el('div', { class: 'cd-outfit-row', role: 'group', 'aria-label': 'Outfits' });
  private shown = '';

  constructor(
    private readonly store: CharacterStore,
    private readonly onManage: () => void,
  ) {}

  sync(): void {
    const { outfits = [], outfit: worn } = this.store.get();
    const now = JSON.stringify([outfits.map((o) => [o.id, o.name]), worn]);
    if (now === this.shown) return;
    this.shown = now;
    const focused = (document.activeElement as HTMLElement | null)?.dataset.outfit;
    const chips = outfits.map(({ id, name }) => {
      const chip = button(name, () => this.store.wearOutfit(id), 'cd-chip');
      chip.dataset.outfit = id;
      chip.classList.toggle('is-selected', id === worn);
      chip.setAttribute('aria-pressed', String(id === worn));
      return chip;
    });
    const more = button(outfits.length ? '+' : '+ Save as an outfit', this.onManage, 'cd-chip cd-outfit-more');
    more.setAttribute('aria-label', 'Save or edit outfits');
    this.element.replaceChildren(...chips, more);
    chips.find((c) => c.dataset.outfit === focused)?.focus({ preventScroll: true });
  }
}

/** The Outfits tab: save what is on, rename, replace, delete. */
export class OutfitsSection {
  readonly element: HTMLElement;
  private readonly ideas = el('div', { class: 'cd-chips' });
  private readonly list = el('div', { class: 'cd-outfits' });
  private readonly form: HTMLElement;
  private shown = '';

  constructor(
    private readonly store: CharacterStore,
    private readonly options: {
      /** The list was rebuilt: its pictures (`canvas.cd-look`, `data-outfit`) need drawing. */
      onList(): void;
      say(text: string, isError?: boolean): void;
    },
  ) {
    const name = el('input', { class: 'cd-roll-select', type: 'text', maxlength: String(MAX_OUTFIT_NAME), placeholder: 'Another name', 'aria-label': 'Name of the new outfit' });
    const save = () => {
      if (this.add(name.value)) name.value = '';
    };
    name.addEventListener('keydown', (event) => event.key === 'Enter' && save());
    this.form = el('div', {}, [this.ideas, el('div', { class: 'cd-outfit-new' }, [name, button('Save outfit', save, 'cd-btn cd-btn-small cd-outfit-save')])]);
    this.element = el('section', { class: 'cd-section' }, [
      el('h3', {}, ['Save what is on as']),
      this.form,
      el('h3', {}, ['Saved outfits']),
      this.list,
      el('p', { class: 'cd-dialog-hint' }, ['An outfit holds clothes, armor, accessories and their colors. Changes go into the outfit that is on. Randomize and Reset leave saved outfits alone.']),
    ]);
  }

  private add(name: string): boolean {
    if (!name.trim()) {
      this.options.say('Type a name for the outfit first.', true);
      return false;
    }
    this.store.addOutfit(name);
    this.options.say(`Saved ${name.trim()}.`);
    return true;
  }

  sync(): void {
    const { outfits = [], outfit: worn } = this.store.get();
    const now = JSON.stringify([outfits.map((o) => [o.id, o.name]), worn]);
    if (now === this.shown) return;
    this.shown = now;
    const taken = new Set(outfits.map((o) => o.name.toLowerCase()));
    this.ideas.replaceChildren(...IDEAS.filter((n) => !taken.has(n.toLowerCase())).map((n) => button(n, () => this.add(n), 'cd-chip')));
    this.form.hidden = outfits.length >= MAX_OUTFITS;
    this.list.replaceChildren(
      ...(outfits.length ? [] : [el('p', { class: 'cd-dialog-hint' }, ['None yet.'])]),
      ...outfits.map(({ id, name }) => this.card(id, name, id === worn)),
    );
    this.options.onList();
  }

  private card(id: string, name: string, on: boolean): HTMLElement {
    const picture = el('canvas', { class: 'cd-look', width: '144', height: '180' });
    picture.dataset.outfit = id;
    const wear = button('', () => this.store.wearOutfit(id), 'cd-outfit-wear');
    wear.append(picture);
    wear.setAttribute('aria-label', `Wear ${name}`);
    wear.setAttribute('aria-pressed', String(on));
    const title = el('input', { class: 'cd-roll-select', type: 'text', maxlength: String(MAX_OUTFIT_NAME), 'aria-label': `Name of ${name}` });
    title.value = name;
    title.addEventListener('change', () => {
      if (title.value.trim()) this.store.renameOutfit(id, title.value);
      else title.value = name;
    });
    const act = (label: string, run: () => void) => {
      const b = button(label, run, 'cd-btn cd-btn-small');
      b.setAttribute('aria-label', `${label}: ${name}`);
      return b;
    };
    const card = el('div', { class: 'cd-outfit' }, [
      wear,
      el('div', { class: 'cd-outfit-side' }, [
        title,
        el('div', { class: 'cd-actions' }, [
          ...(on ? [el('span', { class: 'cd-outfit-on' }, ['On now'])] : [
            act('Wear', () => this.store.wearOutfit(id)),
            act('Replace with what is on', () => {
              this.store.replaceOutfit(id);
              this.options.say(`${name} now holds what is on. Undo brings the old one back.`);
            }),
          ]),
          act('Delete', () => {
            this.store.removeOutfit(id);
            this.options.say(`Deleted ${name}. Undo brings it back.`);
          }),
        ]),
      ]),
    ]);
    card.classList.toggle('is-selected', on);
    return card;
  }
}
