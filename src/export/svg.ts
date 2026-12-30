/**
 * A character as vector drawings: the whole figure from 8 or 16 sides, with
 * every worn part in a group of its own, and each part as a file too, for
 * drawing programs and SVG animation.
 */
import { serializeCharacter, withHidden, withStandIns, type CharacterData, type Credit, type GameExportChoice, type GameExportFile, type PartRegistry } from '../core';
import type { ThreePack } from '../renderers/three/types';
import { zip } from '../sprites/zip';
import { creditsText, partCredits } from './credits';
import { breathe, fileName, megabytes } from './names';
import type { Tracer } from './tracer';
import { VectorBaker, type Cut, type VectorDirections, type VectorSet } from './vector';

/** What `<name>.json` says. */
export interface VectorSetData {
  name: string;
  /** Size of every drawing; they all line up. */
  size: { width: number; height: number };
  /** The ground under the middle of the character. */
  origin: { x: number; y: number };
  pixelsPerMeter: number;
  /** All directions in one file, and turning on the spot. */
  sheet: string;
  turnaround: string;
  directions: {
    /** `S` faces the viewer; they go clockwise on the screen. */
    direction: string;
    /** Degrees turned from facing the viewer. */
    turn: number;
    file: string;
    /** From the furthest to the nearest, as they are stacked in the file. `part` is what is worn there. */
    layers: { id: string; part: string | null; file: string }[];
    /** Where the joints are, to turn parts around. */
    joints: Record<string, [number, number]>;
  }[];
}

const bytes = (value: unknown) => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value, null, 1));
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const traced = (trace: Tracer, cut: Cut | null): string => (cut ? `<g transform="translate(${cut.x} ${cut.y})">${trace(cut.pixels, cut.width, cut.height).replace(/\n/g, '')}</g>` : '');

const svg = (set: Pick<VectorSet, 'width' | 'height'>, title: string, inside: string, columns = 1, rows = 1): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${set.width * columns} ${set.height * rows}" width="${set.width * columns}" height="${set.height * rows}"><title>${escape(title)}</title>\n${inside}\n</svg>\n`;

/** Files of a baked set. `prefix` keeps ids apart where several directions share a file. */
export async function vectorFiles(set: VectorSet, character: CharacterData, trace: Tracer, progress: (done: number) => void = () => {}): Promise<{ files: Record<string, string>; data: VectorSetData }> {
  const name = fileName(character.name);
  const files: Record<string, string> = {};
  const data: VectorSetData = { name: character.name, size: { width: set.width, height: set.height }, origin: set.origin, pixelsPerMeter: Math.round(set.scale * 100) / 100, sheet: `${name}-sheet.svg`, turnaround: `${name}-turnaround.svg`, directions: [] };
  const figures: string[] = [];
  for (const [i, shot] of set.shots.entries()) {
    const groups = (prefix: string) => [
      ...shot.layers.map((l, n) => `<g id="${prefix}${l.id}"${character.parts[l.id] ? ` data-part="${escape(character.parts[l.id]!)}"` : ''}>${shown[n]}</g>`),
      `<g id="${prefix}joints" display="none">${Object.entries(shot.joints).map(([joint, [x, y]]) => `<circle id="${prefix}joint-${joint}" cx="${x}" cy="${y}" r="3"/>`).join('')}</g>`,
    ].join('\n');
    const shown = shot.layers.map((l) => traced(trace, l.shown));
    const file = `${name}-${shot.direction}.svg`;
    files[file] = svg(set, `${character.name}, ${shot.direction}`, groups(''));
    figures.push(groups(`${shot.direction}-`));
    const layers = shot.layers.map((l) => {
      const part = `parts/${shot.direction}/${l.id}.svg`;
      files[part] = svg(set, `${character.name}, ${shot.direction}, ${l.id}`, `<g id="${l.id}">${traced(trace, l.whole)}</g>`);
      return { id: l.id, part: character.parts[l.id] ?? null, file: part };
    });
    data.directions.push({ direction: shot.direction, turn: shot.turn, file, layers, joints: shot.joints });
    progress((i + 1) / set.shots.length);
    await breathe();
  }
  const columns = Math.min(8, figures.length);
  files[data.sheet] = svg(set, `${character.name}, ${figures.length} directions`, figures.map((f, i) => `<g id="${set.shots[i]!.direction}" transform="translate(${(i % columns) * set.width} ${Math.floor(i / columns) * set.height})">\n${f}\n</g>`).join('\n'), columns, Math.ceil(figures.length / columns));
  // One direction at a time, an eighth of a second each.
  const n = figures.length;
  const times = Array.from({ length: n + 1 }, (_, k) => Math.round((k / n) * 1e4) / 1e4).join(';');
  files[data.turnaround] = svg(set, `${character.name}, turning`, figures.map((f, i) => `<g id="${set.shots[i]!.direction}" display="none">\n<animate attributeName="display" dur="${(n * 0.125 * (16 / n)).toFixed(1)}s" repeatCount="indefinite" calcMode="discrete" keyTimes="${times}" values="${Array.from({ length: n + 1 }, (_, k) => (k % n === i ? 'inline' : 'none')).join(';')}"/>\n${f}\n</g>`).join('\n'));
  files[`${name}.json`] = JSON.stringify(data, null, 1);
  return { files, data };
}

export interface VectorExportOptions {
  sources?: readonly Credit[];
  /** Stands in for the tracer, in tests. */
  tracer?: () => Promise<Tracer>;
}

/** The zip the export window saves. */
export async function exportVectors(registry: PartRegistry, pack: ThreePack, character: CharacterData, choice: Pick<GameExportChoice, 'view'>, directions: VectorDirections, options: VectorExportOptions = {}, progress: (done: number) => void = () => {}): Promise<GameExportFile> {
  const trace = await (options.tracer ?? (async () => (await import('./tracer')).loadTracer()))();
  const baker = new VectorBaker(registry, pack);
  try {
    const size = 1024;
    const set = await baker.bake(character, { directions, size, line: size / 450, hidden: choice.view.hidden ?? [] }, (done) => progress(done * 0.8));
    if (!set.shots.length) throw new Error('There is nothing to draw');
    const { files, data } = await vectorFiles(set, character, trace, (done) => progress(0.8 + done * 0.2));
    const drawn = withStandIns(registry, withHidden(registry, character, choice.view.hidden ?? []), (id) => !!pack.parts[id]);
    const credits = partCredits(registry, drawn);
    const name = fileName(character.name);
    const zipped = zip({
      ...Object.fromEntries(Object.entries(files).map(([file, text]) => [file, bytes(text)])),
      [`${name}.character.json`]: bytes(serializeCharacter(character)),
      'CREDITS.txt': bytes(creditsText(character.name, credits, options.sources)),
    });
    const parts = data.directions.reduce((sum, d) => sum + d.layers.length, 0);
    return { name: `${name}-svg-${directions}.zip`, data: zipped, summary: `${data.directions.length} directions of ${data.size.width} × ${data.size.height}, ${parts} parts as files of their own, ${megabytes(zipped.length)}.${credits.length ? ' Credit is needed, see CREDITS.txt.' : ''}` };
  } finally {
    baker.dispose();
  }
}
