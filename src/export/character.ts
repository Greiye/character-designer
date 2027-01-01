/** A 3D character as files a game engine loads: GLB, props, credits and the character file. */
import * as THREE from 'three';
import { serializeCharacter, withHidden, withStandIns, type CharacterData, type Credit, type ExpressionDef, type GameExport, type GameExportChoice, type GameExportDetail, type GameExportFile, type PartRegistry } from '../core';
import { GAME_SET } from '../core/gameExport';
import { ThreeRenderer } from '../renderers/three/ThreeRenderer';
import type { SpringJointData } from '../renderers/three/springs';
import type { ThreePack } from '../renderers/three/types';
import { zip } from '../sprites/zip';
import { exportVectors } from './svg';
import { Baker } from './bake';
import { copyright, creditsText, partCredits } from './credits';
import { meshesOf, triangles, writeGlb } from './glb';
import { ClipMaker } from './motion';
import { breathe, FACE_STATES, fileName, megabytes } from './names';
import { meshesUnder, piecesOf, placed, type Piece } from './pieces';
import { propGlb } from './props';
import { slimmer, tucked, welded } from './slim';
import { ExportRig } from './skeleton';
import { SoftMotion } from './soft';
import { eyeBones, hangHair, winks } from './strands';
import { PaintedFace, SurfaceMaker, redrawnFace, type Surface } from './surfaces';
import { standInT } from './tpose';
import { toVrm, type ToonLook, type VrmChain } from './vrm';

export interface CharacterExportOptions {
  /** Expressions to put in the file, as morph targets. */
  expressions?: readonly ExpressionDef[];
  /** What the look is made with that asks for no credit, for CREDITS.txt. */
  sources?: readonly Credit[];
  /** Goes into the file names, e.g. `anime`. */
  view?: string;
  /** Triangle budgets to choose from, the default first. Leave it out for looks that are light already. */
  details?: readonly GameExportDetail[];
  /** The VRM file an imported model came from. It is handed out as it is; other characters are written anew. */
  original?(character: CharacterData): Promise<ArrayBuffer | null>;
}

/** Meters a surface may move. */
const SLACK: Record<GameExportDetail, number> = { full: 0, balanced: 0.001, light: 0.0035 };

/** Normals of what faces forward, turned up. */
function lifted(normal: Float32Array): Float32Array {
  const n = new THREE.Vector3();
  const out = normal.slice();
  for (let i = 0; i < out.length; i += 3) {
    n.fromArray(out, i);
    n.y += 0.35 * Math.max(0, n.z);
    n.normalize().toArray(out, i);
  }
  return out;
}

/** The anime look's own light (see `animeShading`), for avatars. */
const TOON: Record<string, ToonLook> = {
  skin: { shade: [0.88, 0.69, 0.66], from: 0.02, to: 0.1 },
  hair: { shade: [0.7, 0.68, 0.78], from: 0.1, to: 0.22 },
  cloth: { shade: [0.62, 0.62, 0.72], from: 0.1, to: 0.22 },
};

/** Surfaces of the anime look with toon materials: one per kind of light, on the same textures. */
function toon(surfaces: readonly Surface[]): Surface[] {
  const made = new Map<string, Surface['material']>();
  return surfaces.map(({ piece, material }) => {
    const tone = piece.material.userData.anime as string | undefined;
    const ink = piece.mesh.name === 'face' ? 0.13 : tone === 'hair' ? 0.22 : undefined;
    const key = [material.uuid, tone, ink].join();
    if (!made.has(key)) {
      const own = material.clone();
      own.name = tone === 'hair' ? 'hair' : material.name;
      if (own instanceof THREE.MeshStandardMaterial) Object.assign(own, { roughnessMap: null, metalnessMap: null, roughness: 1, metalness: 0 }); // toon light has no gloss
      own.userData = { toon: { ...(TOON[tone ?? ''] ?? TOON.cloth!), ...(ink ? { ink } : {}) } satisfies ToonLook };
      made.set(key, own);
    }
    return { piece, material: made.get(key)! };
  });
}

/** Looks that take no light (`userData.unlit` on their material) don't take any in the game either. */
function unlit(surfaces: readonly Surface[]): Surface[] {
  const made = new Map<THREE.Material, THREE.MeshBasicMaterial>();
  return surfaces.map((surface) => {
    const { piece, material } = surface;
    if (!piece.material.userData.unlit) return surface;
    const { name, map, color, side, alphaTest, transparent, opacity, vertexColors } = material;
    if (!made.has(material)) made.set(material, Object.assign(new THREE.MeshBasicMaterial({ map, color, side, alphaTest, transparent, opacity, vertexColors }), { name }));
    return { piece, material: made.get(material)! };
  });
}

/** The rig's springs as VRM has them: chains with a node at their end. Adds the ends that are missing. */
function chainsOf(rig: ExportRig): VrmChain[] {
  const { bones } = rig;
  const next = (i: number) => bones.findIndex((b) => b.parent === i && b.spring);
  const swings = (i: number): boolean => i >= 0 && (!!bones[i]!.spring || swings(bones[i]!.parent));
  const starts = bones.flatMap((b, i) => (b.spring && b.spring.length > 1e-4 && !(b.parent >= 0 && bones[b.parent]!.spring && next(b.parent) === i) ? [i] : []));
  return starts.map((start) => {
    const names: string[] = [];
    const joints: VrmChain['joints'] = [];
    const { collide, groups } = bones[start]!.spring!;
    for (let i = start; i >= 0; i = next(i)) {
      const { name, at, spring } = bones[i]!;
      names.push(name);
      joints.push({ ...vrmSpring(spring!), radius: spring!.hitRadius });
      if (next(i) >= 0) continue;
      names.push(`${name}_end`);
      bones.push({ name: `${name}_end`, parent: i, at: new THREE.Vector3(...(spring!.axis ?? [0, -1, 0])).multiplyScalar(spring!.length).add(at), from: new THREE.Object3D() });
    }
    return { bones: names, joints, collide, ...(groups ? { groups } : {}), ...(swings(bones[start]!.parent) ? { nested: true } : {}) };
  });
}

/** The maker's springs close a share of the gap per step, VRM's move a fixed distance: the inverse of the import's `springParams`. */
export function vrmSpring({ length, stiffness, drag, gravity }: Pick<SpringJointData, 'length' | 'stiffness' | 'drag' | 'gravity'>): { stiffness: number; drag: number; gravity: number } {
  const STEP = 1 / 60;
  const kept = 1 - Math.min(0.9, stiffness * STEP);
  return { stiffness: (length * (1 / kept - 1)) / STEP, drag, gravity: (gravity * 9.8 * STEP) / kept };
}

/** Head and shoulders, as a square PNG. */
async function photo(renderer: ThreeRenderer): Promise<Uint8Array | undefined> {
  const stage = document.createElement('div');
  try {
    renderer.mount(stage);
    renderer.object.updateMatrixWorld(true);
    const eyes = renderer.anchor('eyes')!.getWorldPosition(new THREE.Vector3());
    const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 20);
    camera.position.copy(eyes).add(new THREE.Vector3(0.3, 0.02, 1.25));
    camera.lookAt(eyes.x, eyes.y - 0.04, eyes.z);
    camera.updateMatrixWorld();
    const blob = await new Promise<Blob | null>((resolve) => renderer.photograph(camera, 512, 512).toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
  } catch {
    return undefined; // an avatar without a picture is still one
  }
}

export interface CharacterFiles {
  files: Record<string, Uint8Array<ArrayBuffer>>;
  triangles: number;
  bones: number;
  clips: string[];
  expressions: string[];
  credits: Credit[];
}

/** Builds the character once more, off screen, and writes what it finds. */
export async function exportCharacter(registry: PartRegistry, pack: ThreePack, character: CharacterData, choice: GameExportChoice, options: CharacterExportOptions = {}, progress: (done: number) => void = () => {}): Promise<CharacterFiles> {
  const { expressions = [], sources = [], view } = options;
  const vrm = choice.format === 'vrm0' ? 0 : choice.format === 'vrm1' ? 1 : null;
  const { hidden = [], textureStyle, fabricDetail, skinDetail, bodyPhysics, bodySoftness } = choice.view;
  const renderer = new ThreeRenderer(registry, pack, { controls: false, springs: false, animate: false });
  const baker = new Baker();
  const made: THREE.Mesh[] = [];
  try {
    renderer.setOptions({ hidden, ...(textureStyle ? { textureStyle } : {}), ...(fabricDetail !== undefined ? { fabricDetail } : {}), ...(skinDetail !== undefined ? { skinDetail } : {}), ...(bodyPhysics !== undefined ? { bodyPhysics } : {}), ...(bodySoftness !== undefined ? { bodySoftness } : {}) });
    // Standing in the bind pose: the pose it rests in is one of the clips.
    const { pose, ...own } = character;
    // An avatar rests with a calm face: the others are its expressions.
    const standing: CharacterData = vrm !== null && own.face ? { ...own, face: { ...own.face, expression: expressions[0]?.id ?? own.face.expression } } : own;
    await renderer.render(standing);
    progress(0.1);
    const drawn = withStandIns(registry, withHidden(registry, standing, hidden), (id) => !!pack.parts[id]);
    const whole = renderer.credit(drawn);
    const credits = whole ? [whole] : partCredits(registry, drawn);

    const own3d = pack.rig?.(drawn);
    const root = renderer.object.children[0]!;
    const rig = new ExportRig(root);
    const eyes = renderer.anchor('eyes');
    const middle = rig.place(renderer.anchor('head') ?? rig.bones[Math.max(0, rig.find('head'))]!.from);
    if (eyes) middle.y = rig.place(eyes).y;

    // ---- shapes and faces

    const maker = new SurfaceMaker(baker, choice.textureSize, false, vrm !== null);
    const redrawn: { mesh: THREE.Mesh; rest: Piece[]; others: Map<string, Piece[]> }[] = [];
    const painted: PaintedFace[] = [];
    const bending: { mesh: THREE.Mesh; pieces: Piece[]; key: string; rest: Float32Array }[] = [];
    let toonLook = false;
    const isRedrawn = (mesh: THREE.Mesh) => !!mesh.userData.redrawnFace;
    /** Changes whenever the mesh's points do. */
    const keyOf = (mesh: THREE.Mesh) => [mesh.geometry.uuid, (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).version, ...mesh.matrixWorld.elements, ...(mesh.morphTargetInfluences ?? [])].join();
    for (const mesh of meshesUnder(root)) {
      const pieces = piecesOf(mesh, rig, rig.toFile);
      toonLook ||= vrm !== null && pieces.some((p) => p.material.userData.anime);
      if (isRedrawn(mesh)) redrawn.push({ mesh, rest: pieces, others: new Map() });
      else bending.push({ mesh, pieces, key: keyOf(mesh), rest: placed(mesh, rig.toFile, false).position });
    }
    for (const { mesh, pieces } of bending) {
      const face = mesh.userData.paintedFace as true | ((geometry: THREE.BufferGeometry, vertex: number) => boolean) | undefined;
      if (!face) continue;
      for (const piece of pieces.splice(0)) {
        const { front, rest } = PaintedFace.part(piece, face);
        // Drawn faces keep their own shadows. Under ordinary light their straight-down cheeks would be darker than the neck, so they look up a little.
        if (typeof face === 'function' && !toonLook) for (const p of [front, rest]) if (p) p.normal = lifted(p.normal);
        if (front) painted.push(new PaintedFace(front, maker, baker, choice.textureSize));
        if (rest) pieces.push(rest);
      }
    }
    const resting = standing.face?.expression ?? expressions[0]?.id ?? null;
    const states = [
      ...expressions.filter((e) => e.id !== resting).map((e) => [e.id, () => renderer.setExpression(e.id)] as const),
      ...Object.entries(FACE_STATES).map(([name, state]) => [name, () => renderer.setFaceState(state)] as const),
    ];
    const calm = async () => {
      await renderer.setExpression(null);
      await renderer.setFaceState({ mouth: null, blink: 0 });
    };
    for (const [i, [name, show]] of states.entries()) {
      await calm();
      await show();
      root.updateMatrixWorld(true);
      for (const { mesh, others } of redrawn) others.set(name, piecesOf(mesh, rig, rig.toFile));
      for (const face of painted) face.shoot(name);
      for (const { mesh, pieces, key, rest } of bending) {
        if (keyOf(mesh) === key) continue;
        const { position } = placed(mesh, rig.toFile, false);
        if (position.length !== rest.length || position.every((v, k) => Math.abs(v - rest[k]!) < 1e-6)) continue;
        for (const piece of pieces) {
          const from = piece.source;
          piece.states.set(name, from ? Float32Array.from({ length: from.length * 3 }, (_, k) => position[from[Math.floor(k / 3)]! * 3 + (k % 3)]!) : position);
        }
      }
      progress(0.1 + (0.4 * (i + 1)) / states.length);
      await breathe();
    }
    await calm();

    for (const { rest, others } of redrawn) {
      rest.forEach((piece, i) => maker.add(redrawnFace(piece, new Map([...others].flatMap(([name, p]) => (p[i] ? [[name, p[i]!]] : []))), middle)));
    }
    const slack = SLACK[choice.detail ?? 'full'];
    const slim = slack ? await slimmer() : null;
    if (!slim) for (const { pieces } of bending) pieces.forEach((piece) => maker.add(piece));
    else {
      const all = bending.flatMap(({ mesh, pieces }) => pieces.map((piece) => ({ piece: welded(piece), more: (mesh.userData.exportSlack as number | undefined) ?? 1 })));
      // Many small round things, like curls, may lose more.
      tucked(all.map(({ piece }) => piece), slack * 1.5).forEach((piece, i) => maker.add(slim(piece, slack * all[i]!.more)));
    }
    for (const face of painted) face.finish(middle, choice.textureSize);
    await breathe();
    let surfaces = unlit(maker.finish());
    const collidersOf = () => own3d?.springColliders ?? pack.springColliders ?? [];
    let avatar: Pick<Parameters<typeof toVrm>[1], 'chains' | 'colliders' | 'eyes'> | null = null;
    if (vrm !== null) {
      const pieces = surfaces.map((s) => winks(s.piece));
      hangHair(rig, pieces);
      eyeBones(rig, pieces);
      const brow = rig.bones.length;
      if (eyes) rig.bones.push({ name: 'eyes', parent: rig.find('head'), at: rig.place(eyes), from: new THREE.Object3D() });
      const inFile = new THREE.Matrix4().multiplyMatrices(rig.toFile, root.matrixWorld);
      const stood = standInT(rig, pieces, vrm === 0);
      const head = rig.bones[rig.find('head')]!.at;
      const [marker] = rig.bones.splice(brow, eyes ? 1 : 0);
      surfaces = surfaces.map(({ material }, i) => ({ piece: stood.pieces[i]!, material }));
      if (toonLook) surfaces = toon(surfaces);
      avatar = {
        chains: chainsOf(rig),
        colliders: stood.colliders(collidersOf().map((c) => ({ ...c, position: new THREE.Vector3(...c.position).applyMatrix4(inFile).toArray(), radius: c.radius * root.scale.y })))
          .map(({ bone, group, offset, radius }) => ({ bone: rig.bones[bone]!.name, group, offset: offset.toArray(), radius })),
        eyes: marker ? marker.at.clone().sub(head).toArray() : [0, 0.06, 0],
      };
    }
    const { roots, skeleton } = rig.build();
    made.push(...meshesOf(surfaces, skeleton));
    progress(0.65);
    await breathe();

    if (vrm !== null && avatar) {
      const top = new THREE.Group();
      top.name = 'avatar';
      top.add(...roots, ...made);
      const glb = await writeGlb(top, [], copyright(credits));
      const thumbnail = await photo(renderer);
      const { author, sharing } = choice;
      const data = toVrm(glb, { version: vrm, name: character.name, terms: { ...(author ? { author } : {}), ...(sharing ? { sharing } : {}) }, credits, swaps: !!(redrawn.length || painted.length), ...avatar, ...(thumbnail ? { thumbnail } : {}) });
      progress(1);
      const named = [...new Set(made.flatMap((m) => Object.keys(m.morphTargetDictionary ?? {})))];
      return { files: { [`${fileName(character.name)}.vrm`]: data }, triangles: triangles(made), bones: rig.bones.length, clips: [], expressions: named, credits };
    }

    // ---- the file's tree

    const top = new THREE.Group();
    top.name = character.name.replace(/[^\w-]+/g, '_') || 'character';
    top.scale.copy(rig.stretch);
    top.add(...roots, ...made);
    renderer.object.traverse((o) => {
      if (!o.name.startsWith('anchor:')) return;
      const place = new THREE.Group();
      place.name = `anchor_${o.name.slice('anchor:'.length)}`;
      const bone = rig.bones.findIndex((b) => b.from === o.parent);
      place.position.copy(rig.place(o));
      if (bone >= 0) place.position.sub(rig.bones[bone]!.at);
      (bone >= 0 ? skeleton.bones[bone]! : top).add(place);
    });

    // ---- clips and props

    const clips = own3d?.animations ?? pack.animations ?? {};
    const wanted = [...new Set([...choice.clips, ...(pose ? [pose] : [])])].filter((name) => clips[name]);
    const body = new ClipMaker(rig, own3d?.clipShoulders ?? pack.clipShoulders);
    const soft = new SoftMotion(rig, body, (dt) => void pack.simulate?.(root, dt));
    const fingers = rig.bones.some((b) => /(Thumb|Index|Middle|Ring|Little)(Proximal|Intermediate|Distal)$/.test(b.from.name));
    const usedBy = new Map<string, string[]>();
    const animations: THREE.AnimationClip[] = [];
    for (const name of wanted) {
      const info = pack.animationInfo?.[name];
      const props = (info?.props ?? []).filter((p) => pack.props?.[p]);
      for (const p of props) usedBy.set(p, [...(usedBy.get(p) ?? []), name]);
      const turned = new Map<number, THREE.Quaternion>();
      if (fingers && props.length) {
        // Hands close around what they hold.
        renderer.setProps(props);
        pack.simulate?.(root, 0);
        rig.turns().forEach((q, i) => Math.abs(q.w) < 1 - 1e-6 && turned.set(i, q));
        renderer.setProps([]);
        pack.simulate?.(root, 0);
      }
      const written = body.write(name, clips[name]!, info, turned);
      soft.add(written, clips[name]!, !!info?.loop);
      animations.push(written);
    }
    progress(0.75);
    await breathe();

    const files: Record<string, Uint8Array<ArrayBuffer>> = {};
    const base = fileName(character.name);
    const springColliders = collidersOf().map((c) => {
      const size = root.scale.y;
      return { ...c, position: new THREE.Vector3(...c.position).applyMatrix4(root.matrixWorld).applyMatrix4(rig.toFile).toArray(), radius: c.radius * size };
    });
    const named = [...new Set(made.flatMap((m) => Object.keys(m.morphTargetDictionary ?? {})))];
    top.userData = {
      name: character.name,
      ...(view ? { view } : {}),
      expression: resting,
      ...(credits.length ? { credits } : {}),
      ...(springColliders.length && rig.bones.some((b) => b.spring) ? { springColliders } : {}),
    };
    files[`${base}.glb`] = await writeGlb(top, animations, copyright(credits));
    progress(0.9);
    await breathe();

    let count = triangles(made);
    if (choice.props) {
      for (const [name, by] of usedBy) {
        renderer.setProps([name]);
        const object = root.getObjectByName(`prop:${name}`);
        if (!object) continue;
        const prop = await propGlb(name, pack.props![name]!, object, rig, baker, by.map((n) => ({ name: n, clip: clips[n]!, info: pack.animationInfo?.[n] })), body);
        files[`props/${name}.glb`] = prop.data;
        renderer.setProps([]);
        await breathe();
      }
    }
    files[`${base}.character.json`] = new TextEncoder().encode(serializeCharacter(character));
    files['CREDITS.txt'] = new TextEncoder().encode(creditsText(character.name, credits, whole ? [] : sources));
    progress(1);
    return { files, triangles: count, bones: rig.bones.length, clips: wanted, expressions: named, credits };
  } finally {
    baker.dispose();
    for (const mesh of made) mesh.geometry.dispose();
    renderer.dispose();
  }
}

/** The export window's entry for a 3D view. */
export function gameExport3D(registry: PartRegistry, pack: ThreePack, options: CharacterExportOptions = {}): GameExport {
  const clips = Object.fromEntries(Object.entries(pack.animationInfo ?? {}).map(([name, { label, group }]) => [name, { label, group }]));
  return {
    about: 'A GLB file with the body, clothes, textures, skeleton, animations and expressions in one, for three.js, Godot, Unreal, Blender and Unity (with its glTFast package).',
    formats: options.original ? ['glb', 'vrm', 'svg8', 'svg16'] : ['glb', 'vrm0', 'vrm1', 'svg8', 'svg16'],
    clips,
    gameSet: GAME_SET.filter((name) => clips[name]),
    textureSizes: [2048, 1024, 512],
    ...(options.details ? { details: options.details } : {}),
    props: !!pack.props,
    async run(character, choice, progress): Promise<GameExportFile> {
      if (choice.format === 'vrm') {
        const file = await options.original?.(character);
        if (!file) throw new Error('This character has no VRM file of its own');
        const data = new Uint8Array(file);
        progress(1);
        return { name: `${fileName(character.name)}.vrm`, data, summary: `the avatar's own file, unchanged, ${megabytes(data.length)}. Its author's terms are in it.` };
      }
      if (choice.format === 'svg8' || choice.format === 'svg16') {
        return exportVectors(registry, pack, character, choice, choice.format === 'svg8' ? 8 : 16, { sources: options.sources }, progress);
      }
      const out = await exportCharacter(registry, pack, character, choice, options, progress);
      const base = `${fileName(character.name)}${options.view ? `-${options.view}` : ''}`;
      const avatar = out.files[`${fileName(character.name)}.vrm`];
      if (avatar) {
        const facts = [`${out.triangles.toLocaleString('en')} triangles`, `${out.bones} bones`, `${out.expressions.length} face shapes`, megabytes(avatar.length)];
        return { name: `${base}.vrm`, data: avatar, summary: `${facts.join(', ')}.${out.credits.length ? ' It names who has to be credited.' : ''}` };
      }
      const data = zip(out.files);
      const props = Object.keys(out.files).filter((f) => f.startsWith('props/')).length;
      const parts = [`${out.triangles.toLocaleString('en')} triangles`, `${out.bones} bones`, `${out.clips.length} animations`, `${out.expressions.length} face shapes`, ...(props ? [`${props} props`] : []), megabytes(data.length)];
      return { name: `${base}.zip`, data, summary: `${parts.join(', ')}.${out.credits.length ? ' Credit is needed, see CREDITS.txt.' : ''}` };
    },
  };
}
