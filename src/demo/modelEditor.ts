/** The edit panel of the "Unstandardized Models" section: sliders for the model's parts, and painting on its textures. */
import type { ModelRenderer, ModelSliders, PaintedPixels, PaintSpot, Paper, Stroke, Within } from '../renderers/models';
import { colorOf, encodePng, hexOf, repeat } from '../renderers/models/paint';
import { browserStore } from '../content/vrm/files';
import { button, el } from '../ui/dom';

interface Kept {
  id: string;
  sliders: ModelSliders;
  /** By image of the file. */
  paint: Record<number, PaintedPixels>;
}
interface Step {
  undo(): void;
  redo(): void;
}
type Tool = 'pencil' | 'eraser' | 'line' | 'rectangle' | 'fill' | 'pick' | 'move' | 'axis';

const kept = browserStore<Kept>('character-designer-glb-edits');

const BONE = [['length', 'Length', 0.5, 1.6], ['thickness', 'Thickness', 0.5, 1.6], ['size', 'Size', 0.5, 2]] as const;
const PIECE = [['size', 'Size', 0, 2, 1], ['side', 'Sideways', -0.2, 0.2, 0], ['up', 'Up', -0.2, 0.2, 0], ['forward', 'Forward', -0.2, 0.2, 0]] as const;
const TOOLS: readonly [Tool, string, string][] = [
  ['pencil', 'Pencil', 'Paints whole pixels'],
  ['eraser', 'Eraser', "Brings the model's own pixels back"],
  ['line', 'Line', 'Drag from one end to the other'],
  ['rectangle', 'Rectangle', 'Drag from corner to corner'],
  ['fill', 'Fill', 'Fills touching pixels of one color'],
  ['pick', 'Pick color', 'Takes the color of a pixel'],
  ['move', 'Move', 'Turns the model, or moves the flat texture'],
];
const MIRRORS = [[null, 'Off'], ['x', 'Left-right'], ['y', 'Up-down']] as const;
const MAX_BRUSH = 64;

export function download(name: string, data: Uint8Array<ArrayBuffer>, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = el('a', { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const fileName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'texture';

export interface ModelEditor {
  /** Opens and closes the panel. */
  button: HTMLButtonElement;
  /** Brings back what was changed on the model that is on stage now. */
  load(id: string): Promise<void>;
  /** Drops what was changed on it, when its file goes. */
  forget(): Promise<void>;
  /** Whether the model differs from its file. */
  readonly changed: boolean;
}

export function modelEditor(renderer: ModelRenderer, report: (message: string) => void, saveModel: () => Promise<void>): ModelEditor {
  let id = '';
  let sliders: ModelSliders = { bones: {}, pieces: {} };
  let past: Step[] = [];
  let future: Step[] = [];
  let mode: 'shape' | 'paint' = 'shape';
  let tool: Tool = 'pencil';
  let color = colorOf('#d23c3c');
  let size = 1;
  let filled = false;
  let mirror: Paper['mirror'] = null;
  /** The tool to go back to once the axis is placed. */
  let held: Tool = 'pencil';
  let part = '';
  let piece = '';
  let apart = false;
  let paper: Paper | null = null;
  let saving = 0;
  let unsaved: (() => Promise<void>) | null = null;

  const undo = button('Undo', () => step(past, future, 'undo'), 'cd-btn cd-btn-small');
  const redo = button('Redo', () => step(future, past, 'redo'), 'cd-btn cd-btn-small');
  const body = el('div', { class: 'model-editor-body' });
  const tabs = el('div', { class: 'model-editor-row', role: 'group', 'aria-label': 'What to edit' });
  const panel = el('section', { class: 'model-editor', 'aria-label': 'Edit model', hidden: '' }, [
    el('div', { class: 'cd-options-head' }, [el('strong', {}, ['Edit model']), undo, redo, button('✕', () => toggle(false), 'cd-btn cd-btn-small')]),
    tabs,
    body,
    el('div', { class: 'model-editor-foot' }, [button('Save model (.glb)', () => void saveModel().catch((error: unknown) => report(`Couldn't save the model: ${error instanceof Error ? error.message : String(error)}.`)), 'cd-btn cd-btn-small')]),
  ]);
  panel.querySelector('.cd-options-head button:last-child')!.setAttribute('aria-label', 'Close');
  const open = button('Sliders and paint', () => toggle(!!panel.hidden), 'cd-btn cd-btn-small');
  open.setAttribute('aria-expanded', 'false');

  // ---------------------------------------------------------------- keeping and taking back

  const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
  const hasSliders = () =>
    Object.values(sliders.bones).some((s) => Object.values(s).some((v) => v !== 1)) ||
    Object.values(sliders.pieces).some((s) => Object.entries(s).some(([k, v]) => v !== (k === 'size' ? 1 : 0)));
  const changed = () => hasSliders() || renderer.papers.some((p) => p.painted);

  const save = () => {
    clearTimeout(saving);
    const [now, papers, shape, moved] = [id, renderer.papers, sliders, hasSliders()];
    unsaved = async () => {
      unsaved = null;
      const paint = Object.fromEntries(papers.map((p) => [p.image, p.changes()] as const).filter(([, c]) => c.at.length));
      if (!Object.keys(paint).length && !moved) return kept.remove(now);
      if (!(await kept.put({ id: now, sliders: shape, paint }))) report("This browser doesn't keep changes: save the model before you close the page.");
    };
    saving = window.setTimeout(() => void unsaved?.(), 400);
  };
  const did = (one: Step) => {
    past.push(one);
    if (past.length > 200) past.shift();
    future = [];
    sync();
    save();
  };
  const step = (from: Step[], to: Step[], way: keyof Step) => {
    if (touched.size) return; // in the middle of a stroke
    const one = from.pop();
    if (!one) return;
    one[way]();
    to.push(one);
    sync();
    save();
  };
  const sync = () => {
    undo.disabled = !past.length;
    redo.disabled = !future.length;
  };

  // ---------------------------------------------------------------- shape

  let waiting = 0;
  let grown = false;
  /** While a slider moves the view stays, so the change can be seen; `done` brings the model back into view. */
  const reshape = (done = true) => {
    grown ||= done;
    waiting ||= requestAnimationFrame(() => {
      waiting = 0;
      renderer.reshape(sliders);
      if (grown) renderer.refit();
      grown = false;
    });
  };
  /** Changes the sliders as one step. */
  const setSliders = (to: ModelSliders, before = sliders) => {
    sliders = to;
    reshape();
    if (same(before, to)) return;
    const put = (s: ModelSliders) => () => {
      sliders = s;
      reshape();
      if (mode === 'shape') show();
    };
    did({ undo: put(before), redo: put(to) });
  };
  const slider = (kind: 'bones' | 'pieces', keys: string[], field: string, label: string, min: number, max: number, rest: number): HTMLElement => {
    const read = () => (sliders[kind][keys[0]!] as Record<string, number> | undefined)?.[field] ?? rest;
    const text = () => `${Math.round(read() * 100)}%`;
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: '0.01', value: String(read()), 'aria-label': label });
    const value = el('output', {}, [text()]);
    let before: ModelSliders | null = null;
    input.addEventListener('input', () => {
      before ??= sliders;
      const group = { ...sliders[kind] } as Record<string, Record<string, number>>;
      for (const key of keys) group[key] = { ...group[key], [field]: Number(input.value) };
      sliders = { ...sliders, [kind]: group };
      value.textContent = text();
      reshape(false);
    });
    input.addEventListener('change', () => {
      if (before) setSliders(sliders, before);
      before = null;
    });
    return el('label', { class: 'model-editor-slider' }, [el('span', {}, [label]), input, value]);
  };
  const without = (kind: 'bones' | 'pieces', keys: string[]) => {
    const group = { ...sliders[kind] };
    for (const key of keys) delete group[key];
    setSliders({ ...sliders, [kind]: group });
    show();
  };

  const shapePage = (): Node[] => {
    const { bones = [], pieces = [] } = renderer.parts ?? {};
    const page: Node[] = [];
    const chosen = bones.find((b) => b.id === part) ?? bones[0];
    if (chosen) {
      part = chosen.id;
      const keys = chosen.pair ? [`${part}.l`, `${part}.r`] : [part];
      const row = el('div', { class: 'model-editor-row is-wrapping', role: 'group', 'aria-label': 'Part' }, bones.map((b) => press(b.label, b.id === part, () => {
        part = b.id;
        show();
      })));
      const own = (key: string[], side: string) => BONE.map(([field, label, min, max]) => slider('bones', key, field, side + label, min, max, 1));
      page.push(row);
      if (chosen.pair) {
        const box = el('input', { type: 'checkbox' });
        box.checked = apart;
        box.addEventListener('change', () => {
          apart = box.checked;
          show();
        });
        page.push(el('label', { class: 'model-editor-check' }, [box, 'Left and right separately']));
      }
      page.push(...(chosen.pair && apart ? [...own([keys[0]!], 'Left '), ...own([keys[1]!], 'Right ')] : own(keys, '')));
      page.push(button(`Reset ${chosen.label.toLowerCase()}`, () => without('bones', keys), 'cd-btn cd-btn-small'));
    }
    if (pieces.length) {
      const one = pieces.find((p) => p.id === piece) ?? pieces[0]!;
      piece = one.id;
      const pick = el('select', { class: 'cd-roll-select', 'aria-label': 'Piece' }, pieces.map((p) => new Option(p.label, p.id, false, p.id === piece)));
      pick.addEventListener('change', () => {
        piece = pick.value;
        show();
      });
      page.push(el('h3', {}, [bones.length ? 'Loose pieces' : 'Pieces']), pick);
      page.push(...PIECE.map(([field, label, min, max, rest]) => slider('pieces', [piece], field, label, min, max, rest)));
      page.push(button('Reset piece', () => without('pieces', [piece]), 'cd-btn cd-btn-small'));
    }
    if (!page.length) page.push(el('p', { class: 'cd-dialog-hint' }, ['This model has no parts to change.']));
    else page.push(button('Reset all sliders', () => {
      setSliders({ bones: {}, pieces: {} });
      show();
    }, 'cd-btn cd-btn-small'));
    return page;
  };

  // ---------------------------------------------------------------- paint

  const flat = el('canvas', { class: 'model-editor-flat', 'aria-label': 'Flat texture' });
  const place = { zoom: 1, x: 0, y: 0 };
  let sheet: HTMLCanvasElement | null = null;
  let hover: { x: number; y: number } | null = null;
  let grid = true;
  let drawing = 0;
  let stale = true;

  const drawFlat = (pixels = false) => {
    stale ||= pixels;
    drawing ||= requestAnimationFrame(() => {
      drawing = 0;
      if (!paper || !flat.isConnected) return;
      const { width, height } = paper;
      if (!sheet || sheet.width !== width || sheet.height !== height) sheet = el('canvas', { width: String(width), height: String(height) });
      if (stale) sheet.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(paper.data), width, height), 0, 0);
      stale = false;
      const ratio = window.devicePixelRatio || 1;
      const [w, h] = [flat.clientWidth, flat.clientHeight];
      Object.assign(flat, { width: Math.round(w * ratio), height: Math.round(h * ratio) });
      const g = flat.getContext('2d')!;
      g.scale(ratio, ratio);
      g.imageSmoothingEnabled = false;
      const { zoom, x, y } = place;
      g.save();
      g.beginPath();
      g.rect(x, y, width * zoom, height * zoom);
      g.clip();
      // The usual squares behind see-through pixels.
      for (let v = 0; v < h; v += 8) {
        for (let u = 0; u < w; u += 8) {
          g.fillStyle = (u + v) % 16 ? '#c9ccd3' : '#f2f3f5';
          g.fillRect(u, v, 8, 8);
        }
      }
      g.drawImage(sheet, x, y, width * zoom, height * zoom);
      if (grid && zoom >= 6) {
        g.beginPath();
        for (let u = Math.max(0, Math.floor(-x / zoom)); u <= Math.min(width, (w - x) / zoom); u++) g.rect(x + u * zoom, 0, 0, h);
        for (let v = Math.max(0, Math.floor(-y / zoom)); v <= Math.min(height, (h - y) / zoom); v++) g.rect(0, y + v * zoom, w, 0);
        g.lineWidth = 1 / ratio;
        g.strokeStyle = 'rgb(128 128 128 / 0.6)';
        g.stroke();
      }
      g.restore();
      const outline = (path: () => void) => {
        for (const [line, style] of [[3, '#000'], [1, '#fff']] as const) {
          g.lineWidth = line;
          g.strokeStyle = style;
          g.beginPath();
          path();
          g.stroke();
        }
      };
      if (mirror) {
        const [across, down] = [x + paper.axis.x * zoom, y + paper.axis.y * zoom];
        outline(() => {
          g.moveTo(mirror === 'x' ? across : x, mirror === 'x' ? y : down);
          g.lineTo(mirror === 'x' ? across : x + width * zoom, mirror === 'x' ? y + height * zoom : down);
        });
      }
      if (hover && tool !== 'axis') {
        const n = tool === 'fill' || tool === 'pick' || (tool === 'rectangle' && filled) ? 1 : size;
        const [left, top] = [hover.x - ((n - 1) >> 1), hover.y - ((n - 1) >> 1)];
        outline(() => {
          g.rect(x + left * zoom, y + top * zoom, n * zoom, n * zoom);
          if (!mirror || tool === 'pick') return;
          const { axis } = paper!;
          g.rect(x + (mirror === 'x' ? 2 * axis.x - left - n : left) * zoom, y + (mirror === 'y' ? 2 * axis.y - top - n : top) * zoom, n * zoom, n * zoom);
        });
      }
    });
  };
  const fit = () => {
    if (!paper || !flat.clientWidth) return;
    const zoom = Math.min(flat.clientWidth / paper.width, flat.clientHeight / paper.height);
    place.zoom = zoom >= 1 ? Math.floor(zoom) : zoom;
    place.x = Math.round((flat.clientWidth - paper.width * place.zoom) / 2);
    place.y = Math.round((flat.clientHeight - paper.height * place.zoom) / 2);
    drawFlat(true);
  };
  const zoomBy = (more: boolean, x = flat.clientWidth / 2, y = flat.clientHeight / 2) => {
    const { zoom } = place;
    // Whole steps from 1 up, so every pixel stays a square of the same size.
    const next = more ? (zoom < 1 ? Math.min(1, zoom * 2) : Math.min(40, zoom + Math.max(1, Math.round(zoom * 0.25)))) : zoom > 1 ? zoom - Math.max(1, Math.round(zoom * 0.2)) : Math.max(0.1, zoom / 2);
    place.x = Math.round(x - ((x - place.x) / zoom) * next);
    place.y = Math.round(y - ((y - place.y) / zoom) * next);
    place.zoom = next;
    drawFlat();
  };
  const turnTo = (to: Paper) => {
    if (paper === to) return;
    paper = to;
    const pick = body.querySelector<HTMLSelectElement>('.model-editor-paper');
    if (pick) pick.value = String(renderer.papers.indexOf(to));
    showAxis();
    fit();
  };

  let axisInput: HTMLInputElement | null = null;
  const showAxis = () => {
    if (!axisInput || !paper || !mirror) return;
    axisInput.max = String(mirror === 'x' ? paper.width : paper.height);
    axisInput.value = String(paper.axis[mirror]);
  };
  const placeAxis = (to: number) => {
    if (!paper || !mirror || !Number.isFinite(to)) return;
    paper.axis[mirror] = Math.min(mirror === 'x' ? paper.width : paper.height, Math.max(0, Math.round(to * 2) / 2));
    drawFlat();
  };
  let brushInputs: HTMLInputElement[] = [];
  const setSize = (to: number, from?: HTMLInputElement) => {
    size = Math.min(MAX_BRUSH, Math.max(1, Math.round(to) || 1));
    for (const input of brushInputs) if (input !== from) input.value = String(size);
    drawFlat();
  };

  /** Shapes are drawn anew from where the drag began; the other tools go on from the last pixel. */
  const isShape = () => tool === 'line' || tool === 'rectangle';
  const touched = new Set<Paper>();
  const dab = (to: { paper: Paper; x: number; y: number; within: Within }, from: { x: number; y: number } | null) => {
    if (!touched.has(to.paper)) {
      to.paper.mirror = mirror;
      to.paper.begin();
      touched.add(to.paper);
    }
    const ink = tool === 'eraser' ? null : color;
    const start = from ?? to;
    if (isShape()) to.paper.rewind();
    if (tool === 'fill') to.paper.fill(to.x, to.y, color, to.within);
    else if (tool === 'rectangle') to.paper.rect(start.x, start.y, to.x, to.y, size, ink, filled, to.within);
    else to.paper.line(start.x, start.y, to.x, to.y, size, ink, to.within);
    renderer.repaint(to.paper);
    drawFlat(true);
  };
  const finish = () => {
    const strokes = [...touched].flatMap((p) => p.end() ?? []);
    touched.clear();
    if (strokes.length) remember(strokes);
  };
  const remember = (strokes: Stroke[]) => {
    const run = (back: boolean) => () => {
      for (const s of strokes) {
        repeat(s, back);
        renderer.repaint(s.paper);
      }
      drawFlat(true);
    };
    did({ undo: run(true), redo: run(false) });
  };
  const take = (from: Paper, x: number, y: number) => {
    color = (from.color(x, y) | 0xff000000) >>> 0;
    tool = 'pencil';
    show();
  };

  const at = (event: PointerEvent | WheelEvent) => {
    const box = flat.getBoundingClientRect();
    return { px: event.clientX - box.left, py: event.clientY - box.top };
  };
  const pixel = (event: PointerEvent) => {
    const { px, py } = at(event);
    return { x: Math.floor((px - place.x) / place.zoom), y: Math.floor((py - place.y) / place.zoom) };
  };
  const axisAt = (event: PointerEvent) => {
    const { px, py } = at(event);
    placeAxis(mirror === 'x' ? (px - place.x) / place.zoom : (py - place.y) / place.zoom);
    showAxis();
  };
  const axisDone = () => {
    tool = held;
    show();
  };
  const inside = ({ x, y }: { x: number; y: number }) => !!paper && x >= 0 && y >= 0 && x < paper.width && y < paper.height;
  let last: { x: number; y: number } | null = null;
  let pan: { px: number; py: number } | null = null;
  flat.addEventListener('pointerdown', (event) => {
    if (!paper || last || pan) return;
    event.preventDefault();
    flat.setPointerCapture(event.pointerId);
    if (event.button || tool === 'move') {
      pan = at(event);
      return;
    }
    const spot = pixel(event);
    if (tool === 'pick') return void (inside(spot) && take(paper, spot.x, spot.y));
    if (tool === 'fill' && !inside(spot)) return;
    last = spot;
    if (tool === 'axis') return axisAt(event);
    dab({ paper, ...spot, within: null }, null);
  });
  flat.addEventListener('pointermove', (event) => {
    if (pan) {
      const { px, py } = at(event);
      place.x += px - pan.px;
      place.y += py - pan.py;
      pan = { px, py };
      return drawFlat();
    }
    hover = pixel(event);
    if (last && tool === 'axis') axisAt(event);
    else if (last && tool !== 'fill') {
      dab({ paper: paper!, ...hover, within: null }, last);
      if (!isShape()) last = hover;
    }
    drawFlat();
  });
  const lift = () => {
    const placed = last && tool === 'axis';
    if (last) finish();
    last = pan = null;
    if (placed) axisDone();
  };
  flat.addEventListener('pointerup', lift);
  flat.addEventListener('pointercancel', lift);
  flat.addEventListener('pointerleave', () => {
    hover = null;
    drawFlat();
  });
  flat.addEventListener('contextmenu', (event) => event.preventDefault());
  flat.addEventListener('wheel', (event) => {
    event.preventDefault();
    const { px, py } = at(event);
    zoomBy(event.deltaY < 0, px, py);
  }, { passive: false });
  const sized = new ResizeObserver(() => (flat.width ? drawFlat() : undefined));
  sized.observe(flat);

  const paintPage = (): Node[] => {
    const papers = renderer.papers;
    if (!papers.length) return [el('p', { class: 'cd-dialog-hint' }, ['This model has no textures to paint on.'])];
    if (!paper || !papers.includes(paper)) paper = papers[0]!;
    const ink = el('input', { type: 'color', value: hexOf(color), 'aria-label': 'Color' });
    ink.addEventListener('input', () => (color = colorOf(ink.value)));
    const range = { min: '1', max: String(MAX_BRUSH), step: '1' };
    const brush = el('input', { type: 'range', ...range, value: String(size), 'aria-label': 'Brush size' });
    const exact = el('input', { type: 'number', ...range, value: String(size), 'aria-label': 'Brush size in pixels' });
    brushInputs = [brush, exact];
    for (const input of brushInputs) input.addEventListener('input', () => setSize(Number(input.value), input));
    exact.addEventListener('change', () => (exact.value = String(size)));
    const solid = el('input', { type: 'checkbox' });
    solid.checked = filled;
    solid.addEventListener('change', () => (filled = solid.checked));
    axisInput = mirror && el('input', { type: 'number', min: '0', step: '0.5', 'aria-label': 'Mirror axis in pixels' });
    axisInput?.addEventListener('input', () => axisInput?.value && placeAxis(Number(axisInput.value)));
    axisInput?.addEventListener('change', showAxis);
    showAxis();
    const pick = el('select', { class: 'cd-roll-select model-editor-paper', 'aria-label': 'Texture' }, papers.map((p, i) => new Option(`${p.name} (${p.width}×${p.height})`, String(i), false, p === paper)));
    pick.addEventListener('change', () => turnTo(papers[Number(pick.value)]!));
    const lines = el('input', { type: 'checkbox' });
    lines.checked = grid;
    lines.addEventListener('change', () => {
      grid = lines.checked;
      drawFlat();
    });
    const small = 'cd-btn cd-btn-small';
    const [less, more] = [button('−', () => zoomBy(false), small), button('+', () => zoomBy(true), small)];
    less.setAttribute('aria-label', 'Zoom out');
    more.setAttribute('aria-label', 'Zoom in');
    requestAnimationFrame(() => (place.zoom && sheet && !stale && sheet.width === paper?.width ? drawFlat(true) : fit()));
    return [
      el('div', { class: 'model-editor-row is-wrapping', role: 'group', 'aria-label': 'Tool' }, TOOLS.map(([name, label, title]) => {
        const b = press(label, tool === name, () => {
          tool = name;
          show();
        });
        b.title = title;
        return b;
      })),
      el('div', { class: 'model-editor-row' }, [ink, el('label', { class: 'model-editor-slider' }, [el('span', {}, ['Brush']), brush, exact])]),
      ...(tool === 'rectangle' ? [el('label', { class: 'model-editor-check' }, [solid, 'Filled rectangle'])] : []),
      el('div', { class: 'model-editor-row is-wrapping', role: 'group', 'aria-label': 'Mirror' }, [
        el('span', { class: 'model-editor-check' }, ['Mirror']),
        ...MIRRORS.map(([way, label]) => press(label, mirror === way, () => {
          mirror = way;
          if (tool === 'axis') tool = held;
          show();
        })),
      ]),
      ...(axisInput ? [el('div', { class: 'model-editor-row' }, [
        el('label', { class: 'model-editor-check' }, ['Axis at', axisInput, 'px']),
        press('Place axis', tool === 'axis', () => {
          if (tool === 'axis') return axisDone();
          held = tool;
          tool = 'axis';
          show();
        }),
      ])] : []),
      pick,
      flat,
      el('div', { class: 'model-editor-row' }, [less, more, button('Fit', fit, small), el('label', { class: 'model-editor-check' }, [lines, 'Pixel grid'])]),
      el('p', { class: 'cd-dialog-hint' }, ['Paint on the model or on the flat texture. Drag beside the model to turn it. [ and ] change the brush.']),
      el('div', { class: 'model-editor-row is-wrapping' }, [
        button('Save texture (.png)', () => void encodePng(paper!.width, paper!.height, paper!.data).then((png) => download(`${fileName(paper!.name)}.png`, png, 'image/png')), small),
        button('Reset texture', () => {
          paper!.begin();
          paper!.stamp(0, 0, 2 * Math.max(paper!.width, paper!.height), null);
          const before = paper!.end();
          if (before) remember([before]);
          renderer.repaint(paper!);
          drawFlat(true);
        }, small),
      ]),
    ];
  };

  // On the model itself. Where a stroke starts on it, the view must not turn.
  const stage = renderer.canvas!.parentElement!;
  let stroke: { pointer: number; x: number; y: number; spot: PaintSpot | null } | null = null;
  const painting = () => !panel.hidden && mode === 'paint' && tool !== 'move';
  const down = (event: PointerEvent) => {
    if (event.target !== renderer.canvas || !painting()) return;
    if (stroke) return event.stopPropagation(); // a second finger
    if (event.button) return;
    const spot = renderer.pick(event.clientX, event.clientY);
    if (!spot) return;
    event.stopPropagation();
    event.preventDefault();
    turnTo(spot.paper);
    if (tool === 'pick') return take(spot.paper, spot.x, spot.y);
    if (tool === 'axis') {
      placeAxis((mirror === 'x' ? spot.x : spot.y) + 0.5);
      return axisDone();
    }
    renderer.frozen = true;
    renderer.canvas!.setPointerCapture(event.pointerId);
    stroke = { pointer: event.pointerId, x: event.clientX, y: event.clientY, spot };
    dab(spot, null);
  };
  const move = (event: PointerEvent) => {
    if (!painting()) return;
    if (!stroke) {
      if (event.buttons || event.target !== renderer.canvas) return;
      const spot = renderer.pick(event.clientX, event.clientY);
      renderer.canvas!.style.cursor = spot ? 'crosshair' : '';
      hover = spot && spot.paper === paper ? spot : null;
      return drawFlat();
    }
    event.stopPropagation();
    if (event.pointerId !== stroke.pointer || tool === 'fill') return;
    if (isShape()) {
      const [spot, start] = [renderer.pick(event.clientX, event.clientY), stroke.spot!];
      // The texture isn't one piece: off the patch the shape stays as it was.
      if (spot?.paper !== start.paper || !start.within!(spot.y * spot.paper.width + spot.x)) return;
      hover = spot;
      return dab({ ...spot, within: start.within }, start);
    }
    const [dx, dy] = [event.clientX - stroke.x, event.clientY - stroke.y];
    const steps = Math.min(24, Math.ceil(Math.hypot(dx, dy) / 2));
    for (let i = 1; i <= steps; i++) {
      const spot = renderer.pick(stroke.x + (dx * i) / steps, stroke.y + (dy * i) / steps);
      const before = stroke.spot;
      // Close pixels of one patch are joined. Others are across a seam.
      const joined = spot && before && spot.paper === before.paper && Math.hypot(spot.x - before.x, spot.y - before.y) <= 8 + size && spot.within!(before.y * before.paper.width + before.x);
      if (spot) dab(spot, joined ? before : null);
      stroke.spot = spot;
    }
    Object.assign(stroke, { x: event.clientX, y: event.clientY });
    hover = stroke.spot?.paper === paper ? stroke.spot : null;
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== stroke?.pointer) return;
    event.stopPropagation();
    stroke = null;
    renderer.frozen = false;
    finish();
  };
  stage.addEventListener('pointerdown', down, true);
  stage.addEventListener('pointermove', move, true);
  stage.addEventListener('pointerup', up, true);
  stage.addEventListener('pointercancel', up, true);

  // ---------------------------------------------------------------- the panel

  function press(label: string, on: boolean, run: () => void): HTMLButtonElement {
    const b = button(label, run, `cd-btn cd-btn-small${on ? ' cd-btn-primary' : ''}`);
    b.setAttribute('aria-pressed', String(on));
    return b;
  }
  function show(): void {
    const paint = mode === 'paint' && !panel.hidden;
    if (paint) {
      try {
        renderer.openPapers();
      } catch (error) {
        report(`Couldn't open the textures: ${error instanceof Error ? error.message : String(error)}.`);
      }
    }
    renderer.sharpen(paint);
    if (!paint && renderer.canvas) renderer.canvas.style.cursor = '';
    if (panel.hidden) return;
    const label = (document.activeElement as HTMLElement | null)?.textContent;
    const focused = panel.contains(document.activeElement);
    tabs.replaceChildren(...([['shape', 'Sliders'], ['paint', 'Paint']] as const).map(([to, name]) => press(name, mode === to, () => {
      mode = to;
      show();
    })));
    body.replaceChildren(...(mode === 'shape' ? shapePage() : paintPage()));
    // A pressed button is drawn anew: keep the keyboard on it.
    if (focused) [...panel.querySelectorAll('button')].find((b) => b.textContent === label)?.focus({ preventScroll: true });
    sync();
  }
  function toggle(on: boolean): void {
    panel.hidden = !on;
    open.setAttribute('aria-expanded', String(on));
    show();
    if (!on) open.focus({ preventScroll: true });
  }
  const key = (event: KeyboardEvent) => {
    if (panel.hidden || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.matches?.('textarea, input:not([type=range], [type=checkbox], [type=color])')) return;
    if (!(event.ctrlKey || event.metaKey)) {
      if (mode === 'paint' && (event.key === '[' || event.key === ']')) setSize(size + (event.key === ']' ? 1 : -1));
      return;
    }
    const letter = event.key.toLowerCase();
    if (letter !== 'z' && letter !== 'y') return;
    event.preventDefault();
    if (letter === 'y' || event.shiftKey) step(future, past, 'redo');
    else step(past, future, 'undo');
  };
  window.addEventListener('keydown', key);
  (stage.closest('.cd-stage-main') ?? stage).append(panel);

  renderer.onDispose = () => {
    cancelAnimationFrame(waiting);
    void unsaved?.();
    clearTimeout(saving);
    sized.disconnect();
    window.removeEventListener('keydown', key);
    stage.removeEventListener('pointerdown', down, true);
    stage.removeEventListener('pointermove', move, true);
    stage.removeEventListener('pointerup', up, true);
    stage.removeEventListener('pointercancel', up, true);
    panel.remove();
  };

  return {
    button: open,
    get changed() {
      return changed();
    },
    async forget() {
      clearTimeout(saving);
      unsaved = null;
      await kept.remove(id);
    },
    async load(next) {
      clearTimeout(saving);
      await unsaved?.();
      const old = await kept.get(next).catch(() => undefined);
      id = next;
      past = [];
      future = [];
      paper = null;
      sheet = null;
      sliders = old?.sliders ?? { bones: {}, pieces: {} };
      if (!next) {
        panel.hidden = true;
        open.setAttribute('aria-expanded', 'false');
      }
      if (old) {
        if (hasSliders()) {
          renderer.reshape(sliders);
          renderer.refit();
        }
        if (Object.keys(old.paint).length) {
          for (const p of renderer.openPapers()) {
            const painted = old.paint[p.image];
            if (!painted) continue;
            p.restore(painted);
            renderer.repaint(p);
          }
        }
      }
      show();
      sync();
    },
  };
}
