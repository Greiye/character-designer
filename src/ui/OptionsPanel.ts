import {
  VIEW_OPTION_GROUPS,
  hideableSlots,
  type PartRegistry,
  type ViewOptionControl,
  type ViewOptionGroup,
  type ViewOptionGroupId,
  type ViewOptions,
  type ViewOptionsPatch,
} from '../core';
import { button, el } from './dom';

interface Row {
  group: ViewOptionGroupId;
  control: ViewOptionControl;
  input: HTMLInputElement | HTMLSelectElement;
  value?: HTMLElement;
}

/** The view options as a panel of switches and sliders, built from `VIEW_OPTION_GROUPS`. */
export class OptionsPanel {
  readonly element: HTMLElement;
  private readonly groups = new Map<ViewOptionGroupId, { section: HTMLElement; reset: HTMLButtonElement }>();
  private readonly rows: Row[] = [];
  private readonly resetAll: HTMLButtonElement;
  private readonly windNote: HTMLElement;

  constructor(registry: PartRegistry, onChange: (patch: ViewOptionsPatch) => void, onReset: (group?: ViewOptionGroupId) => void) {
    this.windNote = el('p', { class: 'cd-options-note' }, ['Turn on hair or clothing physics to see the wind.']);
    this.resetAll = button('Reset all', () => onReset());
    this.element = el('div', { class: 'cd-options', role: 'region', 'aria-label': 'Options' });
    for (const group of VIEW_OPTION_GROUPS) {
      const controls = group.id === 'show' ? slotSwitches(registry) : group.controls;
      const reset = button('Reset', () => onReset(group.id), 'cd-options-reset');
      reset.setAttribute('aria-label', `Reset ${group.label}`);
      const section = el('section', { class: 'cd-options-group', 'data-group': group.id }, [
        el('div', { class: 'cd-options-head' }, [el('h3', {}, [group.label]), reset]),
        ...controls.map((control) => this.row(group, control, onChange)),
      ]);
      if (group.id === 'wind') section.appendChild(this.windNote);
      this.groups.set(group.id, { section, reset });
      if (controls.length) this.element.appendChild(section);
    }
    this.element.appendChild(this.resetAll);
  }

  /** Shows only the groups the current look has a use for. */
  offer(ids: readonly ViewOptionGroupId[]): void {
    for (const [id, { section }] of this.groups) section.hidden = !ids.includes(id);
  }

  /** Puts every control at the current options. */
  sync(options: ViewOptions): void {
    const changed = new Set<ViewOptionGroupId>();
    for (const { group, control, input, value } of this.rows) {
      const values = options[group] as Record<string, unknown>;
      const current = values[control.key] ?? control.default;
      if (current !== control.default) changed.add(group);
      if (control.type === 'toggle') (input as HTMLInputElement).checked = current as boolean;
      else input.value = String(current);
      if (value && control.type === 'slider') value.textContent = readable(control, current as number);
      input.disabled = !!control.needs && !values[control.needs];
    }
    for (const [id, { reset }] of this.groups) reset.disabled = !changed.has(id);
    this.resetAll.disabled = !changed.size;
    this.windNote.hidden = !options.wind.on || options.hair.physics || options.cloth.physics;
  }

  private row(group: ViewOptionGroup, control: ViewOptionControl, onChange: (patch: ViewOptionsPatch) => void): HTMLElement {
    const input = field(control);
    input.dataset.option = `${group.id}.${control.key}`;
    const read = () =>
      control.type === 'toggle' ? (input as HTMLInputElement).checked : control.type === 'slider' ? Number(input.value) : input.value;
    input.addEventListener(control.type === 'slider' || control.type === 'color' ? 'input' : 'change', () =>
      onChange({ [group.id]: { [control.key]: read() } }),
    );
    const value = control.type === 'slider' ? el('span', { class: 'cd-options-value' }) : undefined;
    this.rows.push({ group: group.id, control, input, value });
    return el('label', { class: `cd-options-row is-${control.type}` }, [el('span', {}, [control.label]), input, ...(value ? [value] : [])]);
  }
}

function slotSwitches(registry: PartRegistry): ViewOptionControl[] {
  return hideableSlots(registry).map((slot) => ({ key: slot.id, label: slot.label, type: 'toggle', default: true }));
}

function field(control: ViewOptionControl): HTMLInputElement | HTMLSelectElement {
  switch (control.type) {
    case 'toggle':
      return el('input', { type: 'checkbox', role: 'switch' });
    case 'slider':
      return el('input', { type: 'range', min: String(control.min), max: String(control.max), step: String(control.step) });
    case 'color':
      return el('input', { type: 'color' });
    case 'choice':
      return el('select', {}, control.choices.map((c) => el('option', { value: c.id }, [c.label])));
  }
}

function readable(control: ViewOptionControl & { type: 'slider' }, value: number): string {
  return `${Number(value.toFixed(2))}${control.unit ?? ''}`;
}
