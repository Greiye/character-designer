import type { FaceState } from '../../core/animator';
import { openModel, type CubismCore, type CubismModel } from './core';
import { readMotion, type Motion, type MotionFile } from './motion';
import { Physics, type Parameters, type PhysicsFile } from './physics';
import type { Files } from './zip';

interface ModelFile {
  FileReferences: {
    Moc: string;
    Textures: string[];
    Physics?: string;
    Pose?: string;
    Expressions?: { Name: string; File: string }[];
    Motions?: Record<string, { File: string; FadeInTime?: number }[]>;
  };
  Groups?: { Target: string; Name: string; Ids: string[] }[];
}

interface ExpressionFile {
  FadeInTime?: number;
  Parameters: { Id: string; Value: number; Blend?: 'Add' | 'Multiply' | 'Overwrite' }[];
}

interface PoseFile {
  Groups: { Id: string; Link?: string[] }[][];
}

export interface MotionChoice {
  id: string;
  label: string;
}

/** How a model with no expression files of its own shows the maker's expressions, by the usual parameter names. */
const FACES: Record<string, Record<string, number>> = {
  happy: { ParamMouthForm: 1, ParamEyeLSmile: 0.6, ParamEyeRSmile: 0.6 },
  laugh: { ParamMouthForm: 1, ParamMouthOpenY: 0.8, ParamEyeLSmile: 1, ParamEyeRSmile: 1, ParamEyeLOpen: 0, ParamEyeROpen: 0 },
  angry: { ParamMouthForm: -1, ParamBrowLForm: -1, ParamBrowRForm: -1, ParamBrowLAngle: -1, ParamBrowRAngle: -1, ParamBrowLY: -0.5, ParamBrowRY: -0.5 },
  sad: { ParamMouthForm: -1, ParamBrowLAngle: 1, ParamBrowRAngle: 1, ParamEyeLOpen: 0.7, ParamEyeROpen: 0.7 },
  surprised: { ParamMouthOpenY: 0.6, ParamEyeLOpen: 1.3, ParamEyeROpen: 1.3, ParamBrowLY: 1, ParamBrowRY: 1 },
  smug: { ParamMouthForm: 0.7, ParamEyeLOpen: 0.6, ParamEyeROpen: 0.6 },
  wink: { ParamMouthForm: 1, ParamEyeLOpen: 0, ParamEyeLSmile: 1 },
  shout: { ParamMouthOpenY: 1, ParamMouthForm: -0.5, ParamBrowLForm: -1, ParamBrowRForm: -1 },
  sleepy: { ParamEyeLOpen: 0.3, ParamEyeROpen: 0.3 },
};

/** Jaw opening for each mouth shape. */
const LIPS = { rest: 0, closed: 0, a: 1, e: 0.55, o: 0.75 } as const;

const approach = (from: number, to: number, dt: number, speed: number) => from + (to - from) * (1 - Math.exp(-dt * speed));

/** `ParamAngleX`, as models made before Cubism 3 spell it: `PARAM_ANGLE_X`. */
const oldName = (id: string) => id.replace(/([a-z])([A-Z])|([A-Z])([A-Z])/g, (_, a, b, c, d) => (a ?? c) + '_' + (b ?? d)).toUpperCase();

const parse = <T>(bytes: Uint8Array): T => JSON.parse(new TextDecoder().decode(bytes)) as T;

/** The models in some files, by the path of their `.model3.json`. */
export const modelsIn = (files: Files): string[] => [...files.keys()].filter((path) => /\.model3\.json$/i.test(path) && !path.startsWith('__MACOSX/')).sort();

/** `Samples/Resources/Hiyori/Hiyori.model3.json` is `Hiyori`. */
export const modelName = (path: string): string => path.split('/').pop()!.replace(/\.model3\.json$/i, '');

/** A Live2D model that moves: motions, expressions, blinking, looking around, lips and physics. */
export class Live2dModel implements Parameters {
  readonly motions: MotionChoice[] = [];
  readonly expressions: string[] = [];
  /** Where it looks: right and up, -1 to 1. */
  look: readonly [number, number] = [0, 0];
  face: FaceState = {};
  lids = true;
  swing = 1;

  private readonly at = new Map<string, number>();
  private readonly partAt: Map<string, number>;
  /** Values as the motion leaves them, before anything is put on top. */
  private readonly base: Float32Array;
  private from: Float32Array;
  private motion: { play: Motion; time: number; fade: number; next: boolean } | null = null;
  private asked = 0;
  private faces: { parameters: ExpressionFile['Parameters']; weight: number; leaving: boolean }[] = [];
  private gaze: [number, number] = [0, 0];
  private jaw = 0;
  private clock = 0;
  private readonly blinkIds: string[];
  private readonly lipIds: string[];

  private constructor(
    readonly name: string,
    readonly cubism: CubismModel,
    readonly textures: readonly ImageBitmap[],
    private readonly free: () => void,
    private readonly read: (path: string) => Promise<Uint8Array>,
    private readonly file: ModelFile,
    private readonly expressionFiles: Map<string, ExpressionFile>,
    private readonly physics: Physics | null,
    private readonly pose: PoseFile | null,
  ) {
    cubism.parameters.ids.forEach((id, i) => this.at.set(id, i));
    this.partAt = new Map(cubism.parts.ids.map((id, i) => [id, i]));
    this.base = Float32Array.from(cubism.parameters.defaultValues);
    this.from = this.base.slice();
    for (const [group, list] of Object.entries(file.FileReferences.Motions ?? {}))
      list.forEach(({ File }, i) => this.motions.push({ id: `${group}/${i}`, label: File.split('/').pop()!.replace(/\.motion3\.json$/i, '') || `${group} ${i + 1}` }));
    this.expressions.push(...expressionFiles.keys());
    const group = (name: string) => file.Groups?.find((g) => g.Name === name)?.Ids ?? [];
    this.blinkIds = group('EyeBlink').length ? group('EyeBlink') : ['ParamEyeLOpen', 'ParamEyeROpen'];
    this.lipIds = group('LipSync').length ? group('LipSync') : ['ParamMouthOpenY'];
    this.settlePose(1);
  }

  static async open(core: CubismCore, files: Files, path: string): Promise<Live2dModel> {
    const folder = path.slice(0, path.lastIndexOf('/') + 1);
    const read = async (name: string): Promise<Uint8Array<ArrayBuffer>> => {
      const full: string[] = [];
      for (const piece of (folder + name).split('/')) {
        if (piece === '..') full.pop();
        else if (piece !== '.' && piece) full.push(piece);
      }
      const file = files.get(full.join('/'));
      if (!file) throw new Error(`the model's file ${name} is missing`);
      return file();
    };
    /** Extras a model can do without. */
    const extra = async <T>(name: string | undefined): Promise<T | null> => {
      try {
        return name ? parse<T>(await read(name)) : null;
      } catch (error) {
        console.warn(`Live2D: left out ${name}`, error);
        return null;
      }
    };
    const file = parse<ModelFile>(await files.get(path)!());
    const refs = file.FileReferences;
    if (!refs?.Moc || !refs.Textures?.length) throw new Error('it lists no model or textures');
    const [moc, physics, pose, ...looks] = await Promise.all([
      read(refs.Moc),
      extra<PhysicsFile>(refs.Physics),
      extra<PoseFile>(refs.Pose),
      ...(refs.Expressions ?? []).map(async (e) => [e.Name, await extra<ExpressionFile>(e.File)] as const),
    ]);
    const textures = await Promise.all(refs.Textures.map(async (t) => createImageBitmap(new Blob([await read(t)]), { premultiplyAlpha: 'premultiply' })));
    try {
      const { model, release } = openModel(core, moc.buffer);
      const expressions = new Map(looks.flatMap(([name, look]) => (look?.Parameters ? [[name, look] as const] : [])));
      return new Live2dModel(modelName(path), model, textures, release, read, file, expressions, physics?.PhysicsSettings ? new Physics(physics) : null, pose?.Groups ? pose : null);
    } catch (error) {
      for (const t of textures) t.close();
      throw error;
    }
  }

  dispose(): void {
    this.asked++;
    this.free();
    for (const t of this.textures) t.close();
  }

  private index(id: string): number | undefined {
    return this.at.get(id) ?? this.at.get(oldName(id));
  }

  value(id: string): number {
    const i = this.index(id);
    return i === undefined ? 0 : this.cubism.parameters.values[i]!;
  }

  range(id: string): readonly [number, number, number] | null {
    const i = this.index(id);
    const p = this.cubism.parameters;
    return i === undefined ? null : [p.minimumValues[i]!, p.defaultValues[i]!, p.maximumValues[i]!];
  }

  set(id: string, value: number): void {
    const i = this.index(id);
    const p = this.cubism.parameters;
    if (i !== undefined) p.values[i] = Math.min(p.maximumValues[i]!, Math.max(p.minimumValues[i]!, value));
  }

  private add(id: string, value: number): void {
    this.set(id, this.value(id) + value);
  }

  /** Plays one of `motions`; the idle ones go round after it. Another call before it has loaded wins. */
  async play(id: string): Promise<void> {
    const asked = ++this.asked;
    const cut = id.lastIndexOf('/');
    const entry = this.file.FileReferences.Motions?.[id.slice(0, cut)]?.[Number(id.slice(cut + 1))];
    if (!entry) return;
    const play = readMotion(parse<MotionFile>(await this.read(entry.File)));
    if (asked !== this.asked) return;
    this.from = this.base.slice();
    this.motion = { play, time: 0, fade: Math.max(0.01, entry.FadeInTime ?? 0.5), next: false };
  }

  /** One of the model's idle motions, if it has any. */
  idle(random = Math.random): void {
    const list = this.motions.filter((m) => /^idle\//i.test(m.id));
    const next = list[Math.floor(random() * list.length)];
    if (next) this.play(next.id).catch((error: unknown) => console.warn('Live2D: could not play', next.label, error));
  }

  /** One of `expressions`, or one of the maker's (`happy`, `angry`...). Null is the model's own face. */
  express(name: string | null): void {
    for (const f of this.faces) f.leaving = true;
    if (!name) return;
    const own = this.expressionFiles.get(name) ?? [...this.expressionFiles].find(([n]) => n.toLowerCase().includes(name.toLowerCase()))?.[1];
    const parameters = own?.Parameters ?? Object.entries(FACES[name] ?? {}).map(([Id, Value]) => ({ Id, Value, Blend: 'Overwrite' as const }));
    if (parameters.length) this.faces.push({ parameters, weight: 0, leaving: false });
  }

  update(dt: number, moving = true): void {
    const { parameters } = this.cubism;
    const { values } = parameters;
    const { motion } = this;
    if (moving) this.clock += dt;
    let [blinks, lips] = [1, 0];
    if (motion && moving) {
      const { play } = motion;
      motion.time += dt;
      const done = !play.loop && motion.time >= play.duration;
      const time = play.loop ? motion.time % play.duration : Math.min(motion.time, play.duration);
      const mix = Math.min(1, motion.time / motion.fade);
      const ease = mix * mix * (3 - 2 * mix);
      parameters.ids.forEach((id, i) => {
        const goal = play.parameters.get(id)?.(time) ?? parameters.defaultValues[i]!;
        this.base[i] = this.from[i]! + (goal - this.from[i]!) * ease;
      });
      blinks = play.blink?.(time) ?? 1;
      lips = play.lips?.(time) ?? 0;
      for (const [id, curve] of play.parts) this.shown.set(id, curve(time));
      // The next one starts from this one's last frame.
      if (done && !motion.next) {
        motion.next = true;
        this.idle();
      }
    } else if (!motion && moving) this.idleOnce();
    values.set(this.base);

    for (const f of this.faces) f.weight = approach(f.weight, f.leaving ? 0 : 1, dt, 9);
    this.faces = this.faces.filter((f) => !f.leaving || f.weight > 0.01);
    for (const { parameters: list, weight } of this.faces)
      for (const { Id, Value, Blend } of list) {
        const v = this.value(Id);
        this.set(Id, Blend === 'Multiply' ? v * (1 + (Value - 1) * weight) : Blend === 'Overwrite' ? v + (Value - v) * weight : v + Value * weight);
      }

    const lids = this.lids ? 1 - (this.face.blink ?? 0) : 1;
    for (const id of this.blinkIds) this.set(id, this.value(id) * lids * blinks);
    this.gaze = [approach(this.gaze[0], this.look[0], dt, 6), approach(this.gaze[1], this.look[1], dt, 6)];
    const [x, y] = this.gaze;
    this.add('ParamAngleX', x * 30);
    this.add('ParamAngleY', y * 30);
    this.add('ParamAngleZ', x * y * -30);
    this.add('ParamBodyAngleX', x * 10);
    this.add('ParamEyeBallX', x);
    this.add('ParamEyeBallY', y);
    if (moving) this.add('ParamBreath', 0.5 + 0.5 * Math.sin(this.clock * 1.9));
    if (this.swing > 0) this.physics?.update(dt, this, this.swing);
    this.jaw = approach(this.jaw, LIPS[this.face.mouth ?? 'rest'], dt, 26);
    const talking = !!this.face.mouth && this.face.mouth !== 'rest';
    for (const id of this.lipIds) this.set(id, talking ? this.jaw : this.value(id) + Math.max(this.jaw, lips));
    this.settlePose(1 - Math.exp(-dt * 8));
    this.cubism.update();
  }

  /** How strongly motions show each part of a pose, e.g. one of two pairs of arms. */
  private readonly shown = new Map<string, number>();
  private started = false;

  private idleOnce(): void {
    if (this.started) return;
    this.started = true;
    this.idle();
  }

  /** Of the parts that take each other's place, shows one. */
  private settlePose(mix: number): void {
    const { opacities } = this.cubism.parts;
    const inPose = new Set<string>();
    for (const group of this.pose?.Groups ?? []) {
      const on = Math.max(0, group.findIndex(({ Id }) => (this.shown.get(Id) ?? 0) > 0.5));
      group.forEach(({ Id, Link }, i) => {
        inPose.add(Id);
        const at = this.partAt.get(Id);
        if (at === undefined) return;
        const opacity = opacities[at]! + ((i === on ? 1 : 0) - opacities[at]!) * mix;
        for (const id of [Id, ...(Link ?? [])]) {
          const part = this.partAt.get(id);
          if (part !== undefined) opacities[part] = opacity;
        }
      });
    }
    for (const [id, value] of this.shown) {
      const at = this.partAt.get(id);
      if (at !== undefined && !inPose.has(id)) opacities[at] = value;
    }
  }
}
