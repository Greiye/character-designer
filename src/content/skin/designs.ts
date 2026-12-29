/** Tattoos, scars, freckles and moles, all drawn in code. Each fills a square of side 1 around the origin, y down. */
import type { SkinDef, SkinDesignDef } from '../../core';
import { mix, withAlpha } from '../placeholder/face-realistic';

type G = CanvasRenderingContext2D;
type P = readonly [number, number];
export type DrawDesign = (g: G, color: string, skin: string) => void;

const TAU = Math.PI * 2;

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dot = (g: G, x: number, y: number, rx: number, ry = rx) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
};
const poly = (g: G, points: readonly P[]) => {
  g.beginPath();
  for (const p of points) g.lineTo(...p);
  g.closePath();
  g.fill();
};
const path = (g: G, d: string, how: 'fill' | 'stroke' | 'both' = 'fill') => {
  const p = new Path2D(d);
  if (how !== 'stroke') g.fill(p);
  if (how !== 'fill') g.stroke(p);
};
/** Both halves of something symmetric. */
const both = (g: G, draw: () => void) => {
  draw();
  g.save();
  g.scale(-1, 1);
  draw();
  g.restore();
};
const around = (g: G, n: number, draw: (i: number) => void) => {
  for (let i = 0; i < n; i++) {
    g.save();
    g.rotate((i / n) * TAU);
    draw(i);
    g.restore();
  }
};
/** A line that thins toward both ends. */
function stroke(g: G, a: P, b: P, c: P, width: number): void {
  const at = (t: number): P => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * c[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * c[1]];
  const left: P[] = [];
  const right: P[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const [x, y] = at(t);
    const [p, q] = [at(Math.max(0, t - 0.02)), at(Math.min(1, t + 0.02))];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const w = (width / 2) * Math.sin(Math.PI * (0.06 + 0.88 * t)) ** 0.7;
    left.push([x - ((q[1] - p[1]) / l) * w, y + ((q[0] - p[0]) / l) * w]);
    right.push([x + ((q[1] - p[1]) / l) * w, y - ((q[0] - p[0]) / l) * w]);
  }
  poly(g, [...left, ...right.reverse()]);
}

/** Leaves a thin line of skin between shapes. */
const cut = (g: G, draw: () => void) => {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  draw();
  g.restore();
};

const TATTOOS: Record<string, DrawDesign> = {
  // Curved blades sweeping out of one another.
  'tattoo.tribal': (g) => {
    path(g, 'M-.06-.5C.2-.32.24-.16.06.02C.2-.02.3-.1.36-.24C.42.02.28.16.06.2C.2.3.14.42-.02.5C.04.36 0 .28-.1.22C-.28.12-.3-.04-.16-.18C-.2-.02-.14.04-.04.04C.1-.1.08-.3-.06-.5Z');
    path(g, 'M-.2-.42C-.38-.24-.4-.02-.26.16C-.44.06-.48-.18-.36-.36C-.31-.42-.26-.43-.2-.42Z');
    path(g, 'M.28.18C.36.28.32.38.18.44C.24.36.24.28.2.24C.24.24.27.22.28.18Z');
    path(g, 'M-.2.24C-.3.3-.3.4-.18.46C-.22.38-.2.32-.12.3C-.16.3-.19.27-.2.24Z');
  },
  'tattoo.rose': (g, color) => {
    g.lineWidth = 0.018;
    path(g, 'M.02.1C.04.24 0 .36-.06.49', 'stroke');
    for (const [x, y, a, s] of [[0.03, 0.24, -0.5, 1], [0, 0.34, Math.PI + 0.5, 0.9]] as const) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.scale(s, s);
      path(g, 'M0 0C.06-.1.2-.12.28-.04C.2.06.08.08 0 0Z');
      cut(g, () => path(g, 'M.02 0C.1-.03.17-.04.24-.035', 'stroke'));
      g.restore();
    }
    dot(g, 0, -0.16, 0.27, 0.26);
    g.save();
    g.lineWidth = 0.02;
    cut(g, () => {
      path(g, 'M0-.24C.07-.27.11-.2.06-.15C0-.1-.1-.14-.09-.22C-.08-.33.09-.36.16-.25C.22-.13.1-.03-.03-.04C-.17-.05-.23-.18-.18-.29', 'stroke');
      path(g, 'M.17-.24C.26-.2.27-.12.23-.05M-.03-.04C.02.02.12.03.2-.01M-.19-.16C-.25-.12-.25-.04-.18.02', 'stroke');
    });
    g.restore();
    g.fillStyle = withAlpha(color, 0.35);
    dot(g, 0.01, -0.18, 0.16);
  },
  'tattoo.moon': (g) => {
    path(g, 'M.12-.42C-.18-.46-.42-.24-.42.04C-.42.32-.16.5.14.42C-.08.36-.2.2-.2 0C-.2-.2-.08-.36.12-.42Z');
    const star = (x: number, y: number, r: number) => {
      g.save();
      g.translate(x, y);
      poly(g, Array.from({ length: 8 }, (_, i): P => [Math.sin((i / 8) * TAU) * r * (i % 2 ? 0.28 : 1), Math.cos((i / 8) * TAU) * r * (i % 2 ? 0.28 : 1)]));
      g.restore();
    };
    star(0.12, -0.02, 0.17);
    star(0.34, -0.26, 0.1);
    star(0.32, 0.24, 0.08);
    dot(g, 0.02, 0.26, 0.018);
    dot(g, 0.16, -0.26, 0.016);
  },
  'tattoo.sun': (g) => {
    around(g, 16, (i) => {
      if (i % 2) stroke(g, [0, -0.25], [0.05, -0.33], [0, -0.43], 0.035);
      else poly(g, [[-0.05, -0.24], [0, -0.49], [0.05, -0.24]]);
    });
    dot(g, 0, 0, 0.21);
    g.lineWidth = 0.02;
    cut(g, () => {
      g.beginPath();
      g.arc(0, 0, 0.17, 0, TAU);
      g.stroke();
      path(g, 'M0 0C.02-.05.08-.03.07.02C.06.09-.04.1-.08.04C-.12-.05-.04-.13.05-.11', 'stroke');
    });
  },
  // Two wings, spread.
  'tattoo.wings': (g) => {
    both(g, () => {
      for (let i = 0; i < 6; i++) stroke(g, [0.06 + i * 0.035, -0.08 + i * 0.012], [0.2 + i * 0.035, 0.12 - i * 0.02], [0.18 + i * 0.058, 0.36 - i * 0.075], 0.052);
      path(g, 'M.03-.02C.1-.24.26-.3.49-.28C.44-.2.38-.2.36-.14C.3-.16.26-.13.24-.07C.18-.1.12-.08.08.02Z');
    });
    stroke(g, [0, -0.12], [0, 0.1], [0, 0.3], 0.04);
  },
  'tattoo.anchor': (g) => {
    g.lineWidth = 0.055;
    g.beginPath();
    g.arc(0, -0.38, 0.075, 0, TAU);
    g.stroke();
    path(g, 'M0-.3L0 .4M-.17-.2L.17-.2', 'stroke');
    path(g, 'M-.33.12C-.3.32-.14.42 0 .42C.14.42.3.32.33.12', 'stroke');
    both(g, () => poly(g, [[0.33, 0.02], [0.43, 0.2], [0.23, 0.18]]));
    // Rope.
    g.lineWidth = 0.028;
    path(g, 'M-.06-.4C-.3-.3.3-.1.04 0C-.24.1.24.18.06.28', 'stroke');
  },
  'tattoo.dagger': (g) => {
    poly(g, [[-0.055, -0.14], [0.055, -0.14], [0.045, 0.34], [0, 0.5], [-0.045, 0.34]]);
    g.lineWidth = 0.014;
    cut(g, () => path(g, 'M0-.12L0 .38', 'stroke'));
    path(g, 'M-.2-.2C-.1-.15.1-.15.2-.2L.18-.13C.08-.1-.08-.1-.18-.13Z');
    poly(g, [[-0.035, -0.17], [0.035, -0.17], [0.03, -0.4], [-0.03, -0.4]]);
    dot(g, 0, -0.44, 0.05);
    g.lineWidth = 0.012;
    cut(g, () => path(g, 'M-.04-.24L.04-.28M-.04-.31L.04-.35', 'stroke'));
    g.lineWidth = 0.05;
    path(g, 'M-.1.12C.2.02.2.14 0 .2C-.18.26-.1.36.1.3', 'stroke');
  },
  // One long coil.
  'tattoo.snake': (g) => {
    const points: [number, number, number][] = [];
    for (let i = 0; i <= 90; i++) {
      const t = i / 90;
      points.push([Math.sin(t * TAU * 1.35 + 0.4) * (0.27 - 0.06 * t), -0.34 + 0.8 * t, 0.055 * Math.min(1, (1 - t) * 2.2) * (0.75 + 0.25 * Math.min(1, t * 8))]);
    }
    points.forEach(([x, y, r]) => dot(g, x, y, r + 0.004));
    cut(g, () => points.forEach(([x, y, r], i) => i % 5 === 2 && dot(g, x, y, r * 0.42, r * 0.3)));
    const [x, y] = points[0]!;
    g.save();
    g.translate(x, y - 0.03);
    g.rotate(0.35);
    path(g, 'M0-.13C.07-.1.09-.02.05.04L-.05.04C-.09-.02-.07-.1 0-.13Z');
    g.lineWidth = 0.012;
    path(g, 'M0-.12L0-.17M0-.165L.03-.195M0-.165L-.03-.195', 'stroke');
    cut(g, () => {
      dot(g, 0.034, -0.045, 0.012);
      dot(g, -0.034, -0.045, 0.012);
    });
    g.restore();
  },
  'tattoo.compass': (g) => {
    g.lineWidth = 0.014;
    for (const r of [0.33, 0.29]) {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
    }
    around(g, 8, (i) => {
      const long = i % 2 ? 0.27 : 0.49;
      if (i % 2 === 0) cut(g, () => poly(g, [[0, -long - 0.01], [0.085, -0.07], [0, 0], [-0.085, -0.07]]));
      poly(g, [[0, -long], [0.065, -0.065], [0, 0]]);
      g.lineWidth = 0.01;
      path(g, `M0-${long}L-.065-.065L0 0`, 'stroke');
    });
  },
  'tattoo.heart': (g) => {
    path(g, 'M0 .3C-.24.12-.36-.02-.34-.18C-.31-.34-.09-.38 0-.2C.09-.38.31-.34.34-.18C.36-.02.24.12 0 .3Z');
    cut(g, () => path(g, 'M-.44-.02C-.3.08-.12-.12.02-.02C.16.08.3-.1.44-.04L.44.1C.3.04.16.22.02.12C-.12.02-.3.22-.44.12Z'));
    g.lineWidth = 0.016;
    path(g, 'M-.42.01C-.3.1-.12-.09.02.01C.16.1.3-.07.42-.02L.42.07C.3.02.16.18.02.09C-.12 0-.3.18-.42.09Z', 'stroke');
    for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) dot(g, x, 0.052 + 0.03 * Math.sin(x * 14), 0.014);
  },
  // Signs of no real alphabet, one under the other.
  'tattoo.runes': (g) => {
    g.lineWidth = 0.032;
    const signs = ['M-.06-.07L-.06.07M-.06-.07L.06 0L-.06.03', 'M0-.07L0 .07M-.07-.02L0-.07L.07-.02', 'M-.06-.07L.06.07M.06-.07L-.06.07M-.06-.07L-.06.07', 'M-.05-.07L-.05.07M.05-.07L.05.07M-.05 0L.05-.03', 'M0-.07L.07 0L0 .07L-.07 0ZM0 .07L0 .085'];
    signs.forEach((d, i) => {
      g.save();
      g.translate(0, -0.4 + i * 0.2);
      path(g, d, 'stroke');
      g.restore();
    });
    g.lineWidth = 0.014;
    both(g, () => path(g, 'M.13-.48L.13.48', 'stroke'));
  },
  // Repeats around a limb.
  'tattoo.band': (g) => {
    g.fillRect(-0.5, -0.34, 1, 0.055);
    g.fillRect(-0.5, 0.285, 1, 0.055);
    g.lineWidth = 0.13;
    const strand = (k: number) => {
      g.beginPath();
      for (let i = -2; i <= 42; i++) g.lineTo(-0.5 + i / 40, k * 0.14 * Math.sin((i / 40) * TAU));
      g.stroke();
    };
    strand(1);
    cut(g, () => {
      g.save();
      g.beginPath();
      g.rect(-0.16, -0.5, 0.32, 1);
      g.clip();
      g.lineWidth = 0.18;
      strand(-1);
      g.restore();
    });
    strand(-1);
    cut(g, () => {
      g.save();
      g.beginPath();
      g.rect(0.34, -0.5, 0.2, 1);
      g.rect(-0.54, -0.5, 0.2, 1);
      g.clip();
      g.lineWidth = 0.18;
      strand(1);
      g.restore();
    });
    g.save();
    g.beginPath();
    g.rect(0.34, -0.5, 0.2, 1);
    g.rect(-0.54, -0.5, 0.2, 1);
    g.clip();
    strand(1);
    g.restore();
  },
  'tattoo.thorns': (g) => {
    g.lineWidth = 0.075;
    const at = (x: number) => 0.09 * Math.sin(x * TAU);
    g.beginPath();
    for (let i = -1; i <= 41; i++) g.lineTo(-0.5 + i / 40, at(-0.5 + i / 40));
    g.stroke();
    for (const [x, s] of [[-0.36, -1], [-0.14, 1], [0.12, -1], [0.38, 1]] as const) poly(g, [[x - 0.07, at(x - 0.07)], [x + 0.03, at(x) + s * 0.24], [x + 0.06, at(x + 0.06)]]);
  },
};

/** Healed skin: a pale, slightly pink line with a darker edge. */
const scar = (skin: string) => ({ pale: withAlpha(mix(mix(skin, '#ffffff', 0.42), '#e58a80', 0.22), 0.9), edge: withAlpha(mix(skin, '#8c2f2a', 0.5), 0.55) });
const slash = (g: G, skin: string, a: P, b: P, c: P, width: number) => {
  const { pale, edge } = scar(skin);
  g.fillStyle = edge;
  stroke(g, a, b, c, width * 1.7);
  g.fillStyle = pale;
  stroke(g, a, b, c, width);
};
const SCARS: Record<string, DrawDesign> = {
  'scar.slash': (g, _c, skin) => slash(g, skin, [0.06, -0.5], [-0.08, 0], [0.02, 0.5], 0.07),
  'scar.claws': (g, _c, skin) => {
    for (const [x, k] of [[-0.3, 0.8], [-0.02, 1], [0.27, 0.72]] as const) slash(g, skin, [x + 0.12, -0.48 * k], [x - 0.02, 0], [x - 0.06, 0.48 * k], 0.075);
  },
  'scar.stitched': (g, _c, skin) => {
    slash(g, skin, [0.03, -0.48], [-0.05, 0], [0.03, 0.48], 0.055);
    for (let i = 0; i < 7; i++) {
      const y = -0.36 + i * 0.12;
      const lean = (i % 2 ? 1 : -1) * 0.02;
      slash(g, skin, [-0.12, y + lean], [0, y], [0.1, y - lean], 0.03);
    }
  },
  'scar.cross': (g, _c, skin) => {
    slash(g, skin, [-0.34, -0.36], [0.04, -0.03], [0.36, 0.36], 0.075);
    slash(g, skin, [0.32, -0.38], [0.02, 0.03], [-0.34, 0.34], 0.075);
  },
  // Uneven, shiny patches that run together.
  'scar.burn': (g, _c, skin) => {
    const r = random(11);
    for (const [color, k, n] of [[mix(skin, '#a8473c', 0.6), 1, 26], [mix(skin, '#f3b5a6', 0.6), 0.62, 22]] as const) {
      for (let i = 0; i < n; i++) {
        const a = r() * TAU;
        const d = r() ** 0.6 * 0.32;
        const [x, y, s] = [Math.cos(a) * d * 1.05, Math.sin(a) * d * 0.8, (0.06 + 0.09 * r()) * k];
        const fill = g.createRadialGradient(x, y, 0, x, y, s * 1.3);
        fill.addColorStop(0, withAlpha(color, 0.5));
        fill.addColorStop(0.6, withAlpha(color, 0.32));
        fill.addColorStop(1, withAlpha(color, 0));
        g.fillStyle = fill;
        g.fillRect(x - s * 1.3, y - s * 1.3, s * 2.6, s * 2.6);
      }
    }
  },
};

/** Spots scattered over the square, thinning toward its edge. `size` is a share of the side. */
const spots = (seed: number, n: number, size: number): DrawDesign => (g, _c, skin) => {
  const r = random(seed);
  const tone = mix(skin, '#7a3a1c', 0.52);
  for (let i = 0; i < n; i++) {
    const [x, y] = [(r() + r() - 1) * 0.5, (r() + r() - 1) * 0.3];
    g.fillStyle = withAlpha(tone, 0.35 + 0.45 * r());
    dot(g, x, y, size * (0.5 + 0.7 * r()));
  }
};
const mole = (g: G, skin: string, x: number, y: number, r: number) => {
  g.fillStyle = withAlpha(mix(skin, '#3a1a10', 0.45), 0.5);
  dot(g, x, y, r * 1.25);
  g.fillStyle = mix(skin, '#2c130c', 0.78);
  dot(g, x, y, r);
};
const MARKS: Record<string, DrawDesign> = {
  'freckles.light': spots(5, 34, 0.0115),
  'freckles.heavy': spots(8, 110, 0.0135),
  'mole.single': (g, _c, skin) => mole(g, skin, 0, 0, 0.3),
  'mole.trio': (g, _c, skin) => {
    mole(g, skin, -0.24, -0.2, 0.09);
    mole(g, skin, 0.26, -0.02, 0.07);
    mole(g, skin, -0.04, 0.3, 0.1);
  },
};

export const DRAWINGS: Readonly<Record<string, DrawDesign>> = { ...TATTOOS, ...SCARS, ...MARKS };

/** Draws a design into the unit square at the context's origin. */
export function drawDesign(g: G, id: string, color: string | undefined, skin: string): void {
  const draw = DRAWINGS[id];
  if (!draw) return;
  const own = color ?? DESIGNS.find((d) => d.id === id)?.color ?? '#000000';
  g.save();
  g.fillStyle = g.strokeStyle = own;
  g.lineCap = g.lineJoin = 'round';
  draw(g, own, skin);
  g.restore();
}

const INK = '#1d2733';
const tattoo = (id: string, label: string, size: number, places: SkinDesignDef['places'], more: Partial<SkinDesignDef> = {}): SkinDesignDef => ({ id: `tattoo.${id}`, label, kind: 'tattoo', size, color: INK, places, ...more });
/** Upper arms and forearms, turned a little to the front so they show with the arms down. */
const UPPER_L = { area: 'leftArm', x: -0.13, y: 0.24 } as const;
const UPPER_R = { area: 'rightArm', x: 0.13, y: 0.24 } as const;
const FORE_L = { area: 'leftArm', x: -0.14, y: 0.57 } as const;
const FORE_R = { area: 'rightArm', x: 0.14, y: 0.57 } as const;
const SHIN_L = { area: 'leftLeg', x: 0.06, y: 0.68 } as const;
const SHIN_R = { area: 'rightLeg', x: -0.06, y: 0.68 } as const;

export const DESIGNS: readonly SkinDesignDef[] = [
  tattoo('tribal', 'Tribal blades', 15, [UPPER_L, UPPER_R, SHIN_L]),
  tattoo('rose', 'Rose', 11, [FORE_R, UPPER_L, { area: 'torso', x: 0.11, y: 0.17 }]),
  tattoo('snake', 'Snake', 15, [FORE_L, SHIN_R]),
  tattoo('wings', 'Wings', 26, [{ area: 'torso', x: 0.5, y: 0.24 }]),
  tattoo('dagger', 'Dagger', 13, [FORE_R, SHIN_L]),
  tattoo('compass', 'Compass', 8, [FORE_L, UPPER_R, { area: 'neck', x: 0.5, y: 0.7, size: 6 }]),
  tattoo('anchor', 'Anchor', 8, [FORE_R, UPPER_L]),
  tattoo('sun', 'Sun', 9, [UPPER_R, { area: 'torso', x: 0.5, y: 0.12 }]),
  tattoo('moon', 'Moon and stars', 7, [{ ...FORE_L, y: 0.62 }, { area: 'neck', x: 0.2, y: 0.55, size: 4 }, { area: 'face', x: 0.13, y: 0.5, size: 1.8 }]),
  tattoo('heart', 'Heart and ribbon', 8, [UPPER_L, { area: 'torso', x: 0.1, y: 0.2 }]),
  tattoo('runes', 'Runes', 12, [FORE_R, { area: 'torso', x: 0.5, y: 0.35, size: 22 }]),
  tattoo('band', 'Knot band', 6, [{ area: 'rightArm', x: 0, y: 0.3 }, { area: 'leftArm', x: 0, y: 0.66, size: 4 }], { around: true }),
  tattoo('thorns', 'Thorn band', 6, [{ area: 'leftArm', x: 0, y: 0.3 }, { area: 'rightLeg', x: 0, y: 0.82 }], { around: true }),
  { id: 'scar.slash', label: 'Slash', kind: 'scar', size: 5, places: [{ area: 'face', x: 0.15, y: 0.44, angle: 12 }, { ...FORE_L, size: 8, angle: 25 }] },
  { id: 'scar.claws', label: 'Claw marks', kind: 'scar', size: 12, places: [{ ...UPPER_R, angle: 20 }, { area: 'torso', x: 0.5, y: 0.35, size: 24, angle: 25 }, { area: 'face', x: -0.14, y: 0.5, size: 5, angle: 15 }] },
  { id: 'scar.stitched', label: 'Stitches', kind: 'scar', size: 7, places: [{ ...FORE_L, angle: 15 }, { area: 'face', x: -0.16, y: 0.55, size: 4, angle: 60 }] },
  { id: 'scar.cross', label: 'Cross cut', kind: 'scar', size: 3, places: [{ area: 'face', x: 0.14, y: 0.55 }, { ...SHIN_L, size: 7 }] },
  { id: 'scar.burn', label: 'Burn', kind: 'scar', size: 14, places: [FORE_R, { area: 'neck', x: 0.2, y: 0.6, size: 7 }] },
  { id: 'freckles.light', label: 'Light freckles', kind: 'freckles', size: 11, places: [{ area: 'face', x: 0, y: 0.5 }] },
  { id: 'freckles.heavy', label: 'Many freckles', kind: 'freckles', size: 12, places: [{ area: 'face', x: 0, y: 0.5 }, { ...UPPER_L, size: 18 }] },
  { id: 'mole.single', label: 'Mole', kind: 'mole', size: 0.6, places: [{ area: 'face', x: 0.1, y: 0.58 }, { area: 'face', x: -0.09, y: 0.7 }, { area: 'neck', x: 0.12, y: 0.5, size: 0.8 }] },
  { id: 'mole.trio', label: 'Three moles', kind: 'mole', size: 4, places: [{ area: 'neck', x: -0.12, y: 0.6 }, { ...FORE_L, size: 6 }] },
];

/** What the placeholder registry's looks can draw on the skin. */
export const PLACEHOLDER_SKIN: SkinDef = {
  designs: DESIGNS,
  makeup: [
    { id: 'eyeshadow', label: 'Eye shadow', palette: ['#7a4a86', '#3f6f8f', '#8a4b32', '#c9789a', '#2f2a35', '#b98a3a', '#3f7a5a'] },
    { id: 'eyeliner', label: 'Eyeliner', palette: ['#1a1418', '#3a2418', '#1f2f5a', '#5a1f2a'] },
    { id: 'blush', label: 'Blush', palette: ['#e0605a', '#e88a6a', '#c84a78', '#a8483a'] },
    { id: 'lipstick', label: 'Lipstick', palette: ['#b3202e', '#d1496b', '#8a2a3a', '#c8705a', '#5a1a3a', '#241a20'] },
  ],
};
