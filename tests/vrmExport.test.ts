// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { GameExport, GameExportChoice } from '../src/core';
import { HUMANOID_BIND, HUMANOID_BONES, PARENT } from '../src/content/humanoid/rig';
import { glbJson, readVrm } from '../src/content/vrm/file';
import { loadVrm, springParams } from '../src/content/vrm/model';
import { vrmSpring } from '../src/export/character';
import { meshesOf, writeGlb } from '../src/export/glb';
import { piecesOf } from '../src/export/pieces';
import { ExportRig } from '../src/export/skeleton';
import { eyeBones, hangHair, winks } from '../src/export/strands';
import { standInT } from '../src/export/tpose';
import { toVrm, type VrmParts } from '../src/export/vrm';
import { GameExportPanel } from '../src/ui/GameExportPanel';

/** The maker's skeleton with its arms down, a box on every bone, eyes that close and long hair. */
function person() {
  const root = new THREE.Group();
  const bones = new Map<string, THREE.Bone>();
  for (const name of HUMANOID_BONES) {
    const bone = Object.assign(new THREE.Bone(), { name });
    const parent = PARENT[name];
    bone.position.copy(HUMANOID_BIND.joints[name]);
    if (parent) bone.position.sub(HUMANOID_BIND.joints[parent]);
    (parent ? bones.get(parent)! : root).add(bone);
    bones.set(name, bone);
  }
  root.updateMatrixWorld(true);
  const material = new THREE.MeshStandardMaterial();
  for (const [name, bone] of bones) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), material);
    box.name = name;
    if (/Hand/.test(name)) box.position.copy(HUMANOID_BIND.tips[name as 'leftHand']!).sub(HUMANOID_BIND.joints[name as 'leftHand']).multiplyScalar(0.5);
    bone.add(box);
  }
  for (const [side, x] of [['l', 0.03], ['r', -0.03]] as const) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 4), material);
    eye.name = `eye.${side}`;
    eye.position.set(x, 0.08, 0.08);
    bones.get('head')!.add(eye);
  }
  const hair = new THREE.CylinderGeometry(0.1, 0.1, 0.4, 16, 8, true).translate(0, 0, 0);
  hair.setAttribute('flex', new THREE.Float32BufferAttribute(Array.from({ length: hair.getAttribute('position').count }, (_, i) => Math.max(0, 0.1 - hair.getAttribute('position').getY(i))), 1));
  const locks = new THREE.Mesh(hair, material);
  locks.name = 'hair';
  bones.get('head')!.add(locks);
  root.updateMatrixWorld(true);

  const rig = new ExportRig(root);
  const pieces: ReturnType<typeof piecesOf> = [];
  root.traverse((o) => (o as THREE.Mesh).isMesh && pieces.push(...piecesOf(o as THREE.Mesh, rig, rig.toFile)));
  for (const piece of pieces) if (piece.mesh.name.startsWith('eye.')) for (const name of ['blink', 'laugh', 'mouthA']) piece.states.set(name, piece.position.map((v, i) => (i % 3 === 1 ? v - 0.01 : v)));
  return { rig, pieces };
}

async function avatar(version: 0 | 1, more: Partial<VrmParts> = {}) {
  const { rig, pieces } = person();
  const winking = pieces.map(winks);
  const chains = hangHair(rig, winking);
  eyeBones(rig, winking);
  const stood = standInT(rig, winking, version === 0);
  const at = Object.fromEntries(rig.bones.map((b) => [b.name, b.at.clone()]));
  rig.bones.push({ name: 'end', parent: rig.bones.findIndex((b) => b.name === 'hair_1_1'), at: at.hair_1_1!.clone().add(new THREE.Vector3(0, -0.1, 0)), from: new THREE.Object3D() });
  const { roots, skeleton } = rig.build();
  const top = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  material.userData = { toon: { shade: [0.5, 0.4, 0.4], from: 0.1, to: 0.2, ink: 0.2 } };
  top.add(...roots, ...meshesOf(stood.pieces.map((piece) => ({ piece, material })), skeleton));
  const data = toVrm(await writeGlb(top, []), {
    version, name: 'Ann', terms: { author: 'Bo' }, credits: [], eyes: [0, 0.08, 0.08], swaps: false,
    chains: [{ bones: ['hair_1_1', 'end'], joints: [{ stiffness: 1, drag: 0.3, gravity: 0.1, radius: 0.02 }], collide: true }],
    colliders: stood.colliders([{ position: [0, 1.6, 0.05], radius: 0.1, bone: 'head' }]).map((c) => ({ ...c, bone: rig.bones[c.bone]!.name, offset: c.offset.toArray() })),
    ...more,
  });
  return { data: data.buffer, at, chains };
}

describe('standing for VRM', () => {
  it('lifts the arms, straightens the legs and keeps the soles on the floor', () => {
    const { rig, pieces } = person();
    const { pieces: stood } = standInT(rig, pieces);
    const at = (name: string) => rig.bones.find((b) => b.name === name)!.at;
    for (const [side, x] of [['left', 1], ['right', -1]] as const) {
      expect(at(`${side}Hand`).y).toBeCloseTo(at(`${side}UpperArm`).y, 5);
      expect(at(`${side}Hand`).x * x).toBeGreaterThan(0.6);
      expect(at(`${side}Foot`).x).toBeCloseTo(at(`${side}UpperLeg`).x, 5);
      const hand = stood.find((p) => p.name === `${side}Hand`)!.position;
      expect(hand.reduce((sum, v, i) => sum + (i % 3 === 1 ? v : 0), 0) / (hand.length / 3)).toBeCloseTo(at(`${side}Hand`).y, 4);
    }
    expect(Math.min(...stood.flatMap((p) => [...p.position].filter((_, i) => i % 3 === 1)))).toBeCloseTo(0, 5);
  });

  it('bakes in the stretch of a broad body and turns around for 0.x', () => {
    const { rig, pieces } = person();
    rig.stretch.set(1.5, 1, 1);
    const wide = rig.bones.find((b) => b.name === 'leftUpperArm')!.at.x * 1.5;
    standInT(rig, pieces, true);
    expect(rig.stretch.toArray()).toEqual([1, 1, 1]);
    expect(rig.bones.find((b) => b.name === 'leftUpperArm')!.at.x).toBeCloseTo(-wide, 5);
  });

  it('closes one eye at a time', () => {
    const { pieces } = person();
    const [left, right] = ['eye.l', 'eye.r'].map((name) => winks(pieces.find((p) => p.mesh.name === name)!));
    expect(left!.states.get('blinkLeft')).toEqual(left!.states.get('blink'));
    expect(left!.states.get('blinkRight')).toEqual(left!.position);
    expect(right!.states.get('blinkRight')).toEqual(right!.states.get('blink'));
  });

  it('hangs long hair on chains, with every vertex fully carried', () => {
    const { rig, pieces } = person();
    expect(hangHair(rig, pieces)).toBe(8);
    const hair = pieces.find((p) => p.name === 'hair')!;
    for (let v = 0; v < hair.position.length / 3; v++) {
      expect(hair.weights[v * 4]! + hair.weights[v * 4 + 1]! + hair.weights[v * 4 + 2]! + hair.weights[v * 4 + 3]!).toBeCloseTo(1, 5);
      expect(/^hair_/.test(rig.bones[hair.joints[v * 4]!]!.name)).toBe(hair.position[v * 3 + 1]! < HUMANOID_BIND.joints.head.y + 0.05);
    }
  });

  it('writes springs that the import reads back', () => {
    const own = { length: 0.12, stiffness: 9, drag: 0.2, gravity: 0.3 };
    const { stiffness, drag, gravity } = vrmSpring(own);
    const back = springParams(own.length, stiffness, drag, gravity);
    expect(back.stiffness).toBeCloseTo(own.stiffness);
    expect(back.gravity).toBeCloseTo(own.gravity);
    expect(back.drag).toBe(own.drag);
  });
});

describe.each([0, 1] as const)('a VRM %i file', (version) => {
  it('opens in the maker again, facing the right way', async () => {
    const { data, at } = await avatar(version);
    expect(Math.sign(at.leftHand!.x)).toBe(version ? 1 : -1);
    const model = await loadVrm(data);
    expect(model.info).toMatchObject({ version, title: 'Ann', credit: { text: 'Ann by Bo' } });
    for (const name of [...HUMANOID_BONES, 'leftEye', 'rightEye']) {
      const found = model.bones.find((b) => b.name === name)!.at;
      const turn = version ? 1 : -1;
      expect(found.distanceTo(new THREE.Vector3(at[name]!.x * turn, at[name]!.y, at[name]!.z * turn))).toBeLessThan(1e-4);
    }
    expect([...model.presets].sort()).toEqual(['aa', 'blink', 'blinkLeft', 'blinkRight', 'happy']);
    expect(model.info.springs.find((s) => s.tail !== null)).toMatchObject({ stiffness: 1, drag: 0.3, gravity: 0.1, radius: 0.02, colliders: ['0'] });
    const [ball] = model.rig.springColliders!;
    expect(ball!.bone).toBe('head');
    expect(ball!.position[2]).toBeCloseTo(0.05, 4); // in front, whichever way the file faces
    expect(model.info.toons[0]).toMatchObject({ outline: { width: 0.0012 } });
    expect(model.info.toons[0]!.from).toBeCloseTo(0.1);
    expect(model.info.toons[0]!.to).toBeCloseTo(0.2);
  });

  it('is for its maker only unless they say otherwise', async () => {
    const terms = async (more: Partial<VrmParts>) => {
      const { extensions } = glbJson((await avatar(version, more)).data);
      return version ? extensions.VRMC_vrm.meta : extensions.VRM.meta;
    };
    expect(await terms({})).toMatchObject(version ? { authors: ['Bo'], avatarPermission: 'onlyAuthor', modification: 'prohibited' } : { author: 'Bo', allowedUserName: 'OnlyAuthor', licenseName: 'Redistribution_Prohibited' });
    expect(await terms({ terms: { sharing: 'anyone' } })).toMatchObject(version ? { authors: ['Not given'], avatarPermission: 'everyone' } : { allowedUserName: 'Everyone', licenseName: 'CC_BY' });
    // Share-alike parts decide, whatever was picked.
    const credits = [{ text: 'Alice by edisonlee55', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' }];
    expect(await terms({ credits })).toMatchObject(version
      ? { authors: ['Bo', 'Alice by edisonlee55'], avatarPermission: 'everyone', allowRedistribution: true, otherLicenseUrl: credits[0]!.licenseUrl }
      : { author: 'Bo, Alice by edisonlee55', licenseName: 'CC_BY_SA' });
  });

  it('carries its picture and leaves nothing of the maker’s behind', async () => {
    const { data } = await avatar(version, { thumbnail: new Uint8Array([1, 2, 3]) });
    const json = glbJson(data);
    const image = version ? json.extensions.VRMC_vrm.meta.thumbnailImage : json.textures[json.extensions.VRM.meta.texture].source;
    const view = json.bufferViews[json.images[image].bufferView];
    expect(view.byteOffset + view.byteLength).toBeLessThanOrEqual(json.buffers[0].byteLength);
    const start = 28 + new DataView(data).getUint32(12, true) + view.byteOffset;
    expect([...new Uint8Array(data, start, 3)]).toEqual([1, 2, 3]);
    expect(json.nodes.some((n: object) => 'extras' in n || 'matrix' in n)).toBe(false);
    expect(json.animations).toBeUndefined();
    expect(readVrm(data).version).toBe(version);
  });
});

describe('avatars in the export window', () => {
  const source: GameExport = {
    about: 'A GLB.', formats: ['glb', 'vrm0', 'vrm1'], clips: { idle: { label: 'Idle', group: 'Basics' } }, textureSizes: [2048, 1024], props: true,
    run: vi.fn(async () => ({ name: 'a.vrm', data: new Uint8Array(), summary: '' })),
  };
  it('asks who made it, and not for animations', async () => {
    let choice: Omit<GameExportChoice, 'view'> | undefined;
    const save = vi.fn();
    const panel = new GameExportPanel(source, { onChoose: (c) => (choice = c), run: async (c) => source.run({} as never, { ...c, view: {} }, () => {}), save });
    const box = document.createElement('div');
    box.append(...panel.elements);
    const author = box.querySelector<HTMLInputElement>('.cd-export-author')!;
    const animations = box.querySelector<HTMLElement>('.cd-export-animations')!;
    expect([!!author.closest('[hidden]'), animations.hidden]).toEqual([true, false]);
    const file = box.querySelector('select')!;
    file.value = 'vrm0';
    file.dispatchEvent(new Event('change'));
    expect([!!author.closest('[hidden]'), animations.hidden]).toEqual([false, true]);
    expect(box.textContent).toContain('VSeeFace');
    author.value = 'Bo';
    author.dispatchEvent(new Event('input'));
    expect(choice).toMatchObject({ format: 'vrm0', author: 'Bo', sharing: 'me' });
    box.querySelector<HTMLButtonElement>('.cd-btn-primary')!.click();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    expect(source.run).toHaveBeenCalledWith({}, expect.objectContaining({ format: 'vrm0' }), expect.anything());
  });
});
