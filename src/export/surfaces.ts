/** Decides what texture and material every surface gets in the file. */
import * as THREE from 'three';
import type { SkinLayer } from '../content/skin/layer';
import { canvasOf, drawn, pictureOf, textureOf, type Baker, type Picture } from './bake';
import { exploded, part, swapped, type Piece } from './pieces';
import { islandsFromUv, overlap, pack, unfold, type Island } from './unwrap';

export interface Surface {
  piece: Piece;
  material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
}

type Lit = Partial<THREE.MeshStandardMaterial & THREE.MeshLambertMaterial>;

/** Tattoos, makeup and the like are drawn over it. */
const details = (piece: Piece) => (piece.mesh.userData.skin as SkinLayer | undefined)?.active ?? false;

/** Surfaces that are colors and textures and nothing else, or that only change how light falls: a file can hold them as they are. */
const plain = (piece: Piece) => (!!piece.material.userData.plain && !details(piece)) || piece.material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile;

/** Side of the square that a single color gets on a texture, in pixels. */
const DOT = 12;

/** Roughness and metalness: only physical materials have them. Anime ones shine by their own rules, so they come out matte. */
function shine(material: THREE.Material): [rough: number, metal: number] {
  const { isMeshStandardMaterial, roughness = 1, metalness = 0 } = material as Lit;
  if (!isMeshStandardMaterial) return [1, 0];
  return material.userData.anime ? [Math.max(0.9, roughness), 0] : [roughness, metalness];
}

/** Its normal map. How strong it is and which way it points, the exporter works out. */
function relief(material: THREE.Material): THREE.MeshStandardMaterialParameters {
  const { normalMap, normalScale } = material as Lit;
  return normalMap && normalScale?.x ? { normalMap, normalScale } : {};
}

/** As the look had it: baking shows both sides. */
const sideOf = ({ side }: Piece) => (side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide);

const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** A picture made `by` times brighter: a glTF color can't go past 1, ours do. */
function brighter(map: THREE.Texture, by: number): THREE.Texture {
  const canvas = drawn(map);
  const g = canvas.getContext('2d')!;
  const image = g.getImageData(0, 0, canvas.width, canvas.height);
  const to = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * toSrgb(Math.min(1, toLinear(i / 255) * by)));
  for (let i = 0; i < image.data.length; i++) if (i % 4 < 3) image.data[i] = to[image.data[i]!]!;
  g.putImageData(image, 0, 0);
  const out = map.clone();
  out.source = new THREE.Source(canvas);
  out.needsUpdate = true;
  return out;
}

/** What the surfaces of one character share. */
export class SurfaceMaker {
  readonly out: Surface[] = [];
  private readonly materials = new Map<string, THREE.Material>();
  private readonly atlas: Piece[] = [];
  private readonly sheets = new Map<string, Piece[]>();

  constructor(
    private readonly baker: Baker,
    private readonly size: number,
    /** Glowing things (a flame) keep their light. */
    private readonly unlit = false,
    /** For readers that ignore colors kept in the mesh: they go on the textures. */
    private readonly noColors = false,
  ) {}

  /** Files a surface under what has to be done with it. */
  add(piece: Piece): void {
    const { material, mesh } = piece;
    // Colors of the low-poly look's shared swatches, where the shader does nothing else.
    const swatches = (mesh.userData.plainUv as ((g: THREE.BufferGeometry) => Float32Array | null) | undefined)?.(piece.geometry);
    if (swatches) return void this.out.push({ piece: { ...piece, uv: swatches }, material: this.direct(piece) });
    const { map, transparent, opacity = 1, vertexColors } = material as Lit;
    if (this.unlit && (material as THREE.MeshBasicMaterial).isMeshBasicMaterial) return void this.out.push({ piece: { ...piece, uv: new Float32Array((piece.position.length / 3) * 2) }, material: this.glowing(material as THREE.MeshBasicMaterial) });
    if (plain(piece) && !(this.noColors && vertexColors)) {
      const own = piece.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
      if (map || transparent || opacity < 1 || vertexColors) {
        const uv = own ? Float32Array.from({ length: own.count * 2 }, (_, i) => own.getComponent(i >> 1, i % 2)) : new Float32Array((piece.position.length / 3) * 2);
        if (map?.matrixAutoUpdate) map.updateMatrix();
        if (map && !map.matrix.equals(new THREE.Matrix3())) {
          const at = new THREE.Vector2();
          for (let i = 0; i < uv.length; i += 2) at.fromArray(uv, i).applyMatrix3(map.matrix).toArray(uv, i);
        }
        return void this.out.push({ piece: { ...piece, uv }, material: this.direct(piece) });
      }
    }
    const kept = this.ownLayout(piece);
    if (!kept) return void this.atlas.push(piece);
    // Outfits made of several pieces of one picture share it here, too.
    const second = material.userData.second as { color: { value: THREE.Color } } | undefined;
    const key = second ? [map!.uuid, (material as Lit).color!.getHexString(), second.color.value.getHexString()].join() : piece.mesh.uuid;
    this.sheets.set(key, [...(this.sheets.get(key) ?? []), kept]);
  }

  /** The surface on its own texture coordinates, if every point has a place to itself, or needs none. */
  ownLayout(piece: Piece): Piece | null {
    const { material, geometry } = piece;
    const own = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const { map } = material as Lit;
    if (!own || !map || piece.mesh.userData.plainUv) return null;
    const uv = Float32Array.from({ length: own.count * 2 }, (_, i) => own.getComponent(i >> 1, i % 2));
    for (const v of piece.index) for (let k = 0; k < 2; k++) if (uv[v * 2 + k]! < -1e-4 || uv[v * 2 + k]! > 1 + 1e-4) return null;
    if (!material.userData.uvOnly && overlap(uv, piece.index, 1, 1, 1024) > 0.01) return null;
    return { ...piece, uv };
  }

  /** Texture size for a surface that keeps its own coordinates. */
  sizeOf(piece: Piece): number {
    const { map } = piece.material as Lit;
    const own = (map?.image as { width?: number } | undefined)?.width ?? 1024;
    // Tattoos are drawn finer than the skin they are on.
    return Math.min(this.size, details(piece) ? Math.max(1024, own * 2) : own);
  }

  /** Bakes and hands out everything that was added. */
  finish(): Surface[] {
    for (const pieces of this.sheets.values()) {
      const picture = this.baker.bake(pieces, Math.max(...pieces.map((p) => this.sizeOf(p))));
      const { material } = pieces[0]!;
      const [roughness, metalness] = shine(material);
      const made = this.standard({ map: textureOf(canvasOf(picture)), ...relief(material), roughness, metalness, side: sideOf(pieces[0]!)  }, pieces[0]!.name.replace(/\W+/g, '_'));
      for (const piece of pieces) this.out.push({ piece, material: made });
    }
    this.finishAtlas();
    return this.out;
  }

  /** Clothes, armor and accessories on one texture, with one more for how they shine. */
  private finishAtlas(): void {
    if (!this.atlas.length) return;
    const { pieces, size, dots } = layout(this.atlas, this.size);
    const picture = this.baker.bake(pieces, size);
    const looks = pieces.map((p) => shine(p.material));
    const canvas = canvasOf(picture);
    const g = canvas.getContext('2d')!;
    for (const { x, y, color } of dots) (g.fillStyle = `#${color.getHexString()}`), g.fillRect(x - 2, y - 2, DOT + 4, DOT + 4);
    const map = textureOf(canvas);
    const same = looks.every(([r, m]) => r === looks[0]![0] && m === looks[0]![1]);
    const [roughness, metalness] = same ? looks[0]! : [1, 1];
    const gloss = same ? null : textureOf(glossCanvas(pieces, looks, size / 2, dots), { srgb: false });
    const made = [THREE.FrontSide, THREE.DoubleSide].map((side) => this.standard({ map, roughness, metalness, roughnessMap: gloss, metalnessMap: gloss, side }, side === THREE.DoubleSide ? 'outfit' : 'parts'));
    pieces.forEach((piece) => this.out.push({ piece, material: made[sideOf(piece) === THREE.DoubleSide ? 1 : 0]! }));
  }

  /** A color that doesn't take light. */
  private glowing({ color, side }: THREE.MeshBasicMaterial): THREE.MeshBasicMaterial {
    const key = `glow ${color.getHexString()}`;
    const made = (this.materials.get(key) as THREE.MeshBasicMaterial | undefined) ?? Object.assign(new THREE.MeshBasicMaterial({ color, side }), { name: 'glow' });
    this.materials.set(key, made);
    return made;
  }

  /** The material as it is, in glTF's terms. */
  private direct(piece: Piece): THREE.MeshStandardMaterial {
    const { material, name } = piece;
    const m = material as Lit;
    const color = m.color?.clone() ?? new THREE.Color(1, 1, 1);
    const [roughness, metalness] = shine(material);
    const see = !!m.transparent || (m.opacity ?? 1) < 1;
    const glow = m.emissive ?? new THREE.Color(0, 0, 0);
    const key = JSON.stringify([m.map?.uuid, m.normalMap?.uuid, color.toArray(), glow.toArray(), m.emissiveMap?.uuid, roughness, metalness, m.side === THREE.DoubleSide, m.alphaTest, see, m.opacity, m.vertexColors]);
    const known = this.materials.get(key);
    if (known) return known as THREE.MeshStandardMaterial;
    let map = m.map ?? null;
    const top = Math.max(color.r, color.g, color.b);
    if (top > 1) {
      if (map) (map = brighter(map, top)), color.multiplyScalar(1 / top);
      else color.setRGB(Math.min(1, color.r), Math.min(1, color.g), Math.min(1, color.b));
    }
    const made = this.standard({
      map, color, ...relief(material), roughness, metalness, emissive: glow, emissiveMap: m.emissiveMap ?? null,
      side: sideOf(piece), alphaTest: m.alphaTest ?? 0, transparent: see, opacity: see ? (m.opacity ?? 1) : 1, vertexColors: !!m.vertexColors,
    }, name.replace(/\W+/g, '_'));
    this.materials.set(key, made);
    return made;
  }

  standard(options: THREE.MeshStandardMaterialParameters, name: string): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial(Object.fromEntries(Object.entries(options).filter(([, v]) => v !== null)));
    material.name = name;
    return material;
  }
}

/** Gives every surface its own place on a texture. The pieces come back in the same order; some have vertices of their own per triangle. */
export function layout(from: readonly Piece[], size: number): { pieces: Piece[]; size: number; dots: { x: number; y: number; piece: number; color: THREE.Color }[] } {
  const GAP = 4;
  const islands: (Island & { piece: number })[] = [];
  /** Pieces per color that needs no more than a dot on the texture. */
  const single = new Map<string, number[]>();
  const pieces = from.map((given, i) => {
    const { map, vertexColors, color } = given.material as Lit;
    let piece = given;
    if (plain(given) && !map && !vertexColors && color) {
      // One color: a dot on the texture is enough.
      const key = [color.getHexString(), ...shine(given.material)].join();
      const same = single.get(key);
      if (same) same.push(i);
      else single.set(key, [i]);
      return piece;
    }
    const uv = given.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const flat = given.mesh.userData.plainUv ? null : uv && islandsFromUv(given.position, Float32Array.from({ length: uv.count * 2 }, (_, k) => uv.getComponent(k >> 1, k % 2)), given.index);
    if (flat) islands.push(...flat.map((f) => ({ ...f, piece: i })));
    else {
      piece = exploded(given);
      islands.push(...unfold(piece.position).map((f) => ({ ...f, piece: i })));
    }
    return piece;
  });
  const uvs = pieces.map((p) => new Float32Array((p.position.length / 3) * 2));
  const { scale, at } = pack([...islands, ...[...single].map(() => ({ width: 0, height: 0, least: DOT }))], size, GAP);
  const dots: { x: number; y: number; piece: number; color: THREE.Color }[] = [];
  [...single.values()].forEach((same, i) => {
    const { x, y } = at[islands.length + i]!;
    dots.push({ x, y, piece: same[0]!, color: (from[same[0]!]!.material as THREE.MeshBasicMaterial).color });
    for (const p of same) for (let k = 0; k < uvs[p]!.length; k++) uvs[p]![k] = ((k % 2 ? y : x) + DOT / 2) / size;
  });
  islands.forEach(({ piece, vertices, places }, i) => {
    const { x, y, turned } = at[i]!;
    vertices.forEach((v, k) => {
      const [a, b] = [places[k * 2]! * scale, places[k * 2 + 1]! * scale];
      uvs[piece]!.set([(x + 0.5 + (turned ? b : a)) / size, (y + 0.5 + (turned ? a : b)) / size], v * 2);
    });
  });
  return { pieces: pieces.map((p, i) => ({ ...p, uv: uvs[i]! })), size, dots };
}

/** Roughness in green and metalness in blue, as glTF has them. */
function glossCanvas(pieces: readonly Piece[], looks: readonly [number, number][], size: number, dots: readonly { x: number; y: number; piece: number }[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgb(0, 230, 0)';
  g.fillRect(0, 0, size, size);
  g.lineWidth = 3;
  g.lineJoin = 'round';
  pieces.forEach(({ uv, index }, i) => {
    const [rough, metal] = looks[i]!;
    g.fillStyle = g.strokeStyle = `rgb(0, ${Math.round(rough * 255)}, ${Math.round(metal * 255)})`;
    g.beginPath();
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]! * 2, index[t + 1]! * 2, index[t + 2]! * 2];
      g.moveTo(uv![a]! * size, uv![a + 1]! * size);
      g.lineTo(uv![b]! * size, uv![b + 1]! * size);
      g.lineTo(uv![c]! * size, uv![c + 1]! * size);
      g.closePath();
    }
    g.stroke();
    g.fill();
  });
  for (const { x, y, piece } of dots) {
    const [rough, metal] = looks[piece]!;
    g.fillStyle = `rgb(0, ${Math.round(rough * 255)}, ${Math.round(metal * 255)})`;
    g.fillRect(x / 2 - 1, y / 2 - 1, DOT / 2 + 2, DOT / 2 + 2);
  }
  return canvas;
}

// ---------------------------------------------------------------- faces drawn on a texture

/**
 * A head whose expressions are pictures (anime, PSX). The texture gets a tile
 * per expression, and the triangles that look different in one are in the mesh
 * again with their own place on it.
 */
export class PaintedFace {
  private readonly side: number;
  private readonly rest: Picture;
  private readonly others = new Map<string, Picture>();
  private readonly laid: Piece;

  constructor(
    piece: Piece,
    private readonly maker: SurfaceMaker,
    private readonly baker: Baker,
    size: number,
  ) {
    const uv = piece.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const own = !details(piece) || typeof piece.mesh.userData.paintedFace === 'function' ? { ...piece, uv: Float32Array.from({ length: uv.count * 2 }, (_, i) => uv.getComponent(i >> 1, i % 2)) } : maker.ownLayout(piece);
    this.laid = own ?? layout([piece], Math.min(size, 1024)).pieces[0]!;
    this.side = own ? maker.sizeOf(piece) : Math.min(size, 1024);
    this.rest = this.now();
  }

  /** Parts the triangles whose picture is the face's own from those that only show plain color. */
  static part(piece: Piece, face: true | ((geometry: THREE.BufferGeometry, vertex: number) => boolean)): { front: Piece | null; rest: Piece | null } {
    if (face === true) return { front: piece, rest: null };
    const front = (t: number) => [0, 1, 2].every((k) => face(piece.geometry, piece.index[t * 3 + k]!));
    return { front: part(piece, front), rest: part(piece, (t) => !front(t)) };
  }

  private now(): Picture {
    // Nothing is drawn over it: the picture itself, with its holes.
    if (plain(this.laid)) return pictureOf((this.laid.material as Lit).map!);
    return this.baker.bake([this.laid], this.side);
  }

  /** Remembers how the face looks right now. */
  shoot(name: string): void {
    this.others.set(name, this.now());
  }

  finish(middle: THREE.Vector3, limit: number): void {
    const { laid, rest, maker } = this;
    const { size } = rest;
    const map = (laid.material as Lit).map;
    const pixelated = map?.magFilter === THREE.NearestFilter;
    const sampling = { pixelated, far: pixelated ? map.minFilter : undefined };
    const [roughness, metalness] = shine(laid.material);
    const holes = rest.pixels.some((v, i) => i % 4 === 3 && v < 128);
    const look = { roughness, metalness, side: sideOf(laid), alphaTest: holes ? 0.5 : 0 };
    const triangles = laid.index.length / 3;
    /** Pixels around a triangle. */
    const box = (t: number): [number, number, number, number] => {
      const [u, v] = [0, 1].map((k) => [0, 1, 2].map((c) => laid.uv![laid.index[t * 3 + c]! * 2 + k]! * size)) as [number[], number[]];
      const low = (a: number[]) => Math.max(0, Math.floor(Math.min(...a)) - 1);
      const high = (a: number[]) => Math.min(size, Math.ceil(Math.max(...a)) + 1);
      return [low(u), low(v), high(u), high(v)];
    };
    const gone = new Map<string, Set<number>>();
    const moving = new Set<number>();
    for (const [name, { pixels }] of this.others) {
      // Changed pixels up to each row and column, to count them in a box at once.
      const sum = new Uint32Array((size + 1) * (size + 1));
      for (let y = 0; y < size; y++) {
        let row = 0;
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          if (Math.max(Math.abs(pixels[i]! - rest.pixels[i]!), Math.abs(pixels[i + 1]! - rest.pixels[i + 1]!), Math.abs(pixels[i + 2]! - rest.pixels[i + 2]!)) > 6) row++;
          sum[(y + 1) * (size + 1) + x + 1] = sum[y * (size + 1) + x + 1]! + row;
        }
      }
      const at = (x: number, y: number) => sum[y * (size + 1) + x]!;
      const changed = new Set<number>();
      for (let t = 0; t < triangles; t++) {
        const [x0, y0, x1, y1] = box(t);
        if (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0) > 0) changed.add(t), moving.add(t);
      }
      gone.set(name, changed);
    }

    const base = maker.standard({ map: textureOf(canvasOf(rest), sampling), ...look }, laid.name.replace(/\W+/g, '_'));
    const still = part(laid, (t) => !moving.has(t));
    if (still) maker.out.push({ piece: still, material: base });
    if (!moving.size) return;

    const face = part(laid, (t) => moving.has(t))!;
    const order = [...Array(triangles).keys()].filter((t) => moving.has(t));
    const slot = new Map(order.map((t, i) => [t, i]));
    const area = order.map(box).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    const [w, h] = [area[2] - area[0], area[3] - area[1]];
    const tiles = [rest, ...this.others.values()];
    // The most even grid, shrunk if it would not fit.
    const columns = Math.min(tiles.length, Math.max(1, Math.round(Math.sqrt((tiles.length * h) / w))));
    const rows = Math.ceil(tiles.length / columns);
    const scale = Math.min(1, limit / (columns * w), limit / (rows * h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(columns * w * scale);
    canvas.height = Math.ceil(rows * h * scale);
    const g = canvas.getContext('2d')!;
    g.imageSmoothingEnabled = !pixelated;
    g.imageSmoothingQuality = 'high';
    tiles.forEach((tile, i) => g.drawImage(canvasOf(tile), area[0], area[1], w, h, (i % columns) * w * scale, Math.floor(i / columns) * h * scale, w * scale, h * scale));
    const onTile = (piece: Piece, i: number): Piece => ({
      ...piece,
      uv: piece.uv!.map((v, k) => (k % 2
        ? ((v * size - area[1] + Math.floor(i / columns) * h) * scale) / canvas.height
        : ((v * size - area[0] + (i % columns) * w) * scale) / canvas.width)),
    });
    const extras = [...this.others.keys()].flatMap((name, i) => {
      const own = part(face, (t) => gone.get(name)!.has(order[t]!));
      return own ? [{ piece: onTile(own, i + 1), names: [name] }] : [];
    });
    const swaps = new Map([...gone].map(([name, set]) => [name, new Set([...set].map((t) => slot.get(t)!))]));
    maker.out.push({ piece: swapped(onTile(face, 0), swaps, extras, middle), material: maker.standard({ map: textureOf(canvas, sampling), ...look }, 'face') });
  }
}

// ---------------------------------------------------------------- faces made of other triangles

/** Triangles of a mesh that is built anew for every expression (low poly), sorted out into what stays and what comes and goes. */
export function redrawnFace(rest: Piece, others: ReadonlyMap<string, Piece>, middle: THREE.Vector3): Piece {
  const read = (p: Piece, corner: number) => {
    const v = p.index[corner]!;
    const uv = p.geometry.getAttribute('uv');
    return [p.position[v * 3]!, p.position[v * 3 + 1]!, p.position[v * 3 + 2]!, uv.getX(v), uv.getY(v)].map((n) => Math.round(n * 1e5)).join();
  };
  const keysOf = (p: Piece) => Array.from({ length: p.index.length / 3 }, (_, t) => [0, 1, 2].map((k) => read(p, t * 3 + k)).join('|'));
  const own = keysOf(rest);
  const gone = new Map<string, Set<number>>();
  /** New triangles, with every expression that shows them. */
  const found = new Map<string, { from: Piece; t: number; names: string[] }>();
  for (const [name, piece] of others) {
    const keys = keysOf(piece);
    const here = new Set(keys);
    gone.set(name, new Set(own.flatMap((key, t) => (here.has(key) ? [] : [t]))));
    const before = new Set(own);
    keys.forEach((key, t) => {
      if (before.has(key)) return;
      const known = found.get(key);
      if (!known) found.set(key, { from: piece, t, names: [name] });
      else if (!known.names.includes(name)) known.names.push(name);
    });
  }
  const groups = new Map<string, { from: Piece; names: string[]; triangles: Set<number> }>();
  for (const { from, t, names } of found.values()) {
    const key = `${[...others].find(([, p]) => p === from)![0]}:${names.join()}`;
    if (!groups.has(key)) groups.set(key, { from, names, triangles: new Set() });
    groups.get(key)!.triangles.add(t);
  }
  const extras = [...groups.values()].map(({ from, names, triangles }) => ({ piece: part(from, (t) => triangles.has(t))!, names }));
  return swapped(rest, gone, extras, middle);
}
