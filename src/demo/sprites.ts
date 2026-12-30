import { SPRITE_ANGLES, SPRITE_STYLES, type SpriteOptions, type SpriteRenderer } from '../renderers/sprites';
import { DIRECTIONS, DIRECTION_LABELS, type Direction } from '../sprites';
import { zip } from '../sprites/zip';
import { button, el } from '../ui/dom';
import { fileButton, importMixamo } from './files';

/** The clips most games start with. */
const GAME_SET = ['idle', 'walk', 'run', 'jump', 'attack', 'hit', 'death'];
const STORAGE_KEY = 'character-designer:sprites';

/** Settings survive a reload; they belong to the browser, not the character. */
export function savedSpriteOptions(): Partial<SpriteOptions> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<SpriteOptions>;
    return {
      ...(SPRITE_STYLES.includes(raw.style!) ? { style: raw.style } : {}),
      ...(typeof raw.size === 'number' && raw.size >= 24 && raw.size <= 384 ? { size: raw.size } : {}),
      ...(typeof raw.angle === 'string' && Object.hasOwn(SPRITE_ANGLES, raw.angle) ? { angle: raw.angle } : {}),
    };
  } catch {
    return {};
  }
}

const png = (canvas: HTMLCanvasElement) =>
  new Promise<Uint8Array>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b))) : reject(new Error('the image is too large for this browser'))), 'image/png'),
  );

/** Directions, animation, style and export, under the 2D view. */
export function attachSpriteControls(renderer: SpriteRenderer, options: { name(): string; download: boolean }): void {
  const footer = document.querySelector('.cd-stage-footer');
  if (!footer) return;
  footer.querySelector('.sprite-controls')?.remove();

  const compass = el('div', { class: 'sprite-directions', role: 'group', 'aria-label': 'Direction' });
  const faces = new Map<Direction, HTMLButtonElement>();
  // Left to right as the character turns, with the front in the middle.
  for (const direction of [...DIRECTIONS.slice(4), ...DIRECTIONS.slice(0, 4)].reverse()) {
    const b = button('', () => (renderer.direction = direction), 'sprite-direction');
    b.setAttribute('aria-label', DIRECTION_LABELS[direction]);
    b.title = DIRECTION_LABELS[direction];
    b.append(renderer.preview(direction));
    faces.set(direction, b);
    compass.append(b);
  }

  const select = (label: string, choices: [string, string][], onChange: (value: string) => void) => {
    const s = el('select', { class: 'cd-roll-select', 'aria-label': label });
    s.append(...choices.map(([value, text]) => new Option(text, value)));
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };
  const report = (error: unknown) => {
    status.textContent = `Couldn't draw the sprites: ${error instanceof Error ? error.message : String(error)}`;
  };
  const set = (change: Partial<SpriteOptions>) => {
    renderer.setSpriteOptions(change).catch(report);
    const { style, size, angle } = renderer.spriteOptions;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ style, size, angle }));
    } catch {
      // Private browsing: the settings last until the page closes.
    }
  };

  const animation = select('Animation', [], (value) => void renderer.play(value).catch(report));
  const listClips = () => {
    const clips = Object.entries(renderer.clips);
    animation.replaceChildren(
      ...[...new Set(clips.map(([, i]) => i.group))].map((group) => {
        const section = el('optgroup', { label: group });
        section.append(...clips.filter(([, i]) => i.group === group).map(([name, i]) => new Option(group === 'Basics' || group === 'Move' ? i.label : `${group}: ${i.label}`, name)));
        return section;
      }),
    );
  };
  listClips();
  const addClip = fileButton('Import Mixamo .fbx', '.fbx', async (file) => {
    const name = await importMixamo(file);
    listClips();
    await renderer.play(name);
  }, (message) => (status.textContent = message));
  const style = select('Style', [['pixel', 'Pixel'], ['smooth', 'Smooth']], (value) => set({ style: value as SpriteOptions['style'] }));
  const size = select('Size', [32, 48, 64, 96, 128, 192, 256].map((n) => [String(n), `${n} px`]), (value) => set({ size: Number(value) }));
  const angle = select('Camera', [['side', 'Side'], ['quarter', '3/4 view'], ['top', 'Top-down']], (value) => set({ angle: value as SpriteOptions['angle'] }));

  const what = select('Animations to export', [], () => {});
  const save = button('Save sprite sheet', () => void exportSheet(), 'cd-btn cd-btn-small');
  const status = el('span', { class: 'sprite-status', role: 'status' });
  const exportRow = el('div', { class: 'sprite-row' }, options.download ? [what, save, status] : [status]);

  const chosen = (): string[] => {
    if (what.value === 'game') return GAME_SET;
    if (what.value === 'group') {
      const group = renderer.clips[renderer.playing]?.group;
      return Object.entries(renderer.clips).filter(([, i]) => i.group === group).map(([name]) => name);
    }
    return [renderer.playing];
  };
  async function exportSheet(): Promise<void> {
    save.disabled = true;
    try {
      const { canvas, data } = await renderer.exportSheet(chosen(), (done) => (status.textContent = `Drawing ${Math.round(done * 100)}%`));
      const name = options.name().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';
      data.meta.image = `${name}.png`;
      const file = zip({ [`${name}.png`]: await png(canvas), [`${name}.json`]: new TextEncoder().encode(JSON.stringify(data)) });
      const url = URL.createObjectURL(new Blob([file], { type: 'application/zip' }));
      el('a', { href: url, download: `${name}-sprites.zip` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      status.textContent = `Saved ${canvas.width} × ${canvas.height} px, 8 directions.`;
    } catch (error) {
      report(error);
    } finally {
      save.disabled = false;
    }
  }

  const sync = () => {
    for (const [direction, b] of faces) {
      b.classList.toggle('is-active', direction === renderer.direction);
      b.setAttribute('aria-pressed', String(direction === renderer.direction));
    }
    const now = renderer.spriteOptions;
    animation.value = renderer.playing;
    style.value = now.style;
    size.value = String(now.size);
    angle.value = now.angle;
    const { label, group } = renderer.clips[renderer.playing]!;
    const was = what.value;
    what.replaceChildren(new Option(`This animation (${label})`, 'one'), new Option('Game set: idle, walk, run, jump, attack, hit, death', 'game'), new Option(`All of “${group}”`, 'group'));
    what.value = was || 'game';
  };
  const stop = renderer.subscribe(sync);
  sync();

  const panel = el('div', { class: 'sprite-controls' }, [compass, el('div', { class: 'sprite-row' }, [animation, addClip, style, size, angle]), exportRow]);
  footer.append(panel);
  const dispose = renderer.dispose.bind(renderer);
  renderer.dispose = () => {
    stop();
    panel.remove();
    dispose();
  };
}
