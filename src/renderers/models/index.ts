/**
 * Shows finished 3D models exactly as their files have them: own size, own
 * skeleton, own animations. Nothing is fitted to the maker's bodies, so
 * nothing of the maker's (clothes, clips, faces) works on them either.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, type ViewOptionKey, type ViewOptions } from '../../core/options';
import type { Credit } from '../../core/model';
import type { CharacterRenderer } from '../../core/renderer';

export { readGlb, type GlbInfo } from './glb';

/** The clip a model rests in: one that sounds like standing, or its first. */
export const restingClip = (names: readonly string[]): string | null => names.find((n) => /idle|ready|stand|breath/i.test(n)) ?? names[0] ?? null;

const FOV = 28;

export class ModelRenderer implements CharacterRenderer {
  readonly kind = 'models';
  readonly poses = false;
  readonly viewOptions: readonly ViewOptionKey[] = ['speed', 'rotate', 'rotateSpeed', 'wireframe', 'brightness', 'background'];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  private readonly lights = [new THREE.HemisphereLight(0xffffff, 0xb8b8c4, 2.2), new THREE.DirectionalLight(0xffffff, 1.6)];
  private renderer: THREE.WebGLRenderer | null = null;
  private controls: OrbitControls | null = null;
  private observer: ResizeObserver | null = null;
  private container: HTMLElement | null = null;
  private model: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private action: THREE.AnimationAction | null = null;
  private box = new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1.7, 0.5));
  private view: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };
  private animations = new Map<string, THREE.AnimationClip>();
  private by: Credit | null = null;
  private loading = 0;
  private frame = 0;
  private time = 0;
  private close = false;
  /** Names of the shown model's own animations. */
  clips: readonly string[] = [];

  constructor() {
    this.lights[1]!.position.set(1, 2, 3);
    this.scene.add(...this.lights);
  }

  /** Puts a GLB on stage. False when another one was asked for meanwhile. */
  async show(data: ArrayBuffer, by: Credit | null = null): Promise<boolean> {
    const turn = ++this.loading;
    const { scene, animations } = await new GLTFLoader().parseAsync(data, '');
    if (turn !== this.loading) {
      release(scene);
      return false;
    }
    this.clear();
    this.by = by;
    this.model = scene;
    this.scene.add(scene);
    scene.traverse((o) => (o.frustumCulled = false)); // bones move shapes past their resting bounds
    this.mixer = new THREE.AnimationMixer(scene);
    this.animations = new Map(animations.map((clip) => [clip.name, clip]));
    this.clips = [...this.animations.keys()];
    this.play(restingClip(this.clips));
    this.mixer.update(0);
    this.measure();
    this.applyOptions();
    this.focus(this.close ? 'head' : 'body');
    return true;
  }

  credit(): Credit | null {
    return this.by;
  }

  /** Repeats one of the model's own animations; null stands still as the file has it. */
  play(name: string | null): void {
    const clip = name === null ? undefined : this.animations.get(name);
    this.mixer?.stopAllAction();
    this.action = clip ? this.mixer!.clipAction(clip).play() : null;
    this.draw();
  }
  get playing(): string | null {
    return this.action?.getClip().name ?? null;
  }

  /** The character has no part in this view. */
  async render(): Promise<void> {
    this.draw();
  }

  mount(container: HTMLElement): void {
    this.container = container;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = 'cd-canvas-3d';
    container.appendChild(renderer.domElement);
    const controls = (this.controls = new OrbitControls(this.camera, renderer.domElement));
    controls.enablePan = false;
    controls.addEventListener('change', () => this.draw());
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.focus('body');
    this.applyOptions();
    this.resize();
  }

  resize(): void {
    const { clientWidth: w = 0, clientHeight: h = 0 } = this.container ?? {};
    if (!w || !h) return;
    this.renderer?.setSize(w, h);
    const shape = this.camera.aspect;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Narrow windows need more distance to fit the arms.
    if ((shape < 1) !== (this.camera.aspect < 1) || this.camera.aspect < 1) this.focus(this.close ? 'head' : 'body');
    this.draw();
  }

  /** Whatever size a model has, it fills the view. */
  focus(on: 'head' | 'body'): void {
    this.close = on === 'head';
    const size = this.box.getSize(new THREE.Vector3());
    const target = this.box.getCenter(new THREE.Vector3());
    let height = Math.max(size.y, Math.max(size.x, size.z) / Math.min(this.camera.aspect, 1.4)) * 1.12;
    if (this.close) {
      height = size.y * 0.42;
      target.y = this.box.max.y - size.y * 0.19;
    }
    const distance = height / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)) + (this.close ? 0 : size.z / 2);
    this.camera.near = distance / 100;
    this.camera.far = distance * 20;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(target).add(new THREE.Vector3(0, 0, distance));
    this.camera.lookAt(target);
    if (this.controls) {
      this.controls.target.copy(target);
      this.controls.minDistance = distance * 0.12;
      this.controls.maxDistance = distance * 3;
      this.controls.update();
    }
    this.draw();
  }

  setOptions(options: Partial<ViewOptions>): void {
    this.view = mergeViewOptions(this.view, options);
    this.applyOptions();
  }

  async exportImage(): Promise<Blob> {
    this.paint();
    return new Promise((resolve, reject) => this.renderer!.domElement.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the picture is empty'))), 'image/png'));
  }

  dispose(): void {
    this.loading++;
    cancelAnimationFrame(this.frame);
    this.clear();
    this.observer?.disconnect();
    this.controls?.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
    this.renderer = this.controls = null;
  }

  private applyOptions(): void {
    const { speed, brightness, rotate, rotateSpeed, background, wireframe } = this.view;
    if (this.mixer) this.mixer.timeScale = speed;
    this.lights[0]!.intensity = 2.2 * brightness;
    this.lights[1]!.intensity = 1.6 * brightness;
    this.scene.background = background ? new THREE.Color(background) : null;
    this.model?.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat()) (m as THREE.MeshBasicMaterial).wireframe = wireframe !== 'off';
    });
    if (this.controls) Object.assign(this.controls, { autoRotate: rotate, autoRotateSpeed: 4 * rotateSpeed });
    this.draw();
  }

  private measure(): void {
    this.model!.updateMatrixWorld(true);
    const box = new THREE.Box3();
    this.model!.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      // As its bones hold it: the plain shape can have another size.
      if (mesh.isSkinnedMesh) mesh.computeBoundingBox();
      const own = mesh.isSkinnedMesh ? mesh.boundingBox! : (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox!);
      box.union(own.clone().applyMatrix4(mesh.matrixWorld));
    });
    if (!box.isEmpty()) this.box = box;
  }

  private clear(): void {
    this.mixer?.stopAllAction();
    if (this.model) {
      this.scene.remove(this.model);
      release(this.model);
    }
    this.model = this.mixer = this.action = null;
    this.animations = new Map();
    this.clips = [];
    this.by = null;
  }

  /** Draws once, and goes on while something moves. */
  private draw(): void {
    if (this.frame || !this.renderer) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      const dt = Math.min(0.1, (now - this.time) / 1000);
      this.time = now;
      this.mixer?.update(dt);
      this.controls?.update();
      this.paint();
      if (this.action || this.view.rotate) this.draw();
    });
  }

  private paint(): void {
    this.renderer?.render(this.scene, this.camera);
  }
}

function release(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    mesh.geometry?.dispose();
    if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
    for (const material of [mesh.material ?? []].flat()) {
      for (const value of Object.values(material)) if ((value as THREE.Texture | null)?.isTexture) (value as THREE.Texture).dispose();
      material.dispose();
    }
  });
}
