/**
 * Folds drawn on the clothes of the anime look: a few tapered, hard-edged
 * shapes where cloth pulls and bunches (armpits, waist, elbows, crotch,
 * knees, ankles), like the ones inked on drawn characters. They are measured
 * on the body, so every garment gets them where they belong, on any build.
 */
import * as THREE from 'three';
import type { BodySpot } from '../stylized/wear';

type Point = readonly [across: number, up: number];
/** From where the cloth is held to where the fold runs out; half its width and how far it bows, all in metres. */
type Fold = readonly [from: Point, to: Point, width: number, bow: number];

/** Around the trunk: 0 is the front, 0.22 the character's left side, 0.44 the back. */
const TRUNK: readonly Fold[] = [
  [[0.2, 1.335], [0.075, 1.255], 0.0075, 0.012], [[0.205, 1.29], [0.12, 1.165], 0.0065, 0.012],
  [[-0.2, 1.325], [-0.06, 1.215], 0.0075, -0.014], [[-0.21, 1.27], [-0.14, 1.16], 0.006, -0.008],
  [[0.23, 1.125], [0.07, 1.075], 0.0075, -0.012], [[0.22, 1.07], [0.115, 1.045], 0.006, -0.008],
  [[-0.23, 1.1], [-0.05, 1.045], 0.008, 0.013], [[-0.22, 1.045], [-0.13, 1.005], 0.006, 0.008],
  [[0.055, 0.86], [0.08, 1.01], 0.006, 0.006], [[0.16, 0.86], [0.145, 0.985], 0.0065, -0.006], [[-0.1, 0.86], [-0.125, 1.0], 0.0065, -0.006],
  // Behind.
  [[0.23, 1.34], [0.39, 1.235], 0.0065, 0.016], [[-0.23, 1.33], [-0.345, 1.185], 0.0065, -0.014],
  [[0.22, 1.12], [0.41, 1.075], 0.0065, -0.012], [[-0.22, 1.09], [-0.42, 1.035], 0.007, 0.014],
  [[0.36, 0.86], [0.345, 1.0], 0.0065, 0.006], [[-0.33, 0.86], [-0.355, 0.99], 0.0065, 0.006],
];
/** Around the arm: 0 is outside, 0.086 the front, 0.17 inside; down from the shoulder. */
const SLEEVE: readonly Fold[] = [
  [[0.165, 0.03], [0.05, 0.095], 0.006, 0.01], [[0.165, 0.075], [0.075, 0.15], 0.0055, 0.008],
  [[0.155, 0.235], [0.035, 0.205], 0.0065, 0.008], [[0.16, 0.255], [0.02, 0.268], 0.007, -0.008], [[0.15, 0.285], [0.055, 0.325], 0.006, -0.006],
  [[0.13, 0.4], [0.015, 0.378], 0.0055, 0.006], [[0.02, 0.43], [0.12, 0.445], 0.005, 0.005],
  [[-0.165, 0.04], [-0.05, 0.12], 0.006, -0.01], [[-0.02, 0.255], [-0.15, 0.225], 0.0055, 0.01], [[-0.14, 0.4], [-0.02, 0.375], 0.005, 0.007],
];
/** Around each leg: 0 is the front, 0.12 its outside, -0.12 its inside, 0.24 behind. */
const LEG: readonly Fold[] = [
  [[-0.125, 0.855], [0.035, 0.885], 0.0075, 0.012], [[-0.125, 0.835], [0.025, 0.8], 0.008, 0.012], [[-0.12, 0.8], [-0.02, 0.705], 0.007, 0.01],
  [[0.13, 0.845], [0.05, 0.76], 0.007, -0.01],
  [[0.12, 0.555], [0.02, 0.525], 0.007, -0.009], [[-0.115, 0.525], [0.0, 0.485], 0.0075, 0.01], [[0.12, 0.49], [0.035, 0.435], 0.007, -0.009], [[-0.11, 0.465], [-0.045, 0.405], 0.006, 0.006],
  [[-0.1, 0.27], [0.01, 0.235], 0.006, 0.008], [[0.115, 0.22], [-0.01, 0.185], 0.0075, -0.009], [[-0.11, 0.175], [0.02, 0.15], 0.0075, 0.009], [[0.1, 0.135], [0.0, 0.115], 0.006, -0.006],
  // Behind.
  [[0.14, 0.83], [0.22, 0.79], 0.007, 0.008], [[-0.14, 0.82], [-0.21, 0.76], 0.007, -0.008],
  [[0.125, 0.545], [0.236, 0.515], 0.006, 0.01], [[-0.12, 0.51], [-0.236, 0.475], 0.0065, -0.01],
  [[0.12, 0.22], [0.236, 0.185], 0.006, 0.01], [[-0.12, 0.165], [-0.236, 0.14], 0.006, -0.009],
];

/** Across a tight skirt, measured like the trunk, where the hips and thighs pull at it. */
const PENCIL: readonly Fold[] = [
  [[0.22, 0.875], [0.05, 0.845], 0.0065, -0.01], [[-0.22, 0.855], [-0.07, 0.815], 0.0065, 0.01],
  [[0.2, 0.76], [0.03, 0.725], 0.007, -0.012], [[-0.2, 0.735], [-0.02, 0.69], 0.0065, 0.012], [[0.2, 0.655], [0.07, 0.63], 0.006, -0.008],
  [[0.25, 0.835], [0.41, 0.79], 0.0065, -0.01], [[-0.25, 0.79], [-0.4, 0.74], 0.0065, 0.01], [[0.25, 0.69], [0.38, 0.65], 0.006, -0.008],
];
/** Hanging folds of skirts: the angle around the body, 0 is the front, the height they start at, how they lean, and half their width at most. */
type Pleat = readonly [angle: number, top: number, lean: number, width: number];
const PLEATS: readonly Pleat[] = [
  [0.12, 0.84, 0.05, 0.009], [0.46, 0.92, 0.12, 0.013], [0.92, 0.88, 0.1, 0.011], [1.36, 0.93, 0.05, 0.013], [1.85, 0.89, -0.04, 0.011], [2.35, 0.93, -0.08, 0.013], [2.86, 0.87, -0.03, 0.011],
  [-0.27, 0.9, -0.1, 0.012], [-0.68, 0.86, -0.08, 0.01], [-1.1, 0.93, -0.08, 0.013], [-1.62, 0.89, 0.03, 0.011], [-2.1, 0.93, 0.08, 0.013], [-2.62, 0.88, 0.05, 0.012],
];
/** On shoes and boots, around the ankle like a leg. */
const ANKLE: readonly Fold[] = [
  [[0.1, 0.15], [-0.025, 0.128], 0.004, -0.006], [[-0.1, 0.132], [0.03, 0.112], 0.0042, 0.006], [[0.1, 0.112], [0.005, 0.096], 0.0036, -0.004],
  [[-0.1, 0.18], [0.0, 0.163], 0.0036, 0.005], [[0.11, 0.205], [0.02, 0.19], 0.0036, -0.004],
  [[0.13, 0.125], [0.225, 0.145], 0.0036, 0.004], [[-0.13, 0.15], [-0.22, 0.17], 0.0036, 0.004],
];

export type Creased = 'top' | 'bottom' | 'skirt' | 'pencil' | 'shoes';
/** Garments of the asset that crease, and which way. What is cut from them does too. */
const CREASED: Record<string, Creased> = Object.fromEntries([
  ...['tee', 'teeRib', 'teeS', 'under', 'jacket', 'jacketTrim', 'jacketHem', 'field', 'fieldTrim', 'fieldPocket', 'robeTop', 'suitShirt', 'suitJacket', 'tuxShirt', 'tuxJacket', 'camisole', 'halter'].map((n) => [n, 'top']),
  ...['pants', 'cargo', 'suitPants'].map((n) => [n, 'bottom']),
  ...['robeSkirt', 'fullSkirt', 'gown'].map((n) => [n, 'skirt']),
  ['pencil', 'pencil'],
  ...['shoes', 'boots'].map((n) => [n, 'shoes']),
]);
/** Plates and webbing keep their shape, and leather does except on the feet. */
const STIFF = new Set(['leather', 'metal', 'plate', 'cracked', 'webbing', 'rubber']);

export const creases = (garment: string, fabric: string): Creased | undefined => (CREASED[garment] === 'shoes' || !STIFF.has(fabric) ? CREASED[garment] : undefined);

/**
 * Where a garment's vertices are: on the trunk and legs as measured on the
 * body, on the arms as [share of the arm, in front of it, above it]; the last
 * number tells which. `arms` has the base vertices' places with the arms held
 * out, relative to the shoulder.
 */
export function creaseAttribute(ref: ArrayLike<number>, w: ArrayLike<number>, spots: readonly BodySpot[], arms: ArrayLike<number>): THREE.BufferAttribute {
  const count = ref.length / 4;
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    let arm = 0;
    let total = 0;
    for (let r = i * 4; r < i * 4 + 4; r++) {
      total += w[r]!;
      if (spots[ref[r]!]!.along >= 0) arm += w[r]!;
    }
    const sleeve = arm * 2 > total;
    let sum = 0;
    for (let r = i * 4; r < i * 4 + 4; r++) {
      const v = ref[r]!;
      const s = spots[v]!;
      if (!w[r] || s.along >= 0 !== sleeve) continue;
      sum += w[r]!;
      const at = sleeve ? [s.along, arms[v * 2 + 1]!, arms[v * 2]!] : [s.x, s.y, s.z];
      for (let c = 0; c < 3; c++) data[i * 4 + c]! += at[c]! * w[r]!;
    }
    for (let c = 0; c < 3; c++) data[i * 4 + c]! /= sum || 1;
    data[i * 4 + 3] = sleeve ? 1 : 0;
  }
  return new THREE.BufferAttribute(data, 4);
}

const n = (v: number) => v.toFixed(4);
const list = (name: string, folds: readonly Fold[]) =>
  `float ${name}(vec2 p) {\n  float d = -1.0;\n${folds.map(([a, b, w, bow]) => `  d = max(d, crease(p, vec2(${n(a[0])}, ${n(a[1])}), vec2(${n(b[0])}, ${n(b[1])}), ${n(w)}, ${n(bow)}));`).join('\n')}\n  return d;\n}`;

const FOLDS = /* glsl */ `
varying vec4 vCrease;
// Metres inside a fold that swells quickly and runs out in a point.
float crease(vec2 p, vec2 a, vec2 b, float w, float bow) {
  vec2 along = b - a;
  float t = dot(p - a, along) / dot(along, along);
  if (t <= 0.0 || t >= 1.0) return -1.0;
  vec2 side = normalize(vec2(-along.y, along.x));
  return w * 3.3 * smoothstep(0.0, 0.3, t + 0.03) * (1.0 - t) * (1.0 - 0.35 * t) - abs(dot(p - a, side) - bow * 4.0 * t * (1.0 - t));
}
`;

const pleats = `float pleats(float a, float y) {
  float d = -1.0;
${PLEATS.map(([a, top, lean, w]) => `  d = max(d, pleat(a, y, ${n(a)}, ${n(top)}, ${n(lean)}, ${n(w)}));`).join('\n')}
  return d;
}`;
const PLEAT = /* glsl */ `
// A fold that opens from a point toward the hem, however far down that is.
float pleat(float a, float y, float at, float top, float lean, float w) {
  float down = top - y;
  if (down <= 0.0) return -1.0;
  float off = mod(a - at - lean * down - 0.035 * sin(down * 17.0 + at * 5.0) + 3.14159, 6.28319) - 3.14159;
  return w * (1.0 - exp(-down * 5.0)) - abs(off) * 0.17;
}
`;

/** What each kind paints: its functions, and metres inside a fold at `vCrease` moved up by `by`. */
const PAINT: Record<Creased, { code: string; at: (by: string) => string }> = {
  top: { code: `${list('trunkFolds', TRUNK)}\n${list('sleeveFolds', SLEEVE)}`, at: (by) => `trunkFolds(vec2(atan(vCrease.x, vCrease.z + 0.02) * 0.14, vCrease.y + ${by}))` },
  bottom: { code: list('legFolds', LEG), at: (by) => `legFolds(vec2(atan(abs(vCrease.x) - 0.106, vCrease.z) * 0.076, vCrease.y + sign(vCrease.x) * 0.011 + ${by}))` },
  shoes: {
    // Over the ankle, and across the foot where the toes bend.
    code: `${list('ankleFolds', ANKLE)}\nfloat toeFolds(float by) {
      float x = abs(vCrease.x) - 0.11;
      float bend = max(0.0032 * (1.0 - x * x * 700.0) - abs(vCrease.z - 0.092 - 2.4 * x * x + by), 0.0026 * (1.0 - x * x * 900.0) - abs(vCrease.z - 0.112 - 1.2 * x * x + by));
      return vCrease.y > 0.03 ? bend : -1.0;
    }`,
    at: (by) => `max(toeFolds(${by}), ankleFolds(vec2(atan(abs(vCrease.x) - 0.106, vCrease.z) * 0.076, vCrease.y + ${by})))`,
  },
  skirt: { code: `${PLEAT}${pleats}`, at: (by) => `pleats(atan(vCrease.x, vCrease.z + 0.02) + ${by} * 6.0, vCrease.y)` },
  pencil: { code: list('pullFolds', PENCIL), at: (by) => `pullFolds(vec2(atan(vCrease.x, vCrease.z + 0.02) * 0.14, vCrease.y + ${by}))` },
};

/** Paints the folds on a clothing material. `creases` says what kind of garment it is, `long` that it hangs past the hips. */
export function paintFolds(material: THREE.Material, half: Creased, long = false): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const top = half === 'top';
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 crease;\nvarying vec4 vCrease;')
      // Fine wrinkles baked into the garment would look like cracks between the drawn ones.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrease = crease;')
      .replace('vShade = shade;', `vShade = mix(shade, 1.0, mix(${half === 'shoes' ? '0.0' : '0.55'}, 0.92, crease.w));`)
      // The seam of the rolled sleeve wanders about the forearm.
      .replace('vStitch = stitch.xyz * 63.5;', 'vStitch = stitch.xyz * 63.5;\nif (crease.w > 0.5 && crease.x > 0.45) vStitch.yz = vec2(60.0);');
    const paint = PAINT[half];
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FOLDS}${paint.code}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `{
          float inside = ${paint.at('0.0')};
          float ridge = ${paint.at(half === 'shoes' ? '0.004' : '0.0075')};
          ${top ? `if (vCrease.w > 0.999) {
            vec2 onArm = vec2(atan(vCrease.y, vCrease.z) * 0.055, vCrease.x * 0.49);
            inside = sleeveFolds(onArm);
            ridge = sleeveFolds(onArm - vec2(0.0, 0.0075));
          } else if (vCrease.w > 0.001) inside = ridge = -1.0;
          // A hem that follows the body in between the legs hangs out below: cut that bit off.
          ${long ? '' : 'else if (vCrease.y < 0.87 && length(vCrease.xz) < 0.07) discard;'}` : ''}
          float soft = max(length(fwidth(vCrease.xyz)) * 0.6, 0.0004);
          soft = min(soft, 0.004);
          float dark = smoothstep(-soft, soft, inside);
          float light = smoothstep(-soft, soft, ridge) * (1.0 - dark);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.60, 0.59, 0.70), dark);
          // The cloth beside a fold stands up into the light; on black cloth that is all one sees.
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.2 + 0.01, light);
        }
        #include <roughnessmap_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `folds:${half}:${long}:${key}`;
}
