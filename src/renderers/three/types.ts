import type { SpringCollider, SpringParams } from './springs';
import type { IconShot } from '../../core/icons';
import type { Grip } from './grab';
import type { AnimationClip, BufferGeometry, Intersection, Material, Object3D, PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer } from 'three';
import type { ViewOptionKey, ViewOptions } from '../../core/options';
import type { AssetPack } from '../../core/renderer';
import type { Credit } from '../../core/model';
import type { SkinPlace } from '../../core/skin';
import type { CharacterData, PartId, SlotId, TintChannelId } from '../../core/types';

export interface MaterialOptions {
  /** Color for untinted materials, or the base when there's no tint. */
  color?: string;
  /**
   * Multiplier on the tint color (0..1), the 3D twin of drawing a 2D layer
   * in gray instead of white. 0.6 gives a darker shade of the channel.
   */
  shade?: number;
  /** Flat, unlit color (eyes, mouths). */
  unlit?: boolean;
  /**
   * Grayscale drawing multiplied by the tint, with alpha cut out (drawn hair
   * strands). Shared by the pack, so the renderer never disposes it.
   */
  map?: Texture;
  opacity?: number;
}

export interface BuildContext {
  character: CharacterData;
  /**
   * A material tied to a tint channel (or `null` for a fixed color). Tinted
   * materials recolor in place when the character's tints change, without
   * rebuilding meshes.
   */
  material(channel: TintChannelId | null, options?: MaterialOptions): Material;
  /**
   * The shared material that carries the face texture (decals for the
   * current expression plus face paint). Put it on a mesh in front of the
   * head whose UVs map the pack's face square. Transparent where there is no
   * decal. Returns a plain transparent material when the pack has no `face`.
   */
  faceMaterial(): Material;
  /**
   * The shared material that carries the pack's character texture
   * (`pack.texture`: skin, outfit regions, face). Put it on meshes whose UVs
   * match that texture. Lit and white, so the texture gives the color.
   */
  textureMaterial(): Material;
}

/** Placeholder or code-built geometry. */
export interface ProceduralBinding {
  kind: 'procedural';
  /**
   * Skinned meshes with `userData.wornBones` (bone names in the order of
   * their skin indices) are bound to the body's skeleton, so armor and
   * clothes modeled around the bind pose move with it.
   */
  build(ctx: BuildContext): Object3D;
  /** Rebuild this part when the part in this slot (or one of these) changes, e.g. armor follows `body`. */
  variantsBy?: SlotId | readonly SlotId[];
  /** Rebuild it when this changes too, e.g. for sliders that need a new body. */
  variantKey?(character: CharacterData): string;
  /**
   * Attach point (a key of the pack's `anchors`) to build this part under.
   * The part is then built around the anchor's origin, so a hat only knows
   * where the crown is, not where the head sits.
   */
  anchor?: string;
}

/** A part drawn into the face texture instead of being a mesh (eyes, brows, mouth). */
export interface FaceBinding {
  kind: 'face';
  variantsBy?: SlotId;
}

/**
 * A mesh from a glTF/GLB file. Material names in the file map to tint
 * channels, so one model can carry several colors (hair + hair tie).
 */
export interface GltfBinding {
  kind: 'gltf';
  url: string;
  /** Node to take from the file (default: the whole scene). Lets one file hold every hairstyle. */
  node?: string;
  /** glTF material name -> tint channel. Unlisted materials keep their own color. */
  materials?: Record<string, TintChannelId>;
  variantsBy?: SlotId;
  /** Per-variant file/node, keyed by the part in `variantsBy` (e.g. one outfit mesh per body type). */
  variants?: Record<PartId, { url: string; node?: string }>;
  /** Attach point to load this model under, as for procedural parts. */
  anchor?: string;
  /**
   * Spring bones in the model, e.g. a hair armature: nodes whose names
   * match `match` (a regular expression) sway and settle.
   */
  springs?: SpringParams & { match: string };
}

/** A part painted into the character texture instead of being a mesh (e.g. outfits on a UV-mapped body). */
export interface TextureBinding {
  kind: 'texture';
  variantsBy?: SlotId;
}

/** A part the pack draws into the body's own mesh (`update`), so a character stays one draw call. */
export interface MergedBinding {
  kind: 'merged';
  variantsBy?: SlotId;
}

export type ThreeBinding = ProceduralBinding | GltfBinding | FaceBinding | TextureBinding | MergedBinding;

/** A named attach point on the character (crown, ears, neck...). */
export interface AnchorDef {
  position: [number, number, number];
  /** Bone (by name, in a skinned body part) the anchor follows. Positions are given in the bind pose. */
  bone?: string;
  /** Euler angles in radians. */
  rotation?: [number, number, number];
}

export interface CharacterTextureDef {
  size: number;
  draw(ctx: CanvasRenderingContext2D, character: CharacterData, options: { face: HTMLCanvasElement | null; faceSize: number }): void;
  /** Tint channels it uses (for coverage checks). */
  tintChannels?: TintChannelId[];
}

export interface FaceDrawOptions {
  expression?: string;
  paint?: CanvasImageSource | null;
  /** Talking: a viseme (`closed`, `a`, `e`, `o`) replacing the expression's mouth; `rest` or none keeps it. */
  mouth?: string | null;
  /** Blink amount, 0 (open) to 1 (shut). */
  blink?: number;
}

/** How a pack draws its face texture. */
export interface FaceTextureDef {
  /** Texture size in pixels (square). */
  size: number;
  draw(ctx: CanvasRenderingContext2D, character: CharacterData, options: FaceDrawOptions): void;
  /** Character fields the face depends on, to skip redraws. Default: parts and tints. */
  slots?: SlotId[];
  tintChannels?: TintChannelId[];
}

/** `springs` when the update put new spring joints on the character. */
export type UpdateResult = void | undefined | 'springs';

/** What a live pack is told when the character or its face changes. */
export interface LiveState {
  expression: string | null;
  mouth: string | null;
  blink: number;
}

/** A body's own attach points and clips, for packs whose bodies differ in height and build. */
export interface BodyRig {
  anchors?: Record<string, [number, number, number]>;
  animations?: Record<string, AnimationClip>;
  /** As the pack's `clipShoulders`, for this body. */
  clipShoulders?: ThreePack['clipShoulders'];
  /** In place of the pack's own. Keep the same array for the same body. */
  springColliders?: SpringCollider[];
}

/** What a menu or a game needs to know about a clip. */
export interface AnimationInfo {
  label: string;
  /** Menu section. */
  group: string;
  /** Repeats until something else plays. */
  loop?: boolean;
  /** Clip that follows when this one ends (default: the idle clip). */
  next?: string;
  /** Stays on its last frame when it ends (a death). */
  hold?: boolean;
  /** Props (keys of the pack's `props`) it is made for. */
  props?: string[];
  /** Hands hold something together (a rifle, reins): keep them where the clip puts them on wider and narrower bodies too. */
  placedHands?: boolean;
}

/** What is playing, for props that move along (a horse's legs, a bow's string). */
export interface PropMotion {
  clip: string;
  /** Seconds into the clip, and the same as 0..1. */
  time: number;
  phase: number;
  bone(name: string): Object3D | undefined;
}

/** Something to hold, sit on or ride. */
export interface PropDef {
  build(ctx: BuildContext): Object3D;
  /** Bone that carries it; without one it stands at the character's feet. */
  bone?: string;
  /** Place relative to the bone's joint (or the feet), in the bind pose. */
  position?: [number, number, number];
  quaternion?: [number, number, number, number];
  animate?(object: Object3D, motion: PropMotion): void;
}

/** Skin that details can be placed on: a mesh's `userData.skin`. */
export interface SkinSurface {
  /** The place at a point of a triangle, given as the shares of its corners. */
  place(geometry: BufferGeometry, face: { a: number; b: number; c: number }, corners: readonly [number, number, number]): SkinPlace | null;
}

export interface ThreePack extends AssetPack<ThreeBinding> {
  renderer: 'three';
  camera?: {
    position: [number, number, number];
    target: [number, number, number];
    fov?: number;
    /** Closest the user can zoom (default 1.5). */
    minDistance?: number;
    /** Framing for `focus('head')`. */
    head?: { position: [number, number, number]; target: [number, number, number] };
  };
  /** The slot a mesh of the body belongs to, by its name, where a pack builds clothes into the body's own group. `head` for the face. */
  slotOf?(mesh: string, character: CharacterData): string | undefined;
  /** How to picture the options of each slot, for icons in this look's own style. */
  icons?: Record<SlotId, IconShot>;
  /** Attach points for accessories, and for games to hang their own things on. */
  anchors?: Record<string, AnchorDef>;
  /** Face texture (decals per expression + paint). */
  face?: FaceTextureDef;
  /**
   * Character texture for UV-mapped bodies. Drawn after the face, which it
   * receives so it can place the face on the head's UVs.
   */
  texture?: CharacterTextureDef;
  /** Faceted low-poly look: flat-shaded Lambert materials instead of toon. */
  flatShading?: boolean;
  /** Spheres that spring bones (hair locks, dangling accessories) can't pass through, in character space. */
  springColliders?: SpringCollider[];
  /** Animation clips for the body's bones, played by name (`renderer.play('jump')`). */
  animations?: Record<string, AnimationClip>;
  /** Lights, environment and tone mapping, replacing the default two lights. Called once per renderer. */
  setup?(scene: Scene, renderer: WebGLRenderer, camera: PerspectiveCamera): void;
  /** Smooth, physically based materials for parts instead of toon or faceted ones. */
  standardMaterials?: boolean;
  /**
   * Called after parts are built, and again whenever the character, its
   * expression, a viseme or a blink changes. Packs whose bodies are real
   * geometry (the stylized look) update their meshes here.
   */
  update?(root: Object3D, character: CharacterData, state: LiveState): UpdateResult | Promise<UpdateResult>;
  /**
   * Physics the pack runs itself (cloth), every frame after the pose. Inertia is
   * measured in `frame`'s space, or in the world without it, as for the spring
   * bones. `wind` is an acceleration in world space, in g. Returns true while
   * something still moves.
   */
  simulate?(root: Object3D, dt: number, frame?: Object3D, wind?: Vector3): boolean;
  /** Turns the eyes toward a point in world space, or back to the front (null). The pack moves them in `simulate`. */
  look?(root: Object3D, at: Vector3 | null): void;
  /**
   * Takes hold of something the pack moves itself (cloth, hair without spring
   * joints) where the pointer hit it. Null when there is nothing to pull.
   */
  grab?(root: Object3D, hit: Intersection): Grip | null;
  /** View options the pack handles itself, on top of the renderer's own. */
  viewOptions?: readonly ViewOptionKey[];
  /** Called with all view options when they change, and after the character changes. */
  setOptions?(root: Object3D, options: ViewOptions): void;
  /** Loads what this character needs (a model of its own) before its parts are built. */
  prepare?(character: CharacterData): Promise<void>;
  /** Who made what this character shows here, where that has to be said. */
  credit?(character: CharacterData): Credit | null;
  /** Size of this character against the pack's own bodies: width, height, depth. Everything it wears and holds scales along. */
  stature?(character: CharacterData): [number, number, number];
  /** Attach points and clips for this character's body, when they depend on it. */
  rig?(character: CharacterData): BodyRig;
  /** Loops, follow-ups and props per clip. Clips without an entry play once. */
  animationInfo?: Record<string, AnimationInfo>;
  /**
   * Shoulder joints (relative to the chest joint, bind pose) of the body the clips were made on, for
   * `placedHands`; `arm` is the length of its upper arm and forearm, where they differ from this body's.
   */
  clipShoulders?: { left: [number, number, number]; right: [number, number, number]; arm?: [number, number] };
  /** Weapons, seats and mounts, shown with `renderer.setProps(['rifle'])`. */
  props?: Record<string, PropDef>;
  /** Clip that loops when nothing else plays. */
  idleAnimation?: string;
  /** Clip that takes its place while the `tPose` view option is on. */
  tPoseAnimation?: string;
}
