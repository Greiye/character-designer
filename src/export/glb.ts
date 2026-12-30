/** Puts surfaces, bones and clips together and writes them as one GLB. */
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { part, type Piece } from './pieces';
import type { Surface } from './surfaces';

/** Meters a vertex has to move for an expression to count. */
const MOVES = 2e-5;

/** Leaves out expressions that move nothing here. */
function withMoves(piece: Piece): Piece {
  const states = new Map([...piece.states].filter(([, to]) => to.some((v, i) => Math.abs(v - piece.position[i]!) > MOVES)));
  return { ...piece, states };
}

/** The triangles that expressions move, apart from the rest: only they need to be sent to the graphics card with every expression. */
function split(piece: Piece): { still: Piece | null; face: Piece | null } {
  const from = withMoves(piece);
  if (!from.states.size) return { still: from, face: null };
  const moves = new Uint8Array(from.position.length / 3);
  for (const to of from.states.values()) for (let i = 0; i < to.length; i++) if (Math.abs(to[i]! - from.position[i]!) > MOVES) moves[Math.floor(i / 3)] = 1;
  const moving = (t: number) => [0, 1, 2].some((k) => moves[from.index[t * 3 + k]!]);
  const still = part(from, (t) => !moving(t));
  return { still: still && { ...still, states: new Map() }, face: part(from, moving) };
}

/** One geometry of all pieces, in which corners that are the same share a vertex. */
export function merged(pieces: readonly Piece[], options: { skinned: boolean; colors: boolean; uvs: boolean }): THREE.BufferGeometry {
  const names = [...new Set(pieces.flatMap((p) => [...p.states.keys()]))];
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const index: number[] = [];
  const moves = names.map((): number[] => []);
  for (const piece of pieces) {
    const known = new Map<string, number>();
    const tones = options.colors ? piece.geometry.getAttribute('color') : undefined;
    const states = names.map((name) => piece.states.get(name));
    const slot = new Map<number, number>();
    for (let t = 0; t < piece.index.length; t += 3) {
      const corners = [0, 1, 2].map((k) => {
        const v = piece.index[t + k]!;
        const done = slot.get(v);
        if (done !== undefined) return done;
        const three = (a: ArrayLike<number>) => [a[v * 3]!, a[v * 3 + 1]!, a[v * 3 + 2]!];
        const p = three(piece.position);
        const n = three(piece.normal);
        const at = options.uvs ? [piece.uv![v * 2]!, piece.uv![v * 2 + 1]!] : [];
        const c = tones ? [tones.getX(v), tones.getY(v), tones.getZ(v)].map((x) => Math.min(1, x)) : options.colors ? [1, 1, 1] : [];
        const j = options.skinned ? [0, 1, 2, 3].map((i) => piece.joints[v * 4 + i]!) : [];
        const w = options.skinned ? [0, 1, 2, 3].map((i) => piece.weights[v * 4 + i]!) : [];
        const d = states.map((s) => (s ? three(s).map((x, i) => (Math.abs(x - p[i]!) > 1e-6 ? x - p[i]! : 0)) : [0, 0, 0]));
        const key = [...p, ...n, ...at, ...c, ...j, ...w, ...d.flat()].map((x) => Math.round(x * 1e5)).join();
        let i = known.get(key);
        if (i === undefined) {
          i = position.length / 3;
          known.set(key, i);
          position.push(...p);
          const l = Math.hypot(...n);
          normal.push(...(l > 1e-6 ? n.map((x) => x / l) : [0, 1, 0]));
          uv.push(...at);
          color.push(...c);
          joints.push(...j);
          weights.push(...w);
          d.forEach((x, m) => moves[m]!.push(...x));
        }
        slot.set(v, i);
        return i;
      }) as [number, number, number];
      if (corners[0] !== corners[1] && corners[1] !== corners[2] && corners[0] !== corners[2]) index.push(...corners);
    }
  }
  const g = new THREE.BufferGeometry();
  const attribute = (name: string, values: number[], size: number) => values.length && g.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  attribute('position', position, 3);
  attribute('normal', normal, 3);
  attribute('uv', uv, 2);
  attribute('color', color, 3);
  attribute('skinWeight', weights, 4);
  if (joints.length) g.setAttribute('skinIndex', joints.some((j) => j > 255) ? new THREE.Uint16BufferAttribute(joints, 4) : new THREE.Uint8BufferAttribute(joints, 4));
  g.setIndex(position.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  if (names.length) {
    g.morphTargetsRelative = true;
    g.morphAttributes.position = moves.map((m, i) => Object.assign(new THREE.Float32BufferAttribute(m, 3), { name: names[i]! }));
  }
  return g;
}

/** As few meshes as there are materials, with the moving parts of the face in their own. */
export function meshesOf(surfaces: readonly Surface[], skeleton: THREE.Skeleton | null): THREE.Mesh[] {
  const groups = new Map<string, { material: Surface['material']; face: boolean; pieces: Piece[] }>();
  for (const { piece, material } of surfaces) {
    const { still, face } = split(piece);
    for (const [found, moves] of [[still, false], [face, true]] as const) {
      if (!found) continue;
      const key = `${material.uuid}|${moves}`;
      if (!groups.has(key)) groups.set(key, { material, face: moves, pieces: [] });
      groups.get(key)!.pieces.push(found);
    }
  }
  const taken = new Set<string>();
  // See-through ones last, as they are drawn.
  return [...groups.values()].sort((a, b) => Number(a.material.transparent) - Number(b.material.transparent)).map(({ material, face, pieces }) => {
    const geometry = merged(pieces, { skinned: !!skeleton, colors: material.vertexColors, uvs: Object.values(material).some((v) => (v as THREE.Texture | null)?.isTexture) });
    const mesh = skeleton ? new THREE.SkinnedMesh(geometry, material) : new THREE.Mesh(geometry, material);
    const base = `${material.name || 'mesh'}${face && material.name !== 'face' ? '_face' : ''}`;
    mesh.name = base;
    for (let n = 2; taken.has(mesh.name); n++) mesh.name = `${base}_${n}`;
    taken.add(mesh.name);
    if (skeleton) (mesh as unknown as THREE.SkinnedMesh).bind(skeleton, new THREE.Matrix4());
    return mesh;
  });
}

export const triangles = (meshes: readonly THREE.Mesh[]): number => meshes.reduce((sum, m) => sum + m.geometry.index!.count / 3, 0);

/** What `GLTFExporter` hands its plugins, as far as it is used here. */
interface Writer {
  json: { asset: { copyright?: string; generator?: string }; nodes: { skin?: number }[]; skins?: { skeleton?: number }[] };
  nodeMap: Map<THREE.Object3D, number>;
  processSkin(mesh: THREE.Object3D): number | null;
}

export async function writeGlb(root: THREE.Object3D, animations: THREE.AnimationClip[], copyright?: string): Promise<Uint8Array<ArrayBuffer>> {
  const exporter = new GLTFExporter();
  exporter.register((given) => {
    const writer = given as unknown as Writer;
    return {
      beforeParse() {
        writer.json.asset.generator = 'Character Designer (three.js GLTFExporter)';
        if (copyright) writer.json.asset.copyright = copyright;
        // All meshes hang on one skeleton: write it once.
        const write = writer.processSkin.bind(writer);
        const skins = new Map<THREE.Skeleton, number | null>();
        writer.processSkin = (mesh) => {
          const { skeleton } = mesh as THREE.SkinnedMesh;
          if (!skins.has(skeleton)) skins.set(skeleton, write(mesh));
          const skin = skins.get(skeleton)!;
          // Optional, and wrong when bones have no common root.
          delete writer.json.skins?.[skin]?.skeleton;
          writer.json.nodes[writer.nodeMap.get(mesh)!]!.skin = skin;
          return skin;
        };
      },
    } as ReturnType<Parameters<GLTFExporter['register']>[0]>;
  });
  const data = await exporter.parseAsync(root, { binary: true, onlyVisible: false, animations });
  return new Uint8Array(data as ArrayBuffer);
}
