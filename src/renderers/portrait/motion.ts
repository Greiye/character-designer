/** Movement of a portrait: breathing, small head moves, glances and hair on springs. No canvas in here. */
import type { ViewOptions } from '../../core/options';
import { TURN, type PortraitFrame } from './types';

type Body = Omit<PortraitFrame, 'face' | 'blink' | 'finish'>;

/** Longest step the springs take; a slower frame is cut into several. */
const STEP = 1 / 60;

interface Spring {
  x: number;
  v: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function pull(s: Spring, target: number, stiffness: number, damping: number, dt: number): void {
  s.v += ((target - s.x) * stiffness - s.v * damping) * dt;
  s.x += s.v * dt;
}

/** Radians the head turns on the shoulders to look at something, and the angle something at the edge is at. */
const NECK = 0.4;
const SIDEWAYS = 0.95;
/** How fast a flick of the pointer runs out, and a turn to a set angle closes in (per second). */
const FRICTION = 5;
const TURN_SPEED = 8;

const TAU = Math.PI * 2;
const wrap = (a: number) => a - TAU * Math.ceil((a - Math.PI) / TAU);
const clamp = (v: number, by: number) => Math.min(by, Math.max(-by, v));

const STILL: Body = { lookX: 0, lookY: 0, breath: 0, tilt: 0, turn: 0, nod: 0, hair: 0, hairTip: 0, wave: 0, clock: 0 };

export class PortraitMotion {
  /** Runs at animation speed; 0 gives the resting pose. */
  private time = 0;
  private windTime = 0;
  private readonly head: Spring = { x: 0, v: 0 };
  private readonly root: Spring = { x: 0, v: 0 };
  private readonly tip: Spring = { x: 0, v: 0 };
  private readonly spin: Spring = { x: 0, v: 0 };
  private readonly fringe: Spring = { x: 0, v: 0 };
  private readonly bob: Spring = { x: 0, v: 0 };
  /** The iris chases the lids, the lashes chase the iris, and the lights chase the gaze. */
  private readonly iris: Spring = { x: 0, v: 0 };
  private readonly lash: Spring = { x: 0, v: 0 };
  private readonly sparkX: Spring = { x: 0, v: 0 };
  private readonly sparkY: Spring = { x: 0, v: 0 };
  /** How far the lids are shut, 0 to 1. The renderer sets it. */
  lids = 0;
  /** Sideways turn of the shoulders, slower than the head. */
  private shoulders = 0;
  /** Radians the figure is turned: 0 faces the viewer, more turns to the viewer's right. */
  private angle = 0;
  private velocity = 0;
  private goal: number | null = null;
  private held = false;
  /** Where to look, -1 to 1 each way as seen on the picture, and how much of that is on now. */
  private target: [number, number] | null = null;
  private readonly gaze = { x: 0, y: 0, on: 0, head: 0 };
  /** 1 while idle moves run, easing in and out. */
  private idle = 0;
  private talk = 0;
  /** Set while lips move, for small nods. */
  talking = false;

  /** Pushes the head, e.g. when an expression changes: it springs back and the hair follows. */
  nudge(amount: number): void {
    this.head.v += amount;
  }

  get yaw(): number {
    return this.angle;
  }

  /** Where it is going to be once a set turn is done. */
  get heading(): number {
    return this.goal ?? this.angle;
  }

  /** Follows a pointer that turned the figure by `radians` in `seconds`. */
  dragBy(radians: number, seconds: number): void {
    this.held = true;
    this.goal = null;
    this.angle = wrap(this.angle + radians);
    this.velocity = lerp(this.velocity, clamp(radians / Math.max(0.008, seconds), 14), 0.4);
  }

  /** Lets go; a flick turns on for a moment. */
  release(): void {
    this.held = false;
  }

  /** Turns to an angle the short way round, or jumps there. */
  turnTo(yaw: number, jump = false): void {
    this.velocity = 0;
    this.goal = jump ? null : wrap(yaw);
    if (jump) this.angle = wrap(yaw);
  }

  /** Looks at a place, -1 to 1 from the face to the sides and up to down, or back at the viewer (null). */
  lookAt(target: [x: number, y: number] | null): void {
    this.target = target && [clamp(target[0], 1), clamp(target[1], 1)];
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
      const turned = this.turn(dt, view);
      const lean = this.lean();
      const wind = view.wind ? this.wind(view) : 0;
      const bounce = view.hairPhysics ? view.hairBounce : 0;
      pull(this.spin, clamp(turned * 0.13 * bounce, 0.7), 70, 7, dt);
      // Hair hangs from where the head was: it trails the head's movement.
      pull(this.root, view.hairPhysics ? -lean * 320 * bounce + wind * 26 : 0, 60, 6.5, dt);
      pull(this.tip, view.hairPhysics ? this.root.x * 1.3 + wind * 46 : 0, 26, 4, dt);
      pull(this.fringe, view.hairPhysics ? -lean * 300 * bounce + wind * 40 : 0, 130, 9, dt);
      const { nod = 0, lookX, lookY, turn } = this.frame(view);
      pull(this.bob, view.hairPhysics ? -nod * 2.2 * bounce : 0, 48, 5, dt);
      pull(this.iris, this.lids, 420, 15, dt);
      pull(this.lash, this.iris.x, 300, 13, dt);
      pull(this.sparkX, lookX, 260, 13, dt);
      pull(this.sparkY, lookY, 260, 13, dt);
      this.shoulders += (turn * TURN * 0.3 - this.shoulders) * Math.min(1, dt * 3);
    }
  }

  /** Turns the figure and the head. Returns how fast the head went round. */
  private turn(dt: number, view: ViewOptions): number {
    const before = this.angle + this.gaze.head;
    if (this.held) this.velocity *= Math.exp(-dt * 12);
    else if (this.goal !== null) {
      const rest = wrap(this.goal - this.angle);
      this.angle = wrap(this.angle + rest * Math.min(1, dt * TURN_SPEED));
      if (Math.abs(rest) < 0.001) (this.angle = this.goal), (this.goal = null);
    } else {
      this.angle = wrap(this.angle + (this.velocity + (view.rotate ? view.rotateSpeed * 0.6 : 0)) * dt);
      this.velocity = Math.abs(this.velocity) < 0.01 ? 0 : this.velocity * Math.exp(-dt * FRICTION);
    }
    const g = this.gaze;
    const target = view.lookAtPointer && !this.held ? this.target : null;
    g.on += ((target ? 1 : 0) - g.on) * Math.min(1, dt * 5);
    if (target) {
      g.x += (target[0] - g.x) * Math.min(1, dt * 10);
      g.y += (target[1] - g.y) * Math.min(1, dt * 10);
    }
    // The neck goes part of the way and stops short in side views, so a profile stays one.
    const reach = NECK * Math.max(0.12, Math.cos(this.angle)) * this.sees();
    g.head += (clamp(this.aim() * 0.45, reach) * g.on - g.head) * Math.min(1, dt * 7);
    // While held, the angle moves between steps.
    return (this.held ? this.velocity : 0) + wrap(this.angle + g.head - before) / dt;
  }

  /** Angle from where the chest points to what it looks at. */
  private aim(): number {
    return wrap(this.gaze.x * SIDEWAYS - this.angle);
  }

  /** 1 facing the viewer to 0 facing away. */
  private sees(): number {
    return Math.min(1, Math.max(0, (Math.cos(this.angle) + 0.45) / 0.6));
  }

  frame(view: ViewOptions): Body {
    if (!this.time && !this.idle) return { ...STILL, yaw: this.angle };
    const t = this.time;
    const k = this.idle;
    const physics = view.hairPhysics ? 1 : 0;
    const g = this.gaze;
    const seen = g.on * this.sees();
    // Idle glances and turns give way to what the eyes are on.
    const own = k * (1 - 0.85 * g.on);
    const [lookX, lookY] = this.glance();
    const nodOf = g.y * 4 * seen + k * 1.6 * Math.sin(t * 0.9) + this.talk * 2.6 * Math.sin(t * 7.3) + Math.abs(this.head.x) * 5;
    const eyeX = lookX * own + clamp((this.aim() - g.head) * 1.7, 1) * seen;
    const eyeY = lookY * own + g.y * seen;
    return {
      breath: k * (0.5 - 0.5 * Math.cos(t * 1.75)),
      tilt: this.lean(),
      turn: g.head / TURN + own * (0.55 * Math.sin(t * 0.47) + 0.3 * Math.sin(t * 0.83 + 1)) + this.head.x * 0.5,
      yaw: this.angle,
      pitch: 0.1 * g.y * seen,
      nod: nodOf,
      lookX: eyeX,
      lookY: eyeY,
      hair: this.root.x,
      hairTip: this.tip.x,
      spin: this.spin.x * physics,
      fringe: this.fringe.x,
      bob: (this.bob.x + nodOf * 2.2 * view.hairBounce) * physics,
      sway: k * (0.0045 * Math.sin(t * 0.61 + 0.8) + 0.002 * Math.sin(t * 1.13)) + this.lean() * 0.12,
      follow: this.shoulders,
      iris: clamp(this.iris.x - this.lids, 1),
      lash: clamp(this.lash.x - this.iris.x, 1),
      sparkX: clamp((this.sparkX.x - eyeX) * 5, 4),
      sparkY: clamp((this.sparkY.x - eyeY) * 4 + (this.lash.x - this.lids) * 4, 4),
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
