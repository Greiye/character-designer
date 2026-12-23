import * as THREE from 'three';

/**
 * Skin with light bleeding past the shadow edge (a cheap stand-in for
 * subsurface scattering): red wraps furthest, blue least.
 */
export function skinMaterial(map: THREE.Texture, detail: THREE.Texture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughnessMap: detail, bumpMap: detail, bumpScale: 0.55, roughness: 1, metalness: 0, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'vec3 irradiance = dotNL * directLight.color;',
      `vec3 wrapBy = vec3( 0.34, 0.13, 0.08 );
      vec3 wrapped = clamp( ( vec3( dot( geometryNormal, directLight.direction ) ) + wrapBy ) / ( 1.0 + wrapBy ), 0.0, 1.0 );
      vec3 irradiance = dotNL * directLight.color;`,
    ).replace('reflectedLight.directDiffuse += irradiance *', 'reflectedLight.directDiffuse += wrapped * directLight.color *');
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk);
  };
  return material;
}

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Small seeded generator, so textures come out the same every time. */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Front view of an eyeball, sclera to pupil, for the picked iris color. */
export function eyeTexture(color: string): THREE.CanvasTexture {
  const S = 512;
  const [c, g] = canvas(S);
  const m = S / 2;
  const iris = S * 0.243;
  const white = g.createRadialGradient(m, m, iris, m, m, m);
  white.addColorStop(0, '#e9e2dc');
  white.addColorStop(0.45, '#ddd0c8');
  white.addColorStop(1, '#b98d84');
  g.fillStyle = white;
  g.fillRect(0, 0, S, S);
  const rnd = noise(11);
  g.lineWidth = 0.8;
  for (let i = 0; i < 46; i++) {
    let a = rnd() * Math.PI * 2;
    let r = m * 0.98;
    g.strokeStyle = `rgba(170,60,55,${0.08 + rnd() * 0.14})`;
    g.beginPath();
    g.moveTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
    while (r > iris * (1.25 + rnd() * 0.5)) {
      r -= 7;
      a += (rnd() - 0.5) * 0.09;
      g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
    }
    g.stroke();
  }
  const base = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const shade = (l: number, s = 1) => `#${new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * s), Math.min(0.9, hsl.l * l)).getHexString()}`;
  const ring = g.createRadialGradient(m, m, iris * 0.3, m, m, iris);
  ring.addColorStop(0, shade(0.95, 1.1));
  ring.addColorStop(0.55, shade(1.15));
  ring.addColorStop(0.86, shade(0.8));
  ring.addColorStop(1, shade(0.22));
  g.save();
  g.filter = 'blur(2px)';
  g.fillStyle = ring;
  g.beginPath();
  g.arc(m, m, iris, 0, Math.PI * 2);
  g.fill();
  g.restore();
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = iris * (0.36 + rnd() * 0.12);
    const r1 = iris * (0.7 + rnd() * 0.24);
    g.strokeStyle = rnd() > 0.45 ? `rgba(255,240,215,${rnd() * 0.16})` : `rgba(0,0,0,${rnd() * 0.24})`;
    g.lineWidth = 0.7 + rnd() * 1.3;
    g.beginPath();
    g.moveTo(m + Math.cos(a) * r0, m + Math.sin(a) * r0);
    g.lineTo(m + Math.cos(a + 0.03) * r1, m + Math.sin(a + 0.03) * r1);
    g.stroke();
  }
  g.save();
  g.filter = 'blur(1.5px)';
  g.fillStyle = '#060405';
  g.beginPath();
  g.arc(m, m, iris * 0.38, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // The upper lid's shadow.
  const lid = g.createLinearGradient(0, m - iris * 1.25, 0, m - iris * 0.1);
  lid.addColorStop(0, 'rgba(25,10,8,0.62)');
  lid.addColorStop(1, 'rgba(25,10,8,0)');
  g.fillStyle = lid;
  g.fillRect(0, 0, S, S);
  return texture(c);
}

/** Lashes: u runs along the lid (upper lid, then lower), v from root to tip. */
export function lashTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 128);
  const rnd = noise(5);
  g.strokeStyle = '#120b0a';
  g.lineCap = 'round';
  // Left half: upper lashes. Right half: the sparse, short lower ones.
  for (let x = 2; x < 510; x += x < 256 ? 4.6 : 13) {
    const upper = x < 252;
    const x0 = x + rnd() * 3;
    const len = 128 * (upper ? 0.6 + rnd() * 0.38 : 0.3 + rnd() * 0.25);
    const lean = (((x0 % 256) / 256) - 0.5) * 16 + (rnd() - 0.5) * 8;
    for (let j = 0; j < 8; j++) {
      g.lineWidth = (upper ? 3 : 1.7) * (1 - j / 9);
      g.beginPath();
      g.moveTo(x0 + lean * (j / 8) ** 2, 128 - (len * j) / 8);
      g.lineTo(x0 + lean * ((j + 1) / 8) ** 2, 128 - (len * (j + 1)) / 8);
      g.stroke();
    }
  }
  return texture(c);
}

export type Fabric = 'cloth' | 'canvas' | 'linen' | 'leather' | 'metal';
const FABRIC: Record<Fabric, { repeat: number; bump: number; rough: number; metal: number; env?: number }> = {
  cloth: { repeat: 12, bump: 0.22, rough: 0.92, metal: 0 },
  canvas: { repeat: 10, bump: 0.35, rough: 0.8, metal: 0 },
  linen: { repeat: 9, bump: 0.4, rough: 0.9, metal: 0 },
  leather: { repeat: 9, bump: 0.4, rough: 0.5, metal: 0 },
  metal: { repeat: 4, bump: 0.35, rough: 0.34, metal: 0.88 },
};

const weaves = new Map<Fabric, THREE.CanvasTexture>();
/** Tiling height map per fabric. */
function weave(kind: Fabric): THREE.CanvasTexture {
  let t = weaves.get(kind);
  if (t) return t;
  const S = 256;
  const [c, g] = canvas(S);
  const rnd = noise(kind.length * 97 + 3);
  const image = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let h = 0.5;
      const tau = (Math.PI * 2) / S;
      if (kind === 'cloth') h = 0.5 + 0.28 * Math.sin(x * tau * 32) * Math.cos(y * tau * 32);
      else if (kind === 'canvas') h = 0.5 + 0.3 * Math.sin((x + y) * tau * 26);
      else if (kind === 'linen') h = 0.5 + 0.2 * Math.sin(x * tau * 34 + Math.sin(y * tau * 3)) + 0.2 * Math.sin(y * tau * 34 + Math.sin(x * tau * 5));
      else if (kind === 'leather') h = 0.5 + 0.18 * Math.sin(x * tau * 13 + 3 * Math.sin(y * tau * 7)) * Math.sin(y * tau * 11 + 3 * Math.sin(x * tau * 6));
      const v = Math.round(255 * Math.min(1, Math.max(0, h + (rnd() - 0.5) * (kind === 'metal' ? 0.12 : 0.2))));
      image.data.set([v, v, v, 255], (y * S + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  t = texture(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.userData = { shared: true };
  weaves.set(kind, t);
  return t;
}

/** Clothing material in a tint channel. */
export function fabricMaterial(kind: Fabric, tint: string, shade: number): THREE.MeshStandardMaterial {
  const f = FABRIC[kind] ?? FABRIC.cloth;
  const bump = weave(kind).clone();
  bump.repeat.set(f.repeat, f.repeat);
  const material = new THREE.MeshStandardMaterial({
    bumpMap: bump,
    bumpScale: f.bump,
    roughness: f.rough,
    metalness: f.metal,
    side: THREE.DoubleSide,
  });
  material.userData.tintChannel = tint;
  material.userData.shade = shade;
  return material;
}
