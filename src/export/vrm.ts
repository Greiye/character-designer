/**
 * Makes a VRM avatar out of an exported GLB: the same file with a description
 * of its bones, expressions, springs, toon materials and terms of use.
 * Version 0.x and 1.0 say the same things in different words, and look
 * opposite ways, so a file is one or the other.
 */
import type { Credit } from '../core';
import { shareAlike } from './credits';

type Json = Record<string, any>;
type Vec3 = [number, number, number];

export interface VrmTerms {
  /** Who made the character. */
  author?: string;
  /** Whether others may use, change and pass it on, too. */
  sharing?: 'me' | 'anyone';
}

/** What a toon material needs over a glTF one. Travels in the material's `userData`. */
export interface ToonLook {
  /** Linear color of the shaded side, over the lit one. */
  shade: Vec3;
  /** The step from shaded to lit, in N·L. */
  from: number;
  to: number;
  /** Drawn line: brightness over the surface's own color. */
  ink?: number;
}

export interface VrmChain {
  /** Names of the bones, from the root down. The last one only marks the end. */
  bones: string[];
  joints: { stiffness: number; drag: number; gravity: number; radius: number }[];
  collide: boolean;
  /** Branches off another chain. VRM 0.x swings everything under a chain's first bone with it. */
  nested?: boolean;
  groups?: string[];
}

export interface VrmParts {
  version: 0 | 1;
  name: string;
  terms: VrmTerms;
  credits: readonly Credit[];
  chains: readonly VrmChain[];
  colliders: readonly { bone: string; group: string; offset: Vec3; radius: number }[];
  /** From the head bone to between the eyes. */
  eyes: Vec3;
  /** Expressions that swap triangles are on or off, one at a time. */
  swaps: boolean;
  /** Square picture, PNG. */
  thumbnail?: Uint8Array;
}

const INK_WIDTH = 0.0012;

/** Preset in VRM 1.0 and 0.x, name in 0.x, and the face it shows. */
const PRESETS: readonly [string, string, string, string, number?][] = [
  ['neutral', 'neutral', 'Neutral', 'neutral'],
  ['happy', 'joy', 'Joy', 'laugh'],
  ['angry', 'angry', 'Angry', 'angry'],
  ['sad', 'sorrow', 'Sorrow', 'sad'],
  ['relaxed', 'fun', 'Fun', 'happy'],
  ['surprised', 'unknown', 'Surprised', 'surprised'],
  ['aa', 'a', 'A', 'mouthA'],
  ['ih', 'i', 'I', 'mouthE', 0.6],
  ['ou', 'u', 'U', 'mouthO', 0.6],
  ['ee', 'e', 'E', 'mouthE'],
  ['oh', 'o', 'O', 'mouthO'],
  ['blink', 'blink', 'Blink', 'blink'],
  ['blinkLeft', 'blink_l', 'Blink_L', 'blinkLeft'],
  ['blinkRight', 'blink_r', 'Blink_R', 'blinkRight'],
];
const MOODS = ['happy', 'angry', 'sad', 'relaxed', 'surprised'];
/** The maker's faces that are none of the presets. */
const MORE = ['smug', 'wink', 'shout', 'sleepy'];

const HUMAN = /^(hips|spine|chest|neck|head|leftEye|rightEye|(left|right)(Shoulder|UpperArm|LowerArm|Hand|UpperLeg|LowerLeg|Foot|Toes))$/;

const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- the file

function read(glb: Uint8Array): { json: Json; bin: Uint8Array } {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length))) as Json;
  const at = 20 + length;
  return { json, bin: glb.slice(at + 8, at + 8 + view.getUint32(at, true)) };
}

const padded = (data: Uint8Array, by: number): Uint8Array => {
  const out = new Uint8Array(Math.ceil(data.length / 4) * 4).fill(by);
  out.set(data);
  return out;
};

function write(json: Json, bin: Uint8Array): Uint8Array<ArrayBuffer> {
  const text = padded(new TextEncoder().encode(JSON.stringify(json)), 0x20);
  const data = padded(bin, 0);
  const out = new Uint8Array(28 + text.length + data.length);
  const view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, text.length, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  out.set(text, 20);
  view.setUint32(20 + text.length, data.length, true);
  view.setUint32(24 + text.length, 0x004e4942, true);
  out.set(data, 28 + text.length);
  return out;
}

export function toVrm(glb: Uint8Array, parts: VrmParts): Uint8Array<ArrayBuffer> {
  const { json, bin: own } = read(glb);
  let bin = own;
  const nodes = json.nodes as Json[];
  for (const node of nodes) {
    delete node.extras;
    const m = node.matrix as number[] | undefined;
    // Bones are only moved, never turned: say so in the words every app reads.
    if (!m) continue;
    delete node.matrix;
    node.translation = m.slice(12, 15);
  }
  const looks = ((json.materials ?? []) as Json[]).map((m) => {
    const look = m.extras?.toon as ToonLook | undefined;
    delete m.extras;
    return look;
  });
  for (const mesh of (json.meshes ?? []) as Json[]) {
    const names = mesh.extras?.targetNames as string[] | undefined;
    mesh.extras = names ? { targetNames: names } : undefined;
    // Where older apps look for them.
    if (names) for (const p of mesh.primitives as Json[]) p.extras = { targetNames: names };
  }
  let image: number | undefined;
  if (parts.thumbnail) {
    const at = Math.ceil(bin.length / 4) * 4;
    const more = new Uint8Array(at + parts.thumbnail.length);
    more.set(bin);
    more.set(parts.thumbnail, at);
    bin = more;
    image = (json.images ??= []).length as number;
    json.images.push({ name: 'thumbnail', mimeType: 'image/png', bufferView: json.bufferViews.length });
    json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: parts.thumbnail.length });
    json.buffers[0].byteLength = more.length;
  }
  json.extensions ??= {};
  json.extensionsUsed ??= [];
  (parts.version ? describe1 : describe0)(json, parts, looks, image);
  return write(json, bin);
}

const nodeOf = (json: Json, name: string): number => (json.nodes as Json[]).findIndex((n) => n.name === name);

/** The bones an app may move, by their VRM names, which are ours. */
const humans = (json: Json): [string, number][] => (json.nodes as Json[]).flatMap((n, i) => (HUMAN.test(n.name ?? '') ? [[n.name as string, i] as [string, number]] : []));

/** Which target of which mesh shows a face. */
function binds(json: Json, face: string): { node: number; mesh: number; index: number }[] {
  return (json.nodes as Json[]).flatMap((n, node) => {
    const index = n.mesh === undefined ? -1 : ((json.meshes[n.mesh].extras?.targetNames ?? []) as string[]).indexOf(face);
    return index < 0 ? [] : [{ node, mesh: n.mesh as number, index }];
  });
}

/** Share-alike parts decide the terms; everything else is up to who made the character. */
function terms({ credits, terms: { author = '', sharing = 'me' } }: VrmParts) {
  const bound = credits.find(shareAlike);
  const authors = [...(author.trim() ? [author.trim()] : []), ...credits.map((c) => c.text)];
  return { bound, open: !!bound || sharing === 'anyone', authors: authors.length ? authors : ['Not given'], link: credits.find((c) => c.url)?.url };
}

// ---------------------------------------------------------------- VRM 0.x

const FLAT = { curve: [0, 0, 0, 1, 1, 1, 1, 0], xRange: 90, yRange: 10 };
/** Vectors in VRM 0.x are Unity's, where z points the other way. */
const unity = ([x, y, z]: Vec3) => ({ x, y, z: -z });

function describe0(json: Json, parts: VrmParts, looks: (ToonLook | undefined)[], image?: number): void {
  const { bound, open, authors, link } = terms(parts);
  let picture = -1;
  if (image !== undefined) {
    picture = (json.textures ??= []).length as number;
    json.textures.push({ source: image });
  }
  const groups = [...new Set(parts.colliders.map((c) => `${c.group}|${c.bone}`))];
  const head = nodeOf(json, 'head');
  json.extensionsUsed.push('VRM');
  json.extensions.VRM = {
    exporterVersion: 'Character Designer',
    specVersion: '0.0',
    meta: {
      title: parts.name, version: '1', author: authors.join(', '), contactInformation: '', reference: link ?? '', texture: picture,
      allowedUserName: open ? 'Everyone' : 'OnlyAuthor',
      violentUssageName: bound ? 'Allow' : 'Disallow', sexualUssageName: 'Disallow', commercialUssageName: open ? 'Allow' : 'Disallow', // sic
      otherPermissionUrl: '',
      licenseName: bound ? 'CC_BY_SA' : open ? 'CC_BY' : 'Redistribution_Prohibited',
      otherLicenseUrl: bound?.licenseUrl ?? '',
    },
    humanoid: {
      humanBones: humans(json).map(([bone, node]) => ({ bone, node, useDefaultValues: true })),
      armStretch: 0.05, legStretch: 0.05, upperArmTwist: 0.5, lowerArmTwist: 0.5, upperLegTwist: 0.5, lowerLegTwist: 0.5, feetSpacing: 0, hasTranslationDoF: false,
    },
    firstPerson: {
      firstPersonBone: head, firstPersonBoneOffset: unity(parts.eyes),
      meshAnnotations: (json.meshes as Json[]).map((_, mesh) => ({ mesh, firstPersonFlag: 'Auto' })),
      lookAtTypeName: 'Bone', lookAtHorizontalInner: FLAT, lookAtHorizontalOuter: FLAT, lookAtVerticalDown: FLAT, lookAtVerticalUp: FLAT,
    },
    blendShapeMaster: {
      blendShapeGroups: [...PRESETS, ...MORE.map((face): (typeof PRESETS)[number] => [face, 'unknown', capital(face), face])].flatMap(([id, presetName, name, face, weight = 1]) => {
        const found = binds(json, face).map(({ mesh, index }) => ({ mesh, index, weight: parts.swaps ? 100 : weight * 100 }));
        return found.length || id === 'neutral' ? [{ name, presetName, binds: found, materialValues: [], isBinary: parts.swaps }] : [];
      }),
    },
    secondaryAnimation: {
      boneGroups: parts.chains.filter((c) => !c.nested).map(({ bones, joints, collide, groups: only }) => {
        const { stiffness, drag, gravity, radius } = joints[0]!;
        return {
          comment: bones[0]!, stiffiness: stiffness, gravityPower: gravity, gravityDir: { x: 0, y: -1, z: 0 }, dragForce: drag, center: -1, hitRadius: radius, // sic
          bones: [nodeOf(json, bones[0]!)], colliderGroups: collide ? groups.flatMap((g, i) => (!only || only.includes(g.split('|')[0]!) ? [i] : [])) : [],
        };
      }),
      colliderGroups: groups.map((g) => ({
        node: nodeOf(json, g.split('|')[1]!),
        colliders: parts.colliders.filter((c) => `${c.group}|${c.bone}` === g).map((c) => ({ offset: unity(c.offset), radius: c.radius })),
      })),
    },
    materialProperties: ((json.materials ?? []) as Json[]).map((m, i) => (looks[i] ? mtoon0(m, looks[i]!) : {
      name: m.name ?? '', shader: 'VRM_USE_GLTFSHADER', renderQueue: 2000, floatProperties: {}, vectorProperties: {}, textureProperties: {}, keywordMap: {}, tagMap: {},
    })),
  };
}

function mtoon0(m: Json, look: ToonLook): Json {
  const color = (m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1]) as number[];
  const map = m.pbrMetallicRoughness?.baseColorTexture?.index as number | undefined;
  const bump = m.normalTexture?.index as number | undefined;
  const mode = m.alphaMode === 'BLEND' ? 2 : m.alphaMode === 'MASK' ? 1 : 0;
  const line = look.ink !== undefined;
  const ink = [0, 1, 2].map((k) => srgb(color[k]! * (look.ink ?? 0)));
  return {
    name: m.name ?? '', shader: 'VRM/MToon', renderQueue: [2000, 2450, 3000][mode],
    floatProperties: {
      _Cutoff: m.alphaCutoff ?? 0.5, _BumpScale: m.normalTexture?.scale ?? 1, _ReceiveShadowRate: 1, _ShadingGradeRate: 1,
      _ShadeShift: look.from, _ShadeToony: (1 - look.to) / (1 - look.from), _LightColorAttenuation: 0, _IndirectLightIntensity: 0.1,
      _RimLightingMix: 0, _RimFresnelPower: 1, _RimLift: 0,
      _OutlineWidth: line ? INK_WIDTH * 100 : 0, _OutlineScaledMaxDistance: 1, _OutlineLightingMix: 1,
      _UvAnimScrollX: 0, _UvAnimScrollY: 0, _UvAnimRotation: 0, _MToonVersion: 38, _DebugMode: 0,
      _BlendMode: mode, _OutlineWidthMode: line ? 1 : 0, _OutlineColorMode: line ? 1 : 0, _CullMode: m.doubleSided ? 0 : 2, _OutlineCullMode: 1,
      _SrcBlend: mode === 2 ? 5 : 1, _DstBlend: mode === 2 ? 10 : 0, _ZWrite: mode === 2 ? 0 : 1, _AlphaToMask: mode === 1 ? 1 : 0,
    },
    vectorProperties: {
      _Color: color.map((v, k) => (k < 3 ? srgb(v) : v)),
      _ShadeColor: [...look.shade.map((v, k) => srgb(v * color[k]!)), 1],
      _EmissionColor: [0, 0, 0, 1], _RimColor: [0, 0, 0, 1], _OutlineColor: [...ink, 1],
      ...Object.fromEntries(['_MainTex', '_ShadeTexture', '_BumpMap'].map((t) => [t, [0, 0, 1, 1]])),
    },
    textureProperties: { ...(map === undefined ? {} : { _MainTex: map, _ShadeTexture: map }), ...(bump === undefined ? {} : { _BumpMap: bump }) },
    keywordMap: {
      ...(mode === 1 ? { _ALPHATEST_ON: true } : mode === 2 ? { _ALPHABLEND_ON: true } : {}),
      ...(bump === undefined ? {} : { _NORMALMAP: true }),
      ...(line ? { MTOON_OUTLINE_WIDTH_WORLD: true, MTOON_OUTLINE_COLOR_MIXED: true } : {}),
    },
    tagMap: { RenderType: ['Opaque', 'TransparentCutout', 'Transparent'][mode] },
  };
}

// ---------------------------------------------------------------- VRM 1.0

function describe1(json: Json, parts: VrmParts, looks: (ToonLook | undefined)[], image?: number): void {
  const { bound, open, authors, link } = terms(parts);
  const { swaps } = parts;
  const expression = (id: string, face: string, weight: number) => {
    const found = binds(json, face).map(({ node, index }) => ({ node, index, weight: swaps ? 1 : weight }));
    if (!found.length && id !== 'neutral') return [];
    // Faces that are swapped can't be mixed, and laughing eyes are closed already.
    const alone = swaps && (MOODS.includes(id) || MORE.includes(id));
    return [[id, {
      isBinary: swaps, ...(found.length ? { morphTargetBinds: found } : {}),
      overrideBlink: alone || ['happy', 'wink', 'sleepy'].includes(id) ? 'block' : 'none', overrideLookAt: 'none', overrideMouth: alone || id === 'shout' ? 'block' : 'none',
    }] as const];
  };
  const range = { inputMaxValue: 90, outputScale: 10 };
  json.extensionsUsed.push('VRMC_vrm');
  json.extensions.VRMC_vrm = {
    specVersion: '1.0',
    meta: {
      name: parts.name, version: '1', authors, ...(link ? { references: [link] } : {}),
      ...(parts.credits.length ? { thirdPartyLicenses: parts.credits.map((c) => [c.text, c.license, c.licenseUrl].filter(Boolean).join(', ')).join('\n') } : {}),
      ...(image === undefined ? {} : { thumbnailImage: image }),
      licenseUrl: 'https://vrm.dev/licenses/1.0/', ...(bound?.licenseUrl ? { otherLicenseUrl: bound.licenseUrl } : {}),
      avatarPermission: open ? 'everyone' : 'onlyAuthor', commercialUsage: open ? 'corporation' : 'personalNonProfit', creditNotation: 'required',
      allowExcessivelyViolentUsage: !!bound, allowExcessivelySexualUsage: false, allowPoliticalOrReligiousUsage: !!bound, allowAntisocialOrHateUsage: false,
      allowRedistribution: open, modification: open ? 'allowModificationRedistribution' : 'prohibited',
    },
    humanoid: { humanBones: Object.fromEntries(humans(json).map(([bone, node]) => [bone, { node }])) },
    firstPerson: { meshAnnotations: (json.nodes as Json[]).flatMap((n, node) => (n.mesh === undefined ? [] : [{ node, type: 'auto' }])) },
    lookAt: { type: 'bone', offsetFromHeadBone: parts.eyes, rangeMapHorizontalInner: range, rangeMapHorizontalOuter: range, rangeMapVerticalDown: range, rangeMapVerticalUp: range },
    expressions: {
      preset: Object.fromEntries(PRESETS.flatMap(([id, , , face, weight = 1]) => expression(id, face, weight))),
      custom: Object.fromEntries(MORE.flatMap((face) => expression(face, face, 1))),
    },
  };
  if (parts.chains.length) {
    const groups = [...new Set(parts.colliders.map((c) => c.group))];
    json.extensionsUsed.push('VRMC_springBone');
    json.extensions.VRMC_springBone = {
      specVersion: '1.0',
      ...(groups.length ? {
        colliders: parts.colliders.map((c) => ({ node: nodeOf(json, c.bone), shape: { sphere: { offset: c.offset, radius: c.radius } } })),
        colliderGroups: groups.map((g) => ({ name: g || 'body', colliders: parts.colliders.flatMap((c, i) => (c.group === g ? [i] : [])) })),
      } : {}),
      springs: parts.chains.map(({ bones, joints, collide, groups: only }) => {
        const against = collide ? groups.flatMap((g, i) => (!only || only.includes(g) ? [i] : [])) : [];
        return {
          name: bones[0]!,
          joints: bones.map((bone, i) => {
            const j = joints[i];
            return { node: nodeOf(json, bone), ...(j ? { hitRadius: j.radius, stiffness: j.stiffness, gravityPower: j.gravity, gravityDir: [0, -1, 0], dragForce: j.drag } : {}) };
          }),
          ...(against.length ? { colliderGroups: against } : {}),
        };
      }),
    };
  }
  if (looks.some(Boolean)) json.extensionsUsed.push('VRMC_materials_mtoon');
  ((json.materials ?? []) as Json[]).forEach((m, i) => {
    const look = looks[i];
    if (!look) return;
    const color = (m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1]) as number[];
    const map = m.pbrMetallicRoughness?.baseColorTexture as Json | undefined;
    (m.extensions ??= {}).VRMC_materials_mtoon = {
      specVersion: '1.0',
      shadeColorFactor: look.shade.map((v, k) => v * color[k]!), ...(map ? { shadeMultiplyTexture: map } : {}),
      shadingShiftFactor: -(look.from + look.to) / 2, shadingToonyFactor: 1 - (look.to - look.from) / 2, giEqualizationFactor: 0.9,
      ...(look.ink === undefined ? {} : { outlineWidthMode: 'worldCoordinates', outlineWidthFactor: INK_WIDTH, outlineColorFactor: [0, 1, 2].map((k) => color[k]! * look.ink!), outlineLightingMixFactor: 1 }),
    };
  });
}
