import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PartRegistry } from '../../core/registry';
import type { CharacterRenderer } from '../../core/renderer';
import type { CharacterData, PartId, SlotId, TintChannelId } from '../../core/types';
import type { BuildContext, GltfBinding, MaterialOptions, ThreeBinding, ThreePack } from './types';

export interface ThreeRendererOptions {
  /** Let the user orbit the camera with mouse/touch (default true). */
  controls?: boolean;
  /** Scene background color; omit for transparent. */
  background?: string;
}

interface SlotEntry {
  key: string;
  object: THREE.Object3D;
}

/**
 * Renders a character from a ThreePack: one Object3D per equipped slot,
 * keyed by the same part ids as the 2D pack. Tint channels live on
 * `material.userData.tintChannel`, so recoloring never rebuilds geometry.
 */
export class ThreeRenderer implements CharacterRenderer {
  readonly kind = 'three';
  private renderer: THREE.WebGLRenderer | null = null;
  private controls: OrbitControls | null = null;
  private observer: ResizeObserver | null = null;
  private container: HTMLElement | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly root = new THREE.Group();
  private readonly slots = new Map<SlotId, SlotEntry>();
  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private loader: GLTFLoader | null = null;
  private readonly cameraTarget: THREE.Vector3;
  private token = 0;
  private frameRequested = false;

  constructor(
    readonly registry: PartRegistry,
    readonly pack: ThreePack,
    private readonly options: ThreeRendererOptions = {},
  ) {
    const cam = pack.camera ?? { position: [0, 1.35, 3.6], target: [0, 1.25, 0], fov: 30 };
    this.camera = new THREE.PerspectiveCamera(cam.fov ?? 30, 1, 0.05, 50);
    this.camera.position.set(...cam.position);
    this.camera.lookAt(new THREE.Vector3(...cam.target));
    this.scene.add(this.root);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a9a, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(1.5, 3, 2.5);
    this.scene.add(key);
    if (options.background) this.scene.background = new THREE.Color(options.background);
    this.cameraTarget = new THREE.Vector3(...cam.target);
  }

  mount(container: HTMLElement): void {
    this.container = container;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'cd-canvas-3d';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    if (this.options.controls !== false) {
      const controls = new OrbitControls(this.camera, renderer.domElement);
      controls.target.copy(this.cameraTarget);
      controls.enablePan = false;
      controls.minDistance = 1.5;
      controls.maxDistance = 8;
      controls.addEventListener('change', () => this.requestFrame());
      controls.update();
      this.controls = controls;
    }

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
  }

  resize(): void {
    if (!this.renderer || !this.container) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestFrame();
  }

  async render(character: CharacterData): Promise<void> {
    const token = ++this.token;
    const wanted = new Map<SlotId, { part: PartId; key: string; binding: ThreeBinding }>();
    for (const slot of this.registry.slots) {
      const part = character.parts[slot.id];
      const binding = part ? this.pack.parts[part] : undefined;
      if (!part || !binding) continue;
      const variant = binding.variantsBy ? (character.parts[binding.variantsBy] ?? '') : '';
      wanted.set(slot.id, { part, key: `${part}|${variant}`, binding });
    }

    // Build what changed. Builds are async for glTF, so check the token after.
    const built = new Map<SlotId, SlotEntry>();
    for (const [slot, want] of wanted) {
      if (this.slots.get(slot)?.key === want.key) continue;
      const object = await this.build(want.binding, character);
      if (token !== this.token) {
        disposeObject(object);
        for (const entry of built.values()) disposeObject(entry.object);
        return;
      }
      object.name = `slot:${slot}`;
      built.set(slot, { key: want.key, object });
    }

    for (const [slot, entry] of this.slots) {
      if (!wanted.has(slot) || built.has(slot)) {
        this.root.remove(entry.object);
        disposeObject(entry.object);
        this.slots.delete(slot);
      }
    }
    for (const [slot, entry] of built) {
      this.root.add(entry.object);
      this.slots.set(slot, entry);
    }

    this.applyTints(character);
    this.requestFrame();
  }

  exportImage(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.renderer) return reject(new Error('Renderer is not mounted'));
      this.renderer.render(this.scene, this.camera);
      this.renderer.domElement.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))));
    });
  }

  dispose(): void {
    this.token++;
    this.observer?.disconnect();
    this.controls?.dispose();
    for (const entry of this.slots.values()) disposeObject(entry.object);
    this.slots.clear();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    this.renderer = null;
    this.container = null;
  }

  private requestFrame(): void {
    if (this.frameRequested || !this.renderer) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.renderer?.render(this.scene, this.camera);
    });
  }

  private applyTints(character: CharacterData): void {
    this.root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const material of asArray(mesh.material)) {
        const channel = material.userData.tintChannel as TintChannelId | undefined;
        if (!channel || !('color' in material)) continue;
        const hex = character.tints[channel] ?? this.registry.channel(channel)?.default;
        if (!hex) continue;
        const shade = (material.userData.shade as number | undefined) ?? 1;
        (material.color as THREE.Color).set(hex).multiplyScalar(shade);
      }
    });
  }

  private async build(binding: ThreeBinding, character: CharacterData): Promise<THREE.Object3D> {
    if (binding.kind === 'procedural') return binding.build(this.context(character));
    return this.buildGltf(binding, character);
  }

  private context(character: CharacterData): BuildContext {
    return {
      character,
      material: (channel: TintChannelId | null, options: MaterialOptions = {}) => {
        const params = {
          color: new THREE.Color(options.color ?? '#ffffff'),
          transparent: options.opacity !== undefined,
          opacity: options.opacity ?? 1,
          side: THREE.DoubleSide,
        };
        const material = options.unlit ? new THREE.MeshBasicMaterial(params) : new THREE.MeshToonMaterial(params);
        if (channel) {
          material.userData.tintChannel = channel;
          material.userData.shade = options.shade ?? 1;
        }
        return material;
      },
    };
  }

  /** Loads a glTF node and tags its materials with tint channels. Untested until real models exist. */
  private async buildGltf(binding: GltfBinding, character: CharacterData): Promise<THREE.Object3D> {
    const variantKey = binding.variantsBy ? character.parts[binding.variantsBy] : null;
    const source = (variantKey && binding.variants?.[variantKey]) || binding;
    this.loader ??= new GLTFLoader();
    let pending = this.gltfCache.get(source.url);
    if (!pending) {
      pending = this.loader.loadAsync(source.url);
      this.gltfCache.set(source.url, pending);
    }
    const gltf = await pending;
    const template = source.node ? gltf.scene.getObjectByName(source.node) : gltf.scene;
    if (!template) throw new Error(`Node "${source.node}" not found in ${source.url}`);
    const object = template.clone(true);
    // Clones share geometry with the cached file, so disposeObject must leave it alone.
    object.userData.sharedGeometry = true;
    object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = asArray(mesh.material).map((m) => {
        const copy = m.clone();
        const channel = binding.materials?.[m.name];
        if (channel) copy.userData.tintChannel = channel;
        return copy;
      });
      mesh.material = Array.isArray(mesh.material) ? materials : materials[0]!;
    });
    return object;
  }
}

function asArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

function disposeObject(object: THREE.Object3D): void {
  const sharedGeometry = object.userData.sharedGeometry === true;
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!sharedGeometry) mesh.geometry?.dispose();
    for (const material of asArray(mesh.material)) material.dispose();
  });
}
