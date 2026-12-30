/**
 * Reads what a VRM file says about itself, for VRM 0.x and 1.0 alike: who made
 * it, which node is which bone, expressions, springs and toon materials.
 * No three.js here; `model.ts` turns the meshes into something to draw.
 */
import type { Credit } from '../../core/model';

type Json = Record<string, any>;
type Vec3 = [number, number, number];

/** Expression names follow VRM 1.0, whatever the file's version. */
export type Preset =
  | 'happy' | 'angry' | 'sad' | 'relaxed' | 'surprised'
  | 'aa' | 'ih' | 'ou' | 'ee' | 'oh'
  | 'blink' | 'blinkLeft' | 'blinkRight';

export interface MorphBind {
  mesh: number;
  target: number;
  weight: number;
  /** The part of the face it moves, where the file tells: talking and blinking take that part over. */
  part?: 'eyes' | 'mouth';
}

export interface VrmSpring {
  /** Chain from the root down: each joint swings toward the next node; null for one that ends the chain. */
  joint: number;
  tail: number | null;
  stiffness: number;
  drag: number;
  gravity: number;
  radius: number;
  colliders: string[];
}

export interface VrmCollider {
  group: string;
  node: number;
  offset: Vec3;
  radius: number;
}

export interface VrmToon {
  color?: number[];
  shade: number[];
  /** Whether colors are written as sRGB (VRM 0.x) or linear. */
  srgb: boolean;
  map?: number;
  shadeMap?: number;
  emissive?: number[];
  emissiveMap?: number;
  normalMap?: number;
  normalScale: number;
  /** Light along the silhouette. The multiply texture dims it and, in VRM 1.0, the matcap. */
  rim?: { color: number[]; power: number; lift: number; map?: number };
  /** Picture of a lit ball, added by which way the surface faces the viewer. */
  matcap?: { map: number; color: number[] };
  /** N·L below `from` is shaded, above `to` lit. */
  from: number;
  to: number;
  alpha: 'OPAQUE' | 'MASK' | 'BLEND';
  cutoff: number;
  depthWrite: boolean;
  doubleSided: boolean;
  /** Draws later the higher it is, among see-through materials. */
  order: number;
  outline?: { width: number; color: number[]; mask?: number; channel: 'r' | 'g' };
}

export interface VrmInfo {
  version: 0 | 1;
  title: string;
  credit: Credit;
  /** Bone name -> node. */
  bones: Record<string, number>;
  presets: Partial<Record<Preset, MorphBind[]>>;
  springs: VrmSpring[];
  colliders: VrmCollider[];
  /** Per glTF material; none where the file uses a plain glTF material. */
  toons: (VrmToon | undefined)[];
}

/** The JSON of a binary glTF. */
export function glbJson(data: ArrayBuffer): Json {
  const view = new DataView(data);
  if (data.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error('This is not a VRM file');
  const length = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || 20 + length > data.byteLength) throw new Error('This VRM file is damaged');
  return JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, length))) as Json;
}

const REQUIRED = [
  'hips', 'spine', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
];

export function readVrm(data: ArrayBuffer): VrmInfo {
  const json = glbJson(data);
  const ext = (json.extensions ?? {}) as Json;
  const info = ext.VRMC_vrm ? readV1(json, ext) : ext.VRM ? readV0(json, ext.VRM as Json) : null;
  if (!info) throw new Error('This file has no VRM character in it');
  const missing = REQUIRED.filter((b) => info.bones[b] === undefined);
  if (missing.length) throw new Error(`This VRM has no ${missing.join(', ')} bone`);
  return info;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const link = (value: unknown): string | undefined => (/^https:\/\//.test(text(value)) ? text(value) : undefined);

function creditOf(title: string, author: string, url: string | undefined, license: string, licenseUrl: string | undefined): Credit {
  return {
    text: author ? `${title} by ${author}` : title,
    ...(url ? { url } : {}),
    ...(license ? { license } : {}),
    ...(licenseUrl ? { licenseUrl } : {}),
  };
}

/** VRoid's whole-face targets are the sum of one per part, and only the parts can give way to talking and blinking. */
function byPart(json: Json, bind: MorphBind): MorphBind[] {
  const mesh = json.meshes?.[bind.mesh] as Json | undefined;
  const names = (mesh?.extras?.targetNames ?? mesh?.primitives?.[0]?.extras?.targetNames ?? []) as string[];
  const mood = /^(.*Fcl_)ALL_(\w+)$/.exec(names[bind.target] ?? '');
  if (!mood) return [bind];
  const at = (part: string) => names.indexOf(`${mood[1]}${part}_${mood[2]}`);
  const [brows, eyes, mouth] = [at('BRW'), at('EYE'), at('MTH')];
  if (brows! < 0 || eyes! < 0 || mouth! < 0) return [bind];
  return [{ ...bind, target: brows! }, { ...bind, target: eyes!, part: 'eyes' }, { ...bind, target: mouth!, part: 'mouth' }];
}

/** Chest bones stay still: many of these avatars are school-age characters. */
const STILL = /bust|breast|boob|oppai|mune|胸|乳/i;

/** How far a tail reaches past a bone without children (VRM 0.x). */
export const LEAF_LENGTH = 0.07;

// ---------------------------------------------------------------- VRM 0.x

const V0_PRESETS: Record<string, Preset> = {
  joy: 'happy', angry: 'angry', sorrow: 'sad', fun: 'relaxed', surprised: 'surprised',
  a: 'aa', i: 'ih', u: 'ou', e: 'ee', o: 'oh', blink: 'blink', blink_l: 'blinkLeft', blink_r: 'blinkRight',
};

const V0_LICENSES: Record<string, [string, string?]> = {
  CC0: ['CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  Redistribution_Prohibited: ['Redistribution prohibited'],
  Other: ['Own license'],
};

function v0License(name: string): [string, string?] {
  const cc = /^CC_(BY(?:_[A-Z]{2})*)$/.exec(name)?.[1]?.replace(/_/g, '-');
  return cc ? [`CC ${cc} 4.0`, `https://creativecommons.org/licenses/${cc.toLowerCase()}/4.0/`] : (V0_LICENSES[name] ?? ['']);
}

function readV0(json: Json, vrm: Json): VrmInfo {
  const meta = (vrm.meta ?? {}) as Json;
  const title = text(meta.title) || 'VRM character';
  const [license, licenseUrl] = v0License(text(meta.licenseName));
  const bones: Record<string, number> = {};
  for (const { bone, node } of (vrm.humanoid?.humanBones ?? []) as Json[]) if (typeof node === 'number' && node >= 0) bones[bone as string] = node;

  const presets: VrmInfo['presets'] = {};
  for (const group of (vrm.blendShapeMaster?.blendShapeGroups ?? []) as Json[]) {
    const preset = V0_PRESETS[text(group.presetName).toLowerCase()] ?? V0_PRESETS[text(group.name).toLowerCase()];
    if (!preset || presets[preset]) continue;
    presets[preset] = ((group.binds ?? []) as Json[]).flatMap((b) => byPart(json, { mesh: b.mesh, target: b.index, weight: b.weight / 100 }));
  }

  const nodes = (json.nodes ?? []) as Json[];
  const springs = new Map<number, VrmSpring>();
  const colliders: VrmCollider[] = [];
  const animation = (vrm.secondaryAnimation ?? {}) as Json;
  ((animation.colliderGroups ?? []) as Json[]).forEach((group, i) => {
    // Vectors in VRM 0.x are Unity's, where z points the other way.
    for (const c of (group.colliders ?? []) as Json[]) {
      colliders.push({ group: String(i), node: group.node, offset: [c.offset?.x ?? 0, c.offset?.y ?? 0, -(c.offset?.z ?? 0)], radius: c.radius ?? 0 });
    }
  });
  for (const group of (animation.boneGroups ?? []) as Json[]) {
    const walk = (node: number) => {
      if (springs.has(node) || !nodes[node]) return;
      const children = (nodes[node].children ?? []) as number[];
      springs.set(node, {
        joint: node,
        tail: children[0] ?? null,
        stiffness: group.stiffiness ?? 1, // sic
        drag: group.dragForce ?? 0.4,
        gravity: (group.gravityPower ?? 0) * -(group.gravityDir?.y ?? -1),
        radius: group.hitRadius ?? 0,
        colliders: ((group.colliderGroups ?? []) as number[]).map(String),
      });
      children.forEach(walk);
    };
    for (const root of (group.bones ?? []) as number[]) if (nodes[root] && !STILL.test(nodes[root].name ?? '')) walk(root);
  }

  const toons = ((json.materials ?? []) as Json[]).map((material, i): VrmToon | undefined => {
    const p = ((vrm.materialProperties ?? []) as Json[])[i];
    if (!p || p.shader !== 'VRM/MToon') return undefined;
    const f = (p.floatProperties ?? {}) as Record<string, number>;
    const v = (p.vectorProperties ?? {}) as Record<string, number[]>;
    const t = (p.textureProperties ?? {}) as Record<string, number>;
    const shift = f._ShadeShift ?? 0;
    const mode = f._BlendMode ?? 0;
    const width = f._OutlineWidthMode ? (f._OutlineWidth ?? 0) / 100 : 0; // centimeters
    return {
      color: v._Color,
      shade: v._ShadeColor ?? [1, 1, 1],
      srgb: true,
      map: t._MainTex,
      shadeMap: t._ShadeTexture,
      emissive: v._EmissionColor,
      emissiveMap: t._EmissionMap,
      normalMap: t._BumpMap,
      normalScale: f._BumpScale ?? 1,
      rim: rimOf(v._RimColor, f._RimFresnelPower ?? 1, f._RimLift ?? 0, t._RimTexture),
      ...(t._SphereAdd !== undefined ? { matcap: { map: t._SphereAdd, color: [1, 1, 1] } } : {}),
      from: shift,
      to: 1 + (shift - 1) * (f._ShadeToony ?? 0.9),
      alpha: mode >= 2 ? 'BLEND' : mode === 1 ? 'MASK' : 'OPAQUE',
      cutoff: f._Cutoff ?? 0.5,
      depthWrite: (f._ZWrite ?? 1) > 0,
      doubleSided: f._CullMode === 0 || !!material.doubleSided,
      order: Math.max(0, ((p.renderQueue as number | undefined) ?? 3000) - 3000),
      ...(width ? { outline: { width, color: v._OutlineColor ?? [0, 0, 0], mask: t._OutlineWidthTexture, channel: 'r' as const } } : {}),
    };
  });

  return {
    version: 0, title, bones, presets, springs: [...springs.values()], colliders, toons,
    credit: creditOf(title, text(meta.author), link(meta.reference) ?? link(meta.contactInformation), license, licenseUrl ?? link(meta.otherLicenseUrl)),
  };
}

/** Kept when black too if it has a texture, since that also dims the matcap. */
const rimOf = (color: number[] = [0, 0, 0], power: number, lift: number, map?: number): VrmToon['rim'] =>
  color[0]! + color[1]! + color[2]! > 0 || map !== undefined ? { color, power, lift, map } : undefined;

// ---------------------------------------------------------------- VRM 1.0

function readV1(json: Json, ext: Json): VrmInfo {
  const vrm = ext.VRMC_vrm as Json;
  const meta = (vrm.meta ?? {}) as Json;
  const title = text(meta.name) || 'VRM character';
  const bones: Record<string, number> = {};
  for (const [bone, def] of Object.entries((vrm.humanoid?.humanBones ?? {}) as Record<string, Json>)) if (typeof def?.node === 'number') bones[bone] = def.node;

  const nodes = (json.nodes ?? []) as Json[];
  const presets: VrmInfo['presets'] = {};
  for (const [name, def] of Object.entries((vrm.expressions?.preset ?? {}) as Record<string, Json>)) {
    if (!Object.values(V0_PRESETS).includes(name as Preset)) continue;
    presets[name as Preset] = ((def.morphTargetBinds ?? []) as Json[]).flatMap((b) => {
      const mesh = nodes[b.node]?.mesh as number | undefined;
      return mesh === undefined ? [] : byPart(json, { mesh, target: b.index, weight: b.weight ?? 1 });
    });
  }

  const springs: VrmSpring[] = [];
  const colliders: VrmCollider[] = [];
  const bone = (ext.VRMC_springBone ?? {}) as Json;
  ((bone.colliderGroups ?? []) as Json[]).forEach((group, i) => {
    for (const index of (group.colliders ?? []) as number[]) {
      const def = (bone.colliders ?? [])[index] as Json | undefined;
      const sphere = (def?.shape?.sphere ?? def?.shape?.capsule) as Json | undefined;
      if (!def || !sphere) continue;
      const from = (sphere.offset ?? [0, 0, 0]) as Vec3;
      const to = (sphere.tail ?? from) as Vec3;
      const radius = (sphere.radius ?? 0) as number;
      // A capsule is a row of balls.
      const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
      const steps = long ? Math.min(8, Math.max(1, Math.ceil(long / Math.max(radius, 0.01)))) : 0;
      for (let k = 0; k <= steps; k++) {
        const t = steps ? k / steps : 0;
        colliders.push({ group: String(i), node: def.node, offset: from.map((v, a) => v + (to[a]! - v) * t) as Vec3, radius });
      }
    }
  });
  for (const spring of (bone.springs ?? []) as Json[]) {
    const joints = (spring.joints ?? []) as Json[];
    if (joints.some((j) => STILL.test(nodes[j.node]?.name ?? ''))) continue;
    // The last joint only marks the end of the chain.
    for (let i = 0; i + 1 < joints.length; i++) {
      const j = joints[i]!;
      springs.push({
        joint: j.node,
        tail: joints[i + 1]!.node,
        stiffness: j.stiffness ?? 1,
        drag: j.dragForce ?? 0.5,
        gravity: (j.gravityPower ?? 0) * -(j.gravityDir?.[1] ?? -1),
        radius: j.hitRadius ?? 0,
        colliders: ((spring.colliderGroups ?? []) as number[]).map(String),
      });
    }
  }

  const toons = ((json.materials ?? []) as Json[]).map((material): VrmToon | undefined => {
    const m = material.extensions?.VRMC_materials_mtoon as Json | undefined;
    if (!m) return undefined;
    const base = (material.pbrMetallicRoughness ?? {}) as Json;
    const shift = m.shadingShiftFactor ?? 0;
    const toony = m.shadingToonyFactor ?? 0.9;
    const width = m.outlineWidthMode && m.outlineWidthMode !== 'none' ? (m.outlineWidthFactor ?? 0) : 0;
    return {
      color: base.baseColorFactor,
      shade: m.shadeColorFactor ?? [1, 1, 1],
      srgb: false,
      map: base.baseColorTexture?.index,
      shadeMap: m.shadeMultiplyTexture?.index,
      emissive: material.emissiveFactor,
      emissiveMap: material.emissiveTexture?.index,
      normalMap: material.normalTexture?.index,
      normalScale: material.normalTexture?.scale ?? 1,
      rim: rimOf(m.parametricRimColorFactor, m.parametricRimFresnelPowerFactor ?? 5, m.parametricRimLiftFactor ?? 0, m.rimMultiplyTexture?.index),
      ...(m.matcapTexture ? { matcap: { map: m.matcapTexture.index as number, color: m.matcapFactor ?? [1, 1, 1] } } : {}),
      from: toony - 1 - shift,
      to: 1 - toony - shift,
      alpha: material.alphaMode ?? 'OPAQUE',
      cutoff: material.alphaCutoff ?? 0.5,
      depthWrite: material.alphaMode !== 'BLEND' || !!m.transparentWithZWrite,
      doubleSided: !!material.doubleSided,
      order: m.renderQueueOffsetNumber ?? 0,
      ...(width ? { outline: { width, color: m.outlineColorFactor ?? [0, 0, 0], mask: m.outlineWidthMultiplyTexture?.index, channel: 'g' as const } } : {}),
    };
  });

  const licenseUrl = link(meta.licenseUrl);
  return {
    version: 1, title, bones, presets, springs, colliders, toons,
    credit: creditOf(title, ((meta.authors ?? []) as unknown[]).map(text).filter(Boolean).join(', '), link((meta.references ?? [])[0]) ?? link(meta.contactInformation), licenseUrl ? 'License' : '', licenseUrl),
  };
}
