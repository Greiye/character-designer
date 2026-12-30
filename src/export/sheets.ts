/** The views that are pictures: portraits as one image per face, sprites as a sheet. */
import { serializeCharacter, withHidden, withStandIns, type CharacterData, type Credit, type ExpressionDef, type GameExport, type GameExportChoice, type PartRegistry } from '../core';
import { GAME_SET } from '../core/gameExport';
import type { PortraitArt } from '../renderers/portrait';
import type { SpriteRenderer } from '../renderers/sprites';
import { zip } from '../sprites/zip';
import { creditsText, partCredits } from './credits';
import { breathe, FACE_STATES, fileName, megabytes } from './names';

const bytes = (value: unknown) => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value, null, 1));

const png = (canvas: HTMLCanvasElement) =>
  new Promise<Uint8Array>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error('the image is too large for this browser'))), 'image/png'),
  );

/** How the view has portraits painted, in versions that have a choice (`portraitFinish`). */
const finishOf = (view: object) => ('portraitFinish' in view ? { finish: view.portraitFinish } : {});

export interface PortraitExportOptions {
  expressions: readonly ExpressionDef[];
  /** Degrees the figure is turned, e.g. as it stands in the view. 0 faces the viewer. */
  turn?: () => number;
  sources?: readonly Credit[];
}

/** What `portraits.json` says. */
export interface PortraitSetData {
  name: string;
  /** All images are this large and line up, so a game swaps them in place. */
  size: { width: number; height: number };
  turn: number;
  /** The one the character rests in. */
  expression: string;
  /** Image files per expression. */
  expressions: Record<string, Record<'open' | keyof typeof FACE_STATES, string>>;
}

/** Transparent pictures of every expression, each with a blink and mouths for talking. */
export async function exportPortraits<Pose>(
  registry: PartRegistry, art: PortraitArt<Pose>, character: CharacterData,
  choice: Pick<GameExportChoice, 'textureSize' | 'view'>, options: PortraitExportOptions, progress: (done: number) => void = () => {},
): Promise<{ files: Record<string, Uint8Array>; data: PortraitSetData; credits: Credit[] }> {
  const { expressions, sources = [], turn = () => 0 } = options;
  const degrees = Math.round(turn());
  const drawn = withStandIns(registry, withHidden(registry, character, choice.view.hidden ?? []), () => false);
  const scale = choice.textureSize / Math.max(art.size.width, art.size.height);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(art.size.width * scale), Math.round(art.size.height * scale)];
  const ctx = canvas.getContext('2d')!;
  /** Holding still, so that nothing but the face differs between the images. */
  const still = { lookX: 0, lookY: 0, breath: 0, yaw: (degrees * Math.PI) / 180, pitch: 0, tilt: 0, turn: 0, nod: 0, hair: 0, hairTip: 0, wave: 0, spin: 0, clock: 0, ...finishOf(choice.view) };
  const files: Record<string, Uint8Array> = {};
  const data: PortraitSetData = { name: character.name, size: { width: canvas.width, height: canvas.height }, turn: degrees, expression: character.face?.expression ?? expressions[0]?.id ?? 'neutral', expressions: {} };
  const states = [['open', {} as (typeof FACE_STATES)[string]] as const, ...Object.entries(FACE_STATES)];
  let done = 0;
  for (const { id } of expressions) {
    const names: Record<string, string> = {};
    for (const [state, face] of states) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(canvas.width / art.size.width, canvas.height / art.size.height);
      art.draw(ctx, drawn, { ...still, face: art.facePose(drawn, id, face.mouth ?? null), blink: face.blink ?? 0 });
      const file = `${id}${state === 'open' ? '' : `-${state}`}.png`;
      files[file] = await png(canvas);
      names[state] = file;
      progress(++done / (expressions.length * states.length));
      await breathe();
    }
    data.expressions[id] = names as PortraitSetData['expressions'][string];
  }
  const credits = partCredits(registry, drawn);
  files['portraits.json'] = bytes(data);
  files[`${fileName(character.name)}.character.json`] = bytes(serializeCharacter(character));
  files['CREDITS.txt'] = bytes(creditsText(character.name, credits, sources));
  return { files, data, credits };
}

/** The export window's entry for the portrait view. */
export function gameExportPortrait<Pose>(registry: PartRegistry, art: PortraitArt<Pose>, options: PortraitExportOptions): GameExport {
  return {
    about: 'Transparent PNGs for dialogue boxes, facing as the portrait does now: every expression with a blink and four mouths for talking, all lined up, and a JSON file that lists them.',
    textureSizes: [1024, 512, 256],
    async run(character, choice, progress) {
      const { files, data, credits } = await exportPortraits(registry, art, character, choice, options, progress);
      const zipped = zip(files);
      const pictures = Object.values(data.expressions).reduce((n, e) => n + Object.keys(e).length, 0);
      return { name: `${fileName(character.name)}-portraits.zip`, data: zipped, summary: `${pictures} images of ${data.size.width} × ${data.size.height} px, ${megabytes(zipped.length)}.${credits.length ? ' Credit is needed, see CREDITS.txt.' : ''}` };
    },
  };
}

/** The export window's entry for the sprite view: clips in eight directions, in the size and style the view is set to. */
export function gameExportSprites(registry: PartRegistry, renderer: SpriteRenderer, options: { sources?: readonly Credit[]; drawn?: (part: string) => boolean } = {}): GameExport {
  const clips = Object.fromEntries(Object.entries(renderer.clips).map(([name, { label, group }]) => [name, { label, group }]));
  return {
    about: 'One sprite sheet with every chosen animation in eight directions, in the style, size and camera set under the view, and a JSON file in the TexturePacker format that Phaser, PixiJS and most engines read.',
    clips,
    needsClips: true,
    gameSet: GAME_SET.filter((name) => clips[name]),
    async run(character, choice, progress) {
      const { canvas, data } = await renderer.exportSheet(choice.clips, progress);
      const name = fileName(character.name);
      data.meta.image = `${name}.png`;
      const credits = partCredits(registry, withStandIns(registry, withHidden(registry, character, choice.view.hidden ?? []), options.drawn ?? (() => true)));
      const zipped = zip({
        [`${name}.png`]: await png(canvas),
        [`${name}.json`]: bytes(JSON.stringify(data)),
        [`${name}.character.json`]: bytes(serializeCharacter(character)),
        'CREDITS.txt': bytes(creditsText(character.name, credits, options.sources)),
      });
      return { name: `${name}-sprites.zip`, data: zipped, summary: `${choice.clips.length} animations in 8 directions, ${canvas.width} × ${canvas.height} px, ${megabytes(zipped.length)}.${credits.length ? ' Credit is needed, see CREDITS.txt.' : ''}` };
    },
  };
}
