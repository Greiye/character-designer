/** A 3D character as files a game engine loads: GLB, props, credits and the character file. */
import * as THREE from 'three';
import { serializeCharacter, withHidden, withStandIns, type CharacterData, type Credit, type ExpressionDef, type GameExport, type GameExportChoice, type GameExportDetail, type GameExportFile, type PartRegistry } from '../core';
import { GAME_SET } from '../core/gameExport';
import { ThreeRenderer } from '../renderers/three/ThreeRenderer';
import type { ThreePack } from '../renderers/three/types';
import { zip } from '../sprites/zip';
import { Baker } from './bake';
import { copyright, creditsText, partCredits } from './credits';
import { meshesOf, triangles, writeGlb } from './glb';
import { ClipMaker } from './motion';
import { breathe, FACE_STATES, fileName, megabytes } from './names';
import { meshesUnder, piecesOf, placed, type Piece } from './pieces';
import { propGlb } from './props';
import { slimmer, tucked, welded } from './slim';
import { ExportRig } from './skeleton';
import { PaintedFace, SurfaceMaker, redrawnFace } from './surfaces';

export interface CharacterExportOptions {
  /** Expressions to put in the file, as morph targets. */
  expressions?: readonly ExpressionDef[];
  /** What the look is made with that asks for no credit, for CREDITS.txt. */
  sources?: readonly Credit[];
  /** Goes into the file names, e.g. `anime`. */
  view?: string;
  /** Triangle budgets to choose from, the default first. Leave it out for looks that are light already. */
  details?: readonly GameExportDetail[];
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

export interface CharacterFiles {
  files: Record<string, Uint8Array>;
  triangles: number;
  bones: number;
  clips: string[];
  expressions: string[];
  credits: Credit[];
}

/** Builds the character once more, off screen, and writes what it finds. */
export async function exportCharacter(registry: PartRegistry, pack: ThreePack, character: CharacterData, choice: GameExportChoice, options: CharacterExportOptions = {}, progress: (done: number) => void = () => {}): Promise<CharacterFiles> {
  const { expressions = [], sources = [], view } = options;
  const { hidden = [], textureStyle, fabricDetail, skinDetail } = choice.view;
  const renderer = new ThreeRenderer(registry, pack, { controls: false, springs: false, animate: false });
  const baker = new Baker();
  const made: THREE.Mesh[] = [];
  try {
    renderer.setOptions({ hidden, ...(textureStyle ? { textureStyle } : {}), ...(fabricDetail !== undefined ? { fabricDetail } : {}), ...(skinDetail !== undefined ? { skinDetail } : {}) });
    // Standing in the bind pose: the pose it rests in is one of the clips.
    const { pose, ...standing } = character;
    await renderer.render(standing);
    progress(0.1);
    const drawn = withStandIns(registry, withHidden(registry, standing, hidden), (id) => !!pack.parts[id]);
    const own = renderer.credit(drawn);
    const credits = own ? [own] : partCredits(registry, drawn);

    const root = renderer.object.children[0]!;
    const rig = new ExportRig(root);
    const eyes = renderer.anchor('eyes');
    const middle = rig.place(renderer.anchor('head') ?? rig.bones[Math.max(0, rig.find('head'))]!.from);
    if (eyes) middle.y = rig.place(eyes).y;

    // ---- shapes and faces

    const maker = new SurfaceMaker(baker, choice.textureSize);
    const redrawn: { mesh: THREE.Mesh; rest: Piece[]; others: Map<string, Piece[]> }[] = [];
    const painted: PaintedFace[] = [];
    const bending: { mesh: THREE.Mesh; pieces: Piece[]; key: string; rest: Float32Array }[] = [];
    const isRedrawn = (mesh: THREE.Mesh) => !!mesh.userData.redrawnFace;
    /** Changes whenever the mesh's points do. */
    const keyOf = (mesh: THREE.Mesh) => [mesh.geometry.uuid, (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).version, ...mesh.matrixWorld.elements, ...(mesh.morphTargetInfluences ?? [])].join();
    for (const mesh of meshesUnder(root)) {
      const pieces = piecesOf(mesh, rig, rig.toFile);
      if (isRedrawn(mesh)) redrawn.push({ mesh, rest: pieces, others: new Map() });
      else bending.push({ mesh, pieces, key: keyOf(mesh), rest: placed(mesh, rig.toFile, false).position });
    }
    for (const { mesh, pieces } of bending) {
      const face = mesh.userData.paintedFace as true | ((geometry: THREE.BufferGeometry, vertex: number) => boolean) | undefined;
      if (!face) continue;
      for (const piece of pieces.splice(0)) {
        const { front, rest } = PaintedFace.part(piece, face);
        // Drawn faces keep their own shadows. Under ordinary light their straight-down cheeks would be darker than the neck, so they look up a little.
        if (typeof face === 'function') for (const p of [front, rest]) if (p) p.normal = lifted(p.normal);
        if (front) painted.push(new PaintedFace(front, maker, baker, choice.textureSize));
        if (rest) pieces.push(rest);
      }
    }
    const resting = character.face?.expression ?? expressions[0]?.id ?? null;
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
    const { roots, skeleton } = rig.build();
    made.push(...meshesOf(maker.finish(), skeleton));
    progress(0.65);
    await breathe();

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

    const own3d = pack.rig?.(drawn);
    const clips = own3d?.animations ?? pack.animations ?? {};
    const wanted = [...new Set([...choice.clips, ...(pose ? [pose] : [])])].filter((name) => clips[name]);
    const body = new ClipMaker(rig, own3d?.clipShoulders ?? pack.clipShoulders);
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
      animations.push(body.write(name, clips[name]!, info, turned));
    }
    progress(0.75);
    await breathe();

    const files: Record<string, Uint8Array> = {};
    const base = fileName(character.name);
    const springColliders = (own3d?.springColliders ?? pack.springColliders ?? []).map((c) => {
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
    files['CREDITS.txt'] = new TextEncoder().encode(creditsText(character.name, credits, own ? [] : sources));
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
    clips,
    gameSet: GAME_SET.filter((name) => clips[name]),
    textureSizes: [2048, 1024, 512],
    ...(options.details ? { details: options.details } : {}),
    props: !!pack.props,
    async run(character, choice, progress): Promise<GameExportFile> {
      const out = await exportCharacter(registry, pack, character, choice, options, progress);
      const base = `${fileName(character.name)}${options.view ? `-${options.view}` : ''}`;
      const data = zip(out.files);
      const props = Object.keys(out.files).filter((f) => f.startsWith('props/')).length;
      const parts = [`${out.triangles.toLocaleString('en')} triangles`, `${out.bones} bones`, `${out.clips.length} animations`, `${out.expressions.length} face shapes`, ...(props ? [`${props} props`] : []), megabytes(data.length)];
      return { name: `${base}.zip`, data, summary: `${parts.join(', ')}.${out.credits.length ? ' Credit is needed, see CREDITS.txt.' : ''}` };
    },
  };
}
