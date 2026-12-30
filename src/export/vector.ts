/**
 * Takes a character apart for vector drawings: every worn part on its own,
 * seen from 8 or 16 sides, as flat-colored pixels ready to be traced.
 * Each part comes twice: what shows of it on the dressed figure, and all of
 * it with nothing in front.
 */
import * as THREE from 'three';
import type { PartRegistry } from '../core/registry';
import type { CharacterData } from '../core/types';
import { InkPress } from '../renderers/sprites/ink';
import { LIGHT } from '../renderers/sprites/SpriteBaker';
import { ThreeRenderer } from '../renderers/three/ThreeRenderer';
import type { ThreePack } from '../renderers/three/types';

export const VECTOR_DIRECTIONS = {
  8: ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'],
  16: ['S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW', 'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE'],
} as const;
export type VectorDirections = keyof typeof VECTOR_DIRECTIONS;

/** Pixels of one part, rows top first, placed in the picture all directions share. */
export interface Cut {
  x: number;
  y: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}

export interface VectorShot {
  /** Compass name, `S` facing the viewer, going clockwise on the screen like the sprites. */
  direction: string;
  /** Degrees the character is turned from facing the viewer. */
  turn: number;
  /** Parts from the furthest to the nearest. */
  layers: { id: string; shown: Cut | null; whole: Cut | null }[];
  /** Where the joints are in the picture, in pixels. */
  joints: Record<string, [number, number]>;
}

export interface VectorSet {
  /** Size of every picture, and where the ground under the character's middle is in it. */
  width: number;
  height: number;
  origin: { x: number; y: number };
  /** Pixels per meter. */
  scale: number;
  shots: VectorShot[];
}

export interface VectorOptions {
  directions: VectorDirections;
  /** Height of an average character in pixels. */
  size: number;
  /** Ink line around every part, in pixels; 0 for none. */
  line: number;
  /** Slots that are left out. */
  hidden?: readonly string[];
}

/** Meters around the feet that are looked at before the picture is cut to size. */
const WINDOW = { side: 1.6, above: 2.6, below: 0.5 };
const DISTANCE = 8;
const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'];

type Hook = THREE.Object3D['onBeforeRender'];

export class VectorBaker {
  private readonly view: ThreeRenderer;
  private readonly press = new InkPress();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();

  constructor(readonly registry: PartRegistry, readonly pack: ThreePack) {
    this.view = new ThreeRenderer(registry, pack);
    this.scene.add(this.view.object);
  }

  async bake(character: CharacterData, options: VectorOptions, progress: (done: number) => void = () => {}): Promise<VectorSet> {
    const { view } = this;
    view.setOptions({ hidden: [...(options.hidden ?? [])] });
    await view.render(character);
    view.settle();
    for (let i = 0; i < 30; i++) view.updateSprings(1 / 30);
    view.object.updateMatrixWorld(true);

    const layers = this.layers(character);
    const scale = options.size / 1.8;
    const names = VECTOR_DIRECTIONS[options.directions];
    const full = { x: Math.ceil(WINDOW.side * scale), y: Math.ceil(WINDOW.above * scale), width: Math.ceil(WINDOW.side * scale) * 2, height: Math.ceil(WINDOW.above * scale) + Math.ceil(WINDOW.below * scale) };
    const shots: VectorShot[] = [];
    const steps = names.length * (layers.size * 2 + 1);
    let done = 0;
    const tick = () => progress(++done / steps);
    for (const [d, direction] of names.entries()) {
      const turned = (-d * Math.PI * 2) / names.length;
      // Small first, to find out where the figure is.
      const rough = 4;
      const small = { x: Math.ceil(full.x / rough), y: Math.ceil(full.y / rough), width: Math.ceil(full.x / rough) * 2, height: Math.ceil(full.y / rough) + Math.ceil((full.height - full.y) / rough) };
      const found = crop(await this.shoot(turned, scale / rough, small, small, 0), small.width, small.height, 0, 0);
      tick();
      if (!found) continue;
      const pad = Math.ceil(options.line) + 3;
      const left = Math.max(0, (found.x - 1) * rough - pad + full.x - small.x * rough);
      const top = Math.max(0, (found.y - 1) * rough - pad + full.y - small.y * rough);
      const frame = { x: full.x - left, y: full.y - top, width: Math.min(full.width - left, (found.width + 2) * rough + pad * 2), height: Math.min(full.height - top, (found.height + 2) * rough + pad * 2) };
      const shot: VectorShot = { direction, turn: (360 * d) / names.length, layers: [], joints: this.joints(scale, full) };
      const depth = new Map<string, number>();
      const toCamera = this.camera.matrixWorldInverse;
      const box = new THREE.Box3();
      for (const [id, meshes] of layers) {
        const cuts: (Cut | null)[] = [];
        for (const others of ['depth', 'gone'] as const) {
          const undo = this.only(new Set(meshes), others);
          const pixels = await this.shoot(turned, scale, frame, full, options.line);
          undo();
          cuts.push(crop(pixels, frame.width, frame.height, left, top));
          tick();
        }
        box.makeEmpty();
        for (const mesh of meshes) {
          if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) (mesh as THREE.SkinnedMesh).computeBoundingBox();
          else mesh.geometry.computeBoundingBox();
          const own = ((mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh).boundingBox : mesh.geometry.boundingBox)!.clone();
          box.union(own.applyMatrix4(mesh.matrixWorld).applyMatrix4(toCamera));
        }
        depth.set(id, (box.min.z + box.max.z) / 2);
        if (cuts[0] || cuts[1]) shot.layers.push({ id, shown: cuts[0]!, whole: cuts[1]! });
      }
      shot.layers.sort((a, b) => depth.get(a.id)! - depth.get(b.id)!);
      shots.push(shot);
    }

    // The same picture size for every direction, cut to what is drawn in any of them.
    const cuts = shots.flatMap((s) => s.layers.flatMap((l) => [l.shown, l.whole])).filter((c): c is Cut => !!c);
    const half = Math.max(1, ...cuts.map((c) => Math.max(full.x - c.x, c.x + c.width - full.x))) + 2;
    const top = Math.max(0, Math.min(...cuts.map((c) => c.y)) - 2);
    const bottom = Math.max(...cuts.map((c) => c.y + c.height)) + 2;
    for (const c of cuts) {
      c.x -= full.x - half;
      c.y -= top;
    }
    for (const s of shots) for (const j of Object.values(s.joints)) {
      j[0] = Math.round((j[0] - (full.x - half)) * 10) / 10;
      j[1] = Math.round((j[1] - top) * 10) / 10;
    }
    return { width: half * 2, height: bottom - top, origin: { x: half, y: full.y - top }, scale, shots };
  }

  /** Meshes per part. */
  private layers(character: CharacterData): Map<string, THREE.Mesh[]> {
    const found = new Map<string, THREE.Mesh[]>();
    const order = [...this.registry.slots.map((s) => s.id), 'head', 'prop'];
    this.view.object.traverseVisible((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry.getAttribute('position')?.count) return;
      let id: string | undefined;
      for (let o: THREE.Object3D | null = mesh; o && !id; o = o.parent) {
        if (o.name.startsWith('prop:')) id = 'prop';
        const slot = /^slot:(.+)$/.exec(o.name)?.[1];
        if (slot) id = (slot === 'body' && this.pack.slotOf?.(mesh.name, character)) || slot;
      }
      id ??= 'body';
      found.set(id, [...(found.get(id) ?? []), mesh]);
    });
    return new Map([...found].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)));
  }

  /** Leaves only these meshes to be seen; the others still hide what is behind them, or are gone. */
  private only(keep: ReadonlySet<THREE.Mesh>, others: 'depth' | 'gone'): () => void {
    const undo: (() => void)[] = [];
    this.view.object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || keep.has(mesh)) return;
      if (others === 'gone') {
        const { visible } = mesh;
        mesh.visible = false;
        undo.push(() => (mesh.visible = visible));
        return;
      }
      const before: Hook = mesh.onBeforeRender;
      const after = mesh.onAfterRender;
      mesh.onBeforeRender = function (this: THREE.Object3D, ...args: Parameters<Hook>) {
        before.apply(this, args);
        args[4].colorWrite = false;
      };
      mesh.onAfterRender = function (this: THREE.Object3D, ...args: Parameters<Hook>) {
        after.apply(this, args);
        args[4].colorWrite = true;
      };
      // Drawn first, or what is kept would show through where it was drawn before them.
      const order = mesh.renderOrder;
      mesh.renderOrder = order - 1000;
      undo.push(() => {
        mesh.onBeforeRender = before;
        mesh.onAfterRender = after;
        mesh.renderOrder = order;
      });
    });
    return () => undo.forEach((u) => u());
  }

  private joints(scale: number, full: { x: number; y: number }): Record<string, [number, number]> {
    const out: Record<string, [number, number]> = {};
    const at = new THREE.Vector3();
    const { camera } = this;
    for (const name of JOINTS) {
      const bone = this.view.object.getObjectByName(name);
      if (!bone) continue;
      bone.getWorldPosition(at).applyMatrix4(camera.matrixWorldInverse);
      out[name] = [full.x + at.x * scale, full.y - at.y * scale];
    }
    return out;
  }

  /** `frame` is the part of the `full` window that is drawn: `x`, `y` is where the feet are in it. */
  private shoot(turned: number, scale: number, frame: { x: number; y: number; width: number; height: number }, _full: unknown, line: number): Promise<Uint8Array> {
    const { camera } = this;
    Object.assign(camera, { left: -frame.x / scale, right: (frame.width - frame.x) / scale, top: frame.y / scale, bottom: (frame.y - frame.height) / scale, near: 0.1, far: DISTANCE * 2 });
    camera.updateProjectionMatrix();
    camera.position.set(-Math.sin(turned), 0, Math.cos(turned)).multiplyScalar(DISTANCE);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const light = LIGHT.clone().transformDirection(camera.matrixWorld);
    return this.press.draw(this.scene, camera, frame, 'plate', line, light);
  }

  dispose(): void {
    this.view.dispose();
    this.press.dispose();
  }
}

/** Cuts off the empty border and turns the rows top first. */
function crop(from: Uint8Array, width: number, height: number, left: number, top: number): Cut | null {
  let [x0, x1, y0, y1] = [width, -1, height, -1];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!from[(y * width + x) * 4 + 3]) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    y1 = y;
  }
  if (x1 < 0) return null;
  const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) pixels.set(from.subarray(((y1 - y) * width + x0) * 4, ((y1 - y) * width + x0 + w) * 4), y * w * 4);
  return { x: left + x0, y: top + height - 1 - y1, width: w, height: h, pixels };
}
