/**
 * Face animation: lip flaps while talking, blinking, and short expression
 * reactions for actions (hit, attack, jump...). Renderer-agnostic: it drives
 * any target with `setFaceState` and `setExpression` (the 3D renderer has
 * both), so games call `talk('Hello!')` or `react('angry')` and the face
 * texture follows.
 */

/** Mouth shapes for talking. `rest` shows the expression's own mouth. */
export type Viseme = 'rest' | 'closed' | 'a' | 'e' | 'o';

export interface FaceState {
  mouth?: Viseme | null;
  /** 0 open to 1 shut. */
  blink?: number;
}

export interface FaceAnimationTarget {
  setFaceState(state: FaceState): unknown;
  setExpression(expression: string | null): unknown;
}

export interface VisemeFrame {
  viseme: Viseme;
  /** Milliseconds. */
  duration: number;
}

const VOWELS: Record<string, Viseme> = { a: 'a', e: 'e', i: 'e', y: 'e', o: 'o', u: 'o', w: 'o' };
const LIPS_SHUT = new Set(['m', 'b', 'p', 'f', 'v']);

/**
 * Lip-flap frames for a line of text: vowels open the mouth (a, e/i, o/u),
 * m/b/p/f/v shut it, other consonants stretch their neighbors, spaces close
 * briefly and punctuation pauses. Repeats are merged.
 */
export function visemesFor(text: string, charsPerSecond = 14): VisemeFrame[] {
  const step = 1000 / charsPerSecond;
  const frames: VisemeFrame[] = [];
  const push = (viseme: Viseme, duration: number) => {
    const last = frames[frames.length - 1];
    if (last && last.viseme === viseme) last.duration += duration;
    else frames.push({ viseme, duration });
  };
  for (const ch of text.toLowerCase()) {
    if (VOWELS[ch]) push(VOWELS[ch]!, step);
    else if (LIPS_SHUT.has(ch)) push('closed', step * 0.8);
    else if (/[a-z0-9]/.test(ch)) {
      const last = frames[frames.length - 1];
      if (last) last.duration += step * 0.6;
      else push('closed', step * 0.6);
    } else if (/\s/.test(ch)) push('closed', step * 0.5);
    else if (/[.,!?;:…]/.test(ch)) push('rest', ch === ',' ? 180 : 320);
  }
  if (frames.length && frames[frames.length - 1]!.viseme !== 'rest') push('rest', 0);
  return frames;
}

export interface FaceAnimatorOptions {
  /** Blink on its own every few seconds (default true). */
  blink?: boolean;
  /** Seconds between blinks: [min, max] (default [2, 5]). */
  blinkEvery?: [number, number];
  random?: () => number;
  /** Timer functions; tests pass fake ones. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (id: unknown) => void;
}

export class FaceAnimator {
  private state: Required<FaceState> = { mouth: 'rest', blink: 0 };
  private blinkTimer: unknown = null;
  private talkTimer: unknown = null;
  private reactTimer: unknown = null;
  private talkDone: (() => void) | null = null;
  private running = false;
  private readonly set: (fn: () => void, ms: number) => unknown;
  private readonly clear: (id: unknown) => void;

  constructor(
    readonly target: FaceAnimationTarget,
    private readonly options: FaceAnimatorOptions = {},
  ) {
    this.set = options.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
    this.clear = options.clearTimeout ?? ((id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>));
  }

  /** Starts idle blinking. */
  start(): void {
    if (this.running) return;
    this.running = true;
    if (this.options.blink !== false) this.scheduleBlink();
  }

  /** Stops everything and returns the face to rest. */
  stop(): void {
    this.running = false;
    for (const id of [this.blinkTimer, this.talkTimer, this.reactTimer]) if (id !== null) this.clear(id);
    this.blinkTimer = this.talkTimer = this.reactTimer = null;
    this.talkDone?.();
    this.talkDone = null;
    this.update({ mouth: 'rest', blink: 0 });
    this.target.setExpression(null);
  }

  /** Flaps the lips through `text`. Resolves when the line is done (or interrupted by another line or `stop`). */
  talk(text: string, charsPerSecond?: number): Promise<void> {
    this.stopTalking();
    const frames = visemesFor(text, charsPerSecond);
    return new Promise((resolve) => {
      this.talkDone = resolve;
      let i = 0;
      const next = () => {
        const frame = frames[i++];
        if (!frame) {
          this.talkTimer = null;
          this.update({ mouth: 'rest' });
          this.talkDone = null;
          resolve();
          return;
        }
        this.update({ mouth: frame.viseme });
        this.talkTimer = this.set(next, frame.duration);
      };
      next();
    });
  }

  /** One mouth shape until the next, for lips that follow a sound (`LipSync`). A line being said stops. */
  mouth(viseme: Viseme): void {
    this.stopTalking();
    this.update({ mouth: viseme });
  }

  /** Shows `expression` for `ms`, then goes back (e.g. `react('angry')` when hit). */
  react(expression: string, ms = 900): Promise<void> {
    if (this.reactTimer !== null) this.clear(this.reactTimer);
    this.target.setExpression(expression);
    return new Promise((resolve) => {
      this.reactTimer = this.set(() => {
        this.reactTimer = null;
        this.target.setExpression(null);
        resolve();
      }, ms);
    });
  }

  /** One blink now. */
  blink(): void {
    const frames: [number, number][] = [
      [0.4, 40],
      [1, 70],
      [0.4, 40],
      [0, 0],
    ];
    let i = 0;
    const next = () => {
      const [amount, ms] = frames[i++]!;
      this.update({ blink: amount });
      if (i < frames.length) this.set(next, ms);
    };
    next();
  }

  private stopTalking(): void {
    if (this.talkTimer !== null) this.clear(this.talkTimer);
    this.talkTimer = null;
    this.talkDone?.();
    this.talkDone = null;
  }

  private scheduleBlink(): void {
    const [min, max] = this.options.blinkEvery ?? [2, 5];
    const wait = (min + (this.options.random ?? Math.random)() * (max - min)) * 1000;
    this.blinkTimer = this.set(() => {
      if (!this.running) return;
      this.blink();
      this.scheduleBlink();
    }, wait);
  }

  private update(change: FaceState): void {
    const next = { ...this.state, ...change } as Required<FaceState>;
    if (next.mouth === this.state.mouth && next.blink === this.state.blink) return;
    this.state = next;
    this.target.setFaceState({ ...next });
  }
}
