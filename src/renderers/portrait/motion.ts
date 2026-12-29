/** Movement of a portrait: breathing, small head moves, glances and hair on springs. No canvas in here. */
import type { ViewOptions } from '../../core/options';
import type { PortraitFrame } from './types';

type Body = Omit<PortraitFrame, 'face' | 'blink'>;

/** Longest step the springs take; a slower frame is cut into several. */
const STEP = 1 / 60;

interface Spring {
  x: number;
  v: number;
}

function pull(s: Spring, target: number, stiffness: number, damping: number, dt: number): void {
  s.v += ((target - s.x) * stiffness - s.v * damping) * dt;
  s.x += s.v * dt;
}

const STILL: Body = { lookX: 0, lookY: 0, breath: 0, tilt: 0, turn: 0, nod: 0, hair: 0, hairTip: 0, wave: 0, clock: 0 };

export class PortraitMotion {
  /** Runs at animation speed; 0 gives the resting pose. */
  private time = 0;
  private windTime = 0;
  private readonly head: Spring = { x: 0, v: 0 };
  private readonly root: Spring = { x: 0, v: 0 };
  private readonly tip: Spring = { x: 0, v: 0 };
  /** 1 while idle moves run, easing in and out. */
  private idle = 0;
  private talk = 0;
  /** Set while lips move, for small nods. */
  talking = false;

  /** Pushes the head, e.g. when an expression changes: it springs back and the hair follows. */
  nudge(amount: number): void {
    this.head.v += amount;
  }

  step(seconds: number, view: ViewOptions): void {
    // After a pause (hidden tab) carry on instead of catching up.
    let left = Math.min(0.25, Math.max(0, seconds));
    while (left > 1e-6) {
      const dt = Math.min(STEP, left);
      left -= dt;
      this.time += dt * view.speed;
      this.windTime += dt;
      this.idle += ((view.idle ? 1 : 0) - this.idle) * Math.min(1, dt * 4);
      this.talk += ((this.talking ? 1 : 0) - this.talk) * Math.min(1, dt * 7);
      pull(this.head, 0, 90, 9, dt);
      const lean = this.lean();
      const wind = view.wind ? this.wind(view) : 0;
      const bounce = view.hairPhysics ? view.hairBounce : 0;
      // Hair hangs from where the head was: it trails the head's movement.
      pull(this.root, view.hairPhysics ? -lean * 320 * bounce + wind * 26 : 0, 60, 6.5, dt);
      pull(this.tip, view.hairPhysics ? this.root.x * 1.3 + wind * 46 : 0, 26, 4, dt);
    }
  }

  frame(view: ViewOptions): Body {
    if (!this.time && !this.idle) return STILL;
    const t = this.time;
    const k = this.idle;
    const physics = view.hairPhysics ? 1 : 0;
    const [lookX, lookY] = this.glance();
    return {
      breath: k * (0.5 - 0.5 * Math.cos(t * 1.75)),
      tilt: this.lean(),
      turn: k * (0.55 * Math.sin(t * 0.47) + 0.3 * Math.sin(t * 0.83 + 1)) + this.head.x * 0.5,
      nod: k * 1.6 * Math.sin(t * 0.9) + this.talk * 2.6 * Math.sin(t * 7.3) + Math.abs(this.head.x) * 5,
      lookX: lookX * k,
      lookY: lookY * k,
      hair: this.root.x,
      hairTip: this.tip.x,
      wave: physics * view.hairBounce * (k * 5 + (view.wind ? view.windStrength * 15 : 0)),
      clock: t + (view.wind ? this.windTime * 1.6 * view.windStrength : 0),
    };
  }

  private lean(): number {
    const t = this.time;
    return this.idle * (0.017 * Math.sin(t * 0.72) + 0.007 * Math.sin(t * 1.31 + 2)) + this.talk * 0.008 * Math.sin(t * 3.1) + this.head.x * 0.05;
  }

  /** Mostly at the viewer, with a look aside now and then. */
  private glance(): [number, number] {
    const beat = this.time / 3.7;
    const n = Math.floor(beat);
    const at = (i: number): [number, number] => {
      const h = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      return i < 1 || h < 0.6 ? [0, 0] : [h < 0.8 ? -0.75 : 0.75, (h * 10) % 1 - 0.6];
    };
    const go = Math.min(1, ((beat - n) * 3.7) / 0.09);
    const [a, b] = [at(n - 1), at(n)];
    return [a[0] + (b[0] - a[0]) * go, a[1] + (b[1] - a[1]) * go];
  }

  /** Push to the right in gusts. The wind option names the side it comes from. */
  private wind(view: ViewOptions): number {
    const t = this.windTime;
    const side = -Math.sin((view.windDirection * Math.PI) / 180);
    const gust = 0.75 + 0.35 * Math.sin(t * 1.1) + 0.2 * Math.sin(t * 2.7 + 1);
    return side * view.windStrength * gust;
  }
}
