/**
 * What stands around the character: a scene (sky, floor, scenery) and loose
 * elements people add. The models come from GLB kits, one file per scene or
 * element group, loaded the first time they are needed.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { StageChoice } from '../../core/renderer';

/** One copy of a model (`kit/Model`), on the floor at `at` (x, z, and height if it isn't 0), in meters. */
export interface PlacedModel {
  model: string;
  at: [x: number, z: number, y?: number];
  /** Degrees around the vertical. */
  turn?: number;
  scale?: number;
}

export interface SceneDef extends StageChoice {
  sky: {
    top: string;
    /** Also the color the floor and scenery fade into. */
    horizon: string;
    /** 0 to 1. */
    clouds?: number;
    stars?: number;
  };
  floor: {
    color: string;
    /** Exactly this color, whatever the light (shadows still fall on it). */
    unlit?: boolean;
    /** How dark shadows on an unlit floor are, 0 to 1. */
    shadow?: number;
    /** Draws patches of a second color. */
    patches?: string;
  };
  /** Meters from the camera where fading into the horizon starts and ends. */
  fade?: [number, number];
  /** Color and strength of the lights compared to the look's own. */
  light?: { color?: string; key?: number; fill?: number };
  /** Farthest the camera can back off, for scenes with walls (default: the look's own). */
  maxDistance?: number;
  place?: PlacedModel[];
  /** Small lights that reach a few meters. */
  lamps?: { at: [number, number, number]; color: string; strength: number }[];
}

export interface ElementDef extends StageChoice {
  /** `kit/Model`. */
  model: string;
  scale?: number;
  turn?: number;
  /** Meters it needs around its foot, for trees that reach out overhead (default: its size). */
  room?: number;
  /** Lights its surroundings. */
  glow?: { color: string; strength: number; height: number };
}

export interface StageSet {
  /** Where a kit's GLB file is. */
  kitUrl(kit: string): string;
  scenes: readonly SceneDef[];
  elements: readonly ElementDef[];
}

/** Where elements go, in the order they were picked: beside the character first, then behind and in front. */
const SPOTS: [number, number][] = [[-0.75, -0.35], [0.75, -0.35], [-0.35, -1.1], [0.95, -1.35], [-1.35, -1], [-1.3, 0.35], [1.3, 0.35], [1.75, -0.7]];

const SKY = {
  vertex: `varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
}`,
  fragment: `varying vec3 vDirection;
uniform vec3 top;
uniform vec3 horizon;
uniform float clouds;
uniform float stars;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 d = normalize(vDirection);
  float up = max(d.y, 0.0);
  vec3 color = mix(horizon, top, 1.0 - pow(1.0 - up, 2.6));
  if (clouds > 0.0 && up > 0.0) {
    vec3 p = vec3(d.xz / (up + 0.25) * 1.6, 3.0);
    float n = 0.55 * noise(p) + 0.28 * noise(p * 2.1) + 0.17 * noise(p * 4.3);
    color = mix(color, vec3(1.0), smoothstep(0.5, 0.78, n) * clouds * smoothstep(0.0, 0.2, up));
  }
  if (stars > 0.0) {
    vec3 cell = floor(d * 90.0);
    vec3 off = fract(d * 90.0) - 0.5;
    float star = step(1.0 - 0.03 * stars, hash(cell)) * smoothstep(0.35, 0.05, length(off));
    color += star * (0.4 + 0.6 * hash(cell + 7.0)) * smoothstep(0.02, 0.25, up);
  }
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`,
};

function sky(def: SceneDef['sky']): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 24),
    new THREE.ShaderMaterial({
      vertexShader: SKY.vertex,
      fragmentShader: SKY.fragment,
      uniforms: {
        top: { value: new THREE.Color(def.top) },
        horizon: { value: new THREE.Color(def.horizon) },
        clouds: { value: def.clouds ?? 0 },
        stars: { value: def.stars ?? 0 },
      },
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  mesh.name = 'sky';
  mesh.renderOrder = -1000; // always there, behind everything
  mesh.frustumCulled = false;
  return mesh;
}

const FLOOR_SIZE = 90;

/** A soft dark spot, for looks whose lights cast no shadow and to ground things where they touch the floor. */
function contactShadow(radius: number, opacity: number): THREE.Mesh {
  const geometry = new THREE.RingGeometry(0, radius, 32, 6).rotateX(-Math.PI / 2);
  const at = geometry.getAttribute('position');
  const colors = new Float32Array(at.count * 4);
  for (let i = 0; i < at.count; i++) {
    const d = Math.hypot(at.getX(i), at.getZ(i)) / radius;
    colors[i * 4 + 3] = opacity * (1 - THREE.MathUtils.smoothstep(d, 0, 1));
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = -1;
  mesh.position.y = 0.006;
  return mesh;
}

/** Patches of a second color, scattered so that the repeat doesn't show. */
function patchTexture(color: string, patches: string): THREE.Texture | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 256);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    const [x, y, r] = [random() * 256, random() * 256, 12 + random() * 34];
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, `${patches}66`);
      g.addColorStop(1, `${patches}00`);
      ctx.fillStyle = g;
      ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(FLOOR_SIZE / 7, FLOOR_SIZE / 7);
  texture.anisotropy = 8;
  return texture;
}

function floor(def: SceneDef['floor']): THREE.Object3D {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE).rotateX(-Math.PI / 2);
  if (def.unlit) {
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: def.color, toneMapped: false })));
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: def.shadow ?? 0.2, toneMapped: false }));
    shadow.position.y = 0.02;
    shadow.receiveShadow = true;
    group.add(shadow);
  } else {
    const map = def.patches ? patchTexture(def.color, def.patches) : null;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial(map ? { map, roughness: 1 } : { color: def.color, roughness: 1 }));
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.position.y = -0.02; // under floor models, which are at 0
  return group;
}

const loader = new GLTFLoader();
const kits = new Map<string, Promise<THREE.Object3D>>();
/** Kits are shared by every renderer on the page and stay loaded. */
function loadKit(url: string): Promise<THREE.Object3D> {
  let pending = kits.get(url);
  if (!pending) {
    pending = loader.loadAsync(url).then((gltf) => {
      gltf.scene.traverse((node) => {
        const material = (node as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (material?.metalness) material.metalness = Math.min(material.metalness, 0.4); // looks without an environment would show it black
      });
      return gltf.scene;
    });
    pending.catch(() => kits.delete(url)); // try again next time
    kits.set(url, pending);
  }
  return pending;
}

/** Copies of the models; several of one model are drawn together. */
async function copies(set: StageSet, placed: readonly PlacedModel[]): Promise<THREE.Object3D> {
  const group = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  const names = [...new Set(placed.map((p) => p.model))];
  const sources = await Promise.all(
    names.map(async (name) => {
      const [kit, model] = name.split('/') as [string, string];
      const source = (await loadKit(set.kitUrl(kit))).children.find((c) => c.name === model);
      if (!source) throw new Error(`No model "${name}"`);
      return source;
    }),
  );
  names.forEach((name, n) => {
    const at = placed
      .filter((p) => p.model === name)
      .map(({ at: [x, z, y = 0], turn = 0, scale = 1 }) =>
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.degToRad(turn)),
          new THREE.Vector3(scale, scale, scale),
        ),
      );
    sources[n]!.updateWorldMatrix(true, true);
    sources[n]!.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const copy = new THREE.InstancedMesh(mesh.geometry, mesh.material, at.length);
      at.forEach((m, i) => copy.setMatrixAt(i, m.clone().multiply(mesh.matrixWorld)));
      copy.castShadow = copy.receiveShadow = true;
      copy.userData.shared = true;
      group.add(copy);
    });
  });
  return group;
}

/** Gives back what a stage made itself; kits stay. */
function dispose(object: THREE.Object3D): void {
  object.removeFromParent();
  object.traverse((node) => {
    if ((node as THREE.InstancedMesh).isInstancedMesh) (node as THREE.InstancedMesh).dispose();
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.shared) return;
    mesh.geometry.dispose();
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
  });
}

export class Stage {
  /** The scene shown now. */
  current: SceneDef | null = null;
  private readonly elements = new Map<string, { object: THREE.Object3D; radius: number }>();
  private sceneObject: THREE.Object3D | null = null;
  private wantedScene: string | null = null;
  private wantedElements: readonly string[] = [];
  private token = 0;

  constructor(
    private readonly scene: THREE.Scene,
    readonly set: StageSet,
    /** Something changed: light it and draw it. */
    private readonly onChange: () => void,
  ) {}

  /** Shows a scene and elements. Unknown ids are left out. Resolves when their models are there. */
  async show(sceneId: string | null, elementIds: readonly string[]): Promise<void> {
    const elements = elementIds.filter((id) => this.set.elements.some((e) => e.id === id));
    const def = this.set.scenes.find((s) => s.id === sceneId) ?? null;
    if ((def?.id ?? null) === this.wantedScene && elements.join() === this.wantedElements.join()) return;
    const sceneChanged = (def?.id ?? null) !== this.wantedScene;
    this.wantedScene = def?.id ?? null;
    this.wantedElements = elements;
    const token = ++this.token;
    if (sceneChanged) this.showScene(def);
    for (const [id, { object }] of this.elements) {
      if (elements.includes(id)) continue;
      dispose(object);
      this.elements.delete(id);
    }
    this.arrange();
    this.onChange();
    await Promise.all([sceneChanged && def ? this.addScenery(def) : null, ...elements.map((id) => this.addElement(id))]);
    if (token === this.token) this.onChange();
  }

  /** Sky, floor and light come at once; the scenery follows when it is loaded. */
  private showScene(def: SceneDef | null): void {
    if (this.sceneObject) dispose(this.sceneObject);
    this.sceneObject = null;
    this.current = def;
    this.scene.fog = null;
    if (!def) return;
    const group = new THREE.Group();
    group.name = 'scene';
    group.add(sky(def.sky), floor(def.floor), contactShadow(0.42, 0.42));
    for (const lamp of def.lamps ?? []) {
      const light = new THREE.PointLight(lamp.color, lamp.strength, 9);
      light.position.set(...lamp.at);
      group.add(light);
    }
    const [near, far] = def.fade ?? [9, 40];
    this.scene.fog = new THREE.Fog(def.sky.horizon, near, far);
    this.sceneObject = group;
    this.scene.add(group);
  }

  private async addScenery(def: SceneDef): Promise<void> {
    if (!def.place?.length) return;
    const scenery = await copies(this.set, def.place);
    if (this.current !== def || !this.sceneObject || this.sceneObject.getObjectByName('scenery')) return dispose(scenery);
    scenery.name = 'scenery';
    this.sceneObject.add(scenery);
    this.onChange();
  }

  private async addElement(id: string): Promise<void> {
    const def = this.set.elements.find((e) => e.id === id);
    if (!def || this.elements.has(id)) return;
    const model = await copies(this.set, [{ model: def.model, at: [0, 0], turn: def.turn, scale: def.scale }]);
    if (this.elements.has(id) || !this.wantedElements.includes(id)) return dispose(model);
    const object = new THREE.Group();
    object.name = `element:${id}`;
    object.add(model);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    if (!def.room) model.position.set(-(box.min.x + box.max.x) / 2, 0, -(box.min.z + box.max.z) / 2);
    const radius = def.room ?? Math.max(size.x, size.z) / 2;
    const shadow = contactShadow(1, 0.35);
    shadow.scale.set(def.room ?? size.x * 0.68, 1, def.room ?? size.z * 0.68);
    object.add(shadow);
    if (def.glow) {
      const light = new THREE.PointLight(def.glow.color, def.glow.strength, 5);
      light.position.y = def.glow.height;
      object.add(light);
    }
    this.elements.set(id, { object, radius });
    this.scene.add(object);
    this.arrange();
    this.onChange();
  }

  /** Puts elements on their spots, each moved out until it stands free of the character and the ones before it. */
  private arrange(): void {
    const taken = [{ x: 0, z: 0, radius: 0.55 }];
    this.wantedElements.forEach((id, i) => {
      const element = this.elements.get(id);
      if (!element) return;
      const [x, z] = SPOTS[i % SPOTS.length]!;
      const { radius } = element;
      let reach = 1;
      const free = () => taken.every((t) => Math.hypot(t.x - x * reach, t.z - z * reach) >= (t.radius + radius) * 0.9);
      while (!free() && reach < 12) reach += 0.1;
      element.object.position.set(x * reach, 0, z * reach);
      taken.push({ x: x * reach, z: z * reach, radius });
    });
  }

  dispose(): void {
    this.token++;
    if (this.sceneObject) dispose(this.sceneObject);
    for (const { object } of this.elements.values()) dispose(object);
    this.elements.clear();
    this.sceneObject = null;
    this.current = null;
    this.wantedScene = null;
    this.wantedElements = [];
  }
}
