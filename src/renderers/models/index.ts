/**
 * Shows finished 3D models exactly as their files have them: own size, own
 * skeleton, own animations. Nothing is fitted to the maker's bodies, so
 * nothing of the maker's (clothes, clips, faces) works on them either.
 * People can reshape a model's parts and paint its textures.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEFAULT_VIEW_OPTIONS, mergeViewOptions, type ViewOptionKey, type ViewOptions } from '../../core/options';
import type { Credit } from '../../core/model';
import type { CharacterRenderer } from '../../core/renderer';

import { encodePng, Paper, Patches, readPixels, type Within } from './paint';
import { ModelParts, type ModelSliders } from './parts';
import { imageOf, patchGlb, type GlbChanges, type GltfJson } from './patch';

export { readGlb, type GlbInfo } from './glb';
export * from './paint';
export * from './parts';

/** A pixel of a texture, found on the model. */
export interface PaintSpot {
  paper: Paper;
  x: number;
  y: number;
  /** The part of the texture that belongs together there. */
  within: Within;
}

/** The clip a model rests in: one that sounds like standing, or its first. */
export const restingClip = (names: readonly string[]): string | null => names.find((n) => /idle|ready|stand|breath/i.test(n)) ?? names[0] ?? null;

const FOV = 28;

/** What a file can't say about how its artist shows it. */
export interface ModelLook {
  /** Only the painted colors, without light or shade. */
  flat?: boolean;
  /** It looks toward -z, so the front is seen from there. */
  backward?: boolean;
}

export class ModelRenderer implements CharacterRenderer {
  readonly kind = 'models';
  readonly poses = false;
  readonly viewOptions: readonly ViewOptionKey[] = ['speed', 'rotate', 'rotateSpeed', 'wireframe', 'brightness', 'background'];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  private readonly lights: [THREE.HemisphereLight, THREE.DirectionalLight] = [new THREE.HemisphereLight(0xffffff, 0xb8b8c4, 2.2), new THREE.DirectionalLight(0xffffff, 1.6)];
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
  private look: ModelLook = {};
  private loading = 0;
  private frame = 0;
  private time = 0;
  private close = false;
  /** Names of the shown model's own animations. */
  clips: readonly string[] = [];
  /** The shown model's sliders. */
  parts: ModelParts | null = null;
  /** The shown model's textures, once `openPapers` made them. */
  papers: readonly Paper[] = [];
  /** Called when the view is taken down. */
  onDispose: (() => void) | null = null;
  /** Holds animations still, so a brush stays where it is. */
  frozen = false;
  private parser: GLTFParser | null = null;
  private sheets = new Map<Paper, { textures: THREE.DataTexture[]; patches: Patches; faces: Map<THREE.Mesh, number[]> }>();
  private hard = false;
  private readonly ray = new THREE.Raycaster();

  constructor() {
    this.lights[1]!.position.set(1, 2, 3);
    this.scene.add(...this.lights);
  }

  /** Puts a GLB on stage. False when another one was asked for meanwhile. */
  async show(data: ArrayBuffer, by: Credit | null = null, look: ModelLook = {}): Promise<boolean> {
    const turn = ++this.loading;
    const { scene, animations, parser } = await new GLTFLoader().parseAsync(data, '');
    if (turn !== this.loading) {
      release(scene);
      return false;
    }
    this.clear();
    this.by = by;
    this.look = look;
    this.model = scene;
    this.scene.add(scene);
    scene.traverse((o) => (o.frustumCulled = false)); // bones move shapes past their resting bounds
    this.parser = parser;
    this.parts = new ModelParts(scene, animations);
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

  /** Takes the model off the stage. */
  hide(): void {
    this.loading++;
    this.clear();
    this.draw();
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

  get canvas(): HTMLCanvasElement | null {
    return this.renderer?.domElement ?? null;
  }

  /** Changes the shown model's shape. */
  reshape(sliders: ModelSliders): void {
    const { playing } = this;
    const time = this.action?.time ?? 0;
    this.mixer?.stopAllAction(); // puts every bone back to rest
    this.parts?.apply(sliders);
    this.play(playing);
    if (this.action) this.action.time = time;
    this.mixer?.update(0);
    this.draw();
  }

  /** Brings a model that grew or shrank back into view, seen from the same side. */
  refit(): void {
    if (!this.model) return;
    const [center, height] = [this.box.getCenter(new THREE.Vector3()), this.box.max.y - this.box.min.y];
    const focus = this.close ? this.box.max.y : center.y;
    this.measure();
    const scale = height > 0 ? (this.box.max.y - this.box.min.y) / height : 1;
    const to = this.box.getCenter(new THREE.Vector3());
    if (this.close) to.y = this.box.max.y;
    const target = this.controls?.target ?? center.clone();
    const away = this.camera.position.clone().sub(target).multiplyScalar(scale);
    target.sub(center.setY(focus)).multiplyScalar(scale).add(to);
    this.camera.position.copy(target).add(away);
    this.controls?.update();
    this.draw();
  }

  /** Makes the shown model's textures paintable. */
  openPapers(): readonly Paper[] {
    if (this.papers.length || !this.model || !this.parser) return this.papers;
    const { json, associations } = this.parser as unknown as { json: GltfJson; associations: Map<unknown, { materials?: number }> };
    const uses = new Map<number, { material: THREE.MeshStandardMaterial; slot: 'map' | 'emissiveMap' }[]>();
    const seen = new Set<THREE.Material>();
    this.model.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat() as THREE.MeshStandardMaterial[]) {
        if (seen.has(m)) continue;
        seen.add(m);
        const source = json.materials?.[associations.get(m)?.materials ?? -1];
        for (const [slot, info] of [['map', source?.pbrMetallicRoughness?.baseColorTexture], ['emissiveMap', source?.emissiveTexture]] as const) {
          const image = imageOf(json, info?.index);
          if (image === undefined || !m[slot]?.image) continue;
          uses.set(image, [...(uses.get(image) ?? []), { material: m, slot }]);
        }
      }
    });
    const list = [...uses].sort(([a], [b]) => a - b);
    const pixels = readPixels(list.map(([, [first]]) => first!.material[first!.slot]!.image as ImageBitmap));
    this.papers = list.map(([image, slots], n) => {
      const { width, height } = slots[0]!.material[slots[0]!.slot]!.image as ImageBitmap;
      const paper = new Paper(image, json.images?.[image]?.name || `Texture ${n + 1}`, width, height, pixels[n]!);
      const made = new Map<THREE.Texture, THREE.DataTexture>();
      for (const { material, slot } of slots) {
        const old = material[slot]!;
        if (!made.has(old)) made.set(old, paintable(old, paper));
        material[slot] = made.get(old)!;
      }
      made.forEach((_, old) => old.dispose());
      const textures = [...made.values()];
      const patches = new Patches(width, height);
      const faces = new Map<THREE.Mesh, number[]>();
      this.model!.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const texture = mesh.isMesh ? paintedBy(mesh) : null;
        if (texture && textures.includes(texture as THREE.DataTexture)) faces.set(mesh, patches.add(cornersOf(mesh, texture, paper)));
      });
      this.sheets.set(paper, { textures, patches, faces });
      return paper;
    });
    this.sharpen(this.hard);
    return this.papers;
  }

  /** Shows what was painted. */
  repaint(paper: Paper): void {
    this.sheets.get(paper)?.textures.forEach((t) => (t.needsUpdate = true));
    this.draw();
  }

  /** Shows textures as hard pixels, whatever the file asks for. */
  sharpen(on: boolean): void {
    this.hard = on;
    for (const { textures } of this.sheets.values()) {
      for (const t of textures) {
        const filter = on ? THREE.NearestFilter : (t.userData.magFilter as THREE.MagnificationTextureFilter);
        if (t.magFilter === filter) continue;
        t.magFilter = filter;
        t.needsUpdate = true;
      }
    }
    this.draw();
  }

  /** The texture's pixel under a point of the window. See-through pixels let the ones behind them show. */
  pick(clientX: number, clientY: number): PaintSpot | null {
    if (!this.renderer || !this.model) return null;
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), this.camera);
    const targets: THREE.Object3D[] = [];
    this.model.updateMatrixWorld(true);
    this.model.traverseVisible((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh || Math.abs(mesh.matrixWorld.determinant()) < 1e-18) return; // hidden by a scale of zero
      if (mesh.isSkinnedMesh) {
        mesh.boundingBox = null!;
        mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity); // it changes with every pose
      }
      targets.push(mesh);
    });
    for (const hit of this.ray.intersectObjects(targets, false)) {
      const mesh = hit.object as THREE.Mesh;
      const texture = paintedBy(mesh);
      const uv = texture?.channel ? hit.uv1 : hit.uv;
      const [paper, sheet] = [...this.sheets].find(([, s]) => s.textures.includes(texture as THREE.DataTexture)) ?? [];
      if (!texture || !uv || !paper || !sheet) return null;
      const at = texture.transformUv(uv.clone());
      const x = Math.min(paper.width - 1, Math.max(0, Math.floor(at.x * paper.width)));
      const y = Math.min(paper.height - 1, Math.max(0, Math.floor(at.y * paper.height)));
      const material = mesh.material as THREE.Material;
      const alpha = (paper.color(x, y) >>> 24) / 255;
      if (material.alphaTest ? alpha < material.alphaTest : material.transparent && !alpha) continue;
      return { paper, x, y, within: sheet.patches.within(sheet.faces.get(mesh)![hit.faceIndex!]!) };
    }
    return null;
  }

  /** The file with every change in it. */
  async edited(data: ArrayBuffer): Promise<Uint8Array<ArrayBuffer>> {
    const changes: GlbChanges = { moved: new Map(), shapes: new Map(), skins: new Map(), images: new Map() };
    const { json, associations } = this.parser as unknown as { json: GltfJson; associations: Map<unknown, { nodes?: number; primitives?: number }> };
    const nodeOf = (o: THREE.Object3D | null): number => {
      for (let p = o; p; p = p.parent) {
        const node = associations.get(p)?.nodes;
        if (node !== undefined) return node;
      }
      throw new Error('a part of the model is not in its file');
    };
    this.parts?.moved.forEach((moved, o) => {
      // The pieces of one mesh are no nodes of their own.
      const node = associations.get(o)?.nodes;
      if (node !== undefined) changes.moved.set(node, { ...moved, position: this.parts!.placeOf(o).toArray() });
    });
    this.parts?.reshaped.forEach((mesh) => {
      const node = nodeOf(mesh);
      const { attributes, morphAttributes } = mesh.geometry;
      const primitives = changes.shapes.get(node) ?? new Map<number, { position: Float32Array; morphs: Float32Array[] }>();
      primitives.set(associations.get(mesh)?.primitives ?? 0, {
        position: attributes.position!.array as Float32Array,
        morphs: (morphAttributes.position ?? []).map((m) => m.array as Float32Array),
      });
      changes.shapes.set(node, primitives);
      const skin = json.nodes![node]!.skin;
      if (skin !== undefined) changes.skins.set(skin, Float32Array.from((mesh as THREE.SkinnedMesh).skeleton.boneInverses.flatMap((m) => m.elements)));
    });
    for (const paper of this.papers) if (paper.painted) changes.images.set(paper.image, await encodePng(paper.width, paper.height, paper.data));
    return patchGlb(data, changes);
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
    this.camera.position.copy(target).add(new THREE.Vector3(0, 0, this.look.backward ? -distance : distance));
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
    this.onDispose?.();
    this.onDispose = null;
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
    const { flat } = this.look;
    // Even light from everywhere at this strength gives back a texture's own colors.
    this.lights[0].groundColor.set(flat ? 0xffffff : 0xb8b8c4);
    this.lights[0].intensity = (flat ? Math.PI : 2.2) * brightness;
    this.lights[1].intensity = flat ? 0 : 1.6 * brightness;
    this.scene.background = background ? new THREE.Color(background) : null;
    this.model?.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat() as THREE.MeshStandardMaterial[]) {
        m.wireframe = wireframe !== 'off';
        // Colors that glow need no lit white under them.
        if (flat && m.emissiveMap && !m.map) m.color.set(0);
      }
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
    this.model = this.mixer = this.action = this.parts = this.parser = null;
    this.papers = [];
    this.sheets = new Map();
    this.frozen = false;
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
      if (!this.frozen) this.mixer?.update(dt);
      this.controls?.update();
      this.paint();
      if (this.action || this.view.rotate) this.draw();
    });
  }

  private paint(): void {
    this.renderer?.render(this.scene, this.camera);
  }
}

/** The texture whose pixels a mesh shows. */
function paintedBy(mesh: THREE.Mesh): THREE.Texture | null {
  const m = mesh.material as THREE.MeshStandardMaterial;
  return Array.isArray(m) ? null : m.map ?? m.emissiveMap ?? null;
}

/** The same texture, drawn from a paper. */
function paintable(old: THREE.Texture, { data, width, height }: Paper): THREE.DataTexture {
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType, old.mapping as THREE.Mapping, old.wrapS, old.wrapT, old.magFilter, old.minFilter, old.anisotropy, old.colorSpace as THREE.ColorSpace);
  const { name, channel, rotation, generateMipmaps, matrixAutoUpdate } = old;
  Object.assign(t, { name, channel, rotation, generateMipmaps, matrixAutoUpdate, flipY: false });
  t.offset.copy(old.offset);
  t.repeat.copy(old.repeat);
  t.center.copy(old.center);
  t.matrix.copy(old.matrix);
  t.userData.magFilter = old.magFilter;
  t.needsUpdate = true;
  return t;
}

/** Where a mesh's triangles lie in its texture, in pixels. */
function cornersOf({ geometry }: THREE.Mesh, texture: THREE.Texture, { width, height }: Paper): Float32Array {
  const uv = geometry.getAttribute(texture.channel ? `uv${texture.channel}` : 'uv');
  if (!uv) return new Float32Array(0);
  if (texture.matrixAutoUpdate) texture.updateMatrix();
  const count = geometry.index?.count ?? uv.count;
  const out = new Float32Array(count * 2);
  const at = new THREE.Vector2();
  for (let i = 0; i < count; i++) {
    at.fromBufferAttribute(uv as THREE.BufferAttribute, geometry.index?.getX(i) ?? i).applyMatrix3(texture.matrix);
    out.set([at.x * width, at.y * height], i * 2);
  }
  return out;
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
