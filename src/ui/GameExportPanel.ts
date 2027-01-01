/** The "Export for games" window: what goes into the file, and the button that writes it. */
import type { GameExport, GameExportChoice, GameExportDetail, GameExportFile, GameExportFormat } from '../core/gameExport';
import { button, el } from './dom';

const DETAILS: Record<GameExportDetail, string> = {
  full: 'Full, every triangle',
  balanced: 'Balanced, looks the same',
  light: 'Light, for crowds and phones',
};

const FORMATS: Record<GameExportFormat, string> = {
  glb: 'GLB, for games',
  vrm0: 'VRM 0.x, for most avatar apps',
  vrm1: 'VRM 1.0, for newer avatar apps',
  vrm: 'VRM, the file it came from',
  svg8: 'SVG drawings, 8 directions',
  svg16: 'SVG drawings, 16 directions',
};
const DRAWN = (n: number) => `Vector drawings of the whole figure from ${n} sides, as it stands now. Every part (hair, clothes, armor, each accessory) is a named group, and a file of its own too, with the joints marked for animating. This takes a minute or two.`;
const AVATAR = 'An avatar file with body, clothes, expressions, talking, blinking and swinging hair, for apps that open .vrm files. Apps bring their own animations.';
const ABOUT: Record<Exclude<GameExportFormat, 'glb'>, string> = {
  vrm0: `${AVATAR} Pick this one if you are not sure: VSeeFace, for one, needs it.`,
  vrm1: `${AVATAR} Some apps, such as VSeeFace, can't open this version.`,
  vrm: 'The .vrm file this model was loaded from, unchanged. Colors and clothes picked here are not part of it.',
  svg8: DRAWN(8),
  svg16: DRAWN(16),
};

export interface GameExportPanelOptions {
  /** What was picked last time in this view. */
  chosen?: Omit<GameExportChoice, 'view'>;
  onChoose(choice: Omit<GameExportChoice, 'view'>): void;
  run(choice: Omit<GameExportChoice, 'view'>, progress: (done: number) => void): Promise<GameExportFile>;
  save(file: GameExportFile): void;
}

export class GameExportPanel {
  readonly elements: HTMLElement[];
  private readonly clips: Set<string>;
  private readonly boxes = new Map<string, HTMLInputElement>();
  private readonly groups: { name: string; clips: string[]; box: HTMLInputElement; count: HTMLElement }[] = [];
  private readonly count = el('span', { class: 'cd-export-count' });
  private readonly status = el('p', { class: 'cd-dialog-hint cd-export-status', role: 'status' });
  private readonly bar = el('progress', { max: '1', value: '0', 'aria-label': 'Export progress', hidden: '' });
  private readonly go: HTMLButtonElement;
  private readonly choice: Omit<GameExportChoice, 'view'>;
  private readonly about = el('p', { class: 'cd-dialog-hint' });
  /** What only some kinds of file have. */
  private readonly only: { element: HTMLElement; formats: readonly GameExportFormat[] }[] = [];
  private busy = false;

  constructor(
    private readonly source: GameExport,
    private readonly options: GameExportPanelOptions,
  ) {
    const { chosen } = options;
    const known = source.clips ?? {};
    this.clips = new Set((chosen?.clips ?? source.gameSet ?? Object.keys(known)).filter((name) => known[name]));
    const { textureSizes = [], details = [], formats = [] } = source;
    this.choice = {
      clips: [],
      textureSize: textureSizes.find((s) => s === chosen?.textureSize) ?? textureSizes[0] ?? 1024,
      ...(details.length ? { detail: details.find((d) => d === chosen?.detail) ?? details[0] } : {}),
      props: chosen?.props ?? true,
      ...(formats.length ? { format: formats.find((f) => f === chosen?.format) ?? formats[0], author: chosen?.author ?? '', sharing: chosen?.sharing ?? 'me' } : {}),
    };
    const only = <T extends HTMLElement>(element: T, ...on: GameExportFormat[]): T => {
      if (formats.length) this.only.push({ element, formats: on });
      return element;
    };
    this.go = button('Export', () => void this.export(), 'cd-btn cd-btn-primary');
    this.elements = [this.about];
    if (formats.length > 1) this.elements.push(el('div', { class: 'cd-export-settings' }, [this.select('File', formats.map((f) => [f, FORMATS[f]]), this.choice.format!, (value) => (this.choice.format = value as GameExportFormat))]));
    if (source.clips) this.elements.push(only(this.animations(source.clips), 'glb'));
    const settings: HTMLElement[] = [];
    if (details.length) settings.push(this.select('Triangles', details.map((d) => [d, DETAILS[d]]), this.choice.detail!, (value) => (this.choice.detail = value as GameExportDetail)));
    if (textureSizes.length > 1) settings.push(this.select(source.clips ? 'Textures up to' : 'Height', textureSizes.map((s) => [String(s), `${s} px`]), String(this.choice.textureSize), (value) => (this.choice.textureSize = Number(value))));
    if (settings.length) this.elements.push(only(el('div', { class: 'cd-export-settings' }, settings), 'glb', 'vrm0', 'vrm1'));
    if (source.props) {
      const box = el('input', { type: 'checkbox' });
      box.checked = this.choice.props;
      box.addEventListener('change', () => this.changed(() => (this.choice.props = box.checked)));
      this.elements.push(only(el('label', { class: 'cd-export-check' }, [box, 'Weapons, seats and mounts the animations use, as files of their own']), 'glb'));
    }
    if (formats.some((f) => f === 'vrm0' || f === 'vrm1')) {
      const author = el('input', { type: 'text', maxlength: '80', class: 'cd-export-author', placeholder: 'Your name or nickname', autocomplete: 'off' });
      author.value = this.choice.author ?? '';
      author.addEventListener('input', () => this.changed(() => (this.choice.author = author.value)));
      this.elements.push(only(el('div', { class: 'cd-export-settings' }, [
        el('label', {}, ['Made by', author]),
        this.select('Who may use it', [['me', 'Only me'], ['anyone', 'Anyone who names me']], this.choice.sharing!, (value) => (this.choice.sharing = value as 'me' | 'anyone')),
      ]), 'vrm0', 'vrm1'));
    }
    this.elements.push(el('div', { class: 'cd-actions' }, [this.go]), this.bar, this.status);
    this.sync();
  }

  private animations(clips: Record<string, { label: string; group: string }>): HTMLElement {
    const all = Object.keys(clips);
    const set = (names: readonly string[]) => this.changed(() => {
      this.clips.clear();
      for (const name of names) this.clips.add(name);
    });
    const { gameSet } = this.source;
    const head = el('div', { class: 'cd-export-head' }, [
      el('strong', {}, ['Animations']), this.count,
      ...(gameSet ? [button('Game set', () => set(gameSet), 'cd-btn cd-btn-small')] : []),
      button('All', () => set(all), 'cd-btn cd-btn-small'),
      button('None', () => set([]), 'cd-btn cd-btn-small'),
    ]);
    if (gameSet) head.querySelector('button')!.title = gameSet.map((name) => clips[name]!.label).join(', ');
    const list = el('div', { class: 'cd-export-clips', role: 'group', 'aria-label': 'Animations' });
    for (const group of new Set(Object.values(clips).map((c) => c.group))) {
      const names = all.filter((name) => clips[name]!.group === group);
      const box = el('input', { type: 'checkbox', 'aria-label': `All of ${group}` });
      box.addEventListener('change', () => this.changed(() => names.forEach((name) => (box.checked ? this.clips.add(name) : this.clips.delete(name)))));
      const count = el('span', { class: 'cd-export-count' });
      this.groups.push({ name: group, clips: names, box, count });
      const items = names.map((name) => {
        const one = el('input', { type: 'checkbox', 'data-clip': name });
        one.addEventListener('change', () => this.changed(() => (one.checked ? this.clips.add(name) : this.clips.delete(name))));
        this.boxes.set(name, one);
        return el('label', { class: 'cd-export-check' }, [one, clips[name]!.label]);
      });
      list.append(el('div', { class: 'cd-export-group' }, [box, el('details', {}, [el('summary', {}, [group, ' ', count]), el('div', { class: 'cd-export-items' }, items)])]));
    }
    return el('div', { class: 'cd-export-animations' }, [head, list]);
  }

  private select(label: string, choices: [string, string][], value: string, onChange: (value: string) => void): HTMLElement {
    const select = el('select', { class: 'cd-roll-select' });
    select.append(...choices.map(([id, text]) => new Option(text, id)));
    select.value = value;
    select.addEventListener('change', () => this.changed(() => onChange(select.value)));
    return el('label', {}, [label, select]);
  }

  private changed(change: () => void): void {
    change();
    this.sync();
    this.options.onChoose(this.current());
  }

  private current(): Omit<GameExportChoice, 'view'> {
    // In the order of the list, however they were ticked.
    return { ...this.choice, clips: Object.keys(this.source.clips ?? {}).filter((name) => this.clips.has(name)) };
  }

  private sync(): void {
    const { format = 'glb' } = this.choice;
    this.about.textContent = format === 'glb' ? this.source.about : ABOUT[format];
    for (const { element, formats } of this.only) element.hidden = !formats.includes(format);
    for (const [name, box] of this.boxes) box.checked = this.clips.has(name);
    for (const { clips, box, count } of this.groups) {
      const on = clips.filter((name) => this.clips.has(name)).length;
      box.checked = on === clips.length;
      box.indeterminate = on > 0 && on < clips.length;
      count.textContent = `${on} of ${clips.length}`;
    }
    this.count.textContent = `${this.clips.size} of ${this.boxes.size}`;
    // A model without clips is fine; a sprite sheet without any is nothing.
    this.go.disabled = this.busy || (!!this.source.needsClips && !this.clips.size);
  }

  private async export(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.bar.hidden = false;
    this.bar.value = 0;
    this.status.textContent = 'Working…';
    this.status.classList.remove('is-error');
    this.sync();
    try {
      const file = await this.options.run(this.current(), (done) => (this.bar.value = done));
      this.options.save(file);
      this.status.textContent = `Saved ${file.name}: ${file.summary}`;
    } catch (error) {
      this.status.classList.add('is-error');
      this.status.textContent = `Export failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      this.busy = false;
      this.bar.hidden = true;
      this.sync();
    }
  }
}
