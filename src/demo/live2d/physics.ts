/** Hair and clothes that swing: the pendulums a `.physics3.json` describes, simulated our own way. */
interface XY {
  X: number;
  Y: number;
}
interface Span {
  Minimum: number;
  Default: number;
  Maximum: number;
}
type Kind = 'X' | 'Y' | 'Angle';

export interface PhysicsFile {
  Meta?: { EffectiveForces?: { Gravity?: XY; Wind?: XY } };
  PhysicsSettings: {
    Input: { Source: { Id: string }; Weight: number; Type: Kind; Reflect: boolean }[];
    Output: { Destination: { Id: string }; VertexIndex: number; Scale: number; Weight: number; Type: Kind; Reflect: boolean }[];
    Vertices: { Position: XY; Mobility: number; Delay: number; Acceleration: number; Radius: number }[];
    Normalization: { Position: Span; Angle: Span };
  }[];
}

/** What the physics reads and moves. */
export interface Parameters {
  value(id: string): number;
  /** Lowest, usual and highest value. */
  range(id: string): readonly [number, number, number] | null;
  set(id: string, value: number): void;
}

const STEP = 1 / 60;
const RAD = Math.PI / 180;

/** Carries a value from a parameter's range to the pendulum's, with both middles in the same place. */
function carry(value: number, [low, middle, high]: readonly [number, number, number], to: Span): number {
  const v = Math.min(high, Math.max(low, value)) - middle;
  if (v >= 0) return to.Default + (high > middle ? (v / (high - middle)) * (to.Maximum - to.Default) : 0);
  return to.Default + (middle > low ? (v / (middle - low)) * (to.Default - to.Minimum) : 0);
}

interface Bob {
  x: number;
  y: number;
  /** Where it was a step ago. */
  px: number;
  py: number;
}

export class Physics {
  private readonly chains: Bob[][];
  private left = 0;
  private settled = false;

  constructor(private readonly file: PhysicsFile) {
    this.chains = file.PhysicsSettings.map((s) => s.Vertices.map(({ Position: { X, Y } }) => ({ x: X, y: Y, px: X, py: Y })));
  }

  update(dt: number, parameters: Parameters, strength = 1): void {
    // Standing still to begin with, rather than dropping into place.
    if (!this.settled) for (let i = 0; i < 120; i++) this.step(parameters);
    this.settled = true;
    this.left = Math.min(0.1, this.left + dt);
    for (; this.left >= STEP; this.left -= STEP) this.step(parameters);
    this.file.PhysicsSettings.forEach((setting, i) => this.write(setting, this.chains[i]!, parameters, strength));
  }

  private step(parameters: Parameters): void {
    const { Gravity, Wind } = this.file.Meta?.EffectiveForces ?? {};
    const pull = Math.hypot(Gravity?.X ?? 0, Gravity?.Y ?? -1);
    this.file.PhysicsSettings.forEach((setting, k) => {
      const chain = this.chains[k]!;
      if (!chain.length) return;
      let [x, y, angle] = [0, 0, 0];
      for (const { Source, Weight, Type, Reflect } of setting.Input) {
        const range = parameters.range(Source.Id);
        if (!range) continue;
        const v = carry(parameters.value(Source.Id), range, Type === 'Angle' ? setting.Normalization.Angle : setting.Normalization.Position) * (Weight / 100) * (Reflect ? -1 : 1);
        if (Type === 'X') x += v;
        else if (Type === 'Y') y += v;
        else angle += v;
      }
      // Tilting the head is the same as gravity tilting the other way. Down is +y here.
      const [gx, gy] = [Math.sin(angle * RAD) * pull, Math.cos(angle * RAD) * pull];
      const root = chain[0]!;
      root.x = x * Math.cos(angle * RAD) - y * Math.sin(angle * RAD);
      root.y = x * Math.sin(angle * RAD) + y * Math.cos(angle * RAD);
      for (let i = 1; i < chain.length; i++) {
        const { Mobility, Delay, Acceleration, Radius } = setting.Vertices[i]!;
        const [bob, above] = [chain[i]!, chain[i - 1]!];
        const pace = Delay * STEP * 30;
        const keep = Mobility ** (STEP * 30);
        const [bx, by] = [bob.x, bob.y];
        const nx = bx + (bx - bob.px) * keep + (gx * Acceleration + (Wind?.X ?? 0)) * pace * pace - above.x;
        const ny = by + (by - bob.py) * keep + (gy * Acceleration - (Wind?.Y ?? 0)) * pace * pace - above.y;
        const length = Math.hypot(nx, ny) || 1;
        bob.x = above.x + (nx / length) * Radius;
        bob.y = above.y + (ny / length) * Radius;
        [bob.px, bob.py] = [bx, by];
      }
    });
  }

  private write(setting: PhysicsFile['PhysicsSettings'][number], chain: Bob[], parameters: Parameters, strength: number): void {
    for (const { Destination, VertexIndex, Scale, Weight, Type, Reflect } of setting.Output) {
      const [bob, above] = [chain[VertexIndex], chain[VertexIndex - 1]];
      const range = parameters.range(Destination.Id);
      if (!bob || !above || !range) continue;
      const [dx, dy] = [bob.x - above.x, bob.y - above.y];
      const higher = chain[VertexIndex - 2];
      // How far this piece bends away from the one over it, or from hanging straight.
      const [ax, ay] = higher ? [above.x - higher.x, above.y - higher.y] : [0, 1];
      const bend = Math.atan2(dx * ay - dy * ax, dx * ax + dy * ay);
      const v = (Type === 'X' ? dx : Type === 'Y' ? dy : bend) * Scale * (Reflect ? -1 : 1) * strength;
      const weight = Weight / 100;
      parameters.set(Destination.Id, Math.min(range[2], Math.max(range[0], parameters.value(Destination.Id) * (1 - weight) + v * weight)));
    }
  }
}
