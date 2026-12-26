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
  material.userData.pores = material.bumpScale;
  return material;
}

/** Turns weave and stitching, or pores, on and off without a new shader. */
export function setDetail(material: THREE.Material, options: { fabric: boolean; skin: boolean }): void {
  const { fabric, pores } = material.userData as { fabric?: { detail: { value: number }; bump: number }; pores?: number };
  const m = material as THREE.MeshStandardMaterial;
  if (fabric) {
    fabric.detail.value = options.fabric ? 1 : 0;
    m.bumpScale = options.fabric ? fabric.bump : 0;
  }
  if (pores !== undefined) m.bumpScale = options.skin ? pores : 0;
}

/**
 * Lets strands sway: every vertex moves by `sway` times its `flex` attribute
 * (metres of strand between it and the skin), but not into the head or neck.
 */
export function swayingHair<T extends THREE.Material>(material: T, sway: { value: THREE.Vector3 }): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hairSway = sway;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float flex;\nuniform vec3 hairSway;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 swayBy = hairSway * flex;
        transformed += swayBy - normal * min(0.0, dot(swayBy, normal)) * 0.8;`,
      );
  };
  material.customProgramCacheKey = () => 'swaying-hair';
  return material;
}

/** Makes the shadow of a `swayingHair` mesh sway along. Its depth material is its own, since it cuts out strands. */
export function swayingShadow(mesh: THREE.Mesh): void {
  const material = mesh.material as THREE.Material;
  mesh.onBeforeShadow = (_renderer, _scene, _camera, _shadowCamera, _geometry, depth) => {
    if (depth.onBeforeCompile === material.onBeforeCompile) return;
    depth.onBeforeCompile = material.onBeforeCompile;
    depth.customProgramCacheKey = material.customProgramCacheKey;
    depth.needsUpdate = true;
  };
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

export type Fabric = 'cloth' | 'canvas' | 'linen' | 'rib' | 'leather' | 'metal' | 'plate' | 'webbing' | 'rubber' | 'suede' | 'glass';
interface FabricDef {
  /** Texture tiles per metre. */
  repeat: number;
  bump: number;
  rough: number;
  metal: number;
  /** Soft light on the fibers at grazing angles. */
  sheen: number;
  /** Uneven dye and thread color, 0 to 1. */
  heather: number;
  /** Strength of hems, seams and stitches. */
  stitch: number;
}
const FABRIC: Record<Fabric, FabricDef> = {
  cloth: { repeat: 14, bump: 0.35, rough: 0.95, metal: 0, sheen: 0.35, heather: 0.5, stitch: 1 },
  canvas: { repeat: 11, bump: 0.7, rough: 0.88, metal: 0, sheen: 0.2, heather: 0.75, stitch: 1 },
  linen: { repeat: 9, bump: 0.6, rough: 0.93, metal: 0, sheen: 0.25, heather: 0.7, stitch: 0.8 },
  rib: { repeat: 9, bump: 1.2, rough: 0.95, metal: 0, sheen: 0.35, heather: 0.4, stitch: 0 },
  leather: { repeat: 9, bump: 0.5, rough: 0.5, metal: 0, sheen: 0, heather: 0.25, stitch: 0.7 },
  metal: { repeat: 4, bump: 0.35, rough: 0.34, metal: 0.88, sheen: 0, heather: 0, stitch: 0 },
  // Soldier gear: painted hard plates, woven straps, soles, glove palms and a wrist display.
  plate: { repeat: 7, bump: 0.16, rough: 0.62, metal: 0.12, sheen: 0, heather: 0.16, stitch: 0 },
  webbing: { repeat: 10, bump: 0.9, rough: 0.85, metal: 0, sheen: 0.12, heather: 0.4, stitch: 0 },
  rubber: { repeat: 9, bump: 0.25, rough: 0.92, metal: 0, sheen: 0, heather: 0, stitch: 0 },
  suede: { repeat: 12, bump: 0.35, rough: 0.9, metal: 0, sheen: 0.3, heather: 0.3, stitch: 0.4 },
  glass: { repeat: 1, bump: 0, rough: 0.12, metal: 0, sheen: 0, heather: 0, stitch: 0 },
};

const weaves = new Map<Fabric, THREE.CanvasTexture>();
/** Tiling fabric detail: height in red, thread color in green. */
function weave(kind: Fabric): THREE.CanvasTexture {
  let t = weaves.get(kind);
  if (t) return t;
  const S = 512;
  const [c, g] = canvas(S);
  const rnd = noise(kind.length * 97 + 3);
  const image = g.createImageData(S, S);
  // Every thread has its own shade, as in real yarn.
  const warp = Array.from({ length: S }, () => rnd());
  const weft = Array.from({ length: S }, () => rnd());
  const tau = (Math.PI * 2) / S;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let h = 0.5;
      let dye = 0.5;
      if (kind === 'cloth' || kind === 'rib') {
        // Jersey: columns of small V stitches.
        const n = 40;
        const u = ((x * n) / S) % 1;
        const v = (((y * n) / S) * 1.2 + Math.abs(u - 0.5) * 1.1) % 1;
        h = 0.35 + 0.4 * Math.sin(u * Math.PI) * (0.55 + 0.45 * Math.sin(v * Math.PI));
        if (kind === 'rib') h = 0.25 * h + 0.6 * Math.abs(Math.sin(x * tau * 10));
        dye = 0.5 + (warp[Math.floor((x * n) / S)]! - 0.5) * 0.5 + (rnd() - 0.5) * 0.5;
      } else if (kind === 'canvas') {
        // Twill: diagonal ridges, over two and under two.
        const n = 64;
        const i = Math.floor((x * n) / S);
        const j = Math.floor((y * n) / S);
        const over = (i + j) % 4 < 2;
        const a = ((over ? y : x) * n) / S % 1;
        h = (over ? 0.62 : 0.38) + 0.24 * (Math.sin(a * Math.PI) - 0.5);
        dye = over ? 0.35 + 0.5 * warp[i]! : 0.45 + 0.6 * weft[j]!;
      } else if (kind === 'linen') {
        // Plain weave with uneven, slubby yarn.
        const n = 56;
        const i = Math.floor((x * n) / S);
        const j = Math.floor((y * n) / S);
        const over = (i + j) % 2 === 0;
        const a = ((over ? x : y) * n) / S % 1;
        const slub = over ? warp[i]! * (0.6 + 0.4 * Math.sin(y * tau * 3 + i)) : weft[j]! * (0.6 + 0.4 * Math.sin(x * tau * 2 + j));
        h = 0.34 + 0.34 * Math.sin(a * Math.PI) + 0.3 * (slub - 0.4);
        dye = 0.25 + 0.6 * slub + (rnd() - 0.5) * 0.15;
      } else if (kind === 'leather') h = 0.5 + 0.18 * Math.sin(x * tau * 13 + 3 * Math.sin(y * tau * 7)) * Math.sin(y * tau * 11 + 3 * Math.sin(x * tau * 6));
      else if (kind === 'webbing') {
        // Narrow ribs across the strap, each a row of slanted threads.
        const n = 48;
        const u = ((x * n) / S) % 1;
        h = 0.3 + 0.45 * Math.sin(u * Math.PI) + 0.12 * Math.sin((y * n * Math.PI * 2) / S + Math.floor((x * n) / S) * 2.1);
        dye = 0.35 + 0.4 * warp[Math.floor((x * n) / S)]!;
      } else if (kind === 'plate') {
        // Fine cast grain and soft wear.
        dye = 0.5 + 0.25 * Math.sin(x * tau * 2 + 2 * Math.sin(y * tau * 3)) * Math.sin(y * tau * 2 + 1.7 * Math.sin(x * tau));
      }
      const b = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
      image.data.set([b(h + (rnd() - 0.5) * 0.1), b(dye), 0, 255], (y * S + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  t = texture(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData = { shared: true };
  weaves.set(kind, t);
  return t;
}

/** Clothing material in a tint channel: weave, thread color, seams, hems with stitches, and the garment's baked fold shading. */
export function fabricMaterial(kind: Fabric, tint: string, shade: number): THREE.MeshStandardMaterial {
  const f = FABRIC[kind] ?? FABRIC.cloth;
  const bump = weave(kind).clone();
  bump.repeat.set(f.repeat, f.repeat);
  const detail = { value: 1 };
  const material = new THREE.MeshPhysicalMaterial({
    bumpMap: bump,
    bumpScale: f.bump,
    roughness: f.rough,
    metalness: f.metal,
    side: THREE.DoubleSide,
    sheen: f.sheen,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(0.32, 0.32, 0.34),
  });
  material.userData.tintChannel = tint;
  material.userData.shade = shade;
  material.userData.fabric = { detail, bump: f.bump };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detail = detail;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shade;\nattribute vec4 stitch;\nvarying float vShade;\nvarying vec3 vStitch;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;\nvStitch = stitch.xyz * 63.5;'); // millimetres
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vShade;
        varying vec3 vStitch;
        uniform float detail;
        // A groove of width w around x = 0, softened to at least a pixel.
        float groove(float x, float w) { float a = max(w, fwidth(x) * 1.2); return exp(-x * x / (a * a)) * min(1.0, w * 1.6 / a); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float seams = max(groove(vStitch.y, 0.7), groove(vStitch.z, 0.7)) * detail * ${f.stitch.toFixed(2)};
        float hem = groove(vStitch.x - 17.0, 0.5) * detail * ${f.stitch.toFixed(2)};
        float thread = (texture2D(bumpMap, vBumpMapUv).g - 0.5) * detail * ${f.heather.toFixed(2)};
        float worn = smoothstep(4.0, 0.0, vStitch.x) * detail * ${(0.12 * f.stitch).toFixed(3)};
        diffuseColor.rgb *= (1.0 + thread * 0.7 + worn) * (1.0 - 0.45 * seams - 0.3 * hem);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(pow(vShade, 1.35)), ${kind === 'metal' || kind === 'plate' ? '0.6' : '0.95'});`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef USE_BUMPMAP
          float relief = -0.0011 * seams - 0.0006 * hem - 0.0016 * detail * smoothstep(2.5, 0.0, vStitch.x) * ${f.stitch.toFixed(2)};
          normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(relief), dFdy(relief)), faceDirection);
        #endif`,
      )
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vShade;\nreflectedLight.indirectSpecular *= vShade;');
  };
  material.customProgramCacheKey = () => `fabric:${kind}`;
  return material;
}
