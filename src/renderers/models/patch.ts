/** Writes changes into a copy of a GLB file. Everything else in it stays as it was. */
import { movePlaces, type Moved } from './parts';

export interface GlbChanges {
  /** By node. */
  moved: Map<number, Moved & { position: readonly number[] }>;
  /** New shapes, by node and then by its mesh's primitives. */
  shapes: Map<number, Map<number, { position: Float32Array; morphs: Float32Array[] }>>;
  /** New inverse bind matrices, by skin. */
  skins: Map<number, Float32Array>;
  /** New pictures as PNG, by image. */
  images: Map<number, Uint8Array>;
}

interface View {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}
interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  sparse?: unknown;
  min?: number[];
  max?: number[];
}
interface Primitive {
  attributes: Record<string, number>;
  targets?: Record<string, number>[];
}
interface Texture {
  source?: number;
  extensions?: Record<string, { source?: number }>;
}
export interface GltfJson {
  buffers?: { byteLength: number; uri?: string }[];
  bufferViews?: View[];
  accessors?: Accessor[];
  nodes?: { name?: string; mesh?: number; skin?: number; translation?: number[]; matrix?: number[] }[];
  meshes?: { primitives: Primitive[] }[];
  skins?: { inverseBindMatrices?: number }[];
  animations?: { channels: { sampler: number; target: { node?: number; path: string } }[]; samplers: { input: number; output: number }[] }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } }; emissiveTexture?: { index: number } }[];
  textures?: Texture[];
  images?: { name?: string; uri?: string; mimeType?: string; bufferView?: number }[];
}

const FLOAT = 5126;

/** The image a texture shows. */
export const imageOf = (json: GltfJson, texture: number | undefined): number | undefined => {
  const t = texture === undefined ? undefined : json.textures?.[texture];
  return t?.extensions?.EXT_texture_avif?.source ?? t?.extensions?.EXT_texture_webp?.source ?? t?.source;
};

export function patchGlb(data: ArrayBuffer, { moved, shapes, skins, images }: GlbChanges): Uint8Array<ArrayBuffer> {
  const head = new DataView(data);
  const jsonLength = head.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, jsonLength))) as GltfJson;
  const binAt = 28 + jsonLength;
  const bin = binAt <= data.byteLength ? new Uint8Array(data, binAt, head.getUint32(20 + jsonLength, true)) : new Uint8Array(0);
  const views = (json.bufferViews ??= []);
  const accessors = (json.accessors ??= []);
  /** What every part of the file's own data holds now. */
  const contents = new Map<number, Uint8Array>();
  views.forEach((v, i) => {
    if (v.buffer === 0 && !json.buffers?.[0]?.uri) contents.set(i, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
  });
  if (json.buffers?.[0]?.uri) throw new Error('its data is in another file');

  const view = (bytes: Uint8Array): number => {
    contents.set(views.length, bytes);
    return views.push({ buffer: 0, byteLength: bytes.length }) - 1;
  };
  const accessor = (values: Float32Array, type: 'VEC3' | 'MAT4', bounds = false): number => {
    const size = type === 'VEC3' ? 3 : 16;
    const a: Accessor = { bufferView: view(new Uint8Array(values.buffer, values.byteOffset, values.byteLength)), componentType: FLOAT, count: values.length / size, type };
    if (bounds) {
      const [min, max] = [Array<number>(size).fill(Infinity), Array<number>(size).fill(-Infinity)];
      values.forEach((v, i) => {
        min[i % size] = Math.min(min[i % size]!, v);
        max[i % size] = Math.max(max[i % size]!, v);
      });
      Object.assign(a, { min, max });
    }
    return accessors.push(a) - 1;
  };
  const places = (index: number): Float32Array => {
    const a = accessors[index]!;
    const from = a.bufferView === undefined ? undefined : contents.get(a.bufferView);
    if (!from || a.sparse || a.componentType !== FLOAT) throw new Error('its animations are packed in a way that can’t be changed');
    const stride = views[a.bufferView!]!.byteStride ?? 12;
    const read = new DataView(from.buffer, from.byteOffset, from.byteLength);
    return Float32Array.from({ length: a.count * 3 }, (_, i) => read.getFloat32((a.byteOffset ?? 0) + Math.floor(i / 3) * stride + (i % 3) * 4, true));
  };

  for (const [index, { position }] of moved) {
    const node = json.nodes![index]!;
    if (node.matrix) node.matrix.splice(12, 3, ...position);
    else node.translation = [...position];
  }
  for (const { channels, samplers } of json.animations ?? []) {
    for (const channel of channels) {
      const change = channel.target.path === 'translation' ? moved.get(channel.target.node ?? -1) : undefined;
      if (!change) continue;
      const sampler = samplers[channel.sampler]!;
      const values = places(sampler.output);
      movePlaces(values.slice(), accessors[sampler.input]!.count, change, values);
      channel.sampler = samplers.push({ ...sampler, output: accessor(values, 'VEC3') }) - 1;
    }
  }
  for (const [index, primitives] of shapes) {
    const node = json.nodes![index]!;
    const mesh = json.meshes![node.mesh!]!;
    // Other nodes may show the same mesh unchanged.
    node.mesh = json.meshes!.push({
      ...mesh,
      primitives: mesh.primitives.map((p, i) => {
        const shape = primitives.get(i);
        if (!shape) return p;
        return {
          ...p,
          attributes: { ...p.attributes, POSITION: accessor(shape.position, 'VEC3', true) },
          ...(p.targets ? { targets: p.targets.map((t, k) => (shape.morphs[k] ? { ...t, POSITION: accessor(shape.morphs[k], 'VEC3', true) } : t)) } : {}),
        };
      }),
    }) - 1;
  }
  for (const [index, matrices] of skins) json.skins![index]!.inverseBindMatrices = accessor(matrices, 'MAT4');
  for (const [index, png] of images) {
    const image = json.images![index]!;
    const old = image.bufferView;
    const alone = old !== undefined && json.images!.filter((i) => i.bufferView === old).length === 1;
    if (alone) contents.set(old, png);
    image.bufferView = alone ? old : view(png);
    image.mimeType = 'image/png';
    delete image.uri;
    for (const t of json.textures ?? []) {
      for (const [name, extension] of Object.entries(t.extensions ?? {})) {
        if (extension.source !== index) continue;
        t.source = index;
        delete t.extensions![name];
      }
    }
  }

  let length = 0;
  for (const [i, bytes] of contents) {
    Object.assign(views[i]!, { byteOffset: length, byteLength: bytes.length });
    length += Math.ceil(bytes.length / 4) * 4;
  }
  if (length) json.buffers = [{ ...json.buffers?.[0], byteLength: length }, ...(json.buffers ?? []).slice(1)];
  const text = new TextEncoder().encode(JSON.stringify(json));
  const textLength = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(20 + textLength + (length ? 8 + length : 0));
  const write = new DataView(out.buffer);
  [0x46546c67, 2, out.length, textLength, 0x4e4f534a].forEach((n, i) => write.setUint32(i * 4, n, true));
  out.fill(32, 20, 20 + textLength);
  out.set(text, 20);
  if (length) {
    write.setUint32(20 + textLength, length, true);
    write.setUint32(24 + textLength, 0x004e4942, true);
    for (const [i, bytes] of contents) out.set(bytes, 28 + textLength + views[i]!.byteOffset!);
  }
  return out;
}
