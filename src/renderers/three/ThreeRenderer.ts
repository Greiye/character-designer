import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, withHidden, type ViewOptionKey, type ViewOptions } from '../../core/options';
import type { PartRegistry } from '../../core/registry';
import type { OptionIcons } from '../../core/icons';
import { withStandIns, type CharacterRenderer } from '../../core/renderer';
import type { Credit } from '../../core/model';
import type { SkinPlace } from '../../core/skin';
import type { CharacterData, PartId, SlotId, TintChannelId } from '../../core/types';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterFilters } from './filters';
import { JointGrip, castSkinned, cornerShares, jointAt, type Grip } from './grab';
import { HandPlacement } from './hands';
import { ThreeIcons } from './icons';
import { SpringBones, markSpringBones } from './springs';
import { Stage, type StageSet } from './stage';
import type { BuildContext, GltfBinding, LiveState, MaterialOptions, SkinSurface, ThreeBinding, ThreePack } from './types';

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
  /** Draw frames on its own (default). With false, it only draws when asked for a picture. */
  animate?: boolean;
  /** Backgrounds and props people can put around the character (the `scene` and `elements` view options). */
  stage?: StageSet;
  /**
   * Let the user pull hair, accessories and clothes with the mouse or a
   * finger; they swing back when let go. Dragging anything else still orbits.
   * On by default where `controls` are, off without springs.
   */
  drag?: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
/** How far the camera can back off. */
const MAX_DISTANCE = 8;
/** Milliseconds between looks at what is under a moving mouse. */
const HOVER_EVERY = 80;
const COMMON_OPTIONS = [
  'idle', 'blink', 'speed', 'hairPhysics', 'hairBounce', 'wind', 'windStrength', 'windDirection',
  'hidden', 'brightness', 'lightAngle', 'zoom', 'background', 'quality', 'filter', 'outline', 'wireframe', 'bones',
] as const satisfies readonly ViewOptionKey[];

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
  /** What games get and move; `root` inside it carries the character's own size. */
  private readonly holder = new THREE.Group();
  private readonly root = new THREE.Group();
  private readonly slots = new Map<SlotId, SlotEntry>();
  private readonly gltfCache = new Map<string, Promise<GLTF>>();
  private loader: GLTFLoader | null = null;
  private readonly cameraTarget: THREE.Vector3;
  private readonly stage: Stage | null;
  readonly scenes: StageSet['scenes'];
  readonly elements: StageSet['elements'];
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
  /** What is drawn, and the character it was made from (hidden slots still on). */
  private last: CharacterData | null = null;
  private source: CharacterData | null = null;
  private view: ViewOptions = { ...DEFAULT_VIEW_OPTIONS };
  readonly viewOptions: readonly ViewOptionKey[];
  private lights: { light: THREE.Light; intensity: number; position: THREE.Vector3; color: THREE.Color }[] = [];
  private readonly filters = new CharacterFilters();
  private environmentIntensity = 1;
  private pointer: AbortController | null = null;
  private windTime = 0;
  private readonly wind = new THREE.Vector3();
  /** Spring bones under the character root. */
  readonly springs: SpringBones;
  private springFrame = 0;
  private springIdle = 0;
  private springTime = 0;
  /** What is held, and what was let go and still swings back. */
  private readonly grips = new Set<Grip>();
  private drag: { grip: Grip; pointer: number; plane: THREE.Plane; from: THREE.Vector3 } | null = null;
  private hoverTime = 0;
  private readonly raycaster = new THREE.Raycaster();
  /** Plays the pack's clips on the body's bones. */
  readonly mixer: THREE.AnimationMixer;
  private idleAction: THREE.AnimationAction | null = null;
  /** The skeleton drawn as lines, for the `bones` view option. */
  private boneLines: THREE.SkeletonHelper | null = null;
  private currentAction: THREE.AnimationAction | null = null;
  private currentClip: string | null = null;
  /** Resolves the current `play` promise when another clip takes over. */
  private onReplaced: (() => void) | null = null;
  private hands: HandPlacement | null = null;
  private propNames: string[] = [];
  private readonly propObjects = new Map<string, THREE.Object3D>();
  private readonly motions = new Set<{ step: (dt: number, elapsed: number) => boolean; elapsed: number; done: () => void }>();
  private clips: Record<string, THREE.AnimationClip> = {};
  private closeUp = false;
  /** Eye height of the current body over the pack's default one. */
  private headLift = 0;
  private closeUpLift = 0;
  /** How far the close-up went after a head that a pose holds elsewhere, and how long it still follows (seconds). */
  private readonly poseShift = new THREE.Vector3();
  private following = 0;
  private faceState: { mouth?: string | null; blink?: number } = {};

  constructor(
    readonly registry: PartRegistry,
    readonly pack: ThreePack,
    private readonly options: ThreeRendererOptions = {},
  ) {
    const cam = pack.camera ?? { position: [0, 1.35, 3.6], target: [0, 1.25, 0], fov: 30 };
    this.camera = new THREE.PerspectiveCamera(cam.fov ?? 30, 1, 0.05, 50);
    this.camera.position.set(...cam.position);
    this.camera.lookAt(new THREE.Vector3(...cam.target));
    this.scene.add(this.holder.add(this.root));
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
    this.scenes = options.stage?.scenes ?? [];
    this.elements = options.stage?.elements ?? [];
    this.stage = options.stage ? new Stage(this.scene, options.stage, () => {
      this.light();
      this.controls?.update(); // back inside a smaller scene
      this.requestFrame();
    }) : null;
    this.viewOptions = [
      ...COMMON_OPTIONS,
      ...(options.controls === false ? [] : (['rotate', 'rotateSpeed'] as const)),
      ...(pack.tPoseAnimation ? (['tPose'] as const) : []),
      ...(this.scenes.length ? (['scene'] as const) : []),
      ...(this.elements.length ? (['elements'] as const) : []),
      ...(this.canDrag ? (['drag'] as const) : []),
      ...(pack.viewOptions ?? []),
    ];
    this.springs.colliders = pack.springColliders ?? [];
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
    return this.holder;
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

  /** Physics, wind, light, camera, quality and so on. Merges into what was set before. */
  setOptions(options: Partial<ViewOptions>): void {
    const old = this.view;
    this.view = mergeViewOptions(old, options);
    this.applyOptions();
    if (this.source && old.hidden.join() !== this.view.hidden.join()) void this.render(this.source).catch(() => {});
    if (this.last && old.blink !== this.view.blink) void this.refreshFace(this.last);
    this.loop(); // physics settles, then the loop stops by itself
  }

  private applyOptions(): void {
    const v = this.view;
    this.mixer.timeScale = v.speed;
    this.changeRest();
    if (this.idleAction) this.idleAction.timeScale = v.idle ? 1 : 0;
    this.filters.set(v.filter, v.outline, v.brightness);
    this.filters.wireframe = v.wireframe;
    this.filters.cinematic = v.cinematic && v.quality !== 'low' && this.viewOptions.includes('cinematic');
    this.springs.bounce = v.hairBounce;
    if (!v.hairPhysics) this.springs.reset();
    this.pack.setOptions?.(this.root, v);
    this.showBones();
    this.frameBody();
    if (!v.drag) this.dropGrips();
    if (this.controls) {
      this.controls.autoRotate = v.rotate;
      this.controls.autoRotateSpeed = 4 * v.rotateSpeed;
    }
    const background = v.background ?? this.options.background;
    this.scene.background = background ? new THREE.Color(background) : null;
    // A failed download leaves the scene without its models; the character still shows.
    if (this.renderer) this.stage?.show(v.scene, v.elements).catch((error: unknown) => console.warn('Background or prop not loaded:', error));
    this.light();
    if (this.renderer) {
      const screen = window.devicePixelRatio || 1;
      const ratio = v.quality === 'high' ? Math.min(screen, 2) : v.quality === 'medium' ? Math.min(screen, 1.25) : Math.min(screen, 1) * 0.75;
      if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    }
  }

  /** Lights as the look, the options and the scene have them. */
  private light(): void {
    const v = this.view;
    const mood = this.stage?.current?.light;
    const tint = new THREE.Color(mood?.color ?? '#ffffff');
    this.scene.environmentIntensity = this.environmentIntensity * v.brightness * (mood?.fill ?? 1);
    const angle = THREE.MathUtils.degToRad(v.lightAngle);
    const strongest = Math.max(...this.lights.map((l) => ((l.light as THREE.DirectionalLight).isDirectionalLight ? l.intensity : 0)));
    for (const { light, intensity, position, color } of this.lights) {
      const key = intensity === strongest;
      light.intensity = intensity * v.brightness * ((key ? mood?.key : mood?.fill) ?? 1);
      light.color.copy(color).multiply(tint);
      if ((light as THREE.DirectionalLight).isDirectionalLight) light.position.copy(position).applyAxisAngle(UP, angle);
      const shadow = (light as THREE.DirectionalLight).shadow;
      if (!light.userData.shadows || !shadow) continue;
      light.castShadow = v.shadows;
      const size = v.quality === 'low' ? 1024 : light.userData.shadows;
      if (shadow.mapSize.x !== size) {
        shadow.mapSize.set(size, size);
        shadow.map?.dispose();
        shadow.map = null;
      }
      this.reachShadow(light as THREE.DirectionalLight);
    }
    this.keepAboveFloor();
  }

  /** A scene or props need shadows on the floor around the character, not only on itself. */
  private reachShadow(light: THREE.DirectionalLight): void {
    const camera = light.shadow.camera;
    const own = (light.userData.shadowBox ??= [camera.left, camera.right, camera.top, camera.bottom, camera.far]) as number[];
    const wide = !!this.stage?.current || !!this.view.elements.length;
    const [left, right, top, bottom, far] = wide ? [-2.2, 2.2, 2, -2, 9] : own;
    if (camera.left === left) return;
    Object.assign(camera, { left, right, top, bottom, far });
    camera.updateProjectionMatrix();
  }

  /** In a scene the camera stays off the floor and inside the walls. */
  private keepAboveFloor(): void {
    const { controls } = this;
    if (!controls) return;
    const scene = this.stage?.current;
    controls.maxDistance = scene?.maxDistance ?? MAX_DISTANCE;
    const drop = (controls.target.y - 0.12) / Math.max(0.2, this.camera.position.distanceTo(controls.target));
    controls.maxPolarAngle = scene ? Math.PI / 2 + Math.asin(THREE.MathUtils.clamp(drop, 0, 1)) : Math.PI;
  }

  /** The wind right now: steady, with gusts. */
  private blow(dt: number): THREE.Vector3 {
    const { wind, windStrength, windDirection } = this.view;
    if (!wind) return this.wind.set(0, 0, 0);
    this.windTime += dt;
    const t = this.windTime;
    const a = THREE.MathUtils.degToRad(windDirection);
    const force = 1.5 * windStrength * (0.7 + 0.3 * Math.sin(t * 1.3) + 0.2 * Math.sin(t * 3.7 + 1));
    return this.wind.set(-Math.sin(a), 0, -Math.cos(a)).multiplyScalar(force);
  }

  private get blinkNow(): number {
    return this.view.blink ? (this.faceState.blink ?? 0) : 0;
  }

  /** Moves the camera to a close-up of the head, or back to the whole figure. */
  focus(on: 'head' | 'body'): void {
    const cam = this.pack.camera;
    const view = on === 'head' ? cam?.head : cam;
    if (!view) return;
    this.closeUp = on === 'head';
    this.poseShift.set(0, 0, 0);
    this.frameBody();
    this.closeUpLift = this.closeUp ? this.headLift : 0;
    const lift = new THREE.Vector3(0, this.closeUpLift, 0);
    const target = new THREE.Vector3(...view.target).add(lift);
    this.camera.position.set(...view.position).add(lift);
    if (this.controls) {
      this.controls.target.copy(target);
      this.controls.update();
    } else this.camera.lookAt(target);
    this.following = 0.4;
    this.followPose(0);
    this.springs.reset(); // hair swings by how the camera sees it move, and this was a jump
    this.requestFrame();
  }

  /** Redraws the face for the current expression, viseme and blink. */
  private async refreshFace(character: CharacterData): Promise<void> {
    await this.updateFace(character, this.token);
    await this.pack.update?.(this.root, character, this.liveState(character));
  }

  private liveState(character: CharacterData): LiveState {
    return {
      expression: this.expressionOverride ?? character.face?.expression ?? null,
      mouth: this.faceState.mouth ?? null,
      blink: this.blinkNow,
    };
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
    this.environmentIntensity = this.scene.environmentIntensity;
    this.lights = this.scene.children
      .filter((o): o is THREE.Light => (o as THREE.Light).isLight)
      .map((light) => {
        if (light.castShadow) light.userData.shadows = (light as THREE.DirectionalLight).shadow.mapSize.x;
        return { light, intensity: light.intensity, position: light.position.clone(), color: light.color.clone() };
      });

    if (this.pack.look && this.options.controls !== false) this.follow(renderer.domElement);
    if (this.canDrag) this.listen(renderer.domElement); // before the orbit controls, to have the first say

    if (this.options.controls !== false) {
      const controls = new OrbitControls(this.camera, renderer.domElement);
      controls.target.copy(this.cameraTarget);
      // Right-drag (or two fingers) moves the view sideways and up and down.
      controls.enablePan = true;
      controls.screenSpacePanning = true;
      controls.minDistance = this.pack.camera?.minDistance ?? 1.5;
      controls.maxDistance = MAX_DISTANCE;
      controls.addEventListener('change', () => {
        this.keepAboveFloor();
        this.requestFrame();
        this.kickSprings();
      });
      this.controls = controls;
      controls.update();
    }

    this.applyOptions();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
  }

  private get canDrag(): boolean {
    return this.options.springs !== false && (this.options.drag ?? this.options.controls !== false);
  }

  /** Aims at a point of the canvas. */
  private aim(event: { clientX: number; clientY: number }): THREE.Raycaster {
    const box = this.renderer!.domElement.getBoundingClientRect();
    const at = new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(at, this.camera);
    return this.raycaster;
  }

  /** Lets the eyes follow the mouse, also beside the picture. */
  private follow(canvas: HTMLCanvasElement): void {
    const { signal } = (this.pointer = new AbortController());
    const away = () => this.pack.look!(this.root, null);
    window.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      if (!this.view.lookAtPointer || !canvas.isConnected) return away();
      const { ray } = this.aim(event);
      const head = (this.anchors.get('head') ?? this.root).getWorldPosition(new THREE.Vector3());
      // The pointer hangs in the air between the head and the viewer.
      this.pack.look!(this.root, ray.at(ray.origin.distanceTo(head) * 0.78, new THREE.Vector3()));
      this.loop();
    }, { signal, passive: true });
    document.documentElement.addEventListener('pointerleave', away, { signal });
  }

  private listen(canvas: HTMLCanvasElement): void {
    const stop = (event: PointerEvent) => {
      if (!this.drag || event.pointerId !== this.drag.pointer) return;
      event.stopImmediatePropagation();
      this.drag.grip.release();
      this.drag = null;
      canvas.style.cursor = '';
      this.loop();
    };
    canvas.addEventListener('pointerdown', (event) => {
      if (this.drag) return event.stopImmediatePropagation(); // a second finger
      if (event.button !== 0 || !event.isPrimary || !this.view.drag) return;
      const held = this.grab(this.aim(event));
      if (!held) return;
      event.stopImmediatePropagation();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()), held.point);
      this.drag = { grip: held.grip, pointer: event.pointerId, plane, from: held.point.clone() };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.drag) {
        event.stopImmediatePropagation();
        if (event.pointerId !== this.drag.pointer) return;
        const to = this.aim(event).ray.intersectPlane(this.drag.plane, new THREE.Vector3());
        if (!to) return;
        // Lift it off the body a little, toward the viewer, the further the more.
        const { normal } = this.drag.plane;
        this.drag.grip.pull(to.addScaledVector(normal, -Math.min(0.06, 0.4 * to.distanceTo(this.drag.from))));
        return;
      }
      if (event.pointerType !== 'mouse' || event.buttons || event.timeStamp - this.hoverTime < HOVER_EVERY) return;
      this.hoverTime = event.timeStamp;
      canvas.style.cursor = this.view.drag && this.touch(this.aim(event), true) ? 'grab' : '';
    });
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('lostpointercapture', stop);
  }

  /**
   * Takes hold of the hair, accessory or cloth a ray hits, for games with
   * their own pointer handling: `pull` the grip to a point in world space,
   * then `release` it. Null when the ray hits nothing that gives way.
   */
  grab(ray: THREE.Raycaster): { grip: Grip; point: THREE.Vector3 } | null {
    const found = this.touch(ray, false);
    if (!found?.grip) return null;
    this.grips.add(found.grip);
    this.loop();
    return { grip: found.grip, point: found.point };
  }

  pickSkin(clientX: number, clientY: number): SkinPlace | null {
    if (!this.renderer) return null;
    const hit = this.cast(this.aim({ clientX, clientY }));
    const skin = hit?.object.userData.skin as SkinSurface | undefined;
    return (skin && hit?.face && skin.place((hit.object as THREE.Mesh).geometry, hit.face, cornerShares(hit.object as THREE.Mesh, hit).toArray())) ?? null;
  }

  /** What a ray hits first. */
  private cast(ray: THREE.Raycaster): THREE.Intersection | null {
    this.root.updateWorldMatrix(true, true);
    const plain: THREE.Object3D[] = [];
    let hit: THREE.Intersection | null = null;
    this.root.traverseVisible((o) => {
      if (o.userData.pick === false) return; // drawn lines
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const found = castSkinned(o as THREE.SkinnedMesh, ray.ray);
        if (found && found.distance < (hit?.distance ?? Infinity)) hit = found;
      } else if ((o as THREE.Mesh).isMesh) plain.push(o);
    });
    const [other] = ray.intersectObjects(plain, false);
    return other && other.distance < ((hit as THREE.Intersection | null)?.distance ?? Infinity) ? other : hit;
  }

  /** What a ray hits first, if it can be pulled. With `look`, nothing is taken hold of. */
  private touch(ray: THREE.Raycaster, look: boolean): { grip: Grip | null; point: THREE.Vector3 } | null {
    const hit = this.cast(ray);
    if (!hit) return null;
    const { joint, blocked } = jointAt(hit);
    if (blocked) return null;
    if (joint) {
      if (!this.view.hairPhysics) return null;
      if (look) return { grip: null, point: hit.point };
      return this.springs.grab(joint, hit.point) ? { grip: new JointGrip(this.springs), point: hit.point } : null;
    }
    const grip = this.pack.grab?.(this.root, hit) ?? null;
    return grip && { grip, point: hit.point };
  }

  private stepGrips(dt: number): boolean {
    for (const grip of [...this.grips]) if (!grip.step(dt)) this.grips.delete(grip);
    return this.grips.size > 0;
  }

  /** Lets everything go at once, before meshes change. */
  private dropGrips(): void {
    for (const grip of this.grips) grip.end();
    this.grips.clear();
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
    this.source = character;
    character = withStandIns(this.registry, withHidden(this.registry, character, this.view.hidden), (id) => !!this.pack.parts[id]);
    const token = ++this.token;
    if (this.pack.prepare) {
      await this.pack.prepare(character);
      if (token !== this.token) return;
    }
    this.dropGrips();
    this.last = character;
    const wanted = new Map<SlotId, { part: PartId; key: string; binding: ThreeBinding }>();
    for (const slot of this.registry.slots) {
      const part = character.parts[slot.id];
      const binding = part ? this.pack.parts[part] : undefined;
      if (!part || !binding) continue;
      const variant = [binding.variantsBy ?? []].flat().map((s) => character.parts[s] ?? '').join('|');
      wanted.set(slot.id, { part, key: `${part}|${variant}|${binding.kind === 'procedural' ? (binding.variantKey?.(character) ?? '') : ''}`, binding });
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
    // Props in the hands of a leaving body are built again on the new one.
    for (const [name, object] of this.propObjects) {
      if (leaving.some((body) => isInside(object, body))) this.propObjects.delete(name);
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
    const stature = this.pack.stature?.(character) ?? [1, 1, 1];
    const resized = stature.some((v, i) => v !== this.root.scale.getComponent(i));
    if (resized) this.root.scale.set(...stature);
    if (rigChanged) this.bindRig(character);
    else this.changeRest();
    if (resized || rigChanged) this.followHead(character);
    if (resized) {
      this.springs.rebuild();
      this.kickSprings();
    }
    if (built.size) {
      this.bindWorn();
      this.springs.rebuild();
      this.kickSprings();
      this.showBones();
    }
    // Live packs add their meshes here, so tints go on afterwards.
    const changed = await this.pack.update?.(this.root, character, this.liveState(character));
    if (changed === 'springs') {
      this.springs.rebuild();
      this.kickSprings();
    }
    if (token !== this.token) return;
    this.pack.setOptions?.(this.root, this.view);
    this.applyTints(character);
    await this.updateFace(character, token);
    this.requestFrame();
  }

  /** Draws the body's skeleton over it, or takes the drawing away. */
  private showBones(): void {
    let hips: THREE.Object3D | undefined;
    if (this.view.bones) this.root.traverse((node) => (hips ??= (node as THREE.Bone).isBone && node.name === 'hips' ? node : undefined));
    if (this.boneLines && this.boneLines.root === hips) return;
    if (this.boneLines) {
      this.scene.remove(this.boneLines);
      this.boneLines.dispose();
      this.boneLines = null;
    }
    if (!hips) return;
    const lines = new THREE.SkeletonHelper(hips);
    const material = lines.material as THREE.LineBasicMaterial;
    material.depthTest = false; // through the body
    material.transparent = true;
    lines.renderOrder = 10;
    lines.userData.pick = false;
    this.scene.add((this.boneLines = lines));
    this.requestFrame();
  }

  /** Hangs worn skinned meshes (`userData.wornBones`) on the body's bones. */
  private bindWorn(): void {
    const worn: THREE.SkinnedMesh[] = [];
    let body: THREE.SkinnedMesh | undefined;
    this.root.traverse((node) => {
      const mesh = node as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      if (mesh.userData.wornBones) worn.push(mesh);
      else if (mesh.skeleton?.bones.some((b) => b.name === 'hips')) body ??= mesh;
    });
    if (!body) return;
    const { bones, boneInverses } = body.skeleton;
    const skeletons = new Map<string, THREE.Skeleton>();
    for (const mesh of worn) {
      const names = mesh.userData.wornBones as readonly string[];
      const key = names.join();
      let skeleton = skeletons.get(key);
      if (!skeleton) {
        const at = names.map((name) => Math.max(0, bones.findIndex((b) => b.name === name)));
        skeletons.set(key, (skeleton = new THREE.Skeleton(at.map((i) => bones[i]!), at.map((i) => boneInverses[i]!))));
      }
      if (mesh.skeleton?.bones[0] === skeleton.bones[0]) continue; // still on this body
      mesh.skeleton?.dispose();
      mesh.bind(skeleton, body.bindMatrix);
    }
  }

  /**
   * Plays one of the pack's clips by name, blending in. The pack's
   * `animationInfo` says whether it loops (until something else plays or
   * `stop()`), stays on its last frame, or is followed by another clip;
   * otherwise it goes back to the idle clip. Resolves when the clip ends or
   * something replaces it. Unknown names resolve at once.
   */
  play(name: string, fade = 0.15): Promise<void> {
    const clip = this.clips[name];
    if (!clip || !this.root.getObjectByName('hips')) return Promise.resolve();
    if (name === this.restAnimation) {
      this.stop(fade);
      return Promise.resolve();
    }
    const info = this.pack.animationInfo?.[name];
    const action = this.mixer.clipAction(clip);
    const previous = this.currentAction ?? this.idleAction;
    this.endCurrent();
    if (info?.loop) action.reset().setLoop(THREE.LoopRepeat, Infinity);
    else action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    if (previous && previous !== action) previous.crossFadeTo(action, fade, false);
    this.currentAction = action;
    this.currentClip = name;
    this.showProps();
    this.loop();
    return new Promise((resolve) => {
      const onFinish = (event: { action: THREE.AnimationAction }) => {
        if (event.action !== action || info?.hold) return;
        const next = info?.next;
        if (next && this.clips[next]) void this.play(next, fade);
        else this.stop(fade);
      };
      this.mixer.addEventListener('finished', onFinish);
      this.onReplaced = () => {
        this.mixer.removeEventListener('finished', onFinish);
        resolve();
      };
    });
  }

  /** Blends whatever plays back to the idle clip. */
  stop(fade = 0.15): void {
    const action = this.currentAction;
    this.endCurrent();
    if (!action) return;
    this.showProps();
    if (this.idleAction) {
      this.idleAction.reset().play();
      action.crossFadeTo(this.idleAction, fade, false);
    } else action.fadeOut(fade);
    this.loop();
  }

  /** The clip to come back to: the T-pose while that option is on, else the character's pose, else the idle clip. */
  private get restAnimation(): string | undefined {
    if (this.view.tPose && this.pack.tPoseAnimation) return this.pack.tPoseAnimation;
    const pose = this.last?.pose;
    return pose && this.clips[pose] ? pose : this.pack.idleAnimation;
  }

  /** Swaps the clip under everything else after `tPose` or the character's pose changes. */
  private changeRest(fade = 0.2): void {
    const clip = this.restAnimation ? this.clips[this.restAnimation] : undefined;
    const old = this.idleAction;
    if (!clip || !old || old.getClip() === clip) return;
    const next = this.mixer.clipAction(clip);
    this.idleAction = next;
    next.timeScale = this.view.idle ? 1 : 0;
    if (this.currentAction === next) this.endCurrent(); // it was played on its own
    else if (this.currentAction) old.stop(); // `stop` starts the new one
    else {
      next.reset().play();
      old.crossFadeTo(next, fade, false);
    }
    this.showProps();
    this.following = 0.4;
    this.loop();
  }

  /** The clip playing now (the idle clip when nothing else does). */
  get playing(): string | null {
    return this.currentClip ?? (this.idleAction ? (this.restAnimation ?? null) : null);
  }

  private endCurrent(): void {
    const replaced = this.onReplaced;
    this.onReplaced = null;
    this.currentAction = null;
    this.currentClip = null;
    replaced?.();
  }

  /**
   * Shows these props (keys of the pack's `props`) and hides the rest: a
   * weapon in the hand, a chair or a horse at the character's feet. `[]`
   * clears them. `play` doesn't change props, so games choose their own;
   * `pack.animationInfo[name].props` lists what a clip is made for. A
   * character resting in a pose has that pose's props on top.
   */
  setProps(names: readonly string[]): void {
    this.propNames = [...names];
    this.showProps();
  }

  /** The props set, and those of the pose while the character rests in it. */
  private get wantedProps(): string[] {
    const rest = this.currentClip ? undefined : this.restAnimation;
    return [...new Set([...this.propNames, ...((rest && this.pack.animationInfo?.[rest]?.props) || [])])];
  }

  private showProps(): void {
    const names = this.wantedProps;
    for (const [name, object] of this.propObjects) {
      if (names.includes(name)) continue;
      object.removeFromParent();
      disposeObject(object);
      this.propObjects.delete(name);
    }
    if (this.last) this.attachProps(this.last);
    this.requestFrame();
  }

  /** Builds missing props and hangs them on their bones. */
  private attachProps(character: CharacterData): void {
    for (const name of this.wantedProps) {
      const def = this.pack.props?.[name];
      if (!def || this.propObjects.has(name)) continue;
      const parent = def.bone ? this.root.getObjectByName(def.bone) : this.root;
      if (!parent) continue;
      const object = def.build(this.context(character));
      object.name = `prop:${name}`;
      if (def.position) object.position.set(...def.position);
      if (def.quaternion) object.quaternion.set(...def.quaternion);
      parent.add(object);
      this.propObjects.set(name, object);
    }
    this.moveProps();
  }

  private moveProps(): void {
    if (!this.propObjects.size) return;
    const action = this.currentAction ?? this.idleAction;
    const time = action?.time ?? 0;
    const motion = {
      clip: this.playing ?? '',
      time,
      phase: action ? time / (action.getClip().duration || 1) : 0,
      bone: (name: string) => this.root.getObjectByName(name),
    };
    let updated = false;
    for (const [name, object] of this.propObjects) {
      const animate = this.pack.props?.[name]?.animate;
      if (!animate) continue;
      if (!updated) this.root.updateMatrixWorld(true);
      updated = true;
      animate(object, motion);
    }
  }

  private updateBody(dt: number): void {
    this.hands?.restore();
    this.mixer.update(dt);
    const { playing } = this;
    this.hands?.apply(!!playing && !!this.pack.animationInfo?.[playing]?.placedHands, dt);
    this.moveProps();
    this.followPose(dt);
  }

  /** Keeps the head in the close-up when the character sits, kneels or lies in its pose. Stops once the pose is held. */
  private followPose(dt: number): void {
    if (!this.closeUp || this.following <= 0 || this.currentClip) return;
    this.following -= dt;
    const eyes = this.anchors.get('eyes');
    const rest = this.pack.anchors?.eyes?.position;
    if (!eyes || !rest) return;
    const shift = new THREE.Vector3();
    if (this.last?.pose && this.restAnimation === this.last.pose) {
      this.root.updateWorldMatrix(true, true);
      this.holder.worldToLocal(eyes.getWorldPosition(shift)).sub(new THREE.Vector3(rest[0], rest[1] + this.headLift, rest[2]));
    }
    const move = shift.clone().sub(this.poseShift);
    this.poseShift.copy(shift);
    this.camera.position.add(move);
    if (this.controls) this.controls.target.add(move);
  }

  /**
   * Advances animation, props and springs by `dt` seconds, for games that
   * put `object` in their own scene and render it themselves.
   */
  update(dt: number, frame?: THREE.Object3D): void {
    this.updateBody(dt);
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

  /** Zoom, stepping back a little from someone taller than the pack's bodies. */
  private frameBody(): void {
    const eyes = this.pack.anchors?.eyes?.position[1];
    // Long legs raise the eyes without a larger scale.
    const tall = this.closeUp ? 1 : Math.max(1, eyes ? 1 + this.headLift / eyes : this.root.scale.y);
    this.camera.zoom = this.view.zoom / tall ** 1.3;
    this.camera.updateProjectionMatrix();
  }

  /** The close-up is set up for the pack's default body; follow a shorter or taller one. */
  private followHead(character: CharacterData): void {
    const eyes = this.pack.anchors?.eyes?.position[1];
    this.headLift = eyes === undefined ? 0 : (this.pack.rig?.(character).anchors?.eyes?.[1] ?? eyes) * this.root.scale.y - eyes;
    this.frameBody();
    if (!this.closeUp || this.headLift === this.closeUpLift) return;
    const move = this.headLift - this.closeUpLift;
    this.closeUpLift = this.headLift;
    this.camera.position.y += move;
    if (this.controls) this.controls.target.y += move;
  }

  /** New body: hang anchors on its bones (it is in its bind pose now) start the idle clip and carry on with the clip that was playing. */
  private bindRig(character: CharacterData): void {
    const rig = this.pack.rig?.(character);
    this.clips = rig?.animations ?? this.pack.animations ?? {};
    this.springs.colliders = rig?.springColliders ?? this.pack.springColliders ?? [];
    for (const [name, position] of Object.entries(rig?.anchors ?? {})) {
      const rest = this.anchors.get(name)?.userData.rest as { position: THREE.Vector3 } | undefined;
      rest?.position.set(...position);
    }
    const resume = this.currentClip;
    this.endCurrent();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.idleAction = null;
    this.root.updateMatrixWorld(true);
    for (const anchor of this.anchors.values()) {
      const boneName = (anchor.userData.rest as { bone?: string } | undefined)?.bone;
      if (!boneName) continue;
      this.restAnchor(anchor);
      const bone = this.root.getObjectByName(boneName);
      if (bone && (bone as THREE.Bone).isBone) {
        // Anchors are places on the pack's own body; one with a bigger head carries them further out.
        const size = bone.scale.clone();
        bone.scale.set(1, 1, 1);
        this.root.updateMatrixWorld(true);
        bone.attach(anchor);
        bone.scale.copy(size);
      }
    }
    const shoulders = rig?.clipShoulders ?? this.pack.clipShoulders;
    this.hands = shoulders ? new HandPlacement(this.root, shoulders) : null;
    const idle = this.restAnimation ? this.clips[this.restAnimation] : undefined;
    if (idle && this.root.getObjectByName('hips')) {
      this.idleAction = this.mixer.clipAction(idle);
      this.idleAction.timeScale = this.view.idle ? 1 : 0;
      this.idleAction.play();
      this.loop();
    }
    if (resume && this.pack.animationInfo?.[resume]?.loop) void this.play(resume, 0);
    this.attachProps(character);
  }

  /**
   * Steps the spring bones by `dt` seconds, for games that put `object` in
   * their own scene and render it themselves. Inertia is measured in world
   * space unless you pass another `frame`.
   */
  updateSprings(dt: number, frame?: THREE.Object3D): boolean {
    const held = this.stepGrips(dt);
    const wind = this.blow(dt);
    this.springs.wind.copy(wind);
    const swaying = this.view.hairPhysics && this.springs.update(dt, frame);
    return (this.pack.simulate?.(this.root, dt, frame, wind) ?? false) || swaying || held;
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
    return this.springs.count > 0 || !!this.pack.simulate || this.grips.size > 0;
  }

  /** Runs the frame loop while motions play and until hair and accessories settle. */
  private kickSprings(): void {
    if ((this.options.springs === false || !this.hasPhysics) && !this.idleAction) return;
    this.loop();
  }

  private loop(): void {
    if (!this.renderer || this.options.animate === false) return;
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
      if (this.idleAction || this.currentAction) this.updateBody(dt);
      let moving = !!this.currentAction || (!!this.idleAction && this.view.idle);
      if (this.controls?.autoRotate && !this.drag) moving = this.controls.update(dt) || moving;
      if (this.options.springs !== false && this.hasPhysics) {
        const frame = this.options.springs === 'world' ? undefined : this.camera;
        moving = this.updateSprings(dt, frame) || moving;
      }
      this.draw();
      this.springIdle = moving || this.motions.size ? 0 : this.springIdle + 1;
      this.springFrame = this.renderer && this.springIdle < 30 ? requestAnimationFrame(tick) : 0;
    };
    this.springFrame = requestAnimationFrame(tick);
  }

  /** Option icons drawn from this look's own models, in a small renderer of their own. */
  icons(): OptionIcons | null {
    if (!this.pack.icons) return null;
    const studio = new ThreeRenderer(this.registry, this.pack, { controls: false, springs: false, animate: false });
    studio.mount(document.createElement('div'));
    return new ThreeIcons(studio, this.pack.icons);
  }

  /** Stands still in its pose, hair and cloth at rest: for pictures of a character that was just put together. */
  settle(): void {
    this.stop(0);
    this.updateBody(0.5); // past any blending
    if (this.idleAction) this.idleAction.time = 0;
    this.updateBody(1e-3);
    this.springs.reset();
  }

  /** Room the character takes up right now, with what it holds or sits on. */
  bounds(): THREE.Box3 {
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const at = new THREE.Vector3();
    const head = (this.anchors.get('crown') ?? this.root).getWorldPosition(new THREE.Vector3());
    this.root.traverse((o) => {
      if ((o as THREE.Bone).isBone) box.expandByPoint(o.getWorldPosition(at));
    });
    if (box.isEmpty()) return box.setFromObject(this.root);
    box.expandByPoint(head);
    box.expandByScalar(0.15 * this.root.scale.y); // hands, soles and hair go past the joints
    for (const object of this.propObjects.values()) box.expandByObject(object);
    return box;
  }

  credit(character: CharacterData): Credit | null {
    return this.pack.credit?.(character) ?? null;
  }

  /** Draws the character through another camera. The canvas is this renderer's own: copy it before the next frame. */
  photograph(camera: THREE.PerspectiveCamera, width: number, height: number): HTMLCanvasElement {
    if (!this.renderer) throw new Error('Renderer is not mounted');
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.filters.render(this.renderer, this.scene, camera, this.root);
    return this.renderer.domElement;
  }

  exportImage(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.renderer) return reject(new Error('Renderer is not mounted'));
      this.draw();
      this.renderer.domElement.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))));
    });
  }

  dispose(): void {
    this.token++;
    this.dropGrips();
    this.drag = null;
    if (this.springFrame) cancelAnimationFrame(this.springFrame);
    this.springFrame = 0;
    for (const motion of this.motions) motion.done();
    this.motions.clear();
    this.endCurrent();
    this.mixer.stopAllAction();
    for (const object of this.propObjects.values()) disposeObject(object);
    this.propObjects.clear();
    this.stage?.dispose();
    this.observer?.disconnect();
    this.controls?.dispose();
    this.pointer?.abort();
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
    this.filters.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss(); // browsers allow only a few at a time
      this.renderer.domElement.remove();
    }
    this.renderer = null;
    this.container = null;
  }

  private draw(): void {
    if (this.renderer) this.filters.render(this.renderer, this.scene, this.camera, this.root);
  }

  private requestFrame(): void {
    if (this.frameRequested || !this.renderer || this.options.animate === false) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.draw();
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
    // Drawn into a texture, or into the body's mesh.
    if (binding.kind === 'face' || binding.kind === 'texture' || binding.kind === 'merged') return new THREE.Group();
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
      this.blinkNow,
      character.skin ?? null,
    ]);
    if (key === this.faceKey) return;
    const image = paint ? await this.decodePaint(paint) : null;
    if (token !== this.token) return;
    this.faceKey = key;
    ctx.clearRect(0, 0, face.size, face.size);
    face.draw(ctx, character, { expression, paint: image, mouth: this.faceState.mouth ?? null, blink: this.blinkNow });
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
          ...(options.map ? { map: options.map, alphaTest: 0.5 } : {}),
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
    (mesh as Partial<THREE.SkinnedMesh>).skeleton?.dispose();
    for (const material of asArray(mesh.material)) {
      if (material.userData.shared !== true) material.dispose();
    }
  });
}
