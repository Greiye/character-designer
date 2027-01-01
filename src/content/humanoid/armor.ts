/**
 * Armor for the Humanoid, modeled in code from three shapes:
 *
 * - **Shells** copy the body's triangles inside some planes and push them out
 *   along the surface. They keep the body's skin weights, so they bend with it.
 * - **Plates** are flat polygons with a beveled face, optionally wrapped
 *   around a limb. All their points follow the same bones, so they stay stiff.
 * - **Boxes** are plates with four corners: pouches, pockets, packs.
 *
 * Everything is placed in mesh centimeters on the average body, on the
 * character's left (+x) and mirrored, then goes through the same reshape as
 * the body, so one model fits every body type. It stands off by the thickness
 * of the clothes under it. Edges get a dark wall down to the body.
 */
import * as THREE from 'three';
import type { CharacterData, PieceId } from '../../core';
import { tagging } from '../placeholder/design';
import { beltTools, bareThigh, salvagerPack } from '../scavenger/pack';
import { Kit } from '../scavenger/solids';
import type { Corner, Paint, Sculpt } from '../lowpoly/sculpt';
import { HUMANOID_BONES, humanoidWeights, type HumanoidBone } from './rig';
import { ARM, above, axis, behind, below, clip, frontOf, outside, within, type Plane, type Vec3 } from './planes';

type Weights = [HumanoidBone, number][];
/** Bones for a stiff piece, named for the left side. */
type Stiff = readonly (readonly [bone: HumanoidBone, weight: number])[];

export interface ArmorBody {
  /** Corners of the body's triangles before reshaping, centimeters. */
  positions: Float32Array;
  reshape(x: number, y: number, z: number): THREE.Vector3Tuple;
  /** Thickness of the clothes under it. */
  lift: { torso: number; hips: number; legs: number; arms: number };
}

type Look = Paint;
const PLATE: Look = { tint: 'armor', shade: 0.82, tile: 'metal' };
const EDGE: Look = { tint: 'armor', shade: 1, tile: 'metal' };
const PLATE_DARK: Look = { tint: 'armor', shade: 0.6, tile: 'metal' };
const PLATE_WALL: Look = { tint: 'armor', shade: 0.28 };
const STRAP: Look = { tint: 'straps', shade: 1, tile: 'leather' };
const STRAP_LIGHT: Look = { tint: 'straps', shade: 0.85, tile: 'leather' };
const STRAP_WALL: Look = { tint: 'straps', shade: 0.4 };

/** 1 is the character's left, -1 the right. */
type Sides = readonly (1 | -1)[];
const BOTH: Sides = [1, -1];

interface Shell {
  where: readonly Plane[];
  /** Centimeters off the body. */
  grow: number;
  /** Clothes it lies on (default torso). */
  over?: keyof ArmorBody['lift'];
  look: Look;
  wall: Look;
  /** On these sides of the body (default both). For pieces that stay clear of the middle. */
  sides?: Sides;
}

interface PlateShape {
  /** Middle of the piece, on the body. */
  at: Vec3;
  /** Which way it faces, and its own up. */
  out: Vec3;
  up: Vec3;
  /** Corners (sideways, up) in order around it. Convex. */
  outline: readonly (readonly [number, number])[];
  /** Height of the wall, and of the beveled face above it. */
  wall: number;
  bevel: number;
  /** Size of the raised face against the outline. */
  inset?: number;
  /** Radius of the limb it wraps around sideways. */
  wrap?: number;
  bones: Stiff;
  look: Look;
  edge: Look;
  wallLook: Look;
  /** On these sides of the body (default both). A piece in the middle has `[1]`: it stays where it is placed. */
  sides?: Sides;
}

const rect = (w: number, h: number): [number, number][] => [[-w, -h], [w, -h], [w, h], [-w, h]];

/**
 * A point of the body's surface for shells: its place before reshaping (what
 * planes cut), its place and smooth normal on this body, and a weight per
 * bone. Cuts blend all of it, as the GPU does across the triangle, so a shell
 * keeps its distance from the body in every shape and pose.
 */
type SurfacePoint = number[];
const PLACE = 3;
const NORMAL = 6;
const WEIGHTS = 9;

/** Shapes one piece of armor onto a body. */
class Forge {
  private surface: SurfacePoint[][] | null = null;
  private pending: Corner[] = [];

  constructor(
    private readonly body: ArmorBody,
    private readonly out: Sculpt,
  ) {}

  /** Adds a corner, in centimeters on this body. Every third one closes a triangle. */
  private corner(look: Look, p: ArrayLike<number>, weights: Weights): void {
    this.pending.push({ p: [p[0]!, p[1]!, p[2]!], w: weights });
    if (this.pending.length < 3) return;
    const [a, b, c] = this.pending as [Corner, Corner, Corner];
    this.pending = [];
    this.out.tri(look, a, b, c);
  }

  /** The body's triangles, with one normal per point so neighbors stay joined when pushed out. */
  private skin(): SurfacePoint[][] {
    if (this.surface) return this.surface;
    const { positions, reshape } = this.body;
    const triangles: SurfacePoint[][] = [];
    const normals = new Map<string, THREE.Vector3>();
    for (let i = 0; i < positions.length; i += 9) {
      const tri = [0, 3, 6].map((k): SurfacePoint => {
        const p = [positions[i + k]!, positions[i + k + 1]!, positions[i + k + 2]!] as Vec3;
        const weights = HUMANOID_BONES.map(() => 0);
        for (const [bone, w] of humanoidWeights(...p)) weights[HUMANOID_BONES.indexOf(bone)]! += w;
        return [...p, ...reshape(...p), 0, 0, 0, ...weights];
      });
      const [a, b, c] = tri.map((p) => new THREE.Vector3().fromArray(p, PLACE)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const n = b.sub(a).cross(c.sub(a));
      for (const p of tri) {
        const sum = normals.get(pointKey(p));
        if (sum) sum.add(n);
        else normals.set(pointKey(p), n.clone());
      }
      triangles.push(tri);
    }
    for (const n of normals.values()) n.normalize();
    for (const tri of triangles) for (const p of tri) normals.get(pointKey(p))!.toArray(p, NORMAL);
    return (this.surface = triangles);
  }

  shell({ where, grow: off, over = 'torso', look, wall, sides = BOTH }: Shell): this {
    const grow = off + this.body.lift[over];
    /** Cut edges, by their ends; the ones only one polygon has are the rim. */
    const rim = new Map<string, [SurfacePoint, SurfacePoint] | null>();
    const add = (as: Look, p: SurfacePoint, by: number) => {
      const n = new THREE.Vector3().fromArray(p, NORMAL).normalize();
      const weights = HUMANOID_BONES.map((bone, i) => [bone, p[WEIGHTS + i]!] as Weights[number]).filter(([, w]) => w > 1e-4);
      weights.sort((a, b) => b[1] - a[1]).length = Math.min(4, weights.length);
      const total = weights.reduce((sum, [, w]) => sum + w, 0);
      this.corner(as, n.multiplyScalar(by).add(new THREE.Vector3().fromArray(p, PLACE)).toArray(), weights.map(([bone, w]) => [bone, w / total]));
    };
    for (const tri of this.skin()) {
      if (sides.length < 2 && !sides.includes(tri[0]![0]! + tri[1]![0]! + tri[2]![0]! > 0 ? 1 : -1)) continue;
      const polygon = clip(tri, where).filter((p, i, all) => pointKey(p) !== pointKey(all[(i + 1) % all.length]!));
      if (polygon.length < 3) continue;
      for (let i = 1; i < polygon.length - 1; i++) for (const p of [polygon[0]!, polygon[i]!, polygon[i + 1]!]) add(look, p, grow);
      polygon.forEach((p, i) => {
        const q = polygon[(i + 1) % polygon.length]!;
        const key = [pointKey(p), pointKey(q)].sort().join('/');
        rim.set(key, rim.has(key) ? null : [p, q]);
      });
    }
    for (const edge of rim.values()) {
      if (!edge) continue;
      const [p, q] = edge;
      for (const [v, by] of [[p, grow], [p, -0.2], [q, grow], [q, grow], [p, -0.2], [q, -0.2]] as const) add(wall, v, by);
    }
    return this;
  }

  /** Places an object made in meters, its origin on the body `at` centimeters, turned around the upright axis. */
  solid(object: THREE.Object3D, bone: HumanoidBone, name: string, at: readonly [number, number, number], turn = 0): this {
    const lift = this.body.lift[/Leg/.test(bone) ? 'legs' : bone === 'hips' ? 'hips' : 'torso'];
    const [x, y, z] = this.body.reshape(...at);
    const away = /Leg/.test(bone) ? [1, 0, 0] : bone === 'hips' ? [Math.sin(turn), 0, Math.cos(turn)] : [0, 0, -1];
    const place = new THREE.Matrix4().makeRotationY(turn).setPosition((x + away[0]! * lift) / 100, y / 100, (z + away[2]! * lift) / 100);
    this.out.bake(object, bone, place, name);
    return this;
  }

  plate(shape: PlateShape): this {
    for (const side of shape.sides ?? BOTH) {
      const out = new THREE.Vector3(...shape.out).normalize();
      const up = new THREE.Vector3(...shape.up).addScaledVector(out, -out.dot(new THREE.Vector3(...shape.up))).normalize();
      const right = new THREE.Vector3().crossVectors(up, out);
      const ring = (scale: number, height: number) =>
        shape.outline.map(([u, v]) => {
          const x = u * scale;
          const drop = shape.wrap ? shape.wrap - Math.sqrt(Math.max(0, shape.wrap ** 2 - x * x)) : 0;
          const p = new THREE.Vector3(...shape.at).addScaledVector(right, x).addScaledVector(up, v * scale).addScaledVector(out, height - drop + lift);
          return [p.x * side, p.y, p.z];
        });
      const under = /Leg|Foot/.test(shape.bones[0]![0]) ? 'legs' : /Arm|Hand/.test(shape.bones[0]![0]) ? 'arms' : shape.bones[0]![0] === 'hips' ? 'hips' : 'torso';
      const lift = this.body.lift[under];
      const bones = shape.bones.map(([bone, w]) => [side === 1 ? bone : (bone.replace(/^left/, 'right') as HumanoidBone), w]) as Weights;
      const inset = shape.inset ?? 0.72;
      const rings = [ring(1, 0), ring(1, shape.wall), ring(inset, shape.wall + shape.bevel)];
      const n = shape.outline.length;
      const tri = (look: Look, ...points: number[][]) => points.forEach((p) => this.corner(look, this.body.reshape(p[0]!, p[1]!, p[2]!), bones));
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        [shape.wallLook, shape.edge].forEach((look, r) => {
          const [a, b, c, d] = [rings[r]![i]!, rings[r]![j]!, rings[r + 1]![j]!, rings[r + 1]![i]!];
          tri(look, a, b, c);
          tri(look, a, c, d);
        });
      }
      const top = rings[2]!;
      for (let i = 1; i < n - 1; i++) tri(shape.look, top[0]!, top[i]!, top[i + 1]!);
    }
    return this;
  }
}

const pointKey = (p: ArrayLike<number>) => `${Math.round(p[0]! * 200)},${Math.round(p[1]! * 200)},${Math.round(p[2]! * 200)}`;

// ---------------------------------------------------------------- the soldier set

/** Breastplate and backplate: cut away under the arms and at the lower corners. */
const TORSO_PLATE: Plane[] = [above(119), below(143), within(13.2), [-0.9, -1, 0, -153], [-0.6, 1, 0, 114]];

/** Top of the forearm, elbow to wrist. */
const FOREARM = axis([45, 131.5, 0], [64, 118, 0]);
const down = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];

/** Tells which pieces of the part are on. */
type Wears = (piece: PieceId) => boolean;
type Smith = (forge: Forge, parts: CharacterData['parts'], on: Wears) => unknown;
/** The sides a pair of pieces is worn on. */
const sidesOf = (on: Wears, pair: string): Sides => BOTH.filter((side) => on(`${pair}.${side === 1 ? 'left' : 'right'}`));
const WEBBING = { look: { ...STRAP, shade: 0.9 }, wall: STRAP_WALL };

/** Centimeters the vest stands off where no plate covers it: over the pockets and buttons of a jacket. */
const VEST = 2;

const SMITHS: Record<string, Smith> = {
  'chest.soldier': (f, _parts, on) => {
    const metal = { look: PLATE, wall: PLATE_WALL };
    // Webbing under the plates, and straps over the shoulders.
    f.shell({ where: [above(103), below(119)], grow: on('chest.belly') ? 0.7 : VEST, ...WEBBING });
    f.shell({ where: [outside(6.4), within(10.4), above(138)], grow: 0.9, ...WEBBING });
    const [front, rear] = [on('chest.front'), on('chest.back')];
    if (front || rear) f.shell({ where: front && rear ? TORSO_PLATE : [...TORSO_PLATE, front ? frontOf(0) : behind(0)], grow: 2.1, ...metal });
    // The vest shows where a plate is off.
    for (const [plate, half] of [[front, frontOf(0)], [rear, behind(0)]] as const) if (!plate) f.shell({ where: [above(119), ...TORSO_PLATE.slice(1), half], grow: VEST, ...WEBBING });
    // Raised breastbone.
    if (front) f.shell({ where: [above(123), below(140), [-1, 0.32, 0, 35.5], frontOf(0)], grow: 2.9, look: EDGE, wall: PLATE_WALL });
    // Belly plates, narrower toward the belt.
    if (on('chest.belly')) for (const [lo, hi, half] of [[113.6, 118, 10.5], [108.4, 112.8, 9.6], [103.4, 107.6, 8.7]] as const) {
      f.shell({ where: [above(lo), below(hi), within(half), frontOf(0)], grow: 1.9, ...metal });
    }
  },
  // Thick slabs with cracks, front and back, joined by straps.
  'chest.plates': (f, _parts, on) => {
    const [front, rear] = [on('plates.front'), on('plates.back')];
    const metal = { look: PLATE, wall: PLATE_WALL };
    const slab: Plane[] = [above(116), below(141.5), within(13), [-0.8, 1, 0, 107.5], [-0.8, -1, 0, -150]];
    if (front || rear) f.shell({ where: [above(118.5), below(121)], grow: 0.8, ...WEBBING });
    if (front) {
      f.shell({ where: [outside(6.4), within(9.4), above(140), frontOf(-2)], grow: 1, ...WEBBING });
      f.shell({ where: [...slab, frontOf(2)], grow: 2.6, ...metal });
      // Cracks, a little prouder than the plate: which side, and from where to where on it.
      for (const [side, ax, ay, bx, by] of [[-1, 11, 119, 5, 123.5], [-1, 5, 123.5, 0, 125], [1, 0, 125, 6, 130.5], [-1, 5, 123.5, 6.5, 129], [1, 7, 139, 10, 134]] as const) {
        const l = Math.hypot(bx - ax, by - ay);
        const [u, v] = [(bx - ax) / l, (by - ay) / l];
        const [along, across] = [ax * u + ay * v, ay * u - ax * v];
        f.shell({ where: [[u, v, 0, along - 0.15], [-u, -v, 0, -along - l - 0.15], [-v, u, 0, across - 0.25], [v, -u, 0, -across - 0.25], frontOf(2)], grow: 2.75, sides: [side], look: PLATE_WALL, wall: PLATE_WALL });
      }
      f.shell({ where: [outside(6), within(9.8), above(139.4), below(142.6), frontOf(2)], grow: 3.1, look: STRAP_LIGHT, wall: STRAP_WALL });
    }
    if (rear) f.shell({ where: [...slab, outside(0.35), behind(-2)], grow: 2.6, ...metal });
    f.plate({ sides: sidesOf(on, 'plates.collar'), up: [0, 1, 0], bones: [['chest', 1]], wall: 1, bevel: 0.5, inset: 0.9, look: PLATE, edge: EDGE, wallLook: PLATE_WALL, at: [12, 153.6, -1], out: [0.97, 0.14, 0.2], outline: [[-6.4, -2], [-4.6, -5], [4.6, -5], [6.4, -2], [6.4, 4.6], [-6.4, 4.6]], wrap: 12 });
  },
  'shoulders.tiered': (f, _parts, on) => {
    const sides = sidesOf(on, 'tiers');
    const outer: Plane = [0.5, 0.866, 0, 131.2];
    const metal = { over: 'arms' as const, sides, wall: PLATE_WALL };
    f.shell({ where: [ARM.past(17), ARM.upTo(26.5), outer], grow: 1.3, look: PLATE, ...metal });
    f.shell({ where: [ARM.past(8.5), ARM.upTo(18.5), outer], grow: 2.1, look: PLATE, ...metal });
    f.shell({ where: [ARM.upTo(11.5), outside(12.5), above(142), [0.5, 0.866, 0, 133]], grow: 3, look: EDGE, ...metal });
  },
  'arms.bracers': (f, _parts, on) => {
    const metal = { over: 'arms' as const, sides: sidesOf(on, 'bracers'), wall: PLATE_WALL };
    f.shell({ where: [ARM.past(36), ARM.upTo(53.5), above(100)], grow: 1.2, look: PLATE_DARK, ...metal });
    f.shell({ where: [ARM.past(33), ARM.upTo(53), above(100), [0.5, 0.866, 0, 130.6]], grow: 2.4, look: PLATE, ...metal });
  },
  'legs.tassets': (f, _parts, on) => {
    const metal = { over: 'legs' as const, sides: sidesOf(on, 'tassets'), wall: PLATE_WALL };
    const side: Plane[] = [outside(12.5), frontOf(-6.4), behind(6.8)];
    f.shell({ where: [above(71), below(81), ...side], grow: 2, look: PLATE, ...metal });
    f.shell({ where: [above(80), below(90.5), ...side], grow: 2.8, look: EDGE, ...metal });
  },
  'shoulders.soldier': (f, _parts, on) => {
    const outward: Vec3 = [0.5, 0.87, 0];
    const bones: Stiff = [['leftUpperArm', 1]];
    const common = { sides: sidesOf(on, 'shoulders'), out: outward, up: [-0.87, 0.5, 0] as Vec3, bones, edge: EDGE, wallLook: PLATE_WALL };
    f.plate({ ...common, at: [21.3, 149, -1.2], outline: [[-7, -3], [-4, -7], [4, -7], [7, -3], [6.6, 2.5], [3.5, 6], [-3.5, 6], [-6.6, 2.5]], wall: 0.8, bevel: 2, inset: 0.62, wrap: 8.6, look: PLATE });
    f.plate({ ...common, at: [27.6, 145.3, -1.2], outline: [[-5.6, -2.5], [-3.6, -5], [3.6, -5], [5.6, -2.5], [5.6, 3], [-5.6, 3]], wall: 0.5, bevel: 0.9, wrap: 7.5, look: PLATE_DARK });
  },
  'arms.soldier': (f, _parts, on) => {
    const [elbows, forearms] = [sidesOf(on, 'elbows'), sidesOf(on, 'forearms')];
    for (const [d, sides] of [[28, elbows], [41, forearms]] as const) f.shell({ where: [ARM.past(d), ARM.upTo(d + 2), above(100)], grow: 0.6, over: 'arms', sides, ...WEBBING });
    const elbow: Stiff = [['leftUpperArm', 0.5], ['leftLowerArm', 0.5]];
    f.plate({ sides: elbows, at: [41.8, 129.8, -6], out: [0.25, 0.45, -0.86], up: [-0.87, 0.5, 0], outline: [[-3, -4], [3, -4], [4, 0], [3, 4], [-3, 4], [-4, 0]], wall: 0.8, bevel: 1, wrap: 6, bones: elbow, look: PLATE, edge: EDGE, wallLook: PLATE_WALL });
    const guard = { sides: forearms, out: [-FOREARM.dir[1], FOREARM.dir[0], 0] as Vec3, up: down(FOREARM.dir), bones: [['leftLowerArm', 1]] as Stiff, wallLook: PLATE_WALL };
    f.plate({ ...guard, at: [55.4, 124.9, -1.6], outline: [[-3.4, -8.6], [3.4, -8.6], [4.7, 5.5], [3, 8.2], [-3, 8.2], [-4.7, 5.5]], wall: 1, bevel: 0.9, inset: 0.78, wrap: 5.2, look: PLATE, edge: EDGE });
    // Screen.
    f.plate({ ...guard, at: [58.2, 124.2, -1.6], outline: rect(1.5, 2.4), wall: 0.5, bevel: 0.2, look: PLATE_WALL, edge: PLATE_DARK });
  },
  'belt.soldier': (f, _parts, on) => {
    const hips: Stiff = [['hips', 1]];
    const pouch = { sides: sidesOf(on, 'belt.pouches'), up: [0, 1, 0] as Vec3, bones: hips, wall: 2, bevel: 0.7, inset: 0.86, look: STRAP, edge: STRAP_LIGHT, wallLook: STRAP_WALL };
    f.shell({ where: [above(96.5), below(101.5), within(22)], grow: 1.3, over: 'hips', look: { ...STRAP, tile: 'belt' }, wall: STRAP_WALL });
    f.plate({ at: [0, 99, 13.4], out: [0, 0, 1], up: [0, 1, 0], outline: rect(3.4, 2.6), wall: 1, bevel: 0.5, bones: hips, look: PLATE, edge: EDGE, wallLook: PLATE_WALL, sides: [1] });
    f.plate({ ...pouch, at: [12.4, 97, 10.6], out: [0.62, 0, 0.78], outline: rect(3, 4.2) });
    f.plate({ ...pouch, at: [18, 97, 0.5], out: [1, 0, -0.05], outline: rect(3.6, 4.8) });
  },
  'legs.soldier': (f, parts, on) => {
    const sides = sidesOf(on, 'knees');
    for (const y of [43.5, 56.5]) f.shell({ where: [above(y), below(y + 2.4)], grow: 0.6, over: 'legs', sides, ...WEBBING });
    const knee: Stiff = [['leftUpperLeg', 0.45], ['leftLowerLeg', 0.55]];
    f.plate({ sides, at: [12.8, 50.8, 7.6], out: [0.08, 0, 1], up: [0, 1, 0], outline: [[-3.4, -7.5], [3.4, -7.5], [5.4, -2], [5, 5], [2.6, 7.5], [-2.6, 7.5], [-5, 5], [-5.4, -2]], wall: 1, bevel: 1.5, inset: 0.66, wrap: 6.6, bones: knee, look: PLATE, edge: EDGE, wallLook: PLATE_WALL });
    // Pockets, in the color of the pants, unless those have their own.
    if (parts.bottom === 'bottom.cargo') return;
    const pocket = { sides, out: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, bones: [['leftUpperLeg', 1]] as Stiff, inset: 0.88, look: { tint: 'pants', shade: 0.95 }, edge: { tint: 'pants', shade: 0.85 }, wallLook: { tint: 'pants', shade: 0.4 } };
    f.plate({ ...pocket, at: [17.6, 63.5, 0.4], outline: rect(4.6, 5.6), wall: 1.1, bevel: 0.6 });
    f.plate({ ...pocket, at: [17.6, 67.4, 0.4], outline: rect(5, 1.7), wall: 1.7, bevel: 0.5 });
  },
  'back.pack': (f, parts, on) => {
    const lift = !parts.chest ? 0 : on('chest.back') ? 2.4 : 0.8; // over the backplate, or the vest
    const pack = { out: [0, 0, -1] as Vec3, up: [0, 1, 0] as Vec3, bones: [['chest', 1]] as Stiff, look: STRAP, edge: STRAP_LIGHT, wallLook: { tint: 'straps', shade: 0.66 }, inset: 0.86, sides: [1] as Sides };
    const back = -7.4 - lift;
    f.plate({ ...pack, at: [0, 128.5, back], outline: [[-10.5, -14], [10.5, -14], [11, 9], [8.5, 14], [-8.5, 14], [-11, 9]], wall: 8.5, bevel: 1.6 });
    f.plate({ ...pack, at: [0, 137, back - 7.5], outline: [[-9.5, -4], [9.5, -4], [9, 4.5], [-9, 4.5]], wall: 2.8, bevel: 1, wallLook: STRAP_WALL });
    f.plate({ ...pack, at: [0, 122, back - 8], outline: rect(8, 5.6), wall: 3.2, bevel: 1, wallLook: STRAP_WALL });
    f.plate({ ...pack, at: [10, 121.5, back - 4.6], out: [1, 0, 0], outline: rect(3.4, 6), wall: 3, bevel: 0.8, sides: BOTH, wallLook: STRAP_WALL });
    f.shell({ where: [outside(7.6), within(11), above(122), [0, 0.6, 1, 72]], grow: !parts.chest ? 1.2 : on('chest.front') ? 2.9 : 2.6, look: STRAP_LIGHT, wall: STRAP_WALL });
  },
  'back.salvager': (f, parts, on) => {
    const lift = !parts.chest ? 0 : on('chest.back') ? 2.4 : 0.8;
    f.solid(salvagerPack(kit(), on), 'chest', 'salvager', [0, 128.5, -7.4 - lift]);
    f.shell({ where: [outside(7.6), within(11), above(122), [0, 0.6, 1, 72]], grow: !parts.chest ? 1.2 : on('chest.front') ? 2.9 : 2.6, look: STRAP_LIGHT, wall: STRAP_WALL });
  },
  'belt.tools': (f, parts, on) => {
    f.shell({ where: [above(96.5), below(101.5), within(22)], grow: 1.3, over: 'hips', look: { ...STRAP, tile: 'belt' }, wall: STRAP_WALL });
    f.plate({ at: [0, 99, 13.4], out: [0, 0, 1], up: [0, 1, 0], outline: rect(3.4, 2.6), wall: 1, bevel: 0.5, bones: [['hips', 1]], look: PLATE, edge: EDGE, wallLook: PLATE_WALL, sides: [1] });
    const places = { flashlight: [[11.5, 99, 11], 0.65], rope: [[-17.6, 99, 1], -Math.PI / 2], thigh: [[17.4, 71, 0.4], 0] } as const;
    for (const { bone, place, object } of beltTools(kit(), on, bareThigh(parts.bottom) ? { x: 0.083, z: 0.088 } : null)) f.solid(object, bone, `tool_${place}`, places[place][0], places[place][1]);
  },
};

/** Pieces modeled as solid objects, shared with the stylized look. */
const kit = (): Kit => new Kit(tagging(), false);

export const HUMANOID_ARMOR: readonly string[] = Object.keys(SMITHS);

/** Adds a part of the armor to a character's mesh, without the pieces the character left off. */
export function buildArmor(id: string, body: ArmorBody, out: Sculpt, { parts, piecesOff = [] }: Pick<CharacterData, 'parts' | 'piecesOff'>): void {
  out.piece(() => SMITHS[id]?.(new Forge(body, out), parts, (piece) => !piecesOff.includes(piece)));
}
