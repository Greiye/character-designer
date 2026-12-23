// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PartRegistry, createCharacter, type CharacterData } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { HumanAsset, type HumanMeta } from '../src/content/realistic/human';
import { realisticPack, type RealisticAssets } from '../src/content/realistic/pack';
import { ThreeRenderer, type SpringBones } from '../src/renderers/three';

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
const file = (name: string) => readFileSync(`public/realistic/${name}`);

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

const looks: Record<string, () => ThreeRenderer> = {
  'low poly': () => new ThreeRenderer(registry, placeholderPackThree),
  realistic: () => {
    const bin = file('human.bin');
    const human = new HumanAsset(JSON.parse(file('human.json').toString()) as HumanMeta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    const image = document.createElement('img');
    return new ThreeRenderer(registry, realisticPack({ human, images: new Proxy({}, { get: () => image }), detail: image, hair: image } as unknown as RealisticAssets));
  },
};

const dressed = (): CharacterData => {
  const c = createCharacter(registry);
  return { ...c, parts: { ...c.parts, hair: 'hair.long', hat: registry.partsFor('hat')[0]!.id, neck: 'neck.pendant' } };
};
const springsOf = (r: ThreeRenderer) => (r as unknown as { springs: SpringBones }).springs;
const quiet = { motion: { idle: false } };
/** Seconds of game loop; returns whether anything still moves. */
const run = (r: ThreeRenderer, seconds: number) => {
  let moving = false;
  for (let i = 0; i < seconds * 60; i++) moving = r.updateSprings(1 / 60 + 1e-6);
  return moving;
};

describe.each(Object.entries(looks))('view options in the %s look', (name, create) => {
  it('hides and brings back slots without touching the character', async () => {
    const renderer = create();
    renderer.setOptions({ show: { hat: false } }); // before the first render
    const character = dressed();
    const copy = structuredClone(character);
    await renderer.render(character);
    const slot = (id: string) => renderer.object.getObjectByName(`slot:${id}`);
    expect(slot('hat')?.children.length ?? 0).toBe(0);
    expect(slot('neck')).toBeDefined();
    renderer.setOptions({ show: { hat: true, neck: false } });
    await renderer.render(character);
    expect(slot('hat')).toBeDefined();
    expect(slot('neck')?.children.length ?? 0).toBe(0);
    expect(character).toEqual(copy);
  });

  it('sorts springs into hair, clothes and body', async () => {
    const renderer = create();
    await renderer.render(dressed());
    const found = new Set<string>();
    renderer.object.traverse((o) => o.userData.spring && found.add(springsOf(renderer).groupOf(o)));
    expect([...found]).toEqual(expect.arrayContaining(['hair', 'cloth']));
  });

  it('keeps moving in the wind, and settles without it', async () => {
    const renderer = create();
    renderer.setOptions(quiet);
    await renderer.render(dressed());
    run(renderer, 10);
    expect(run(renderer, 1)).toBe(false);
    renderer.setOptions({ wind: { on: true, strength: 1.5 } });
    expect(run(renderer, 2)).toBe(true);
    renderer.setOptions({ wind: { on: false } });
    expect(run(renderer, 12)).toBe(false);
  });

  it('holds hair and clothes still with their physics off, even in the wind', async () => {
    const renderer = create();
    renderer.setOptions({ ...quiet, wind: { on: true }, hair: { physics: false }, cloth: { physics: false } });
    await renderer.render(dressed());
    run(renderer, 0.5);
    const pose = () => {
      const q: number[] = [];
      renderer.object.traverse((o) => o.userData.spring && q.push(...o.quaternion.toArray()));
      return q;
    };
    const before = pose();
    expect(run(renderer, 1)).toBe(false);
    pose().forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 6));
  });

  it(`${name === 'realistic' ? 'offers' : 'leaves out'} material detail`, () => {
    expect(create().optionGroups.includes('detail')).toBe(name === 'realistic');
  });
});

describe('a mounted view', () => {
  const mounted = async () => {
    globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} } as never;
    const renderer = looks['low poly']!();
    const inside = renderer as unknown as { scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: { draws: number; pixelRatio: number } };
    renderer.mount(document.createElement('div'));
    await renderer.render(dressed());
    const lights: THREE.Light[] = [];
    inside.scene.traverse((o) => o instanceof THREE.Light && lights.push(o));
    const sun = lights.find((l) => l instanceof THREE.DirectionalLight)!;
    return { renderer, inside, lights, sun };
  };
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('turns and dims the lights, and puts them back', async () => {
    const { renderer, lights, sun } = await mounted();
    const before = lights.map((l) => l.intensity);
    const at = sun.position.clone();
    renderer.setOptions({ light: { brightness: 0.5, direction: 180 } });
    renderer.setOptions({ light: { brightness: 0.5 } }); // twice is the same as once
    lights.forEach((l, i) => expect(l.intensity).toBeCloseTo(before[i]! / 2));
    expect([sun.position.x, sun.position.y, sun.position.z]).toEqual([-at.x, at.y, -at.z].map((v) => expect.closeTo(v, 6)));
    renderer.setOptions({ light: { brightness: 1, direction: 0 } });
    expect(sun.position.distanceTo(at)).toBeLessThan(1e-9);
    renderer.dispose();
  });

  it('zooms, recolors the background and lowers the resolution', async () => {
    const { renderer, inside } = await mounted();
    vi.stubGlobal('devicePixelRatio', 3);
    renderer.setOptions({ camera: { zoom: 2 }, background: { custom: true, color: '#ff0000' }, quality: { level: 'medium' } });
    expect(inside.camera.zoom).toBe(2);
    expect((inside.scene.background as THREE.Color).getHexString()).toBe('ff0000');
    expect(inside.renderer.pixelRatio).toBe(1.5);
    renderer.setOptions({ background: { custom: false }, quality: { level: 'high' } });
    expect(inside.scene.background).toBeNull();
    expect(inside.renderer.pixelRatio).toBe(2);
    vi.unstubAllGlobals();
    renderer.dispose();
  });

  it('auto-rotates around the character, and stops drawing when nothing moves', async () => {
    const { renderer, inside } = await mounted();
    renderer.setOptions({ ...quiet, hair: { physics: false }, cloth: { physics: false }, camera: { autoRotate: true, rotateSpeed: 4 } });
    const from = inside.camera.position.clone();
    await wait(400);
    expect(inside.camera.position.distanceTo(from)).toBeGreaterThan(0.05);
    renderer.setOptions({ camera: { autoRotate: false } });
    await wait(1200);
    const draws = inside.renderer.draws;
    await wait(300);
    expect(inside.renderer.draws).toBe(draws);
    renderer.dispose();
  });
});

describe('realistic detail and hair', () => {
  const mesh = (r: ThreeRenderer, test: (m: THREE.MeshStandardMaterial, o: THREE.Mesh) => boolean) => {
    const found: THREE.Mesh[] = [];
    r.object.traverse((o) => o instanceof THREE.Mesh && test(o.material as THREE.MeshStandardMaterial, o) && found.push(o));
    return found;
  };

  it('switches fabric and skin relief off and back on', async () => {
    const renderer = looks.realistic!();
    await renderer.render(dressed());
    const fabrics = () => mesh(renderer, (m) => typeof m.userData.bump === 'number').map((o) => (o.material as THREE.MeshStandardMaterial).bumpScale);
    const skins = () => mesh(renderer, (m) => !!m.roughnessMap).map((o) => (o.material as THREE.MeshStandardMaterial).bumpMap);
    const before = fabrics();
    expect(before.length).toBeGreaterThan(0);
    expect(skins()[0]).not.toBeNull();
    renderer.setOptions({ detail: { fabric: false, skin: false } });
    expect(new Set(fabrics())).toEqual(new Set([0]));
    expect(skins()[0]).toBeNull();
    renderer.setOptions({ detail: { fabric: true, skin: true } });
    expect(fabrics()).toEqual(before);
    expect(skins()[0]).not.toBeNull();
  });

  it('lets long strands sway more than short ones, and takes hidden hair off', async () => {
    const renderer = looks.realistic!();
    const longest = async (hair: string) => {
      await renderer.render({ ...dressed(), parts: { ...dressed().parts, hat: null, hair } });
      const flex = mesh(renderer, (_, o) => !!o.geometry.attributes.flex).map((o) => Math.max(...Array.from(o.geometry.attributes.flex!.array as Float32Array).filter((_, i) => i % 7 === 0)));
      return Math.max(0, ...flex);
    };
    const long = await longest('hair.long');
    const crop = await longest('hair.crop');
    expect(long).toBeGreaterThan(0.1);
    expect(long).toBeLessThan(0.8);
    expect(crop).toBeLessThan(long / 2);
    renderer.setOptions({ show: { hair: false } });
    expect(await longest('hair.long')).toBe(0);
  });
});
