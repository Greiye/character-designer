/**
 * Paints what the look's shaders draw (fabric, folds, tattoos, makeup, strands
 * of hair) into ordinary textures, without any light in them.
 */
import * as THREE from 'three';
import { CharacterFilters } from '../renderers/three/filters';
import type { Piece } from './pieces';

/** Pixels as a glTF texture has them: the first row is v = 0. */
export interface Picture {
  size: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

export class Baker {
  private readonly renderer: THREE.WebGLRenderer;
  /** Its `flat` filter gives materials' plain colors. */
  private readonly filters = new CharacterFilters();
  private readonly patched = new WeakSet<THREE.Material>();
  private readonly shift = { value: new THREE.Vector2() };
  private readonly camera = new THREE.Camera();
  private readonly maxSize: number;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false });
    this.filters.set('flat', 0, 1);
    this.maxSize = this.renderer.capabilities.maxTextureSize;
  }

  /** Draws every surface flat onto the texture, where its `uv` puts it. */
  bake(pieces: readonly Piece[], size: number): Picture {
    const side = Math.min(size, this.maxSize);
    const target = new THREE.WebGLRenderTarget(side, side, { depthBuffer: false, generateMipmaps: false });
    const scene = new THREE.Scene();
    const meshes: THREE.Mesh[] = [];
    for (const { geometry, material, uv, index } of pieces) {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(geometry.attributes)) if (name !== 'skinIndex' && name !== 'skinWeight') g.setAttribute(name, a);
      if (!g.getAttribute('normal')) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(uv!.length * 1.5), 3));
      g.setAttribute('bakeUv', new THREE.BufferAttribute(uv!, 2));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false;
      scene.add(mesh);
      meshes.push(mesh);
    }
    this.filters.prepare(scene);
    for (const { material } of pieces) this.patch(material);
    const { renderer } = this;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.autoClear = false;
    // A little off to each side first: triangles thinner than a pixel would leave nothing.
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]] as const) {
      this.shift.value.set((x * 1.2) / side, (y * 1.2) / side);
      renderer.render(scene, this.camera);
    }
    const pixels = new Uint8ClampedArray(side * side * 4);
    renderer.readRenderTargetPixels(target, 0, 0, side, side, new Uint8Array(pixels.buffer));
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    target.dispose();
    for (const mesh of meshes) mesh.geometry.dispose();
    spread(pixels, side, 8);
    return { size: side, pixels };
  }

  private patch(material: THREE.Material): void {
    if (this.patched.has(material)) return;
    this.patched.add(material);
    const before = material.onBeforeCompile;
    const key = `${material.customProgramCacheKey()}|bake`;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.bakeShift = this.shift;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 bakeUv;\nuniform vec2 bakeShift;')
        .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = vec4(bakeUv * 2.0 - 1.0 + bakeShift, 0.0, 1.0);');
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\ngl_FragColor = vec4(sRGBTransferOETF(vec4(clamp(gl_FragColor.rgb, 0.0, 1.0), 1.0)).rgb, 1.0);',
      );
    };
    material.customProgramCacheKey = () => key;
    Object.assign(material, { side: THREE.DoubleSide, transparent: false, blending: THREE.NoBlending, depthTest: false, depthWrite: false, needsUpdate: true });
  }

  dispose(): void {
    this.filters.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Runs colors `steps` pixels out over the empty ones around them, so nothing shows at the seams, and fills the rest with their average. */
export function spread(pixels: Uint8ClampedArray, size: number, steps: number): void {
  const n = size * size;
  const full = new Uint8Array(n);
  const sum = [0, 0, 0];
  let covered = 0;
  for (let i = 0; i < n; i++) {
    if (!pixels[i * 4 + 3]) continue;
    full[i] = 1;
    covered++;
    for (let k = 0; k < 3; k++) sum[k]! += pixels[i * 4 + k]!;
  }
  const around = (i: number): number[] => {
    const x = i % size;
    return [x ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size].filter((j) => j >= 0 && j < n);
  };
  let edge: number[] = [];
  for (let i = 0; i < n; i++) if (full[i] && around(i).some((j) => !full[j])) edge.push(i);
  for (let step = 0; step < steps; step++) {
    const next: number[] = [];
    for (const i of edge) {
      for (const j of around(i)) {
        if (full[j]) continue;
        full[j] = 1;
        for (let k = 0; k < 3; k++) pixels[j * 4 + k] = pixels[i * 4 + k]!;
        next.push(j);
      }
    }
    edge = next;
  }
  const mean = sum.map((v) => (covered ? v / covered : 0));
  for (let i = 0; i < n; i++) {
    if (!full[i]) for (let k = 0; k < 3; k++) pixels[i * 4 + k] = mean[k]!;
    pixels[i * 4 + 3] = 255;
  }
}

export function canvasOf({ size, pixels }: Picture): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, size, size), 0, 0);
  return canvas;
}

export function textureOf(canvas: HTMLCanvasElement, options: { srgb?: boolean; pixelated?: boolean; far?: THREE.MinificationTextureFilter } = {}): THREE.Texture {
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = false;
  if (options.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (options.pixelated) t.magFilter = THREE.NearestFilter;
  if (options.far) t.minFilter = options.far;
  return t;
}

/** Any texture's picture on a canvas, for changing its colors. */
export function drawn(texture: THREE.Texture): HTMLCanvasElement {
  const image = texture.image as { width: number; height: number; data?: ArrayLike<number> };
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  if (image.data) g.putImageData(new ImageData(Uint8ClampedArray.from(image.data), image.width, image.height), 0, 0);
  else g.drawImage(image as unknown as CanvasImageSource, 0, 0);
  return canvas;
}

/** A texture's picture with v = 0 in the first row. */
export function pictureOf(texture: THREE.Texture): Picture {
  const canvas = drawn(texture);
  const { width: size } = canvas;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, size, size);
  if (!texture.flipY) return { size, pixels: data as Picture['pixels'] };
  const pixels = new Uint8ClampedArray(data.length);
  for (let y = 0; y < size; y++) pixels.set(data.subarray(y * size * 4, (y + 1) * size * 4), (size - 1 - y) * size * 4);
  return { size, pixels };
}
