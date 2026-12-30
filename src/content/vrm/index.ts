/**
 * The Model view: shows an imported VRM avatar (0.x or 1.0) in place of the
 * maker's own body. It plays the maker's clips and holds its props; its
 * expressions, blinking, swinging hair and clothes come from the file.
 */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { LiveState, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { HUMANOID_ANIMATIONS } from '../humanoid/animations';
import { HUMANOID_PROPS } from '../humanoid/props';
import { propsFor } from '../humanoid/retarget';
import { HUMANOID_BIND, type BindPose } from '../humanoid/rig';
import { placeholderRegistry } from '../placeholder/registry';
import { faceMix } from './face';
import { loadVrm, type VrmModel } from './model';
import type { VrmFiles } from './files';

export { loadVrm, type BoneDef, type MeshDef, type VrmModel } from './model';
export { readVrm, type Preset, type VrmInfo } from './file';
export { vrmFiles, type VrmFiles } from './files';

/** Fingers of a resting and of a closed hand, in radians per joint. */
const RELAXED = 0.22;
const CLOSED = 1.2;

/** One avatar on stage: bones and meshes of its own, sharing the model's geometry. */
class Avatar {
  readonly group = new THREE.Group();
  private readonly bones: THREE.Bone[];
  private readonly faces: { influences: number[]; morphs: VrmModel['meshes'][number]['morphs'] }[] = [];
  private readonly outlines: THREE.Mesh[] = [];
  private readonly hands: { hand: THREE.Object3D; closed: boolean | null; fingers: { bone: THREE.Object3D; axis: THREE.Vector3; share: number }[] }[];

  constructor(private readonly model: VrmModel) {
    const { group } = this;
    group.name = 'vrm';
    group.userData.avatar = this;
    this.bones = model.bones.map((def) => {
      const bone = new THREE.Bone();
      bone.name = def.name;
      bone.position.copy(def.at);
      if (def.parent >= 0) bone.position.sub(model.bones[def.parent]!.at);
      if (def.spring) bone.userData.spring = def.spring;
      return bone;
    });
    model.bones.forEach((def, i) => (def.parent >= 0 ? this.bones[def.parent]! : group).add(this.bones[i]!));
    const skeleton = new THREE.Skeleton(this.bones, model.bones.map((b) => new THREE.Matrix4().makeTranslation(b.at.clone().negate())));

    const add = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.name = name;
      mesh.frustumCulled = false; // bones move it past its bind-pose bounds
      group.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
      return mesh;
    };
    for (const def of model.meshes) {
      const mesh = add(def.name, def.geometry, def.material());
      mesh.castShadow = true;
      mesh.renderOrder = (mesh.material as THREE.Material).transparent ? 1 + def.order / 1e4 : 0;
      const influences = mesh.morphTargetInfluences;
      if (influences && def.morphs.length) this.faces.push({ influences, morphs: def.morphs });
      const line = def.outline?.();
      if (!line) continue;
      const outline = add(`${def.name}:outline`, def.geometry, line);
      outline.morphTargetInfluences = influences; // moves along
      outline.userData.pick = false;
      this.outlines.push(outline);
    }

    this.hands = (['left', 'right'] as const).map((side) => {
      const x = side === 'left' ? 1 : -1;
      const fingers: Avatar['hands'][number]['fingers'] = [];
      for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Little']) {
        for (const joint of ['Metacarpal', 'Proximal', 'Intermediate', 'Distal']) {
          const bone = this.bones.find((b) => b.name === side + finger + joint);
          if (!bone || joint === 'Metacarpal') continue;
          // Palms face down in the T-pose. Thumbs point ahead and close across the palm.
          if (finger === 'Thumb') fingers.push({ bone, axis: new THREE.Vector3(0.6, x * 0.8, 0).normalize(), share: 0.4 });
          else fingers.push({ bone, axis: new THREE.Vector3(0, 0, -x), share: finger === 'Little' ? 1.15 : finger === 'Index' ? 0.85 : 1 });
        }
      }
      return { hand: this.bones.find((b) => b.name === `${side}Hand`)!, closed: null, fingers };
    });
    this.closeHands();
  }

  /** Closes the hands that hold something. */
  closeHands(): void {
    for (const h of this.hands) {
      const closed = h.hand.children.some((c) => c.name.startsWith('prop:') && c.name !== 'prop:shield');
      if (closed === h.closed) continue;
      h.closed = closed;
      for (const { bone, axis, share } of h.fingers) bone.quaternion.setFromAxisAngle(axis, (closed ? CLOSED : RELAXED) * share);
    }
  }

  show(state: LiveState): void {
    const { weights, eyes, mouth } = faceMix(state, this.model.presets);
    for (const { influences, morphs } of this.faces) {
      influences.fill(0);
      for (const { preset, influence, weight, part } of morphs) {
        const share = part === 'eyes' ? eyes : part === 'mouth' ? mouth : 1;
        influences[influence] = Math.min(1, influences[influence]! + (weights[preset] ?? 0) * weight * share);
      }
    }
  }

  /** Filters draw lines of their own. */
  setOutlines(on: boolean): void {
    for (const line of this.outlines) line.visible = on;
  }
}

const avatarIn = (root: THREE.Object3D) => root.getObjectByName('vrm')?.userData.avatar as Avatar | undefined;

/** Hands of a T-pose, for props: every avatar is baked into one. */
function straightArms(): BindPose {
  const joints = Object.fromEntries(Object.entries(HUMANOID_BIND.joints).map(([b, v]) => [b, v.clone()])) as BindPose['joints'];
  const tips = { ...HUMANOID_BIND.tips };
  for (const [side, x] of [['left', 1], ['right', -1]] as const) {
    const shoulder = joints[`${side}UpperArm`];
    joints[`${side}LowerArm`] = shoulder.clone().add(new THREE.Vector3(x * 0.27, 0, 0));
    joints[`${side}Hand`] = shoulder.clone().add(new THREE.Vector3(x * 0.53, 0, 0));
    tips[`${side}Hand`] = shoulder.clone().add(new THREE.Vector3(x * 0.7, 0, 0));
  }
  return { joints, tips };
}

/** Avatars kept ready, so switching back and forth is quick. */
const KEEP = 3;

export function vrmPack(files: VrmFiles): ThreePack {
  const loading = new Map<string, Promise<VrmModel>>();
  const ready = new Map<string, VrmModel>();
  const modelOf = (character: CharacterData) => (character.model ? ready.get(character.model.id) : undefined);

  const body: ThreeBinding = {
    kind: 'procedural',
    variantKey: (character) => character.model?.id ?? '',
    build: ({ character }) => {
      const model = modelOf(character);
      const slot = new THREE.Group(); // the renderer names it
      slot.userData.sharedGeometry = true;
      return model ? slot.add(new Avatar(model).group) : slot;
    },
  };

  return {
    registry: 'placeholder',
    renderer: 'three',
    camera: { position: [0, 1.0, 4], target: [0, 0.86, 0], fov: 30, minDistance: 0.5, head: { position: [0.2, 1.42, 1.25], target: [0, 1.38, 0] } },
    // Starting points: each avatar brings its own.
    anchors: {
      head: { position: [0, 1.4, 0], bone: 'head' },
      crown: { position: [0, 1.55, 0], bone: 'head' },
      eyes: { position: [0, 1.4, 0.06], bone: 'head' },
      earL: { position: [0.075, 1.38, 0], bone: 'head' },
      earR: { position: [-0.075, 1.38, 0], bone: 'head' },
      neck: { position: [0, 1.27, 0], bone: 'neck' },
    },
    parts: Object.fromEntries(placeholderRegistry.parts.filter((p) => p.slot === 'body').map((p) => [p.id, body])),
    icons: {}, // its own pictures are of whole characters: poses and saved looks
    animationInfo: HUMANOID_ANIMATIONS,
    idleAnimation: 'idle',
    tPoseAnimation: 'tPose',
    props: propsFor(HUMANOID_PROPS, straightArms()),
    rig: (character) => modelOf(character)?.rig ?? {},
    credit: (character) => modelOf(character)?.info.credit ?? null,
    async prepare({ model }) {
      if (!model || ready.has(model.id)) return;
      let pending = loading.get(model.id);
      if (!pending) {
        pending = files.get(model.id).then((data) => {
          if (!data) throw new Error(`The file of ${model.name} is not in this browser. Load it again from the Characters window`);
          return loadVrm(data);
        });
        loading.set(model.id, pending);
      }
      try {
        const loaded = await pending;
        ready.set(model.id, loaded);
        const old = [...ready.keys()].filter((id) => id !== model.id).slice(0, -(KEEP - 1));
        for (const id of old) ready.delete(id); // still on stage somewhere, maybe: the browser clears it up
      } finally {
        loading.delete(model.id);
      }
    },
    setup(scene, renderer) {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      // Together they show the texture's own colors.
      const key = new THREE.DirectionalLight(0xffffff, Math.PI * 0.65);
      key.position.set(1.1, 2.6, 3);
      key.target.position.set(0, 0.9, 0);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      Object.assign(key.shadow.camera, { left: -1.05, right: 1.05, top: 1.15, bottom: -1.15, near: 1, far: 6 });
      key.shadow.bias = -0.0006;
      scene.add(key, key.target, new THREE.AmbientLight(0xffffff, Math.PI * 0.35));
    },
    update(root, _character, state) {
      avatarIn(root)?.show(state);
    },
    simulate(root) {
      avatarIn(root)?.closeHands();
      return false;
    },
    viewOptions: ['shadows'],
    setOptions(root, options) {
      avatarIn(root)?.setOutlines(options.filter === 'none');
    },
  };
}
