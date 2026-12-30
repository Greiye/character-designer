import * as THREE from 'three';

/**
 * Skin with light bleeding past the shadow edge (a cheap stand-in for
 * subsurface scattering): red wraps furthest, blue least.
 */
export function skinMaterial(map: THREE.Texture, normalMap: THREE.Texture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.62, metalness: 0, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'vec3 irradiance = dotNL * directLight.color;',
      `vec3 wrapBy = vec3( 0.34, 0.13, 0.08 );
      vec3 wrapped = clamp( ( vec3( dot( geometryNormal, directLight.direction ) ) + wrapBy ) / ( 1.0 + wrapBy ), 0.0, 1.0 );
      vec3 irradiance = dotNL * directLight.color;`,
    ).replace('reflectedLight.directDiffuse += irradiance *', 'reflectedLight.directDiffuse += wrapped * directLight.color *');
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk);
  };
  material.userData.relief = 'skin';
  return material;
}

/** Turns weave and stitching, or the painted relief, on and off without a new shader. */
export function setDetail(material: THREE.Material, options: { fabric: boolean; skin: boolean }): void {
  const { fabric, relief } = material.userData as { fabric?: { detail: { value: number }; bump: number }; relief?: 'skin' | 'fabric' };
  const m = material as THREE.MeshStandardMaterial;
  if (fabric) {
    fabric.detail.value = options.fabric ? 1 : 0;
    m.bumpScale = options.fabric ? fabric.bump : 0;
  }
  if (relief) m.normalScale.setScalar(options[relief] ? 1 : 0);
}

/** A lock of hair being pulled: where, in the bind pose, and by how much. */
export interface HairPinch {
  at: { value: THREE.Vector3 };
  by: { value: THREE.Vector3 };
}
/** Metres of hair that come along around a pulled spot. */
const PINCH_RADIUS = 0.11;
/** Hair with this much `flex` follows a pull fully; the roots stay. */
export const PINCH_FLEX = 0.05;

/**
 * Lets strands sway: every vertex moves by `sway` times its `flex` attribute
 * (metres of strand between it and the skin), but not into the head or neck.
 */
export function swayingHair<T extends THREE.Material>(material: T, sway: { value: THREE.Vector3 }, pinch: HairPinch): T {
  material.onBeforeCompile = (shader) => swayShader(shader, sway, pinch, true);
  material.customProgramCacheKey = () => 'swaying-hair';
  return material;
}

/** The same, and strands lose their color where the `gray` attribute says so. */
export function grayingHair<T extends THREE.Material>(material: T, sway: { value: THREE.Vector3 }, pinch: HairPinch): T {
  material.onBeforeCompile = (shader) => {
    swayShader(shader, sway, pinch, true);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float gray;\nvarying float vGray;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGray = gray;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGray;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.4, 0.46) * (0.55 + 0.45 * smoothstep(0.0, 0.3, dot(texture2D(map, vMapUv).rgb, vec3(0.333)))), 0.8 * vGray);`);
  };
  material.customProgramCacheKey = () => 'graying-hair';
  return material;
}

/**
 * The vertex shader of swaying, pullable strands. `solid` keeps them out of the head by their normals.
 * With `lag`, a later copy of the sway, the ends trail behind and clumps don't all move alike.
 */
export function swayShader(shader: THREE.WebGLProgramParametersWithUniforms, sway: { value: THREE.Vector3 }, pinch: HairPinch, solid: boolean, lag?: { value: THREE.Vector3 }): void {
  shader.uniforms.hairSway = sway;
  if (lag) shader.uniforms.hairLag = lag;
  shader.uniforms.pinchAt = pinch.at;
  shader.uniforms.pinchBy = pinch.by;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float flex;\nuniform vec3 hairSway, hairLag, pinchAt, pinchBy;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        vec3 pinchFrom = position - pinchAt;
        float pinched = max(0.0, 1.0 - dot(pinchFrom, pinchFrom) / ${(PINCH_RADIUS ** 2).toFixed(6)});
        vec3 swayBy = ${lag ? 'mix(hairSway, hairLag, smoothstep(0.01, 0.1, flex)) * (1.0 + 0.3 * sin(position.x * 80.0 + position.z * 60.0))' : 'hairSway'} * flex + pinchBy * pinched * pinched * min(1.0, flex / ${PINCH_FLEX.toFixed(3)});
        transformed += swayBy${solid ? ' - normal * min(0.0, dot(swayBy, normal)) * 0.8' : ''};`,
    );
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

/** Front view of a painted eyeball, sclera to pupil, for the picked iris color. */
export function eyeTexture(color: string): THREE.CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S);
  const m = S / 2;
  const iris = S * 0.25;
  const white = g.createRadialGradient(m, m, iris, m, m, m);
  white.addColorStop(0, '#efeae3');
  white.addColorStop(0.5, '#d9cdc4');
  white.addColorStop(1, '#a98479');
  g.fillStyle = white;
  g.fillRect(0, 0, S, S);
  const hsl = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 });
  const shade = (l: number, s = 1) => `#${new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * s), Math.min(0.85, hsl.l * l)).getHexString()}`;
  const disc = (x: number, y: number, r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  disc(m, m, iris, shade(0.24));
  // Dark under the lid, bright where the light collects below.
  const glow = g.createLinearGradient(0, m - iris, 0, m + iris);
  glow.addColorStop(0, shade(0.4));
  glow.addColorStop(0.55, shade(0.95, 1.1));
  glow.addColorStop(1, shade(1.6, 1.15));
  disc(m, m, iris * 0.87, glow);
  disc(m, m, iris * 0.42, '#0b0707');
  disc(m + iris * 0.34, m - iris * 0.36, iris * 0.2, '#ffffff');
  disc(m - iris * 0.4, m + iris * 0.42, iris * 0.09, 'rgba(255,255,255,0.7)');
  const lid = g.createLinearGradient(0, m - iris * 1.2, 0, m - iris * 0.2);
  lid.addColorStop(0, 'rgba(30,14,12,0.6)');
  lid.addColorStop(1, 'rgba(30,14,12,0)');
  g.fillStyle = lid;
  g.fillRect(0, 0, S, S);
  return texture(c);
}

export type Fabric = 'cloth' | 'canvas' | 'linen' | 'rib' | 'leather' | 'metal' | 'plate' | 'cracked' | 'webbing' | 'rubber' | 'suede' | 'glass';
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
  cloth: { repeat: 14, bump: 0.1, rough: 0.95, metal: 0.0, sheen: 0.14, heather: 0.12, stitch: 1 },
  canvas: { repeat: 11, bump: 0.21, rough: 0.9, metal: 0.0, sheen: 0.08, heather: 0.19, stitch: 1 },
  linen: { repeat: 9, bump: 0.18, rough: 0.94, metal: 0.0, sheen: 0.1, heather: 0.17, stitch: 0.8 },
  rib: { repeat: 9, bump: 0.36, rough: 0.95, metal: 0.0, sheen: 0.14, heather: 0.1, stitch: 0 },
  leather: { repeat: 9, bump: 0.15, rough: 0.57, metal: 0.0, sheen: 0.0, heather: 0.06, stitch: 0.7 },
  metal: { repeat: 4, bump: 0.1, rough: 0.44, metal: 0.53, sheen: 0.0, heather: 0.0, stitch: 0 },
  // Soldier gear: painted hard plates, woven straps, soles, glove palms and a wrist display.
  plate: { repeat: 7, bump: 0.05, rough: 0.68, metal: 0.07, sheen: 0.0, heather: 0.04, stitch: 0 },
  // Matte paint over old, cracked plate.
  cracked: { repeat: 2.6, bump: 0.5, rough: 0.8, metal: 0.03, sheen: 0.0, heather: 1.5, stitch: 0 },
  webbing: { repeat: 10, bump: 0.27, rough: 0.87, metal: 0.0, sheen: 0.05, heather: 0.1, stitch: 0 },
  rubber: { repeat: 9, bump: 0.07, rough: 0.93, metal: 0.0, sheen: 0.0, heather: 0.0, stitch: 0 },
  suede: { repeat: 12, bump: 0.1, rough: 0.92, metal: 0.0, sheen: 0.12, heather: 0.07, stitch: 0.4 },
  glass: { repeat: 1, bump: 0, rough: 0.12, metal: 0, sheen: 0, heather: 0, stitch: 0 },
};

/** Branching cracks and chips, darker and deeper than the paint around them. They wrap around the tile. */
function crack(g: CanvasRenderingContext2D, size: number, random: () => number): void {
  g.lineCap = 'round';
  const line = (x: number, y: number, angle: number, length: number, width: number, depth: number) => {
    let [px, py] = [x, y];
    for (let left = length; left > 0; ) {
      const step = 8 + random() * 22;
      angle += (random() - 0.5) * 1.1;
      const [nx, ny] = [px + Math.cos(angle) * step, py + Math.sin(angle) * step];
      g.strokeStyle = 'rgb(20, 0, 0)';
      g.lineWidth = Math.max(0.8, width * (0.35 + (0.65 * left) / length));
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        g.beginPath();
        g.moveTo(px + dx, py + dy);
        g.lineTo(nx + dx, ny + dy);
        g.stroke();
      }
      if (depth && random() < 0.3) line(nx, ny, angle + (random() < 0.5 ? 1 : -1) * (0.6 + random() * 0.7), left * 0.5, width * 0.6, depth - 1);
      [px, py] = [nx, ny];
      left -= step;
    }
  };
  for (let i = 0; i < 7; i++) line(random() * size, random() * size, random() * Math.PI * 2, 120 + random() * 170, 3, 2);
  for (let i = 0; i < 26; i++) line(random() * size, random() * size, random() * Math.PI * 2, 6 + random() * 16, 1.6, 0);
}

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
      } else if (kind === 'plate' || kind === 'cracked') {
        // Fine cast grain and soft wear.
        dye = 0.5 + 0.25 * Math.sin(x * tau * 2 + 2 * Math.sin(y * tau * 3)) * Math.sin(y * tau * 2 + 1.7 * Math.sin(x * tau));
      }
      const b = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
      image.data.set([b(h + (rnd() - 0.5) * 0.1), b(dye), 0, 255], (y * S + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  if (kind === 'cracked') crack(g, S, rnd);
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
      .replace('#include <common>', '#include <common>\nattribute float shade;\nattribute vec4 stitch;\nvarying float vShade;\nvarying vec2 vShadeUv;\nvarying vec3 vStitch;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;\nvShadeUv = uv;\nvStitch = stitch.xyz * 63.5;'); // millimetres
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vShade;
        varying vec2 vShadeUv;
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
        float thread = 0.0;
        #ifdef USE_BUMPMAP // three.js drops it for wireframes
          thread = (texture2D(bumpMap, vBumpMapUv).g - 0.5) * detail * ${f.heather.toFixed(2)};
        #endif
        float worn = smoothstep(4.0, 0.0, vStitch.x) * detail * ${(0.12 * f.stitch).toFixed(3)};
        // Broad brush strokes, and folds that lean warm in the light and cool in the shade.
        float brush = (sin(vShadeUv.x * 23.0 + 2.4 * sin(vShadeUv.y * 17.0)) * sin(vShadeUv.y * 29.0 + 1.9 * sin(vShadeUv.x * 13.0))) * 0.045 * detail;
        diffuseColor.rgb *= mix(vec3(0.86, 0.90, 1.0), vec3(1.10, 1.06, 1.0), smoothstep(0.35, 1.0, vShade)) + brush;
        diffuseColor.rgb *= (1.0 + thread * 0.7 + worn * 1.8) * (1.0 - 0.45 * seams - 0.3 * hem);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(pow(vShade, 1.35)), ${kind === 'metal' || kind === 'plate' || kind === 'cracked' ? '0.6' : '0.95'});`,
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

/**
 * Material of the ready-made outfits. Their texture is baked to painted detail
 * (red) and the areas of the first (green) and second tint (blue); the rest is
 * bare metal and thread.
 */
export function outfitMaterial(map: THREE.Texture, normalMap: THREE.Texture, tint: string, tint2: string): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const color = { value: new THREE.Color('#8a7a66') };
  material.userData = { tintChannel: tint, second: { channel: tint2, color }, relief: 'fabric', uvOnly: true };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.secondTint = color;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 secondTint;')
      .replace(
        '#include <map_fragment>',
        `vec3 painted = texture2D(map, vMapUv).rgb;
        float bare = max(0.0, 1.0 - painted.g - painted.b);
        diffuseColor.rgb = (diffuseColor.rgb * painted.g + secondTint * painted.b + vec3(0.62, 0.64, 0.68) * bare) * painted.r * 1.5;`,
      );
  };
  material.customProgramCacheKey = () => 'painted-outfit';
  return material;
}
