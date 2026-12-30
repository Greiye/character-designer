/**
 * Lays triangles out on a texture of their own, for looks whose colors come
 * from a shader. No three.js and no canvas here.
 */

/** A patch of triangles that stays together on the texture. Sizes are in meters. */
export interface Island {
  width: number;
  height: number;
  /** Vertices, and the place of each inside the patch. */
  vertices: number[];
  places: number[];
  /** Pixels it takes up at least. */
  least?: number;
}

/** For each vertex, the group of triangles it belongs to: one that shares vertices with the next. */
export function connected(index: ArrayLike<number>, count: number): Int32Array {
  const up = Int32Array.from({ length: count }, (_, i) => i);
  const top = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) up[top(index[t + k]!)] = top(index[t]!);
  return up.map((_, i) => top(i));
}

/** Share of the covered area that more than one triangle covers, for places in a box of `width` by `height`. */
export function overlap(places: ArrayLike<number>, triangles: ArrayLike<number>, width: number, height: number, cells = 256): number {
  const grid = new Uint8Array(cells * cells);
  let [covered, twice] = [0, 0];
  for (let t = 0; t < triangles.length; t += 3) {
    const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap((k) => {
      const v = triangles[t + k]! * 2;
      return [(places[v]! / width) * cells, (places[v + 1]! / height) * cells];
    }) as [number, number, number, number, number, number];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const [x0, x1] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(cells - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))];
    const [y0, y1] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(cells - 1, Math.floor(Math.max(ay, by, cy) - 0.5))];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area;
        const c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
        if (b < 1e-6 || c < 1e-6 || b + c > 1 - 1e-6) continue; // edges are shared
        const seen = grid[y * cells + x]!;
        if (!seen) covered++;
        else if (seen === 1) twice++;
        grid[y * cells + x] = Math.min(2, seen + 1);
      }
    }
  }
  return covered ? twice / covered : 0;
}

/**
 * Patches from texture coordinates that are there already, stretched to the
 * size they have on the body. Null for one that folds over itself or has no size.
 */
export function islandsFromUv(position: ArrayLike<number>, uv: ArrayLike<number>, index: ArrayLike<number>): Island[] | null {
  const count = position.length / 3;
  const group = connected(index, count);
  const triangles = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const id = group[index[t]!]!;
    const list = triangles.get(id);
    if (list) list.push(index[t]!, index[t + 1]!, index[t + 2]!);
    else triangles.set(id, [index[t]!, index[t + 1]!, index[t + 2]!]);
  }
  const out: Island[] = [];
  for (const list of triangles.values()) {
    // How many meters one unit of u and of v are here.
    let [alongU, alongV, total] = [0, 0, 0];
    for (let t = 0; t < list.length; t += 3) {
      const [a, b, c] = [list[t]!, list[t + 1]!, list[t + 2]!];
      const [u1, v1] = [uv[b * 2]! - uv[a * 2]!, uv[b * 2 + 1]! - uv[a * 2 + 1]!];
      const [u2, v2] = [uv[c * 2]! - uv[a * 2]!, uv[c * 2 + 1]! - uv[a * 2 + 1]!];
      const det = u1 * v2 - u2 * v1;
      const e1 = [0, 1, 2].map((k) => position[b * 3 + k]! - position[a * 3 + k]!) as Vec;
      const e2 = [0, 1, 2].map((k) => position[c * 3 + k]! - position[a * 3 + k]!) as Vec;
      const area = length(cross(e1, e2)) / 2;
      if (area < 1e-12) continue;
      if (Math.abs(det) < 1e-12) return null;
      alongU += area * length(e1.map((e, k) => (e * v2 - e2[k]! * v1) / det) as Vec);
      alongV += area * length(e1.map((e, k) => (e2[k]! * u1 - e * u2) / det) as Vec);
      total += area;
    }
    if (!total) continue; // nothing of it can be seen
    const vertices = [...new Set(list)];
    const [u0, v0] = [0, 1].map((k) => vertices.reduce((m, v) => Math.min(m, uv[v * 2 + k]!), Infinity)) as [number, number];
    const places = vertices.flatMap((v) => [((uv[v * 2]! - u0) * alongU) / total, ((uv[v * 2 + 1]! - v0) * alongV) / total]);
    const [width, height] = [0, 1].map((k) => vertices.reduce((m, _, i) => Math.max(m, places[i * 2 + k]!), 0)) as [number, number];
    if (list.length > 3) {
      const at = new Map(vertices.map((v, i) => [v, i]));
      if (overlap(places, list.map((v) => at.get(v)!), width, height, list.length > 600 ? 256 : 64) > 0.02) return null;
    }
    out.push({ width, height, vertices, places });
  }
  return out;
}

type Vec = [number, number, number];
type Flat = [number, number];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Whether two flat triangles share more than an edge. */
function collide(a: readonly Flat[], b: readonly Flat[], slack: number): boolean {
  for (const [p, q] of [[a, b], [b, a]] as const) {
    for (let i = 0; i < 3; i++) {
      const [from, to, across] = [p[i]!, p[(i + 1) % 3]!, p[(i + 2) % 3]!];
      const n: Flat = [to[1] - from[1], from[0] - to[0]];
      const size = Math.hypot(...n) || 1;
      const side = (x: Flat) => ((x[0] - from[0]) * n[0] + (x[1] - from[1]) * n[1]) / size;
      const sign = side(across) < 0 ? -1 : 1;
      if (q.every((x) => side(x) * sign <= slack)) return false;
    }
  }
  return true;
}

/** Triangles in a patch: more of them are slow to check against each other. */
const PATCH = 48;
/** Cosine of how far a patch may bend from its first triangle. */
const BEND = 0.6;

/**
 * Unfolds triangles that don't share vertices (three of their own each) into
 * patches, like a paper model: neighbors stay together while they are about as
 * flat as the first one and don't land on each other. `same` keeps triangles apart that must not mix.
 */
export function unfold(position: ArrayLike<number>, same: (a: number, b: number) => boolean = () => true): Island[] {
  const count = Math.floor(position.length / 9);
  const point = (corner: number): Vec => [position[corner * 3]!, position[corner * 3 + 1]!, position[corner * 3 + 2]!];
  const ids = new Map<string, number>();
  const spot = Int32Array.from({ length: count * 3 }, (_, i) => {
    const key = point(i).map((v) => Math.round(v * 1e5)).join();
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key)!;
  });
  const edges = new Map<string, number[]>();
  const edge = (t: number, k: number) => [spot[t * 3 + k]!, spot[t * 3 + ((k + 1) % 3)]!].sort((a, b) => a - b).join();
  const normals: (Vec | null)[] = [];
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [point(t * 3), point(t * 3 + 1), point(t * 3 + 2)];
    const n = cross(minus(b, a), minus(c, a));
    const l = length(n);
    normals.push(l > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : null);
    if (l > 1e-12) for (let k = 0; k < 3; k++) edges.set(edge(t, k), [...(edges.get(edge(t, k)) ?? []), t]);
  }

  const used = new Uint8Array(count);
  const out: Island[] = [];
  for (let seed = 0; seed < count; seed++) {
    if (used[seed] || !normals[seed]) continue;
    used[seed] = 1;
    const [a, b, c] = [point(seed * 3), point(seed * 3 + 1), point(seed * 3 + 2)];
    const long = length(minus(b, a));
    const x = minus(b, a).map((v) => v / (long || 1)) as Vec;
    const y = cross(normals[seed]!, x);
    const flat = new Map<number, Flat[]>([[seed, [[0, 0], [long, 0], [dot(minus(c, a), x), dot(minus(c, a), y)]]]]);
    const queue = [seed];
    while (queue.length && flat.size < PATCH) {
      const t = queue.shift()!;
      const at = flat.get(t)!;
      for (let k = 0; k < 3; k++) {
        for (const next of edges.get(edge(t, k)) ?? []) {
          if (used[next] || flat.size >= PATCH || !same(seed, next) || dot(normals[next]!, normals[seed]!) < BEND) continue;
          const [p, q] = [at[k]!, at[(k + 1) % 3]!];
          // The neighbor runs along the shared edge the other way.
          const j = [0, 1, 2].find((i) => spot[next * 3 + i] === spot[t * 3 + ((k + 1) % 3)] && spot[next * 3 + ((i + 1) % 3)] === spot[t * 3 + k]);
          if (j === undefined) continue;
          const [from, to, tip] = [j, (j + 1) % 3, (j + 2) % 3].map((i) => point(next * 3 + i)) as [Vec, Vec, Vec];
          const along = minus(to, from);
          const size = length(along);
          const s = dot(minus(tip, from), along) / size ** 2;
          const high = length(cross(along, minus(tip, from))) / size;
          const way: Flat = [(p[0] - q[0]) / size, (p[1] - q[1]) / size];
          const third: Flat = [q[0] + (p[0] - q[0]) * s - way[1] * high, q[1] + (p[1] - q[1]) * s + way[0] * high];
          const placed: Flat[] = [];
          placed[j] = q;
          placed[(j + 1) % 3] = p;
          placed[(j + 2) % 3] = third;
          if ([...flat.values()].some((other) => collide(placed, other, 1e-5))) continue;
          used[next] = 1;
          flat.set(next, placed);
          queue.push(next);
        }
      }
    }
    const vertices: number[] = [];
    const places: number[] = [];
    for (const [t, at] of flat) at.forEach((p, k) => (vertices.push(t * 3 + k), places.push(p[0], p[1])));
    const [x0, y0] = [0, 1].map((k) => vertices.reduce((m, _, i) => Math.min(m, places[i * 2 + k]!), Infinity)) as Flat;
    for (let i = 0; i < places.length; i += 2) (places[i]! -= x0), (places[i + 1]! -= y0);
    const [width, height] = [0, 1].map((k) => vertices.reduce((m, _, i) => Math.max(m, places[i * 2 + k]!), 0)) as Flat;
    out.push({ width, height, vertices, places });
  }
  return out;
}

export interface Placed {
  /** Corner of the patch in pixels, and whether it lies on its side. */
  x: number;
  y: number;
  turned: boolean;
}

/** Fits patches onto a square of `size` pixels, `gap` apart, as large as they go. */
export function pack(islands: readonly { width: number; height: number; least?: number }[], size: number, gap: number): { scale: number; at: Placed[] } {
  const long = islands.map(({ width, height }) => [Math.max(width, height), Math.min(width, height)] as const);
  const order = islands.map((_, i) => i).sort((a, b) => long[b]![1] - long[a]![1]);
  const fit = (scale: number): Placed[] | null => {
    const at: Placed[] = new Array(islands.length);
    let [x, y, row] = [gap, gap, 0];
    for (const i of order) {
      const [w, h] = long[i]!.map((v) => Math.max(islands[i]!.least ?? 1, Math.ceil(v * scale))) as [number, number];
      if (w + 2 * gap > size) return null;
      if (x + w + gap > size) [x, y, row] = [gap, y + row + gap, 0];
      if (y + h + gap > size) return null;
      at[i] = { x, y, turned: islands[i]!.height > islands[i]!.width };
      x += w + gap;
      row = Math.max(row, h);
    }
    return at;
  };
  let [low, high] = [0, size / Math.max(1e-6, ...long.map(([w]) => w))];
  let best = fit(low);
  if (!best) throw new Error('This character has too many separate surfaces for the texture size');
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    const at = fit(middle);
    if (at) (best = at), (low = middle);
    else high = middle;
  }
  return { scale: low, at: best };
}
