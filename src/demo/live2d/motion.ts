/** Curves of a `.motion3.json`, read and played. */
export interface MotionFile {
  Meta: { Duration: number; Loop?: boolean };
  Curves: { Target: string; Id: string; Segments: number[]; FadeInTime?: number; FadeOutTime?: number }[];
}

type Curve = (time: number) => number;

/** Height of a Bézier curve at a time. The time runs along a curve of its own, so its place is searched for. */
function bezier(p: readonly number[], time: number): number {
  const at = (a: number, b: number, c: number, d: number, k: number) => (1 - k) ** 3 * a + 3 * (1 - k) ** 2 * k * b + 3 * (1 - k) * k * k * c + k ** 3 * d;
  let [low, high] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const k = (low + high) / 2;
    if (at(p[0]!, p[2]!, p[4]!, p[6]!, k) < time) low = k;
    else high = k;
  }
  return at(p[1]!, p[3]!, p[5]!, p[7]!, (low + high) / 2);
}

/** `segments` is a start point, then pieces: a kind (0 line, 1 Bézier, 2 hold, 3 jump ahead) and its points as time and value. */
export function readCurve(segments: readonly number[]): Curve {
  const pieces: { end: number; value: Curve }[] = [];
  let [t0, v0] = [segments[0] ?? 0, segments[1] ?? 0];
  const first = v0;
  const start = t0;
  for (let i = 2; i < segments.length; ) {
    const kind = segments[i]!;
    const size = kind === 1 ? 6 : 2;
    const points = segments.slice(i + 1, i + 1 + size);
    const [t1, v1] = [points[size - 2]!, points[size - 1]!];
    const [a, b] = [t0, v0];
    if (kind === 1) pieces.push({ end: t1, value: (t) => bezier([a, b, ...points], t) });
    else if (kind === 2) pieces.push({ end: t1, value: () => b });
    else if (kind === 3) pieces.push({ end: t1, value: () => v1 });
    else pieces.push({ end: t1, value: (t) => (t1 > a ? b + ((v1 - b) * (t - a)) / (t1 - a) : v1) });
    [t0, v0] = [t1, v1];
    i += 1 + size;
  }
  const last = v0;
  return (time) => {
    if (time <= start) return first;
    return pieces.find((p) => time < p.end)?.value(time) ?? last;
  };
}

export interface Motion {
  duration: number;
  loop: boolean;
  parameters: Map<string, Curve>;
  parts: Map<string, Curve>;
  /** Curves for whatever the model lists as its eyelids and lips. */
  blink?: Curve;
  lips?: Curve;
}

export function readMotion(file: MotionFile): Motion {
  const motion: Motion = { duration: Math.max(0.01, file.Meta.Duration), loop: file.Meta.Loop ?? false, parameters: new Map(), parts: new Map() };
  for (const { Target, Id, Segments } of file.Curves) {
    const curve = readCurve(Segments);
    if (Target === 'Parameter') motion.parameters.set(Id, curve);
    else if (Target === 'PartOpacity') motion.parts.set(Id, curve);
    else if (Id === 'EyeBlink') motion.blink = curve;
    else if (Id === 'LipSync') motion.lips = curve;
  }
  return motion;
}
