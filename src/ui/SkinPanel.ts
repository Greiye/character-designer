import {
  MAX_SKIN_DETAILS,
  SKIN_AREAS,
  SKIN_SIZE,
  mirrorDetail,
  type CharacterRenderer,
  type CharacterStore,
  type MakeupDef,
  type SkinArea,
  type SkinDef,
  type SkinDesignDef,
  type SkinDetail,
  type SkinKind,
} from '../core';
import { button, el } from './dom';

export interface SkinOptions extends SkinDef {
  /** Draws a design into a square of side 1 around the context's origin, for the pictures on the buttons. */
  draw?(ctx: CanvasRenderingContext2D, design: string, color: string | undefined, skin: string): void;
}

const KINDS: [SkinKind[], string][] = [
  [['tattoo'], 'Tattoos'],
  [['scar'], 'Scars'],
  [['freckles', 'mole'], 'Freckles and moles'],
];
const AREAS: Record<SkinArea, string> = {
  face: 'Face', neck: 'Neck', torso: 'Torso', leftArm: 'Left arm', rightArm: 'Right arm', leftLeg: 'Left leg', rightLeg: 'Right leg',
};
const THUMB = 96;
const INK = ['#1d2733', '#7c2430', '#1f4a7a', '#2f6b4a', '#5a3b80', '#b0772a', '#f2efe8'];

/** The Skin tab: makeup, designs to put on, and where each one goes. */
export class SkinPanel {
  readonly element = el('div', { class: 'cd-skin' });
  private readonly list = el('div', { class: 'cd-chips', role: 'radiogroup', 'aria-label': 'On the skin' });
  private readonly editor = el('div', { class: 'cd-skin-editor' });
  private readonly empty = el('p', { class: 'cd-dialog-hint' }, ['Nothing yet. Pick a design below.']);
  private readonly rows: (() => void)[] = [];
  private selected = 0;
  private placing = false;
  private dragging: number | null = null;
  /** What the editor was built for. */
  private editing = '';
  private listed = '';
  private toned = '';
  private editRows: (() => void)[] = [];

  constructor(
    private readonly store: CharacterStore,
    private readonly options: SkinOptions,
    private readonly stage: HTMLElement,
    private readonly renderer: () => CharacterRenderer | null,
    /** Keeps the skin as it is when randomizing. */
    lock?: HTMLElement,
  ) {
    const placed = el('section', { class: 'cd-section' }, [el('div', { class: 'cd-heading' }, [el('h3', {}, ['On the skin']), ...(lock ? [lock] : [])]), this.empty, this.list, this.editor]);
    this.element.append(placed, ...KINDS.map(([kinds, label]) => this.designs(kinds, label)), this.makeup());
    // Before the view's own controls, which turn the camera.
    stage.addEventListener('pointerdown', this.down, true);
    stage.addEventListener('pointermove', this.move, true);
    stage.addEventListener('pointerup', this.up, true);
    stage.addEventListener('pointercancel', this.up, true);
    this.sync();
  }

  destroy(): void {
    this.setPlacing(false);
    for (const [type, listener] of [['pointerdown', this.down], ['pointermove', this.move], ['pointerup', this.up], ['pointercancel', this.up]] as const) this.stage.removeEventListener(type, listener, true);
  }

  private get details(): SkinDetail[] {
    return this.store.get().skin?.details ?? [];
  }

  private design(id: string): SkinDesignDef | undefined {
    return this.options.designs.find((d) => d.id === id);
  }

  // ---- placing with the pointer

  private readonly down = (event: PointerEvent): void => {
    if (!this.placing || this.dragging !== null || !this.moveTo(event)) return;
    this.dragging = event.pointerId;
    event.preventDefault();
    event.stopPropagation();
  };
  private readonly move = (event: PointerEvent): void => {
    if (this.dragging !== event.pointerId) return;
    event.stopPropagation();
    this.moveTo(event);
  };
  private readonly up = (event: PointerEvent): void => {
    if (this.dragging !== event.pointerId) return;
    event.stopPropagation();
    this.dragging = null;
  };
  private moveTo(event: PointerEvent): boolean {
    const place = this.renderer()?.pickSkin?.(event.clientX, event.clientY);
    if (!place || !this.details[this.selected]) return false;
    this.store.setSkinDetail(this.selected, place);
    return true;
  }
  private setPlacing(on: boolean): void {
    this.placing = on;
    this.dragging = null;
    this.stage.classList.toggle('is-placing', on);
    this.sync();
  }

  // ---- what can be put on

  private designs(kinds: SkinKind[], label: string): HTMLElement {
    const grid = el('div', { class: 'cd-grid' });
    for (const design of this.options.designs.filter((d) => kinds.includes(d.kind))) {
      const tile = button('', () => this.add(design), 'cd-tile cd-skin-add');
      tile.dataset.design = design.id;
      tile.setAttribute('aria-label', `Add ${design.label}`);
      if (this.options.draw) tile.appendChild(el('canvas', { class: 'cd-thumb cd-skin-thumb', width: String(THUMB), height: String(THUMB) }));
      tile.appendChild(el('span', { class: 'cd-tile-label' }, [design.label]));
      grid.appendChild(tile);
    }
    return el('section', { class: 'cd-section' }, [el('h3', {}, [label]), grid]);
  }

  private add(design: SkinDesignDef): void {
    // The next usual place that is still free.
    const free = design.places.find((p) => !this.details.some((d) => d.design === design.id && d.area === p.area));
    this.selected = this.details.length; // `sync` runs while the store changes
    this.store.addSkinDetail(design.id, free);
  }

  private drawDesigns(): void {
    const skin = this.store.get().tints.skin ?? '#e0b08f';
    if (skin === this.toned) return;
    this.toned = skin;
    for (const canvas of this.element.querySelectorAll<HTMLCanvasElement>('.cd-skin-thumb')) {
      const g = canvas.getContext('2d');
      if (!g) continue;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = skin;
      g.fillRect(0, 0, THUMB, THUMB);
      const design = this.design(canvas.parentElement!.dataset.design!)!;
      const zoom = design.around ? 0.72 : design.kind === 'freckles' ? 1.5 : 0.84;
      g.setTransform(THUMB * zoom, 0, 0, THUMB * zoom, THUMB / 2, THUMB / 2);
      this.options.draw!(g, design.id, design.color, skin);
    }
  }

  // ---- the one being changed

  private slider(label: string, [min, max, step]: [number, number, number], read: (d: SkinDetail) => number, change: (value: number) => Partial<SkinDetail>): HTMLElement {
    const input = el('input', { type: 'range', class: 'cd-skin-slider', min: String(min), max: String(max), step: String(step), 'aria-label': label });
    input.addEventListener('input', () => this.store.setSkinDetail(this.selected, change(Number(input.value))));
    this.editRows.push(() => {
      const value = read(this.details[this.selected]!);
      if (Math.abs(Number(input.value) - value) > step * 0.6) input.value = String(value);
    });
    return el('label', { class: 'cd-shape-row' }, [el('span', {}, [label]), input]);
  }

  private swatches(label: string, palette: readonly string[], read: () => string | undefined, pick: (color: string) => void): [HTMLElement, () => void] {
    const row = el('div', { class: 'cd-swatches' });
    const all = palette.map((color) => {
      const swatch = button('', () => pick(color), 'cd-swatch');
      swatch.style.background = color;
      swatch.setAttribute('aria-label', `${label} ${color}`);
      row.appendChild(swatch);
      return { swatch, color };
    });
    const picker = el('input', { type: 'color', class: 'cd-picker', 'aria-label': `${label} custom color` });
    picker.addEventListener('input', () => pick(picker.value));
    row.appendChild(picker);
    return [row, () => {
      const now = read();
      for (const { swatch, color } of all) swatch.classList.toggle('is-selected', color === now);
      if (now && picker.value !== now) picker.value = now;
    }];
  }

  private buildEditor(detail: SkinDetail): void {
    const design = this.design(detail.design);
    this.editRows = [];
    const change = (value: Partial<SkinDetail>) => this.store.setSkinDetail(this.selected, value);

    const area = el('select', { class: 'cd-roll-select', 'aria-label': 'Body area' }, SKIN_AREAS.map((a) => el('option', { value: a }, [AREAS[a]])));
    area.addEventListener('change', () => change({ area: area.value as SkinArea, x: 0, y: 0.5 }));
    this.editRows.push(() => (area.value = this.details[this.selected]!.area));

    const place = button('', () => this.setPlacing(!this.placing), 'cd-btn cd-btn-small cd-skin-place');
    const hint = el('p', { class: 'cd-dialog-hint' });
    this.editRows.push(() => {
      const can = !!this.renderer()?.pickSkin;
      place.hidden = !can;
      place.textContent = this.placing ? 'Done placing' : 'Place on the body';
      place.classList.toggle('is-active', this.placing);
      place.setAttribute('aria-pressed', String(this.placing));
      hint.textContent = this.placing
        ? 'Tap or drag on bare skin in the preview. Drag beside the body to turn it.'
        : `Clothes cover what is under them.${can ? '' : ' Placing by hand works in the 3D views.'}`;
    });

    const limits: [number, number, number] = [SKIN_SIZE.min, design?.kind === 'mole' && design.size < 2 ? 3 : SKIN_SIZE.max, 0.1];
    const parts: HTMLElement[] = [
      el('div', { class: 'cd-actions' }, [area, place]),
      this.slider('Sideways', [-0.5, 0.5, 0.005], (d) => d.x, (x) => ({ x })),
      this.slider('Up and down', [0, 1, 0.005], (d) => d.y, (y) => ({ y })),
      // Finer at the small end.
      this.slider('Size', [Math.sqrt(limits[0]), Math.sqrt(limits[1]), 0.01], (d) => Math.sqrt(d.size), (v) => ({ size: v * v })),
      ...(design?.around ? [] : [this.slider('Turn', [-180, 180, 1], (d) => d.angle ?? 0, (angle) => ({ angle }))]),
      this.slider('Strength', [0.1, 1, 0.01], (d) => d.opacity ?? 1, (opacity) => ({ opacity })),
    ];
    if (design?.color) {
      const [row, sync] = this.swatches('Color', INK, () => this.details[this.selected]!.color ?? design.color, (color) => change({ color }));
      this.editRows.push(sync);
      parts.push(el('div', { class: 'cd-tint-row' }, [el('span', { class: 'cd-tint-label' }, ['Color']), row]));
    }
    const copy = button('Copy to other side', () => {
      const from = this.details[this.selected]!;
      this.selected = this.details.length;
      this.store.insertSkinDetail(mirrorDetail(from));
    }, 'cd-btn cd-btn-small');
    this.editRows.push(() => (copy.disabled = this.details.length >= MAX_SKIN_DETAILS));
    parts.push(
      hint,
      el('div', { class: 'cd-actions' }, [
        copy,
        button('Remove', () => {
          const at = this.selected;
          this.selected = Math.max(0, Math.min(at, this.details.length - 2));
          this.store.removeSkinDetail(at);
        }, 'cd-btn cd-btn-small'),
      ]),
    );
    this.editor.replaceChildren(...parts);
  }

  // ---- makeup

  private makeup(): HTMLElement {
    return el('section', { class: 'cd-section cd-tints' }, [el('h3', {}, ['Makeup']), ...this.options.makeup.map((def) => this.makeupRow(def))]);
  }

  private makeupRow(def: MakeupDef): HTMLElement {
    const now = () => this.store.get().skin?.makeup?.[def.id];
    const start = def.palette[0] ?? '#b3202e';
    const toggle = button(def.label, () => this.store.setMakeup(def.id, now() ? null : { color: start, strength: 0.6 }), 'cd-chip');
    toggle.dataset.makeup = def.id;
    const [colors, sync] = this.swatches(def.label, def.palette, () => now()?.color, (color) => this.store.setMakeup(def.id, { color, strength: now()?.strength ?? 0.6 }));
    const strength = el('input', { type: 'range', class: 'cd-skin-slider', min: '0.05', max: '1', step: '0.01', 'aria-label': `${def.label} strength` });
    strength.addEventListener('input', () => this.store.setMakeup(def.id, { color: now()?.color ?? start, strength: Number(strength.value) }));
    const more = el('div', { class: 'cd-skin-makeup' }, [colors, strength]);
    this.rows.push(() => {
      const value = now();
      toggle.classList.toggle('is-selected', !!value);
      toggle.setAttribute('aria-pressed', String(!!value));
      more.hidden = !value;
      if (value && Math.abs(Number(strength.value) - value.strength) > 0.006) strength.value = String(value.strength);
      sync();
    });
    return el('div', { class: 'cd-skin-row' }, [toggle, more]);
  }

  /** Shows the character's skin as it is now. */
  sync(): void {
    const { details } = this;
    this.selected = Math.max(0, Math.min(this.selected, details.length - 1));
    if (!details.length) this.placing = false;
    this.stage.classList.toggle('is-placing', this.placing);
    this.empty.hidden = !!details.length;
    const listed = JSON.stringify(details.map((d) => [d.design, d.area]));
    if (listed !== this.listed) {
      this.listed = listed;
      this.list.replaceChildren(
        ...details.map((d, i) => {
          const chip = button(`${this.design(d.design)?.label ?? d.design} · ${AREAS[d.area]}`, () => {
            this.selected = i;
            this.sync();
          }, 'cd-chip');
          chip.setAttribute('role', 'radio');
          return chip;
        }),
      );
    }
    [...this.list.children].forEach((chip, i) => {
      chip.classList.toggle('is-selected', i === this.selected);
      chip.setAttribute('aria-checked', String(i === this.selected));
    });
    const detail = details[this.selected];
    const editing = detail ? `${this.selected}:${detail.design}` : '';
    if (editing !== this.editing) {
      this.editing = editing;
      this.editRows = [];
      if (detail) this.buildEditor(detail);
      else this.editor.replaceChildren();
    }
    for (const row of [...this.editRows, ...this.rows]) row();
    const full = details.length >= MAX_SKIN_DETAILS;
    for (const tile of this.element.querySelectorAll<HTMLButtonElement>('.cd-skin-add')) tile.disabled = full;
    if (this.options.draw) this.drawDesigns();
  }
}
