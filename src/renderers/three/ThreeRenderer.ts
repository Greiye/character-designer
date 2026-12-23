import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PartRegistry } from '../../core/registry';
import type { CharacterRenderer } from '../../core/renderer';
import type { CharacterData, PartId, SlotId, TintChannelId } from '../../core/types';
import {
  VIEW_OPTION_GROUPS,
  defaultViewOptions,
  hiddenSlots,
  mergeViewOptions,
  visibleCharacter,
  type ViewOptionGroupId,
  type ViewOptions,
  type ViewOptionsPatch,
  type ViewQuality,
} from '../../core/view-options';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SpringBones, markSpringBones } from './springs';
import type { BuildContext, GltfBinding, LiveState, MaterialOptions, ThreeBinding, ThreePack } from './types';

export interface ThreeRendererOptions {
  /** Let the user orbit the camera with mouse/touch (default true). */
  controls?: boolean;
  /** Scene background color; omit for transparent. */
  background?: string;
  /**
   * Spring physics on hair and dangling accessories (default true). With
   * 'camera', orbiting the camera swings them as if the character turned
   * (the maker); with 'world', they react to the character moving in the
   * scene (games: call `updateSprings` from your own loop when the
   * character lives in your scene).
   */
  springs?: boolean | 'camera' | 'world';
}

/** Wind at strength 1, m/s². */
const WIND = 10;
/** Most pixels drawn per CSS pixel, and the shadow map's share of its full size. */
const QUALITY: Record<ViewQuality, { pixels: number; shadow: number }> = {
  low: { pixels: 1, shadow: 0.25 },
  medium: { pixels: 1.5, shadow: 0.5 },
  high: { pixels: 2, shadow: 1 },
};

/** A light as the pack set it up; the view options work from this. */
interface LightBase {
  light: THREE.Light;
  intensity: number;
  position: THREE.Vector3;
  castShadow: boolean;
  shadowSize: number;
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
  readonly optionGroups: readonly ViewOptionGroupId[];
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
  private readonly anchors = new Map<string, THREE.Object3D>();
  private faceCanvas: HTMLCanvasElement | null = null;
  private faceTexture: THREE.CanvasTexture | null = null;
  private faceMat: THREE.Material | null = null;
  private bodyCanvas: HTMLCanvasElement | null = null;
  private bodyTexture: THREE.CanvasTexture | null = null;
  private bodyMat: THREE.Material | null = null;
  private faceKey = '';
  private readonly paintCache = new Map<string, Promise<CanvasImageSource | null>>();
  private expressionOverride: string | null = null;
  private last: CharacterData | null = null;
  /** Spring bones under the character root. */
  readonly springs: SpringBones;
  private springFrame = 0;
  private springIdle = 0;
  private springTime = 0;
  /** Plays the pack's clips on the body's bones. */
  readonly mixer: THREE.AnimationMixer;
  private idleAction: THREE.AnimationAction | null = null;
  private currentAction: THREE.AnimationAction | null = null;
  private readonly motions = new Set<{ step: (dt: number, elapsed: number) => boolean; elapsed: number; done: () => void }>();
  private clips: Record<string, THREE.AnimationClip> = {};
  private closeUp = false;
  /** Eye height of the current body over the pack's default one. */
  private headLift = 0;
  private closeUpLift = 0;
  private faceState: { mouth?: string | null; blink?: number } = {};
  private view: ViewOptions = defaultViewOptions();
  private hidden: SlotId[] = [];
  private readonly wind = new THREE.Vector3();
  private lights: LightBase[] = [];
  private environment = 1;
  /** The pack's or the caller's own background. */
  private backdrop: THREE.Scene['background'] = null;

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
    if (!pack.setup) {
      this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a9a, 1.6));
      const key = new THREE.DirectionalLight(0xffffff, 1.8);
      key.position.set(1.5, 3, 2.5);
      this.scene.add(key);
    }
    if (options.background) this.scene.background = new THREE.Color(options.background);
    this.cameraTarget = new THREE.Vector3(...cam.target);
    this.springs = new SpringBones(this.root);
    this.mixer = new THREE.AnimationMixer(this.root);
    this.springs.colliders = pack.springColliders ?? [];
    this.springs.groupOf = (joint) => this.springGroup(joint);
    this.optionGroups = pack.optionGroups ?? VIEW_OPTION_GROUPS.map((g) => g.id).filter((id) => id !== 'detail');
    for (const [name, def] of Object.entries(pack.anchors ?? {})) {
      const anchor = new THREE.Group();
      anchor.name = `anchor:${name}`;
      anchor.position.set(...def.position);
      if (def.rotation) anchor.rotation.set(...def.rotation);
      anchor.userData.rest = { position: anchor.position.clone(), quaternion: anchor.quaternion.clone(), bone: def.bone };
      this.root.add(anchor);
      this.anchors.set(name, anchor);
    }
  }

  /** An attach point from the pack (e.g. `crown`, `neck`), for games to parent their own objects to. */
  anchor(name: string): THREE.Object3D | undefined {
    return this.anchors.get(name);
  }

  /** The character's root object, e.g. to add it to a game scene instead of this renderer's. */
  get object(): THREE.Object3D {
    return this.root;
  }

  /**
   * Show another expression without changing the character (games use this
   * for reactions). `null` goes back to the character's own expression.
   */
  async setExpression(expression: string | null): Promise<void> {
    this.expressionOverride = expression;
    if (this.last) await this.refreshFace(this.last);
    this.requestFrame();
  }

  /**
   * Talking and blinking on top of the expression: `mouth` is a viseme
   * (`closed`, `a`, `e`, `o`, or `rest` for the expression's own mouth),
   * `blink` 0 to 1. `FaceAnimator` drives this.
   */
  async setFaceState(state: { mouth?: string | null; blink?: number }): Promise<void> {
    this.faceState = { ...this.faceState, ...state };
    if (this.last) await this.refreshFace(this.last);
    this.requestFrame();
  }

  /** Moves the camera to a close-up of the head, or back to the whole figure. */
  focus(on: 'head' | 'body'): void {
    const cam = this.pack.camera;
    const view = on === 'head' ? cam?.head : cam;
    if (!view) return;
    this.closeUp = on === 'head';
    this.closeUpLift = this.closeUp ? this.headLift : 0;
    const lift = new THREE.Vector3(0, this.closeUpLift, 0);
    const target = new THREE.Vector3(...view.target).add(lift);
    this.camera.position.set(...view.position).add(lift);
    if (this.controls) {
      this.controls.target.copy(target);
      this.controls.update();
    } else this.camera.lookAt(target);
    this.requestFrame();
  }

  /**
   * Changes how the character is shown: motion, physics, wind, hidden slots,
   * light, camera, background and quality. Never changes the character. What
   * the patch leaves out stays as it is.
   */
  setOptions(options: ViewOptionsPatch): void {
    const before = this.view;
    this.view = mergeViewOptions(before, options);
    this.applyView();
    if (JSON.stringify(before.show) !== JSON.stringify(this.view.show) && this.last) void this.render(this.last);
    else if (before.motion.blink !== this.view.motion.blink && this.last) void this.refreshFace(this.last);
    this.requestFrame();
    if (this.renderer) this.loop(); // until everything has settled into the new settings
  }

  private applyView(): void {
    const { motion, hair, cloth, wind, light, camera, background, quality, detail, show } = this.view;
    this.hidden = hiddenSlots(this.registry, show);
    this.mixer.timeScale = motion.speed;
    if (this.idleAction) this.idleAction.timeScale = motion.idle ? 1 : 0;

    const from = THREE.MathUtils.degToRad(wind.direction);
    this.wind.set(-Math.sin(from), 0, -Math.cos(from)).multiplyScalar(wind.on ? wind.strength * WIND : 0);
    this.springs.wind.copy(this.wind);
    this.springs.tuning.set('hair', { enabled: hair.physics, bounce: hair.bounce });
    this.springs.tuning.set('cloth', { enabled: cloth.physics, bounce: cloth.looseness });
    this.springs.tuning.set('body', { enabled: cloth.physics, bounce: 1, wind: 0 });
    this.pack.applyOptions?.(this.root, { options: this.view, wind: this.wind });

    const turn = THREE.MathUtils.degToRad(light.direction);
    for (const base of this.lights) {
      base.light.intensity = base.intensity * light.brightness;
      if (!(base.light instanceof THREE.DirectionalLight)) continue;
      const pivot = base.light.target.position;
      base.light.position.copy(base.position).sub(pivot).applyAxisAngle(UP, turn).add(pivot);
      base.light.castShadow = base.castShadow && detail.shadows;
      const size = Math.round(base.shadowSize * QUALITY[quality.level].shadow);
      const { shadow } = base.light;
      if (shadow.mapSize.x !== size) {
        shadow.mapSize.set(size, size);
        shadow.map?.dispose(); // made again at the new size
        shadow.map = null;
      }
    }
    this.scene.environmentIntensity = this.environment * light.brightness;

    this.camera.zoom = camera.zoom;
    this.camera.updateProjectionMatrix();
    if (this.controls) {
      this.controls.autoRotate = camera.autoRotate;
      this.controls.autoRotateSpeed = 2 * camera.rotateSpeed;
    }
    if (this.renderer) {
      this.scene.background = background.custom ? new THREE.Color(background.color) : this.backdrop;
      const pixels = Math.min(window.devicePixelRatio || 1, QUALITY[quality.level].pixels);
      if (this.renderer.getPixelRatio() !== pixels) this.renderer.setPixelRatio(pixels);
    }
  }

  /** Hair and clothes have their own physics settings; soft body bones follow the clothes' switch only. */
  private springGroup(joint: THREE.Object3D): string {
    for (let node: THREE.Object3D | null = joint; node; node = node.parent) {
      if (node.userData.springGroup) return node.userData.springGroup as string;
      // The nearest slot counts: accessories hang from bones, inside the body's slot.
      const slot = /^slot:(.+)/.exec(node.name)?.[1];
      if (slot) return slot === 'hair' || slot === 'body' ? slot : 'cloth';
    }
    return 'cloth';
  }

  /** Redraws the face for the current expression, viseme and blink. */
  private async refreshFace(data: CharacterData): Promise<void> {
    const character = visibleCharacter(data, this.hidden);
    await this.updateFace(character, this.token);
    await this.pack.update?.(this.root, character, this.liveState(character));
  }

  private liveState(character: CharacterData): LiveState {
    return {
      expression: this.expressionOverride ?? character.face?.expression ?? null,
      mouth: this.faceState.mouth ?? null,
      blink: this.blink,
      hidden: this.hidden,
    };
  }

  private get blink(): number {
    return this.view.motion.blink ? (this.faceState.blink ?? 0) : 0;
  }

  mount(container: HTMLElement): void {
    this.container = container;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'cd-canvas-3d';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.pack.setup?.(this.scene, renderer, this.camera);
    this.environment = this.scene.environmentIntensity;
    this.backdrop = this.scene.background;
    this.lights = [];
    this.scene.traverse((node) => {
      if (!(node instanceof THREE.Light)) return;
      const shadowSize = node instanceof THREE.DirectionalLight ? node.shadow.mapSize.x : 0;
      this.lights.push({ light: node, intensity: node.intensity, position: node.position.clone(), castShadow: node.castShadow, shadowSize });
    });

    if (this.options.controls !== false) {
      const controls = new OrbitControls(this.camera, renderer.domElement);
      controls.target.copy(this.cameraTarget);
      controls.enablePan = false;
      controls.minDistance = this.pack.camera?.minDistance ?? 1.5;
      controls.maxDistance = 8;
      controls.addEventListener('change', () => {
        this.requestFrame();
        this.kickSprings();
      });
      controls.update();
      this.controls = controls;
    }

    this.applyView();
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

  async render(data: CharacterData): Promise<void> {
    const token = ++this.token;
    this.last = data;
    const character = visibleCharacter(data, this.hidden);
    const wanted = new Map<SlotId, { part: PartId; key: string; binding: ThreeBinding }>();
    for (const slot of this.registry.slots) {
      const part = character.parts[slot.id];
      const binding = part ? this.pack.parts[part] : undefined;
      if (!part || !binding) continue;
      const variant = binding.variantsBy ? (character.parts[binding.variantsBy] ?? '') : '';
      wanted.set(slot.id, { part, key: `${part}|${variant}`, binding });
    }

    // Build what changed. Builds are async for glTF, so check the token after.
    const built = new Map<SlotId, SlotEntry & { binding: ThreeBinding }>();
    for (const [slot, want] of wanted) {
      if (this.slots.get(slot)?.key === want.key) continue;
      const object = await this.build(want.binding, character);
      if (token !== this.token) {
        disposeObject(object);
        for (const entry of built.values()) disposeObject(entry.object);
        return;
      }
      object.name = `slot:${slot}`;
      built.set(slot, { key: want.key, object, binding: want.binding });
    }

    // Anchors on bones of a body that is going away go back to the root first.
    const leaving = [...this.slots].filter(([slot]) => !wanted.has(slot) || built.has(slot)).map(([, e]) => e.object);
    let rigChanged = false;
    for (const anchor of this.anchors.values()) {
      if (leaving.some((object) => isInside(anchor, object))) {
        this.restAnchor(anchor);
        rigChanged = true;
      }
    }
    for (const [slot, entry] of this.slots) {
      if (!wanted.has(slot) || built.has(slot)) {
        entry.object.parent?.remove(entry.object);
        disposeObject(entry.object);
        this.slots.delete(slot);
      }
    }
    for (const [slot, entry] of built) {
      const anchor = 'anchor' in entry.binding && entry.binding.anchor ? this.anchors.get(entry.binding.anchor) : undefined;
      (anchor ?? this.root).add(entry.object);
      this.slots.set(slot, { key: entry.key, object: entry.object });
    }

    if ([...built.values()].some((e) => e.object.getObjectByProperty('isBone', true))) rigChanged = true;
    if (rigChanged) this.bindRig(character);
    if (built.size) {
      this.springs.rebuild();
      this.kickSprings();
    }
    // Live packs add their meshes here, so tints go on afterwards.
    await this.pack.update?.(this.root, character, this.liveState(character));
    if (token !== this.token) return;
    this.pack.applyOptions?.(this.root, { options: this.view, wind: this.wind });
    this.applyTints(character);
    await this.updateFace(character, token);
    this.requestFrame();
  }

  /**
   * Plays one of the pack's clips (`jump`, `attack`, `hit`, `cheer`,
   * `talk`...) once, blending in and back to the idle clip. Resolves when
   * it ends. Unknown names resolve at once.
   */
  play(name: string, fade = 0.15): Promise<void> {
    const clip = this.clips[name];
    if (!clip || !this.root.getObjectByName('hips')) return Promise.resolve();
    const action = this.mixer.clipAction(clip);
    const previous = this.currentAction ?? this.idleAction;
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    if (previous && previous !== action) previous.crossFadeTo(action, fade, false);
    this.currentAction = action;
    this.loop();
    return new Promise((resolve) => {
      const onFinish = (event: { action: THREE.AnimationAction }) => {
        if (event.action !== action) return;
        this.mixer.removeEventListener('finished', onFinish);
        if (this.currentAction === action) {
          this.currentAction = null;
          if (this.idleAction) {
            this.idleAction.reset().play();
            action.crossFadeTo(this.idleAction, fade, false);
          } else action.fadeOut(fade);
        }
        resolve();
      };
      this.mixer.addEventListener('finished', onFinish);
    });
  }

  /**
   * Advances animation and springs by `dt` seconds, for games that put
   * `object` in their own scene and render it themselves.
   */
  update(dt: number, frame?: THREE.Object3D): void {
    this.mixer.update(dt);
    this.updateSprings(dt, frame);
  }

  /** Puts an anchor back on the root at its pack position. */
  private restAnchor(anchor: THREE.Object3D): void {
    const rest = anchor.userData.rest as { position: THREE.Vector3; quaternion: THREE.Quaternion } | undefined;
    this.root.add(anchor);
    if (rest) {
      anchor.position.copy(rest.position);
      anchor.quaternion.copy(rest.quaternion);
    }
  }

  /** New body: hang anchors on its bones (it is in its bind pose now) and start the idle clip. */
  private bindRig(character: CharacterData): void {
    const rig = this.pack.rig?.(character);
    this.clips = rig?.animations ?? this.pack.animations ?? {};
    // The close-up is set up for the pack's default body; follow a shorter or taller one.
    const eyes = this.pack.anchors?.eyes?.position[1];
    this.headLift = eyes === undefined ? 0 : (rig?.anchors?.eyes?.[1] ?? eyes) - eyes;
    if (this.closeUp && this.headLift !== this.closeUpLift) {
      const move = this.headLift - this.closeUpLift;
      this.closeUpLift = this.headLift;
      this.camera.position.y += move;
      if (this.controls) this.controls.target.y += move;
    }
    for (const [name, position] of Object.entries(rig?.anchors ?? {})) {
      const rest = this.anchors.get(name)?.userData.rest as { position: THREE.Vector3 } | undefined;
      rest?.position.set(...position);
    }
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.idleAction = null;
    this.currentAction = null;
    this.root.updateMatrixWorld(true);
    for (const anchor of this.anchors.values()) {
      const boneName = (anchor.userData.rest as { bone?: string } | undefined)?.bone;
      if (!boneName) continue;
      this.restAnchor(anchor);
      const bone = this.root.getObjectByName(boneName);
      if (bone && (bone as THREE.Bone).isBone) {
        this.root.updateMatrixWorld(true);
        bone.attach(anchor);
      }
    }
    const idle = this.pack.idleAnimation ? this.clips[this.pack.idleAnimation] : undefined;
    if (idle && this.root.getObjectByName('hips')) {
      this.idleAction = this.mixer.clipAction(idle);
      this.idleAction.timeScale = this.view.motion.idle ? 1 : 0;
      this.idleAction.play();
      this.loop();
    }
  }

  /**
   * Steps the spring bones by `dt` seconds, for games that put `object` in
   * their own scene and render it themselves. Inertia is measured in world
   * space unless you pass another `frame`.
   */
  updateSprings(dt: number, frame?: THREE.Object3D): boolean {
    const swaying = this.springs.update(dt, frame);
    return (this.pack.simulate?.(this.root, dt, frame) ?? false) || swaying;
  }

  /**
   * Runs `step(dt, elapsed)` every frame (seconds) until it returns false,
   * with springs and rendering, e.g. to move `object` for a jump or a hit
   * and watch the hair react. Resolves when it finishes.
   */
  animate(step: (dt: number, elapsed: number) => boolean): Promise<void> {
    return new Promise((resolve) => {
      this.motions.add({ step, elapsed: 0, done: resolve });
      this.loop();
    });
  }

  private get hasPhysics(): boolean {
    return this.springs.count > 0 || !!this.pack.simulate;
  }

  /** Runs the frame loop while motions play and until hair and accessories settle. */
  private kickSprings(): void {
    if ((this.options.springs === false || !this.hasPhysics) && !this.idleAction) return;
    this.loop();
  }

  private loop(): void {
    if (!this.renderer) return;
    this.springIdle = 0;
    if (this.springFrame) return;
    this.springTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - this.springTime) / 1000);
      this.springTime = now;
      for (const motion of [...this.motions]) {
        motion.elapsed += dt;
        if (!motion.step(dt, motion.elapsed)) {
          this.motions.delete(motion);
          motion.done();
        }
      }
      if (this.idleAction || this.currentAction) this.mixer.update(dt);
      // A still idle pose needs no frames, once a clip has blended back into it.
      let moving = !!this.currentAction || (!!this.idleAction && (this.view.motion.idle || this.idleAction.getEffectiveWeight() < 1));
      if (this.controls?.autoRotate) {
        this.controls.update(dt);
        moving = true;
      }
      if (this.options.springs !== false && this.hasPhysics) {
        const frame = this.options.springs === 'world' ? undefined : this.camera;
        const blowing = this.view.wind.on && (this.view.hair.physics || this.view.cloth.physics);
        moving = this.updateSprings(dt, frame) || blowing || moving;
      }
      this.renderer?.render(this.scene, this.camera);
      this.springIdle = moving || this.motions.size ? 0 : this.springIdle + 1;
      this.springFrame = this.renderer && this.springIdle < 30 ? requestAnimationFrame(tick) : 0;
    };
    this.springFrame = requestAnimationFrame(tick);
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
    if (this.springFrame) cancelAnimationFrame(this.springFrame);
    this.springFrame = 0;
    for (const motion of this.motions) motion.done();
    this.motions.clear();
    this.mixer.stopAllAction();
    this.observer?.disconnect();
    this.controls?.dispose();
    for (const entry of this.slots.values()) disposeObject(entry.object);
    this.slots.clear();
    this.faceTexture?.dispose();
    this.faceMat?.dispose();
    this.faceTexture = null;
    this.faceMat = null;
    this.bodyTexture?.dispose();
    this.bodyMat?.dispose();
    this.bodyTexture = null;
    this.bodyMat = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    this.renderer = null;
    this.container = null;
  }

  private requestFrame(): void {
    // The running loop draws the next frame anyway.
    if (this.frameRequested || this.springFrame || !this.renderer) return;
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
    if (binding.kind === 'face' || binding.kind === 'texture') return new THREE.Group(); // drawn into a texture
    if (binding.kind === 'procedural') return binding.build(this.context(character));
    return this.buildGltf(binding, character);
  }

  /** The shared face material; its texture is redrawn by `updateFace`. */
  private faceMaterial(): THREE.Material {
    if (this.faceMat) return this.faceMat;
    const face = this.pack.face;
    if (face && typeof document !== 'undefined') {
      this.faceCanvas = document.createElement('canvas');
      this.faceCanvas.width = this.faceCanvas.height = face.size;
      this.faceTexture = new THREE.CanvasTexture(this.faceCanvas);
      this.faceTexture.colorSpace = THREE.SRGBColorSpace;
      this.faceTexture.anisotropy = 4;
    }
    this.faceMat = new THREE.MeshBasicMaterial({
      map: this.faceTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.faceMat.userData.shared = true;
    return this.faceMat;
  }

  /** The shared character-texture material (pack.texture). */
  private textureMaterial(): THREE.Material {
    if (this.bodyMat) return this.bodyMat;
    const def = this.pack.texture;
    if (def && typeof document !== 'undefined') {
      this.bodyCanvas = document.createElement('canvas');
      this.bodyCanvas.width = this.bodyCanvas.height = def.size;
      this.bodyTexture = new THREE.CanvasTexture(this.bodyCanvas);
      this.bodyTexture.colorSpace = THREE.SRGBColorSpace;
      this.bodyTexture.anisotropy = 4;
    }
    this.bodyMat = this.pack.flatShading
      ? new THREE.MeshLambertMaterial({ map: this.bodyTexture, flatShading: true })
      : new THREE.MeshToonMaterial({ map: this.bodyTexture });
    this.bodyMat.userData.shared = true;
    return this.bodyMat;
  }

  /** Redraws the face texture when anything it shows changed. */
  private async updateFace(character: CharacterData, token: number): Promise<void> {
    const face = this.pack.face;
    if (!face) return;
    this.faceMaterial();
    if (this.pack.texture) this.textureMaterial();
    const ctx = this.faceCanvas?.getContext('2d');
    if (!ctx || !this.faceTexture) return;
    const expression = this.expressionOverride ?? character.face?.expression;
    const paint = character.face?.paint ?? null;
    // The character texture depends on everything; the face alone on its own slots.
    const slots = this.pack.texture ? Object.keys(character.parts) : (face.slots ?? Object.keys(character.parts));
    const channels = this.pack.texture ? Object.keys(character.tints) : (face.tintChannels ?? Object.keys(character.tints));
    const key = JSON.stringify([
      slots.map((s) => character.parts[s] ?? null),
      channels.map((c) => character.tints[c] ?? null),
      expression ?? null,
      paint ? paint.length + paint.slice(-64) : null,
      this.faceState.mouth ?? null,
      this.blink,
    ]);
    if (key === this.faceKey) return;
    const image = paint ? await this.decodePaint(paint) : null;
    if (token !== this.token) return;
    this.faceKey = key;
    ctx.clearRect(0, 0, face.size, face.size);
    face.draw(ctx, character, { expression, paint: image, mouth: this.faceState.mouth ?? null, blink: this.blink });
    this.faceTexture.needsUpdate = true;
    const body = this.bodyCanvas?.getContext('2d');
    if (this.pack.texture && body && this.bodyTexture) {
      this.pack.texture.draw(body, character, { face: this.faceCanvas, faceSize: face.size });
      this.bodyTexture.needsUpdate = true;
    }
  }

  private decodePaint(src: string): Promise<CanvasImageSource | null> {
    let pending = this.paintCache.get(src);
    if (!pending) {
      const image = new Image();
      image.src = src;
      pending = image.decode().then(
        () => image,
        () => null,
      );
      if (this.paintCache.size > 8) this.paintCache.clear();
      this.paintCache.set(src, pending);
    }
    return pending;
  }

  private context(character: CharacterData): BuildContext {
    return {
      character,
      faceMaterial: () => this.faceMaterial(),
      textureMaterial: () => this.textureMaterial(),
      material: (channel: TintChannelId | null, options: MaterialOptions = {}) => {
        const params = {
          color: new THREE.Color(options.color ?? '#ffffff'),
          transparent: options.opacity !== undefined,
          opacity: options.opacity ?? 1,
          side: THREE.DoubleSide,
        };
        const material = options.unlit
          ? new THREE.MeshBasicMaterial(params)
          : this.pack.standardMaterials
            ? new THREE.MeshStandardMaterial({ ...params, roughness: 0.55, metalness: 0.05 })
            : this.pack.flatShading
              ? new THREE.MeshLambertMaterial({ ...params, flatShading: true })
              : new THREE.MeshToonMaterial(params);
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
    // SkeletonUtils keeps skinned meshes bound to the cloned bones.
    const object = cloneSkinned(template);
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
    if (binding.springs) markSpringBones(object, new RegExp(binding.springs.match), binding.springs);
    return object;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

function asArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

function isInside(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  for (let n: THREE.Object3D | null = node.parent; n; n = n.parent) if (n === ancestor) return true;
  return false;
}

function disposeObject(object: THREE.Object3D): void {
  const sharedGeometry = object.userData.sharedGeometry === true;
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!sharedGeometry) mesh.geometry?.dispose();
    for (const material of asArray(mesh.material)) {
      if (material.userData.shared !== true) material.dispose();
    }
  });
}
