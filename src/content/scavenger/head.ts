/** Ear-flap cap, boonie hat, goggles and masks, around the design head. */
import * as THREE from 'three';
import type { ThreeBinding } from '../../renderers/three/types';
import { ANCHORS, HEAD_R, HEAD_SCALE, HEAD_Y, at, procedural } from '../placeholder/design';
import { Kit, assemble, type Point } from './solids';

const TALL = HEAD_R * HEAD_SCALE.y;
const DEEP = HEAD_R * HEAD_SCALE.z;
const { PI, sin, cos, abs, max, min, exp } = Math;
const smooth = THREE.MathUtils.smoothstep;
const bump = (x: number, width: number) => exp(-((x / width) ** 2));

/**
 * A point over the head: `turn` is 0 in front and a quarter turn at the
 * character's left ear, `dy` the height from the middle of the head, `lift`
 * how far it stands off. Below the middle the jaw stays nearly as wide.
 */
function over(turn: number, dy: number, lift: number): THREE.Vector3 {
  const t = dy / TALL;
  const r = t > 0 ? Math.sqrt(max(0, 1 - t * t)) : 1 - 0.17 * t * t;
  return new THREE.Vector3(sin(turn) * (HEAD_R * r + lift), HEAD_Y + dy + max(0, t) * lift, cos(turn) * (DEEP * r + lift));
}
const turns = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
/** All the way round, without the last turn that meets the first. */
const circle = (n: number) => turns(-PI, PI, n).slice(0, -1);
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
const points = (list: THREE.Vector3[]): Point[] => list.map((p) => [p.x, p.y, p.z]);

/** Cloth over the head from the crown down to `edge`, which may differ around it. */
function shell(kit: Kit, edge: (turn: number) => number, lift: number, around: number, down: number): THREE.BufferGeometry {
  const row = circle(around);
  return kit.sheet(steps(down).map((s) => row.map((turn) => {
    const phi = max(0.02, s) * Math.acos(min(1, max(-1, edge(turn) / TALL)));
    return over(turn, cos(phi) * TALL, lift);
  })), true);
}

// ---------------------------------------------------------------- hats

const FLEECE = '#d9ccb0';
const RUBBER = '#2b2c2e';

function flaps(kit: Kit): THREE.Object3D {
  const cloth = kit.paint('armor', { roughness: 0.95, tile: 'leather' });
  const fleece = kit.paint(FLEECE, { roughness: 1, tile: 'knit' });
  // High over the brow, long over the ears, and down to the nape behind.
  const edge = (turn: number) => {
    const a = abs(turn);
    return 0.16 - 0.24 * smooth(a, 0.75, 1.15) - 0.2 * smooth(a, 0.95, 1.3) * (1 - smooth(a, 1.95, 2.3));
  };
  const lift = 0.055;
  const rim = circle(kit.around(18, 72)).map((turn) => over(turn, edge(turn), lift + 0.004));
  const brow = turns(-0.82, 0.82, kit.around(4, 24));
  const turnUp = (v: number) => brow.map((turn) => over(turn, 0.13 + 0.155 * v * (1 - 0.25 * (abs(turn) / 0.82) ** 4), lift + 0.018 + 0.022 * sin(PI * min(1, v + 0.12))));
  return assemble(
    kit.put(shell(kit, edge, lift, kit.around(18, 72), kit.around(5, 18)), cloth),
    kit.put(kit.hose(points(rim), 0.02, true), fleece),
    // The brow is turned up and shows its lining.
    kit.put(kit.sheet(steps(kit.around(2, 8)).reverse().map(turnUp)), fleece),
    // Seam over the crown, and a snap on the turned-up brow.
    kit.put(kit.hose(points(turns(-1, 1, 6).map((k) => over(k < 0 ? 0 : PI, TALL * cos(abs(k) * 1.05), lift + 0.002))), 0.009), kit.paint('armor', { shade: 0.7 })),
    kit.put(kit.drum(0.026, 0.02), kit.paint('accent', { roughness: 0.5 }), [0, HEAD_Y + 0.235, over(0, 0.235, lift + 0.062).z], [PI / 2 - 0.35, 0, 0]),
    // A strap hangs from each ear flap.
    ...[1, -1].map((side) => {
      const p = over(side * 1.56, -0.28, lift);
      return assemble(
        kit.put(kit.slab(0.014, 0.13, 0.045, 0.006), kit.paint('straps', { tile: 'leather' }), [p.x - side * 0.01, p.y - 0.05, p.z]),
        kit.put(kit.slab(0.022, 0.03, 0.055, 0.006), kit.paint('#8d8a80', { roughness: 0.4, metalness: 0.6, tile: 'metal' }), [p.x - side * 0.008, p.y - 0.05, p.z]),
      );
    }),
  );
}

function boonie(kit: Kit): THREE.Object3D {
  const cloth = kit.paint('armor', { roughness: 0.95, tile: 'leather' });
  const low = kit.paint('armor', { shade: 0.78, roughness: 0.95, tile: 'leather' });
  const row = circle(kit.around(14, 72));
  const ring = (r: number, y: (turn: number) => number) => row.map((turn) => new THREE.Vector3(sin(turn) * HEAD_R * r, HEAD_Y + y(turn), cos(turn) * DEEP * r - 0.01));
  const level = (v: number) => (turn: number) => v + 0.03 * cos(turn); // tipped back a little
  // Soft: it dips in front and behind, and lifts at the sides.
  const droop = (k: number) => (turn: number) => 0.13 + 0.03 * cos(turn) - k * (0.055 + 0.05 * cos(turn * 2)) + k * 0.012 * sin(turn * 5);
  const crown = [[0.02, 0.45], [0.7, 0.445], [0.95, 0.41], [1.05, 0.35], [1.12, 0.22], [1.15, 0.13]] as const;
  const brim = [1.15, 1.4, 1.68].map((r, i) => ring(r, droop(i / 2)));
  const under = [1.68, 1.15].map((r, i) => ring(r, (turn) => droop(1 - i)(turn) - 0.012));
  return assemble(
    kit.put(kit.sheet(crown.map(([r, y]) => ring(r, level(y))), true), cloth),
    kit.put(kit.sheet(brim, true), cloth),
    kit.put(kit.sheet(under, true), low),
    kit.put(kit.hose(points(row.map((turn) => new THREE.Vector3(sin(turn) * HEAD_R * 1.68, HEAD_Y + droop(1)(turn) - 0.006, cos(turn) * DEEP * 1.68 - 0.01))), 0.012, true), low),
    // Webbing around the crown, sewn down in loops, with a tag.
    kit.put(kit.sheet([[1.145, 0.235], [1.175, 0.17]].map(([r, y]) => ring(r!, level(y!))), true), kit.paint('straps', { tile: 'belt' })),
    ...(kit.fine ? turns(-2.6, 2.6, 8).map((turn) => kit.put(kit.slab(0.02, 0.085, 0.014, 0.004), low, [sin(turn) * HEAD_R * 1.17, HEAD_Y + 0.203 + 0.03 * cos(turn), cos(turn) * DEEP * 1.17 - 0.01], [0, turn, 0])) : []),
    kit.put(kit.slab(0.075, 0.05, 0.016, 0.005), kit.paint('accent'), [sin(0.62) * HEAD_R * 1.18, HEAD_Y + 0.225, cos(0.62) * DEEP * 1.18 - 0.01], [0, 0.62, 0]),
  );
}

// ---------------------------------------------------------------- goggles

/** Where the eyes of a head are, in design space, and how big the cups over them. */
export interface Eyes {
  x: number;
  dy: number;
  r: number;
  /** How far the strap stands off, to lie over the hair. */
  strap?: number;
}
const EYES: Eyes = { x: 0.128, dy: 0.01, r: 0.1 };

function goggles(kit: Kit, { x, dy, r, strap: off = 0.02 }: Eyes): THREE.Object3D {
  const leather = kit.paint('straps', { roughness: 0.8, tile: 'leather' });
  const metal = kit.paint('#77736a', { roughness: 0.35, metalness: 0.75, tile: 'metal' });
  const glass = kit.paint('accent', { roughness: 0.12, metalness: 0.15, tile: 'metal' });
  const aim = 0.3; // each cup looks a little outward
  const face = over(Math.asin(min(1, x / HEAD_R)), dy, 0).z;
  const strap = turns(0.58, 2 * PI - 0.58, kit.around(10, 48));
  const band = (v: number, lift: number) => strap.map((turn) => over(turn, dy + 0.02 + v * 0.04, lift));
  return assemble(
    ...[1, -1].map((side) => {
      const cup = assemble(
        kit.put(kit.drum(r * 1.06, 0.09, 0.012), leather, [0, 0, 0.005], [PI / 2, 0, 0]),
        kit.put(kit.drum(r, 0.05, 0.008), metal, [0, 0, 0.055], [PI / 2, 0, 0]),
        kit.put(kit.fine ? new THREE.SphereGeometry(r * 1.55, 32, 10, 0, 2 * PI, 0, Math.asin(0.84 / 1.55)) : new THREE.CircleGeometry(r * 0.84, 7), glass, [0, 0, kit.fine ? 0.083 - r * 1.55 * cos(Math.asin(0.84 / 1.55)) : 0.084], kit.fine ? [PI / 2, 0, 0] : [0, 0, 0]),
      );
      cup.position.set(side * x, HEAD_Y + dy, face + 0.012);
      cup.rotation.y = side * aim;
      const hinge = over(side * 0.66, dy + 0.02, 0.03);
      return assemble(cup, kit.put(kit.slab(0.05, 0.1, 0.03, 0.01), metal, [hinge.x, hinge.y, hinge.z], [0, side * 0.72, 0]));
    }),
    kit.put(kit.slab(max(0.03, (x - r) * 2 + 0.03), 0.03, 0.035, 0.008), metal, [0, HEAD_Y + dy + 0.02, over(0, dy, 0.05).z]),
    kit.put(kit.sheet([band(1, off), band(1, off + 0.014), band(-1, off + 0.014), band(-1, off)]), leather),
  );
}

// ---------------------------------------------------------------- masks

/** Room for the nose. */
const nose = (turn: number, dy: number) => 0.065 * bump(turn, 0.26) * bump(dy + 0.11, 0.11);

function respirator(kit: Kit): THREE.Object3D {
  const rubber = kit.paint(RUBBER, { roughness: 0.75, tile: 'leather' });
  const shellPaint = kit.paint('armor', { roughness: 0.6, tile: 'metal' });
  const dark = kit.paint('#45474a', { roughness: 0.5, metalness: 0.4, tile: 'metal' });
  const across = turns(-0.78, 0.78, kit.around(6, 28));
  const body = (v: number) => across.map((turn) => {
    const u = turn / 0.78;
    const top = -0.045 - 0.1 * abs(u) ** 1.6;
    const bottom = -0.385 + 0.14 * u * u;
    const dy = top + (bottom - top) * v;
    return over(turn, dy, 0.012 + nose(turn, dy) + 0.075 * (1 - u * u) * sin(PI * (0.12 + 0.8 * v)));
  });
  const strap = (dy: number, drop: number) => {
    const row = turns(0.72, 2 * PI - 0.72, kit.around(8, 40));
    const line = (v: number) => row.map((turn) => over(turn, dy + drop * sin(((turn - 0.72) / (2 * PI - 1.44)) * PI) + v * 0.018, 0.022));
    return kit.put(kit.sheet([line(1), line(-1)]), kit.paint('straps', { tile: 'belt' }));
  };
  const front = over(0, -0.21, 0.085);
  return assemble(
    kit.put(kit.sheet(steps(kit.around(4, 14)).map(body)), rubber),
    // Exhale valve, and a filter on each cheek.
    kit.put(kit.drum(0.062, 0.05), shellPaint, [0, front.y, front.z + 0.012], [PI / 2 + 0.12, 0, 0]),
    kit.put(kit.drum(0.038, 0.03), dark, [0, front.y - 0.004, front.z + 0.04], [PI / 2 + 0.12, 0, 0]),
    ...[1, -1].map((side) => {
      const p = over(side * 0.66, -0.25, 0.04);
      const filter = assemble(
        kit.put(kit.drum(0.06, 0.05), dark),
        kit.put(kit.drum(0.088, 0.075), shellPaint, [0, 0.05, 0]),
        kit.put(kit.drum(0.072, 0.02), kit.paint('accent', { roughness: 0.6 }), [0, 0.092, 0]),
      );
      filter.position.copy(p);
      filter.rotation.set(PI / 2 + 0.25, 0, -side * 0.85, 'YXZ');
      filter.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(side * 0.72, -0.28, 0.64).normalize());
      return filter;
    }),
    strap(-0.13, -0.02),
    strap(-0.26, 0.02),
  );
}

function gaiter(kit: Kit): THREE.Object3D {
  const cloth = kit.paint('accent', { roughness: 1, tile: 'knit' });
  const row = circle(kit.around(14, 64));
  // Over the nose, down behind the jaw, then loose around the neck: height in front, height behind, width, folds.
  const rows = ([[-0.03, -0.17, 0, 0], [-0.1, -0.22, 0, 0], [-0.22, -0.28, 0, 0], [-0.33, -0.35, 0.94, 0.004], [-0.43, -0.42, 0.8, 0.012], [-0.49, -0.48, 0.82, 0.02], [-0.55, -0.54, 0.74, 0.012], [-0.62, -0.6, 0.84, 0.018]] as const).map(([front, back, narrow, fold]) =>
    row.map((turn) => {
      const k = (1 + cos(turn)) / 2;
      const dy = back + (front - back) * smooth(k, 0.1, 0.9);
      if (!narrow) return over(turn, dy, 0.022 + nose(turn, dy));
      return new THREE.Vector3(sin(turn) * (HEAD_R * narrow + fold * sin(turn * 5 + dy * 20)), HEAD_Y + dy + fold * 0.6 * sin(turn * 3 + dy * 30), cos(turn) * (DEEP * narrow + 0.02) * (cos(turn) < 0 ? 1 - 0.16 * smooth(-dy, 0.3, 0.5) : 1));
    }));
  const hem = rows[0]!.map((p) => p.clone());
  return assemble(
    kit.put(kit.sheet(rows, true), cloth),
    kit.put(kit.hose(points(hem), 0.011, true), kit.paint('accent', { shade: 0.78, roughness: 1, tile: 'knit' })),
  );
}

function bandana(kit: Kit): THREE.Object3D {
  const cloth = kit.paint('accent', { roughness: 0.95 });
  const trim = kit.paint('accent', { shade: 0.68, roughness: 0.95 });
  const row = turns(-PI, PI, kit.around(16, 64));
  const top = (turn: number) => -0.035 - 0.09 * smooth(abs(turn), 0.3, 1.5);
  const bottom = (turn: number) => -0.58 + 0.38 * min(1, abs(turn) / 1.45) ** 0.9;
  const line = (v: number, extra = 0) => row.map((turn) => {
    const dy = top(turn) + (bottom(turn) - top(turn)) * v;
    // It hangs from the nose and the cheeks instead of hugging the chin.
    const p = over(turn, max(dy, -0.24), 0.024 + nose(turn, dy) + extra + 0.008 * v * sin(turn * 7));
    p.y = HEAD_Y + dy;
    if (dy < -0.24) p.z -= 0.16 * (-0.24 - dy) * max(0, cos(turn));
    return p;
  });
  const knot = over(PI, -0.16, 0.05);
  return assemble(
    kit.put(kit.sheet(steps(kit.around(4, 14)).map((v) => line(v))), cloth),
    kit.put(kit.hose(points(line(1, 0.002)), 0.008), trim),
    kit.put(kit.slab(0.085, 0.06, 0.05, 0.02), cloth, [knot.x, knot.y, knot.z]),
    ...[1, -1].map((side) => kit.put(kit.slab(0.05, 0.17, 0.014, 0.006), cloth, [side * 0.045, knot.y - 0.09, knot.z + 0.005], [0.1, 0, side * 0.35])),
  );
}

// ---------------------------------------------------------------- parts

const piece = (fine: boolean, anchor: keyof typeof ANCHORS, build: (kit: Kit) => THREE.Object3D): ThreeBinding =>
  procedural((ctx) => at(ANCHORS[anchor], build(new Kit(ctx, fine))), undefined, anchor);

export const SCAVENGER_HATS = ['hat.flaps', 'hat.boonie'] as const;
export const MASKS = ['mask.respirator', 'mask.gaiter', 'mask.bandana'] as const;

/** Everything for the head, in design space. */
export const scavengerHead = (fine: boolean, eyes: Eyes = EYES): Record<string, ThreeBinding> => ({
  'hat.flaps': piece(fine, 'crown', flaps),
  'hat.boonie': piece(fine, 'crown', boonie),
  'glasses.goggles': piece(fine, 'eyes', (kit) => goggles(kit, eyes)),
  'mask.respirator': piece(fine, 'head', respirator),
  'mask.gaiter': piece(fine, 'head', gaiter),
  'mask.bandana': piece(fine, 'head', bandana),
});
