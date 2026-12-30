/** Soft two-tone shading for the anime look, and the materials of the head and hair. */
import * as THREE from 'three';
import { swayShader, type HairPinch } from '../stylized/materials';
import { FACE_ATLAS } from './face';
import { FACE_BOTTOM, FACE_CM } from './head';

export type Tone = 'skin' | 'hair' | 'cloth';
/** Color of the shaded side, over the lit one, which shows the picked color itself. */
const SHADE: Record<Tone, string> = {
  skin: 'vec3(0.88, 0.69, 0.66)',
  hair: 'vec3(0.70, 0.68, 0.78)',
  cloth: 'vec3(0.62, 0.62, 0.72)',
};

/**
 * Swaps a standard material's light for anime light: flat ambient, and a soft
 * step from lit to shaded instead of a slow falloff. Keeps what else the
 * material does to its shader. `lit` is GLSL for how lit a point is, 0 to 1,
 * instead of the plain step at the edge of the light.
 */
export function animeShading<T extends THREE.Material>(material: T, tone: Tone, lit?: string): T {
  if (material.userData.anime) return material;
  material.userData.anime = tone;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    const edge = tone === 'skin' ? '0.02, 0.1' : '0.1, 0.22';
    const lights = THREE.ShaderChunk.lights_physical_pars_fragment
      .replace('vec3 irradiance = dotNL * directLight.color;', `float lit = ${lit ?? `smoothstep(${edge}, dot(geometryNormal, directLight.direction))`};
        // A lamp beside or behind the character only catches the edges: no flat patch across a cheek.
        if (lamp > 0.5) lit *= mix(smoothstep(0.5, 0.22, dot(geometryNormal, geometryViewDir)), 1.0, smoothstep(0.3, 0.8, dot(directLight.direction, geometryViewDir)));
vec3 irradiance = dotNL * directLight.color;`)
      .replace('reflectedLight.directDiffuse += irradiance *', `reflectedLight.directDiffuse += ${tone === 'skin' ? '(lit * (1.0 - ' + SHADE.skin + ') + lit * (1.0 - lit) * vec3(0.30, 0.02, 0.0))' : `lit * (1.0 - ${SHADE[tone]})`} * directLight.color * PI *`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `float lamp = 0.0;\n${lights}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
        .replace('getPointLightInfo(', 'lamp = 1.0;\ngetPointLightInfo(')
        .replace('getDirectionalLightInfo(', 'lamp = 0.0;\ngetDirectionalLightInfo('))
      .replace(
        '#include <aomap_fragment>',
        `#ifdef USE_ENVMAP
          reflectedLight.indirectDiffuse = diffuseColor.rgb * ${SHADE[tone]} * envMapIntensity;
        #endif
        ${tone === 'cloth' ? 'reflectedLight.indirectSpecular *= 0.2;' : 'reflectedLight.indirectSpecular = reflectedLight.directSpecular = vec3(0.0);'}
        #include <aomap_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `anime:${tone}:${lit ?? ''}:${key}`;
  return material;
}

/** Uniforms of the face: the skin texture is `map`; features are cells of `atlas`. */
export interface FaceUniforms {
  faceAtlas: { value: THREE.Texture | null };
  facePaint: { value: THREE.Texture | null };
  /** x, y, cell and mirror of each feature, see `faceCells`. */
  faceCells: { value: THREE.Vector4[] };
  /** The cells before the last change, and how far each feature has come from there, 0 to 1. */
  faceWas: { value: THREE.Vector4[] };
  faceNow: { value: number[] };
  /** How far the irises have moved, cm: toward the character's left, and up. */
  faceGaze: { value: THREE.Vector2 };
}

/** The head casts its shadow from a little inside, so it falls on the neck and clothes but not in ragged patches on the face, whose shade is drawn. */
export function innerShadow(): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= normal * 0.014;');
  };
  return material;
}

/**
 * How light falls on a drawn face. Every spot has the angle at which light
 * coming round from the front leaves it in shade, so the edge of the shadow
 * is a clean, designed line however the light turns: first the edge of the
 * cheek, then the side of the nose, last a patch under the far eye.
 */
const FACE_LIGHT = /* glsl */ `
varying vec3 vCm;
varying vec3 vAcross;
varying vec3 vUpward;
float faceStep(float x) { float w = max(fwidth(x) * 0.8, 0.012); return smoothstep(-w, w, x); }
float bell(float x) { return exp(-x * x); }
float faceLit(vec3 n, vec3 l) {
  float plain = dot(n, l) - 0.05;
  vec3 from = vec3(dot(l, normalize(vAcross)), dot(l, normalize(vUpward)), dot(l, normalize(vAhead)));
  if (from.z < 0.0) return faceStep(plain);
  float turned = degrees(atan(abs(from.x), from.z));
  float x = from.x < 0.0 ? vCm.x : -vCm.x; // positive on the side away from the light
  float y = vCm.y;
  float half_ = mix(3.0, 7.4, smoothstep(0.0, 9.0, y) * 0.55 + 0.45 * smoothstep(0.0, 5.0, y));
  float q = x / half_;
  float until = q > 0.0 ? 90.0 - 66.0 * pow(q, 1.25) : 90.0 - 80.0 * q;
  until += 40.0 * bell((q - 0.46) / 0.17) * bell((y - 7.7) / 1.5) * smoothstep(0.08, 0.2, q);
  float ridge = (y - 6.3) / 4.2;
  until -= 46.0 * smoothstep(0.02, 0.16, x) * smoothstep(1.5 - 1.15 * ridge, 1.15 - 1.15 * ridge, x) * smoothstep(-0.12, 0.02, ridge) * smoothstep(1.0, 0.8, ridge);
  until -= 14.0 * bell((y - 2.5) / 0.6) * bell(x / 1.6);
  float drawn = (until - turned) / 75.0;
  float facing = smoothstep(0.1, 0.42, dot(n, normalize(vAhead))) * smoothstep(0.3, 1.4, y) * vFront;
  return faceStep(mix(plain, drawn, facing));
}
`;

export function faceMaterial(map: THREE.Texture, uniforms: FaceUniforms): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 1, vertexColors: true });
  material.userData.tintChannel = 'skin';
  const { columns, rows, cm } = FACE_ATLAS;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float front;\nattribute vec3 cm;\nvarying float vFront;\nvarying vec3 vAhead;\nvarying vec3 vAcross;\nvarying vec3 vUpward;\nvarying vec3 vCm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFront = front;\nvCm = cm;')
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        mat3 posed = mat3(1.0);
        #ifdef USE_SKINNING
          posed = mat3(skinMatrix);
        #endif
        vAcross = normalMatrix * posed[0];
        vUpward = normalMatrix * posed[1];
        vAhead = normalMatrix * posed[2];`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vFront;
        varying vec3 vAhead;
        uniform sampler2D faceAtlas;
        uniform sampler2D facePaint;
        uniform vec4 faceCells[5];
        uniform vec4 faceWas[5];
        uniform float faceNow[5];
        uniform vec2 faceGaze;
        ${FACE_LIGHT}
        // Sheets are premultiplied and mixed as painted, in sRGB.
        void over(inout vec3 color, vec4 top) { color = color * (1.0 - top.a) + top.rgb; }
        vec4 feature(int i, vec4 cell, vec2 onFace, float aside, vec2 gx, vec2 gy) {
          vec2 sheet = vec2(${columns.toFixed(1)}, ${rows.toFixed(1)});
          vec2 from = onFace - cell.xy;
          if (i < 2) {
            float outward = from.x * sign(cell.x);
            float edge = mix(-3.0, -1.35 + 0.22 * from.y * from.y, aside);
            if (outward < edge) return vec4(0.0);
            from.x = sign(cell.x) * mix(outward, -0.35 + (outward + 1.35) * 0.76, aside);
            // The iris slides along between the lids; lids and corners stay.
            vec2 out_ = abs(from + vec2(0.0, 0.4));
            from -= faceGaze * (1.0 - aside) * (1.0 - smoothstep(0.75, 1.8, out_.x)) * (1.0 - smoothstep(0.55, 1.25, out_.y));
          }
          vec2 d = from / vec2(${cm[0].toFixed(2)}, ${cm[1].toFixed(2)}) * vec2(cell.w, 1.0);
          if (abs(d.x) >= 0.5 || abs(d.y) >= 0.5) return vec4(0.0);
          vec2 at = vec2(mod(cell.z, sheet.x) + 0.5 + d.x, sheet.y - floor(cell.z / sheet.x + 0.001) - 0.5 + d.y) / sheet;
          return textureGrad(faceAtlas, at, gx, gy);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 face = sRGBTransferOETF(texture2D(map, vMapUv)).rgb;
        vec2 onFace = vec2((vMapUv.x - 0.5) * ${FACE_CM.toFixed(1)}, vMapUv.y * ${FACE_CM.toFixed(1)} + ${FACE_BOTTOM.toFixed(2)});
        vec2 cellSize = vec2(${cm[0].toFixed(2)}, ${cm[1].toFixed(2)});
        vec2 sheet = vec2(${columns.toFixed(1)}, ${rows.toFixed(1)});
        vec2 gx = dFdx(onFace) / cellSize / sheet;
        vec2 gy = dFdy(onFace) / cellSize / sheet;
        // From the side an eye is a wedge: it opens straight up from the front of the iris and closes toward the ear.
        float aside = 1.0 - smoothstep(0.12, 0.5, dot(normalize(vAhead), normalize(vViewPosition)));
        for (int i = 0; i < 5; i++) {
          vec4 now = feature(i, faceCells[i], onFace, aside, gx, gy);
          if (faceNow[i] < 1.0) now = mix(feature(i, faceWas[i], onFace, aside, gx, gy), now, faceNow[i]);
          over(face, now);
        }
        over(face, texture2D(facePaint, vMapUv));
        // Behind the face there is only skin, the color itself.
        diffuseColor.rgb = mix(diffuseColor.rgb, sRGBTransferEOTF(vec4(face, 1.0)).rgb, smoothstep(0.3, 0.7, vFront));`,
      );
  };
  material.customProgramCacheKey = () => 'anime-face';
  return animeShading(material, 'skin', 'faceLit(geometryNormal, directLight.direction)');
}

/** Fine painted strands: brightness in red, where the shine breaks up in green. */
export function strandTexture(): THREE.Texture {
  const [w, h] = [256, 4];
  const data = new Uint8Array(w * h * 4);
  let seed = 7;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const layer = (n: number) => {
    const knots = Array.from({ length: n }, random);
    return (x: number) => {
      const p = (x / w) * n;
      const i = Math.floor(p);
      const t = (1 - Math.cos((p - i) * Math.PI)) / 2;
      return knots[i % n]! * (1 - t) + knots[(i + 1) % n]! * t;
    };
  };
  const [broad, fine, hairs, shine] = [layer(14), layer(46), layer(120), layer(38)];
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    data.set([255 * (0.4 * broad(x) + 0.35 * fine(x) + 0.25 * hairs(x)), 255 * shine(x), 0, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, w, h);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Hair with strands, darker roots and a ring of shine. `flex` and `sway` are those of `swayingHair`. */
export function hairMaterial(strands: THREE.Texture, sway: { value: THREE.Vector3 }, pinch: HairPinch, lag: { value: THREE.Vector3 }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: strands, side: THREE.DoubleSide, roughness: 1, vertexColors: true });
  material.userData.tintChannel = 'hair';
  material.onBeforeCompile = (shader) => {
    swayShader(shader, sway, pinch, false, lag);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float ring;\nvarying float vRing;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = ring;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRing;')
      .replace(
        '#include <map_fragment>',
        `vec2 strand = texture2D(map, vMapUv).rg;
        // Broad tones and fine drawn hairs, from dark roots to lighter ends.
        diffuseColor.rgb *= (0.9 + 0.2 * strand.r) * mix(0.82, 1.1, smoothstep(0.0, 0.9, vMapUv.y));
        diffuseColor.rgb *= 1.0 - 0.2 * smoothstep(0.40, 0.33, strand.r);
        // The shine is painted: a band at one height of the head, broken up between strands.
        float shine = smoothstep(0.17, 0.12, abs(vRing - 0.6 + (strand.g - 0.5) * 0.3)) * smoothstep(0.42, 0.5, strand.g);
        vec3 bright = min(diffuseColor.rgb * 1.8 + vec3(0.035, 0.045, 0.075), mix(diffuseColor.rgb, vec3(1.0), 0.6));
        diffuseColor.rgb = mix(diffuseColor.rgb, bright, shine * 0.65);`,
      );
  };
  material.customProgramCacheKey = () => 'anime-hair';
  return animeShading(material, 'hair');
}

/**
 * The drawn line: the same shape a little larger, seen from inside. It stays
 * about as thick on screen from close up to a full figure.
 */
export function inkMaterial(tone: 'skin' | 'hair', sway?: { value: THREE.Vector3 }, pinch?: HairPinch, lag?: { value: THREE.Vector3 }): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
  material.userData = { tintChannel: tone, shade: tone === 'skin' ? 0.13 : 0.22 };
  material.onBeforeCompile = (shader) => {
    if (sway && pinch) swayShader(shader, sway, pinch, false, lag);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinning_vertex>',
      `transformed += normal * clamp(0.0006 * distance(cameraPosition, (modelMatrix * vec4(position, 1.0)).xyz), 0.0006, 0.0032);
      #include <skinning_vertex>`,
    );
  };
  material.customProgramCacheKey = () => `anime-ink:${!!sway}`;
  return material;
}
