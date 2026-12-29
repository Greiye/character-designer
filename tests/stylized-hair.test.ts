// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import { HumanAsset, type GearMeta, type HumanMeta } from '../src/content/stylized/human';
import { stylizedPack, type StylizedAssets } from '../src/content/stylized/pack';
import { ThreeRenderer } from '../src/renderers/three';

/** No WebGL in jsdom: everything but the drawing itself. */
vi.mock('three', async (original) => ({
  ...(await original<typeof THREE>()),
  WebGLRenderer: class {
    domElement = document.createElement('canvas');
    pixelRatio = 1;
    draws = 0;
    setPixelRatio(v: number) { this.pixelRatio = v; }
    getPixelRatio() { return this.pixelRatio; }
    setSize() {}
    render() { this.draws++; }
    dispose() {}
  },
}));

const registry = new PartRegistry(placeholderRegistry);
const file = (name: string) => readFileSync(`public/stylized/${name}`);

/** jsdom has no canvas: enough of a 2D context for textures to be "painted". */
beforeAll(() => {
  const context = (): unknown =>
    new Proxy({} as Record<string, unknown>, {
      get: (own, key: string) => {
        if (key in own) return own[key];
        if (key === 'createImageData' || key === 'getImageData')
          return (...a: number[]) => ({ data: new Uint8ClampedArray(a.at(-1)! * a.at(-2)! * 4), width: a.at(-2), height: a.at(-1) });
        if (key === 'measureText') return () => ({ width: 1 });
        return () => context();
      },
      set: (own, key: string, value) => ((own[key] = value), true),
    });
  HTMLCanvasElement.prototype.getContext = context as never;
  globalThis.Path2D ??= class {
    constructor() {
      return context() as object;
    }
  } as never;
});

const open = () => {
  const bin = file('body.bin');
  const gear = file('gear.bin');
  const wardrobe = file('wardrobe.bin');
  const human = new HumanAsset(JSON.parse(file('body.json').toString()) as HumanMeta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer, {
    meta: JSON.parse(file('gear.json').toString()) as GearMeta,
    buffer: gear.buffer.slice(gear.byteOffset, gear.byteOffset + gear.byteLength) as ArrayBuffer,
  }, {
    meta: JSON.parse(file('wardrobe.json').toString()) as GearMeta,
    buffer: wardrobe.buffer.slice(wardrobe.byteOffset, wardrobe.byteOffset + wardrobe.byteLength) as ArrayBuffer,
  });
  const image = document.createElement('img');
  const renderer = new ThreeRenderer(registry, stylizedPack({ human, images: new Proxy({}, { get: () => image }) } as unknown as StylizedAssets));
  renderer.setOptions({ idle: false, clothPhysics: false });
  const wear = async (hair: string) => {
    const c = createCharacter(registry);
    await renderer.render({ ...c, parts: { ...c.parts, hat: null, hair } });
    const meshes: THREE.Mesh[] = [];
    renderer.object.traverse((o) => o instanceof THREE.Mesh && o.geometry.attributes.flex && meshes.push(o));
    return meshes;
  };
  /** Seconds of game loop; returns whether anything still moves. */
  const run = (seconds: number) => {
    let moving = false;
    for (let i = 0; i < seconds * 60; i++) moving = renderer.updateSprings(1 / 60 + 1e-6);
    return moving;
  };
  return { renderer, wear, run };
};
const longest = (meshes: THREE.Mesh[]) => Math.max(0, ...meshes.map((m) => (m.geometry.attributes.flex!.array as Float32Array).reduce((a, b) => Math.max(a, b), 0)));
/** The lean the shader gets. */
const swayOf = (mesh: THREE.Mesh) => {
  const shader = { uniforms: {} as Record<string, { value: THREE.Vector3 }>, vertexShader: '', fragmentShader: '' };
  (mesh.material as THREE.Material).onBeforeCompile(shader as never, null as never);
  return shader.uniforms.hairSway!.value;
};

describe('stylized hair', () => {
  it('lets long strands sway more than short ones', async () => {
    const { renderer, wear } = open();
    const long = longest(await wear('hair.long'));
    expect(long).toBeGreaterThan(0.08);
    expect(long).toBeLessThan(0.8);
    expect(longest(await wear('hair.crop'))).toBeLessThan(long / 2);
    renderer.setOptions({ hidden: ['hair'] });
    expect(longest(await wear('hair.long'))).toBe(0);
  });

  it('leans in the wind, further with more bounce, and settles after', async () => {
    const { renderer, wear, run } = open();
    const [mesh] = await wear('hair.long');
    const lean = (hairBounce: number) => {
      renderer.setOptions({ wind: true, windStrength: 0.5, windDirection: 0, hairBounce });
      let most = 0; // gusts come and go
      for (let i = 0; i < 80; i++) {
        run(0.1);
        most = Math.max(most, -swayOf(mesh!).z);
      }
      return most;
    };
    run(2);
    expect(swayOf(mesh!).length()).toBeLessThan(0.001); // hangs as modeled in still air
    const calm = lean(0);
    const normal = lean(1);
    expect(normal).toBeGreaterThan(0.03);
    expect(calm).toBeLessThan(normal / 2);
    expect(lean(2)).toBeGreaterThan(normal);
    renderer.setOptions({ wind: false, hairBounce: 1 });
    expect(run(8)).toBe(false);
    expect(swayOf(mesh!).length()).toBeLessThan(0.02);
  });

  it('stays put with hair physics off', async () => {
    const { renderer, wear, run } = open();
    const [mesh] = await wear('hair.long');
    renderer.setOptions({ wind: true });
    run(1);
    renderer.setOptions({ hairPhysics: false });
    run(1);
    expect(swayOf(mesh!).length()).toBeCloseTo(0, 6);
  });
});
