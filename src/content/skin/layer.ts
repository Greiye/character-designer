/**
 * Draws tattoos, scars and the like on a body: one texture for the whole body
 * (the "sheet"), read by the skin's own material. No meshes are added. The
 * shader knows where every pixel was in the bind pose, so details stay put
 * while the body moves.
 */
import * as THREE from 'three';
import type { CharacterData, SkinDetail, SkinPlace } from '../../core';
import { BODY_AREAS, CELLS, GUTTER, Girth, Y_FROM, Y_TO, boneArea, framesOf, lengthAt, locate, onFace, type FaceFrame, type Frame, type Joints, type V3 } from './chart';
import { DESIGNS, drawDesign } from './designs';
import { drawFaceSkin, faceSkinKey, skinTone, type FaceFit } from './face';

const TAU = Math.PI * 2;
const AROUND = new Set(DESIGNS.filter((d) => d.around).map((d) => d.id));

export interface SkinLayerOptions {
  /** Where the face-paint square is on the head, for picking. */
  face?: FaceFrame;
  /** Also draws the details and makeup of the face, on what faces forward of `from` (meters). Looks with a face texture draw them there instead. */
  drawFace?: { fit: (character: CharacterData) => FaceFit; from: number };
  /** Side of the sheet in pixels (default 2048), and whether its pixels show. */
  size?: number;
  pixelated?: boolean;
  /** Where there is bare skin, by the material's own UVs: a texture that is white there. For bodies with clothes painted on. */
  bare?: { value: THREE.Texture };
}

/** Joints as plain points. */
export const jointsOf = (joints: Readonly<Record<string, THREE.Vector3>>): Joints => Object.fromEntries(Object.entries(joints).map(([name, v]) => [name, [v.x, v.y, v.z] as const]));

const makeCanvas = (): HTMLCanvasElement | null => (typeof document === 'undefined' ? null : document.createElement('canvas'));

/** A canvas as a texture that the shader mixes as painted, in sRGB. */
function sheetTexture(canvas: HTMLCanvasElement | null, pixelated = false): THREE.Texture {
  const t = new THREE.Texture(canvas ?? undefined);
  t.flipY = false;
  t.premultiplyAlpha = true;
  t.colorSpace = THREE.NoColorSpace;
  if (pixelated) t.magFilter = THREE.NearestFilter;
  else t.anisotropy = 8;
  return t;
}

const FRAGMENT = `
varying vec4 vSkinRest;
varying vec4 vSkinArea;
uniform float skinOn;
uniform sampler2D skinSheet;
uniform vec3 skinLine[30];
uniform vec4 skinReach[6];
uniform vec4 skinCell[6];
void skinOver(inout vec3 color, vec4 top, float share) { color = color * (1.0 - top.a * share) + top.rgb * share; }
vec4 skinAt(int area, vec3 p, vec3 dx, vec3 dy) {
  int i = area * 5;
  vec3 down = skinLine[i + 3];
  vec3 front = skinLine[i + 4];
  vec3 right = cross(front, down);
  vec4 reach = skinReach[area];
  float depth = area == 0 ? DEPTH : 1.0;
  float s = dot(p - skinLine[i], down);
  bool upper = s < reach.x;
  float slope = upper ? reach.z / reach.x : (reach.w - reach.z) / (reach.y - reach.x);
  float y = upper ? s * slope : reach.z + (s - reach.x) * slope;
  vec3 middle = upper ? mix(skinLine[i], skinLine[i + 1], s / reach.x) : mix(skinLine[i + 1], skinLine[i + 2], (s - reach.x) / (reach.y - reach.x));
  vec2 q = vec2(dot(p - middle, right), dot(p - middle, front) * depth);
  vec2 at = vec2(atan(q.x, q.y) / 6.2831853 + 0.5, (y - (Y_FROM)) / (Y_TO - (Y_FROM)));
  if (at.y < 0.0 || at.y > 1.0) return vec4(0.0);
  vec4 cell = skinCell[area];
  vec2 turn = vec2(q.y, -q.x) / max(dot(q, q), 1e-6) / 6.2831853;
  slope /= Y_TO - (Y_FROM);
  vec2 gx = vec2(dot(turn, vec2(dot(dx, right), dot(dx, front) * depth)), dot(dx, down) * slope) * cell.zw;
  vec2 gy = vec2(dot(turn, vec2(dot(dy, right), dot(dy, front) * depth)), dot(dy, down) * slope) * cell.zw;
  return textureGrad(skinSheet, cell.xy + at * cell.zw, gx, gy);
}
#ifdef SKIN_FACE
uniform float skinFaceOn;
uniform sampler2D skinFace;
uniform vec4 skinFaceAt;
uniform float skinFaceFrom;
#endif
#ifdef SKIN_BARE
uniform sampler2D skinBare;
#endif
`
  .replace('DEPTH', '1.19')
  .replace(/Y_FROM/g, Y_FROM.toFixed(4))
  .replace(/Y_TO/g, Y_TO.toFixed(4));

const APPLY = `{
  vec3 restX = dFdx(vSkinRest.xyz);
  vec3 restY = dFdy(vSkinRest.xyz);
  vec3 painted = sRGBTransferOETF(vec4(diffuseColor.rgb, 1.0)).rgb;
  #ifdef SKIN_BARE
    float bareSkin = texture2D(skinBare, vMapUv).r;
  #else
    float bareSkin = 1.0;
  #endif
  if (skinOn > 0.5) {
    int side = vSkinRest.x > 0.0 ? 0 : 1;
    vec4 share = smoothstep(vec4(0.12), vec4(0.4), vSkinArea) * bareSkin;
    if (share.w > 0.0) skinOver(painted, skinAt(0, vSkinRest.xyz, restX, restY), share.w);
    if (share.z > 0.0) skinOver(painted, skinAt(1, vSkinRest.xyz, restX, restY), share.z);
    if (share.x > 0.0) skinOver(painted, skinAt(2 + side, vSkinRest.xyz, restX, restY), share.x);
    if (share.y > 0.0) skinOver(painted, skinAt(4 + side, vSkinRest.xyz, restX, restY), share.y);
  }
  #ifdef SKIN_FACE
    vec2 onFace = vec2(vSkinRest.x * skinFaceAt.x + 0.5, skinFaceAt.z - vSkinRest.y * skinFaceAt.y);
    vec4 top = texture2D(skinFace, onFace);
    if (skinFaceOn > 0.5) skinOver(painted, top, smoothstep(0.4, 0.6, vSkinRest.w) * smoothstep(skinFaceFrom, skinFaceFrom + 0.02, vSkinRest.z));
  #endif
  if (skinOn > 0.5
  #ifdef SKIN_FACE
    || skinFaceOn > 0.5
  #endif
  ) diffuseColor.rgb = sRGBTransferEOTF(vec4(painted, 1.0)).rgb;
}
`;

export class SkinLayer {
  private readonly frames: Frame[];
  private girth = new Girth();
  private readonly canvas = makeCanvas();
  private readonly faceCanvas: HTMLCanvasElement | null;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private key = '';
  private faceKey = '';
  private paint: CanvasImageSource | null = null;
  /** Goes up when the body was measured again. */
  private measured = 0;

  constructor(
    joints: Joints,
    private readonly options: SkinLayerOptions = {},
  ) {
    this.frames = framesOf(joints);
    this.faceCanvas = options.drawFace ? makeCanvas() : null;
    if (this.canvas) this.canvas.width = this.canvas.height = 1;
    if (this.faceCanvas) this.faceCanvas.width = this.faceCanvas.height = 1;
    const vec = (p: V3) => new THREE.Vector3(...p);
    this.uniforms = {
      skinOn: { value: 0 },
      skinSheet: { value: sheetTexture(this.canvas, options.pixelated) },
      skinLine: { value: this.frames.flatMap((f) => [...f.points, f.down, f.front].map(vec)) },
      skinReach: { value: this.frames.map((f) => new THREE.Vector4(...f.reach)) },
      skinCell: { value: BODY_AREAS.map((a) => new THREE.Vector4(...CELLS[a])) },
    };
    const { face, drawFace, bare } = options;
    if (drawFace && face) {
      const [height, unit] = face.at;
      Object.assign(this.uniforms, {
        skinFaceOn: { value: 0 },
        skinFace: { value: sheetTexture(this.faceCanvas) },
        skinFaceAt: { value: new THREE.Vector4(1 / face.unit[0] / 256, 1 / face.unit[1] / 256, (unit + height / face.unit[1]) / 256, 0) },
        skinFaceFrom: { value: drawFace.from },
      });
    }
    if (bare) this.uniforms.skinBare = bare;
  }

  /**
   * Gives a mesh's vertices their place on the body. `rest` are positions in
   * the bind pose (default: the geometry's own), `skin` says which vertices
   * are skin. The body is measured from them unless `measure` is false.
   */
  prepare(geometry: THREE.BufferGeometry, bones: readonly string[], options: { rest?: ArrayLike<number>; skin?: (vertex: number) => boolean; measure?: boolean } = {}): void {
    const { rest = geometry.getAttribute('position').array, skin, measure = true } = options;
    const index = geometry.getAttribute('skinIndex');
    const weight = geometry.getAttribute('skinWeight');
    const kinds = bones.map(boneArea);
    const n = index.count;
    const place = new Float32Array(n * 4);
    const share = new Float32Array(n * 4);
    if (measure) {
      this.girth = new Girth();
      this.measured++;
    }
    for (let i = 0; i < n; i++) {
      const p: V3 = [rest[i * 3]!, rest[i * 3 + 1]!, rest[i * 3 + 2]!];
      place.set(p, i * 4);
      if (skin && !skin(i)) continue;
      const sum = { arm: 0, leg: 0, neck: 0, torso: 0, head: 0 };
      for (let k = 0; k < 4; k++) sum[kinds[index.getComponent(i, k)]!] += weight.getComponent(i, k);
      place[i * 4 + 3] = sum.head;
      share.set([sum.arm, sum.leg, sum.neck, sum.torso], i * 4);
      if (!measure) continue;
      const area = this.areaOf([sum.arm, sum.leg, sum.neck, sum.torso], p);
      if (area < 0) continue;
      this.girth.add(area, locate(this.frames[area]!, p));
    }
    geometry.setAttribute('skinRest', new THREE.BufferAttribute(place, 4));
    geometry.setAttribute('skinArea', new THREE.BufferAttribute(share, 4));
  }

  /** The area that carries more than half of a point: an index into `BODY_AREAS`, or -1. */
  private areaOf([arm, leg, neck, torso]: readonly number[], p: V3): number {
    const side = p[0] > 0 ? 0 : 1;
    return arm! > 0.5 ? 2 + side : leg! > 0.5 ? 4 + side : neck! > 0.5 ? 1 : torso! > 0.5 ? 0 : -1;
  }

  /** Whether anything is drawn right now. */
  get active(): boolean {
    return !!this.key || !!this.faceKey;
  }

  /** Adds the layer to a skin material, over its texture and under its light. Its meshes must have been through `prepare`. */
  patch<T extends THREE.Material>(material: T): T {
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    const defines = `${this.options.drawFace ? '#define SKIN_FACE\n' : ''}${this.options.bare ? '#define SKIN_BARE\n' : ''}`;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 skinRest;\nattribute vec4 skinArea;\nvarying vec4 vSkinRest;\nvarying vec4 vSkinArea;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinRest = skinRest;\nvSkinArea = skinArea;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', () => `#include <common>\n${defines}${FRAGMENT}`)
        .replace('#include <color_fragment>', () => `${APPLY}#include <color_fragment>`);
    };
    material.customProgramCacheKey = () => `skin:${defines.length}:${key}`;
    return material;
  }

  /** Redraws what changed. `paint` is face paint, which goes over makeup, where the layer draws the face. */
  update(character: CharacterData, paint: CanvasImageSource | null = null): void {
    const tone = skinTone(character);
    const details = character.skin?.details?.filter((d) => d.area !== 'face') ?? [];
    const key = details.length ? JSON.stringify([details, tone, this.measured]) : '';
    if (key !== this.key) {
      this.key = key;
      this.redraw(this.canvas, 'skinSheet', key ? (this.options.size ?? 2048) : 1, (g) => this.draw(g, details, tone));
      this.uniforms.skinOn!.value = key ? 1 : 0;
    }
    const { drawFace } = this.options;
    if (!drawFace) return;
    const fit = drawFace.fit(character);
    const own = faceSkinKey(character);
    const faceKey = own || paint ? own + JSON.stringify(fit) : '';
    if (faceKey === this.faceKey && paint === this.paint) return;
    this.faceKey = faceKey;
    this.paint = paint;
    this.redraw(this.faceCanvas, 'skinFace', faceKey ? 1024 : 1, (g) => {
      drawFaceSkin(g, character, fit);
      if (paint) g.drawImage(paint, 0, 0, 1024, 1024);
    });
    this.uniforms.skinFaceOn!.value = faceKey ? 1 : 0;
  }

  private redraw(canvas: HTMLCanvasElement | null, uniform: string, size: number, draw: (g: CanvasRenderingContext2D) => void): void {
    if (!canvas) return;
    const texture = this.uniforms[uniform]!.value as THREE.Texture;
    if (canvas.width !== size) texture.dispose();
    canvas.width = canvas.height = size; // clears it, too
    const g = canvas.getContext('2d');
    if (g && size > 1) draw(g);
    texture.needsUpdate = true;
  }

  /** Lays every detail on its area, narrowed or widened row by row to how round the body is there. */
  private draw(g: CanvasRenderingContext2D, details: readonly SkinDetail[], tone: string): void {
    const S = g.canvas.width;
    const stamp = document.createElement('canvas');
    const s = stamp.getContext('2d')!;
    for (const d of details) {
      const area = BODY_AREAS.indexOf(d.area as (typeof BODY_AREAS)[number]);
      const [cx, cy, cw, ch] = CELLS[BODY_AREAS[area]!].map((v) => v * S) as [number, number, number, number];
      const pad = GUTTER * S;
      const perY = ch / (Y_TO - Y_FROM);
      const long = lengthAt(this.frames[area]!, d.y); // meters per unit of y
      const pxPerMeter = perY / long;
      const size = d.size / 100;
      const band = AROUND.has(d.design);
      const angle = band ? 0 : ((d.angle ?? 0) * Math.PI) / 180;
      const reach = size * (Math.abs(Math.sin(angle)) + Math.abs(Math.cos(angle)));
      // Finer than the sheet, for the parts of it with more pixels per centimeter sideways.
      const fine = Math.min(4, Math.max(1, 1800 / (reach * pxPerMeter) / 4));
      stamp.width = stamp.height = Math.max(2, Math.ceil(reach * pxPerMeter * Math.min(2, fine)));
      s.setTransform(stamp.width / reach, 0, 0, stamp.width / reach, stamp.width / 2, stamp.width / 2);
      s.rotate(angle);
      s.scale(size, size);
      drawDesign(s, d.design, d.color, tone);

      g.save();
      g.beginPath();
      g.rect(cx - pad, cy - pad, cw + 2 * pad, ch + 2 * pad);
      g.clip();
      g.globalAlpha = d.opacity ?? 1;
      const middle = cy + (d.y - Y_FROM) * perY;
      const top = middle - (reach / 2) * pxPerMeter;
      const step = Math.max(1, S / 1024);
      for (let row = Math.floor(Math.max(top, cy - pad)); row < Math.min(top + reach * pxPerMeter, cy + ch + pad); row += step) {
        const y = Y_FROM + (row + step / 2 - cy) / perY;
        const turn = TAU * this.girth.at(area, y, band ? undefined : d.x);
        const from = ((row - top) / (reach * pxPerMeter)) * stamp.width;
        const tall = (step / (reach * pxPerMeter)) * stamp.width;
        const [y0, y1] = [Math.max(0, from), Math.min(stamp.width, from + tall)];
        if (y1 <= y0) continue;
        const times = band ? Math.max(3, Math.round((TAU * this.girth.at(area, d.y)) / size)) : 1;
        const w = band ? cw / times : Math.min(1, reach / turn) * cw;
        const x = cx + (d.x + 0.5) * cw - w / 2;
        for (let i = -times; i <= times; i++) {
          const left = x + (band ? i * w : i * cw);
          if (left > cx + cw + pad || left + w < cx - pad) continue;
          g.drawImage(stamp, 0, y0, stamp.width, y1 - y0, left, row + ((y0 - from) / tall) * step, w, ((y1 - y0) / tall) * step);
        }
      }
      g.restore();
    }
  }

  /** The place under a hit on a mesh that went through `prepare`; `corners` are the shares of the triangle's three corners at the hit. */
  place(geometry: THREE.BufferGeometry, face: { a: number; b: number; c: number }, corners: readonly [number, number, number]): SkinPlace | null {
    const mixed = (name: string) => {
      const attribute = geometry.getAttribute(name);
      return [0, 1, 2, 3].map((k) => [face.a, face.b, face.c].reduce((sum, v, i) => sum + attribute.getComponent(v, k) * corners[i]!, 0)) as [number, number, number, number];
    };
    const [x, y, z, head] = mixed('skinRest');
    const area = this.areaOf(mixed('skinArea'), [x, y, z]);
    if (area >= 0) {
      const at = locate(this.frames[area]!, [x, y, z]);
      return { area: BODY_AREAS[area]!, x: at.x, y: Math.min(1, Math.max(0, at.y)) };
    }
    if (head < 0.5 || !this.options.face) return null;
    const at = onFace(this.options.face, [x, y, z]);
    return Math.abs(at.x) <= 0.5 && at.y >= 0 && at.y <= 1 ? { area: 'face', ...at } : null;
  }

  dispose(): void {
    (this.uniforms.skinSheet!.value as THREE.Texture).dispose();
    (this.uniforms.skinFace?.value as THREE.Texture | undefined)?.dispose();
  }
}
