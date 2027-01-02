import {
  DEFAULT_VIEW_OPTIONS, VIEW_OPTION_RANGES, mergeViewOptions, type ViewOptionKey, type ViewOptions,
} from '../core/options';
import type { StageChoice } from '../core/renderer';
import type { SlotDef } from '../core/types';
import { button, el } from './dom';

type NumberKey = keyof typeof VIEW_OPTION_RANGES;
type ToggleKey = { [K in ViewOptionKey]: ViewOptions[K] extends boolean ? K : never }[ViewOptionKey];

type Row =
  | { type: 'toggle'; key: ToggleKey; label: string }
  /** `needs`: the toggle that has to be on, or the test that has to pass, for the slider to do anything. */
  | { type: 'slider'; key: NumberKey; label: string; needs?: ToggleKey | ((values: ViewOptions) => boolean); show(value: number): string }
  | { type: 'slots'; key: 'hidden' }
  | { type: 'scenes'; key: 'scene' }
  | { type: 'elements'; key: 'elements' }
  | { type: 'color'; key: 'background'; label: string }
  | { type: 'choice'; key: 'quality' | 'textureStyle' | 'filter' | 'wireframe' | 'portraitFinish'; label: string; choices: [string, string][] };

const percent = (v: number) => `${Math.round(v * 100)}%`;
const degrees = (v: number) => `${Math.round(v)}°`;
const SIDES = ['Front', 'Front right', 'Right', 'Back right', 'Back', 'Back left', 'Left', 'Front left'];
const side = (v: number) => SIDES[((Math.round(v / 45) % 8) + 8) % 8]!;

const GROUPS: { label: string; rows: Row[] }[] = [
  { label: 'Background', rows: [{ type: 'scenes', key: 'scene' }, { type: 'color', key: 'background', label: 'Custom color' }] },
  { label: 'Props and scenery', rows: [{ type: 'elements', key: 'elements' }] },
  { label: 'Filter', rows: [
    { type: 'choice', key: 'filter', label: 'Filter', choices: [['none', 'None'], ['flat', 'Flat'], ['cel', 'Cel shaded'], ['comic', 'Comic'], ['sketch', 'Sketch'], ['wash', 'Ink wash'], ['pixel', 'Pixel']] },
    { type: 'slider', key: 'outline', label: 'Outline', needs: (v) => v.filter !== 'none' && v.filter !== 'flat', show: percent },
  ] },
  { label: 'Wireframe and rig', rows: [
    { type: 'choice', key: 'wireframe', label: 'Wireframe', choices: [['off', 'Off'], ['over', 'On the model'], ['clay', 'Clay'], ['lines', 'See-through']] },
    { type: 'toggle', key: 'bones', label: 'Rig bones' },
  ] },
  { label: 'Motion', rows: [
    { type: 'toggle', key: 'idle', label: 'Idle movement' },
    { type: 'toggle', key: 'tPose', label: 'T-pose' },
    { type: 'toggle', key: 'blink', label: 'Blinking' },
    { type: 'slider', key: 'speed', label: 'Animation speed', show: percent },
  ] },
  { label: 'Hair and accessories', rows: [
    { type: 'toggle', key: 'hairPhysics', label: 'Physics' },
    { type: 'slider', key: 'hairBounce', label: 'Bounce', needs: 'hairPhysics', show: percent },
  ] },
  { label: 'Clothing', rows: [
    { type: 'toggle', key: 'clothPhysics', label: 'Physics' },
    { type: 'slider', key: 'clothLooseness', label: 'Looseness', needs: 'clothPhysics', show: percent },
  ] },
  { label: 'Mouse and touch', rows: [{ type: 'toggle', key: 'drag', label: 'Pull hair and clothes' }, { type: 'toggle', key: 'lookAtPointer', label: 'Look at the mouse' }] },
  { label: 'Body', rows: [
    { type: 'toggle', key: 'bodyPhysics', label: 'Soft chest and hips' },
    { type: 'slider', key: 'bodySoftness', label: 'Softness', needs: 'bodyPhysics', show: percent },
  ] },
  { label: 'Wind', rows: [
    { type: 'toggle', key: 'wind', label: 'Wind' },
    { type: 'slider', key: 'windStrength', label: 'Strength', needs: 'wind', show: percent },
    { type: 'slider', key: 'windDirection', label: 'Comes from', needs: 'wind', show: side },
  ] },
  { label: 'Show', rows: [{ type: 'slots', key: 'hidden' }] },
  { label: 'Textures', rows: [
    { type: 'choice', key: 'textureStyle', label: 'Texture style', choices: [['flat', 'Flat'], ['gradient', 'Gradient'], ['patterned', 'Patterned'], ['painted', 'Hand-painted']] },
  ] },
  { label: 'Shading', rows: [
    { type: 'choice', key: 'portraitFinish', label: 'Shading', choices: [['cel', 'Cel'], ['painted', 'Painted']] },
  ] },
  { label: 'Detail', rows: [
    { type: 'toggle', key: 'fabricDetail', label: 'Fabric weave and seams' },
    { type: 'toggle', key: 'skinDetail', label: 'Skin relief' },
    { type: 'toggle', key: 'shadows', label: 'Shadows' },
  ] },
  { label: 'Lighting', rows: [
    { type: 'toggle', key: 'cinematic', label: 'Cinematic light' },
    { type: 'slider', key: 'brightness', label: 'Brightness', show: percent },
    { type: 'slider', key: 'lightAngle', label: 'Light direction', show: degrees },
  ] },
  { label: 'Camera', rows: [
    { type: 'toggle', key: 'rotate', label: 'Auto-rotate' },
    { type: 'slider', key: 'rotateSpeed', label: 'Rotation speed', needs: 'rotate', show: percent },
    { type: 'slider', key: 'zoom', label: 'Zoom', show: percent },
  ] },
  { label: 'Quality', rows: [
    { type: 'choice', key: 'quality', label: 'Quality', choices: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] },
  ] },
];

function press(control: HTMLElement, on: boolean): void {
  control.classList.toggle('is-selected', on);
  control.setAttribute('aria-pressed', String(on));
}

/** Settings of the preview. Shows only what the open view supports. */
export class OptionsPanel {
  readonly element: HTMLElement;
  private readonly body: HTMLElement;
  private readonly syncs: (() => void)[] = [];
  private values: ViewOptions;
  private color = '#2b3a4d';
  private stage: { scenes?: readonly StageChoice[]; elements?: readonly StageChoice[] } = {};

  constructor(
    initial: ViewOptions,
    private readonly slots: SlotDef[],
    private readonly onChange: (options: ViewOptions, changed: Partial<ViewOptions>) => void,
    onClose: () => void,
  ) {
    this.values = initial;
    this.body = el('div', { class: 'cd-options-body' });
    const close = button('✕', onClose, 'cd-btn cd-btn-small cd-options-close');
    close.setAttribute('aria-label', 'Close options');
    this.element = el('section', { class: 'cd-options', role: 'region', 'aria-label': 'Options' }, [
      el('div', { class: 'cd-options-head' }, [
        el('strong', {}, ['Options']),
        button('Reset all', () => this.set({ ...DEFAULT_VIEW_OPTIONS }), 'cd-btn cd-btn-small'),
        close,
      ]),
      this.body,
    ]);
  }

  get options(): ViewOptions {
    return this.values;
  }

  /** Applies changes from outside or from a control, and tells the designer. */
  set(changes: Partial<ViewOptions>): void {
    this.values = mergeViewOptions(this.values, changes);
    this.sync();
    this.onChange(this.values, changes);
  }

  /** Rebuilds the list for a view. `stage`: the scenes and elements it has. */
  show(supported: readonly ViewOptionKey[], stage: { scenes?: readonly StageChoice[]; elements?: readonly StageChoice[] } = {}): void {
    this.stage = stage;
    this.body.replaceChildren();
    this.syncs.length = 0;
    for (const group of GROUPS) {
      const rows = group.rows.filter((r) => supported.includes(r.key) && (r.type !== 'slots' || this.slots.length));
      if (!rows.length) continue;
      const reset = button('Reset', () => {
        this.set(Object.fromEntries(rows.map((r) => [r.key, DEFAULT_VIEW_OPTIONS[r.key]])));
      }, 'cd-options-reset');
      reset.setAttribute('aria-label', `Reset ${group.label}`);
      this.syncs.push(() => {
        const same = rows.every((r) => JSON.stringify(this.values[r.key]) === JSON.stringify(DEFAULT_VIEW_OPTIONS[r.key]));
        reset.style.visibility = same ? 'hidden' : '';
      });
      this.body.appendChild(el('div', { class: 'cd-options-group', role: 'group', 'aria-label': group.label }, [
        el('div', { class: 'cd-options-title' }, [el('h3', {}, [group.label]), reset]),
        ...rows.flatMap((r) => this.row(r)),
      ]));
    }
    this.sync();
  }

  private sync(): void {
    for (const sync of this.syncs) sync();
  }

  private toggle(label: string, get: () => boolean, set: (on: boolean) => void): HTMLElement {
    const input = el('input', { type: 'checkbox', class: 'cd-switch', role: 'switch' });
    input.addEventListener('change', () => set(input.checked));
    this.syncs.push(() => (input.checked = get()));
    return el('label', { class: 'cd-option-row' }, [el('span', {}, [label]), input]);
  }

  private row(row: Row): HTMLElement[] {
    if (row.type === 'toggle') return [this.toggle(row.label, () => this.values[row.key], (on) => this.set({ [row.key]: on }))];
    if (row.type === 'slots') {
      return this.slots.map((slot) =>
        this.toggle(slot.label, () => !this.values.hidden.includes(slot.id), (on) => {
          const others = this.values.hidden.filter((id) => id !== slot.id);
          this.set({ hidden: on ? others : [...others, slot.id] });
        }),
      );
    }
    if (row.type === 'scenes') {
      const grid = el('div', { class: 'cd-scenes', role: 'group', 'aria-label': 'Background' });
      for (const { id, label, image } of [{ id: null, label: 'None', image: undefined }, ...(this.stage.scenes ?? [])]) {
        // A color of one's own would hide behind the scene, so picking one drops the other.
        const tile = button('', () => this.set(id ? { scene: id, background: null } : { scene: null }), 'cd-scene');
        const picture = el('span', { class: 'cd-scene-picture' });
        if (image) picture.style.backgroundImage = `url("${image}")`;
        tile.append(picture, el('span', {}, [label]));
        this.syncs.push(() => press(tile, this.values.scene === id));
        grid.appendChild(tile);
      }
      return [grid];
    }
    if (row.type === 'elements') {
      const chips = el('div', { class: 'cd-chips', role: 'group', 'aria-label': 'Props and scenery' });
      for (const { id, label } of this.stage.elements ?? []) {
        const chip = button(label, () => {
          const others = this.values.elements.filter((e) => e !== id);
          this.set({ elements: others.length < this.values.elements.length ? others : [...others, id] });
        }, 'cd-chip');
        this.syncs.push(() => press(chip, this.values.elements.includes(id)));
        chips.appendChild(chip);
      }
      return [chips];
    }
    if (row.type === 'slider') {
      const [min, max] = VIEW_OPTION_RANGES[row.key];
      const input = el('input', {
        type: 'range', class: 'cd-option-slider', min: String(min), max: String(max), step: max > 10 ? '5' : '0.05', 'aria-label': row.label,
      });
      const value = el('output', { class: 'cd-option-value' });
      input.addEventListener('input', () => this.set({ [row.key]: Number(input.value) }));
      const line = el('label', { class: 'cd-option-row cd-option-range' }, [el('span', {}, [row.label]), value, input]);
      this.syncs.push(() => {
        const now = this.values[row.key];
        if (Number(input.value) !== now) input.value = String(now);
        value.textContent = row.show(now);
        input.setAttribute('aria-valuetext', row.show(now));
        input.disabled = typeof row.needs === 'function' ? !row.needs(this.values) : !!row.needs && !this.values[row.needs];
        line.classList.toggle('is-off', input.disabled);
      });
      return [line];
    }
    if (row.type === 'color') {
      const picker = el('input', { type: 'color', class: 'cd-picker', 'aria-label': 'Background color' });
      picker.addEventListener('input', () => {
        this.color = picker.value;
        this.set({ background: picker.value, scene: null });
      });
      this.syncs.push(() => {
        this.color = this.values.background ?? this.color;
        picker.value = this.color;
      });
      const line = this.toggle(row.label, () => this.values.background !== null, (on) => this.set(on ? { background: this.color, scene: null } : { background: null }));
      return [line, el('div', { class: 'cd-option-row' }, [el('span', {}, ['Color']), picker])];
    }
    const chips = el('div', { class: 'cd-chips', role: 'group', 'aria-label': row.label });
    for (const [id, label] of row.choices) {
      const chip = button(label, () => this.set({ [row.key]: id }), 'cd-chip');
      this.syncs.push(() => press(chip, this.values[row.key] === id));
      chips.appendChild(chip);
    }
    return [chips];
  }
}
