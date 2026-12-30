/** Which of an avatar's expressions make up the maker's expressions, talking and blinking. */
import type { LiveState } from '../../renderers/three/types';
import type { Preset } from './file';

type Mix = Partial<Record<Preset, number>>;

/** Avatars have four or five moods; the rest is mixed from those. */
const MOODS: Record<string, Mix> = {
  neutral: {},
  happy: { relaxed: 1 },
  laugh: { happy: 1 },
  angry: { angry: 1 },
  sad: { sad: 1 },
  surprised: { surprised: 1 },
  smug: { relaxed: 0.5, angry: 0.35 },
  wink: { relaxed: 0.7, blinkLeft: 1 },
  shout: { angry: 0.8, aa: 1 },
  sleepy: { blink: 0.65 },
};
/** What to show instead when an avatar lacks one. */
const INSTEAD: Partial<Record<Preset, Mix>> = { relaxed: { happy: 0.5 }, surprised: { oh: 0.6 }, blinkLeft: { blink: 1 } };

const VISEMES: Record<string, Mix> = { closed: {}, a: { aa: 1 }, e: { ee: 0.9 }, o: { oh: 1 } };
const MOUTH: readonly Preset[] = ['aa', 'ih', 'ou', 'ee', 'oh'];
const LIDS: readonly Preset[] = ['blink', 'blinkLeft', 'blinkRight'];

export interface FaceMix {
  weights: Mix;
  /** How much of a mood's own eyes and mouth is left, 0 to 1, while blinking and talking. */
  eyes: number;
  mouth: number;
}

export function faceMix(state: LiveState, has: ReadonlySet<Preset>): FaceMix {
  const weights: Mix = {};
  const add = (mix: Mix, instead = true) => {
    for (const [preset, w] of Object.entries(mix) as [Preset, number][]) {
      if (has.has(preset)) weights[preset] = Math.min(1, Math.max(weights[preset] ?? 0, w));
      else if (instead && INSTEAD[preset]) add(Object.fromEntries(Object.entries(INSTEAD[preset]).map(([p, k]) => [p, k * w])), false);
    }
  };
  add(MOODS[state.expression ?? 'neutral'] ?? {});
  const viseme = state.mouth && state.mouth !== 'rest' ? VISEMES[state.mouth] : undefined;
  if (viseme) {
    for (const p of MOUTH) delete weights[p];
    add(viseme);
  }
  const blink = Math.min(1, Math.max(0, state.blink));
  if (blink) add({ blink });
  return { weights, eyes: 1 - Math.max(0, ...LIDS.map((p) => weights[p] ?? 0)), mouth: viseme ? 0 : 1 };
}
