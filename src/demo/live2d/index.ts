/**
 * Opens real Live2D models in the portrait view, on your own computer only.
 * `main.ts` loads this in development (`npm run dev`), never in a built page:
 * Live2D asks for a contract before an app that takes in other people's
 * models is published. No Live2D code or model is in this repo; people pick
 * the files they downloaded, and those stay in their browser.
 */
import type { FaceState } from '../../core/animator';
import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, type ViewOptions } from '../../core/options';
import type { PortraitRenderer } from '../../renderers/portrait';
import { button } from '../../ui/dom';
import { startCore, type CubismCore } from './core';
import { boundsOf, Live2dPainter, type Bounds } from './draw';
import { Live2dModel, modelName, modelsIn } from './model';
import { keptFiles, keepFile } from './kept';
import { unzip, type Files } from './zip';

const CORE = /(^|\/)live2dcubismcore(\.min)?\.js$/i;
const RESOLUTION = { low: 0.75, medium: 1.25, high: 2 } as const;

/** Live2D files picked so far, for as long as the page is open. */
let core: CubismCore | null = null;
const models = new Map<string, { files: Files; path: string }>();
/** The one on stage, to come back to after a look at another view. */
let current: string | null = null;

async function take(file: File): Promise<void> {
  if (CORE.test(file.name)) {
    core ??= await startCore(file);
    return;
  }
  const files = await unzip(file);
  const scripts = [...files.keys()].filter((path) => CORE.test(path)).sort((a, b) => Number(/\.min\./.test(b)) - Number(/\.min\./.test(a)));
  if (scripts[0] && !core) core = await startCore(new Blob([await files.get(scripts[0])!()]));
  const found = modelsIn(files);
  for (const path of found) {
    let name = modelName(path);
    for (let i = 2; models.has(name) && models.get(name)!.path !== path; i++) name = `${modelName(path)} ${i}`;
    models.set(name, { files, path });
  }
  if (!found.length && !scripts.length) {
    const editor = [...files.keys()].some((path) => /\.(cmo3|can3|psd)$/i.test(path));
    throw new Error(editor ? 'it only has files for the Cubism Editor. Export the model for the SDK there first' : 'there is no Live2D model in it (.model3.json)');
  }
}

/** A model on a canvas in place of the portrait's. */
class Stage {
  readonly canvas = document.createElement('canvas');
  private readonly painter: Live2dPainter;
  private readonly bounds: Bounds;
  private raf = 0;
  private before = 0;
  private readonly stop = new AbortController();

  constructor(
    readonly model: Live2dModel,
    private readonly beside: HTMLCanvasElement,
    private view: ViewOptions,
    private readonly scenes: PortraitRenderer['scenes'],
  ) {
    this.canvas.className = 'cd-canvas-2d';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', `Live2D model ${model.name}`);
    model.cubism.update();
    this.bounds = boundsOf(model.cubism);
    this.painter = new Live2dPainter(this.canvas, model.cubism, model.textures);
    beside.after(this.canvas);
    beside.hidden = true;
    beside.style.display = 'none';
    this.setOptions({});
    const { signal } = this.stop;
    addEventListener('pointermove', (e) => {
      if (!this.view.lookAtPointer) return;
      const box = this.canvas.getBoundingClientRect();
      const away = (d: number) => d / (Math.abs(d) + Math.max(1, box.height) * 0.3);
      model.look = [away(e.clientX - box.left - box.width / 2), -away(e.clientY - box.top - box.height * 0.3)];
    }, { signal });
    document.documentElement.addEventListener('pointerleave', () => (model.look = [0, 0]), { signal });
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - (this.before || now)) / 1000);
      this.before = now;
      this.update(dt);
    };
    this.raf = requestAnimationFrame(tick);
  }

  setOptions(options: Partial<ViewOptions>): void {
    this.view = mergeViewOptions(this.view, options);
    const { view, model, canvas } = this;
    if (!view.lookAtPointer) model.look = [0, 0];
    model.lids = view.blink;
    model.swing = view.hairPhysics ? view.hairBounce : 0;
    // The size on the page is the portrait's; quality only changes how fine it is.
    const { width, height } = this.beside;
    const scale = RESOLUTION[view.quality] / RESOLUTION.medium;
    const [w, h] = [Math.round((width / height) * 1100 * scale), Math.round(1100 * scale)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const image = this.scenes.find((s) => s.id === view.scene)?.image;
    canvas.style.background = image ? `center / cover url("${image}")` : (view.background ?? '');
  }

  update(dt: number): void {
    this.model.update(dt * this.view.speed, this.view.idle);
    const { canvas, bounds: b } = this;
    const [w, h] = [b.right - b.left, b.top - b.bottom];
    // Tall figures are framed from the head down, like the portrait.
    const shown = Math.min(h, Math.max(w * (canvas.height / canvas.width), h * 0.62));
    const y = (1.88 / shown) * this.view.zoom;
    const x = (y * canvas.height) / canvas.width;
    const middle = b.top - shown / 2 / this.view.zoom;
    this.painter.draw([x, y, (-x * (b.left + b.right)) / 2, -y * middle]);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.stop.abort();
    this.painter.dispose();
    this.model.dispose();
    this.canvas.remove();
    this.beside.hidden = false;
    this.beside.style.display = '';
  }
}

/** Adds "Load Live2D" and the model's own controls under the portrait. */
export function attachLive2d(portrait: PortraitRenderer): void {
  const footer = document.querySelector('.cd-stage-footer');
  if (!footer) return;
  const panel = document.createElement('div');
  panel.className = 'anim-test';
  panel.style.cssText = 'display:flex;gap:6px;max-width:100%;overflow-x:auto;scrollbar-width:none;padding:3px;align-items:center';
  const status = document.createElement('span');
  status.className = 'sprite-status';
  status.setAttribute('role', 'status');
  const report = (message: string) => (status.textContent = message);
  const pick = document.createElement('input');
  pick.type = 'file';
  pick.multiple = true;
  pick.accept = '.zip,.js';
  const list = (label: string, first: string) => {
    const select = document.createElement('select');
    select.className = 'cd-roll-select';
    select.setAttribute('aria-label', label);
    select.append(new Option(first, ''));
    return select;
  };
  const who = list('Live2D model', 'My character');
  const motions = list('Live2D motion', 'Motion');
  const faces = list('Live2D expression', 'Expression');
  const load = button('Load Live2D', () => pick.click(), 'cd-btn cd-btn-small');
  load.title = 'Pick the Cubism SDK for Web .zip once, and .zip files of models. They stay in this browser.';
  panel.append(load, who, motions, faces, status);
  footer.append(panel);

  let stage: Stage | null = null;
  let turn = 0;
  let gone = false;
  let view: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };
  const fill = (select: HTMLSelectElement, options: { id: string; label: string }[]) => {
    select.replaceChildren(select.options[0]!, ...options.map((o) => new Option(o.label, o.id)));
    select.value = '';
    select.hidden = !options.length;
  };
  const list_ = () => {
    fill(who, [...models.keys()].map((name) => ({ id: name, label: name })));
    who.value = current ?? '';
  };
  const show = async (name: string | null) => {
    const asked = ++turn;
    report('');
    const source = name ? models.get(name) : undefined;
    let next: Stage | null = null;
    if (source) {
      if (!core) throw new Error('pick the Cubism SDK for Web .zip as well: it has the Cubism Core that models need');
      const model = await Live2dModel.open(core, source.files, source.path);
      if (asked !== turn || gone) return model.dispose();
      stage?.dispose();
      stage = null;
      try {
        next = new Stage(model, portrait.canvas, view, portrait.scenes);
      } catch (error) {
        model.dispose();
        throw error;
      }
    }
    stage?.dispose();
    stage = next;
    current = next ? name : null;
    who.value = current ?? '';
    fill(motions, next?.model.motions ?? []);
    fill(faces, (next?.model.expressions ?? []).map((id) => ({ id, label: id })));
  };
  const attempt = (work: Promise<unknown>) =>
    work.catch((error: unknown) => {
      who.value = current ?? '';
      report(`Couldn't open it: ${error instanceof Error ? error.message : String(error)}.`);
    });
  const add = async (files: File[], keep: boolean) => {
    const before = new Set(models.keys());
    for (const file of files) {
      await take(file);
      if (keep) await keepFile(file);
    }
    if (gone) return;
    list_();
    const first = [...models.keys()].find((name) => !before.has(name)) ?? (keep ? models.keys().next().value : undefined);
    if (keep && first) await show(first);
    else if (keep) report('Cubism Core ready. Now pick a model .zip.');
  };
  pick.addEventListener('change', () => {
    const files = [...(pick.files ?? [])];
    pick.value = '';
    if (!files.length) return;
    report('Opening…');
    void attempt(add(files, true));
  });
  who.addEventListener('change', () => void attempt(show(who.value || null)));
  motions.addEventListener('change', () => {
    if (motions.value) void attempt(stage!.model.play(motions.value));
    motions.selectedIndex = 0;
  });
  faces.addEventListener('change', () => stage?.model.express(faces.value || null));

  // The portrait's talking, reactions, options and picture go to the model while there is one.
  const own = {
    face: portrait.setFaceState.bind(portrait),
    expression: portrait.setExpression.bind(portrait),
    options: portrait.setOptions.bind(portrait),
    image: portrait.exportImage.bind(portrait),
    dispose: portrait.dispose.bind(portrait),
  };
  portrait.setFaceState = (state: FaceState) => {
    own.face(state);
    if (stage) stage.model.face = { ...stage.model.face, ...state };
  };
  portrait.setExpression = (expression) => {
    own.expression(expression);
    stage?.model.express(expression ?? (faces.value || null));
  };
  portrait.setOptions = (options) => {
    own.options(options);
    view = mergeViewOptions(view, options);
    stage?.setOptions(options);
  };
  portrait.exportImage = () =>
    stage ? new Promise((resolve, reject) => stage!.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))))) : own.image();
  portrait.dispose = () => {
    gone = true;
    stage?.dispose();
    stage = null;
    panel.remove();
    own.dispose();
  };

  list_();
  fill(motions, []);
  fill(faces, []);
  if (models.size) void attempt(show(current));
  else void keptFiles().then((files) => add(files, false)).catch((error: unknown) => console.warn('Live2D: could not reopen the files from last time', error));
}
