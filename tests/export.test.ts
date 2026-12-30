// @vitest-environment jsdom
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { GAME_SET, PartRegistry, createCharacter, createFromPreset, type GameExport, type GameExportChoice } from '../src/core';
import { HUMANOID_ANIMATIONS } from '../src/content/humanoid/animations';
import { PLACEHOLDER_CHARACTERS, placeholderRegistry } from '../src/content/placeholder';
import { copyright, creditsText, partCredits } from '../src/export/credits';
import { meshesOf, merged, triangles, writeGlb } from '../src/export/glb';
import { ClipMaker } from '../src/export/motion';
import { fileName } from '../src/export/names';
import { faceted, meshesUnder, piecesOf, swapped, type Piece } from '../src/export/pieces';
import { ExportRig } from '../src/export/skeleton';
import { slimmer, tucked, welded } from '../src/export/slim';
import { overlap, pack, unfold } from '../src/export/unwrap';
import { SpringBones } from '../src/renderers/three/springs';
import { GameExportPanel } from '../src/ui/GameExportPanel';

const registry = new PartRegistry(placeholderRegistry);

/** A stretched body of two bones, a turned one with a loose strand on it, and a tube around them that opens its mouth. */
function body() {
  const root = new THREE.Group();
  root.scale.set(1.2, 0.8, 1.2);
  const hips = Object.assign(new THREE.Bone(), { name: 'hips' });
  hips.position.y = 1;
  const head = Object.assign(new THREE.Bone(), { name: 'head' });
  head.position.y = 0.5;
  head.quaternion.setFromEuler(new THREE.Euler(0, 0.6, 0));
  hips.add(head);
  root.add(hips);
  const strand = Object.assign(new THREE.Group(), { name: 'hair:0' });
  strand.position.set(0.1, 0.2, 0);
  strand.userData.spring = { length: 0.2, stiffness: 1, drag: 0.4, gravity: 0.2, hitRadius: 0.02, axis: [0, -1, 0] };
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.02).translate(0, -0.1, 0), new THREE.MeshStandardMaterial({ color: 'red' }));
  strand.add(lock);
  head.add(strand);

  const tube = new THREE.CylinderGeometry(0.2, 0.2, 1, 12, 6).translate(0, 1.2, 0);
  const at = tube.getAttribute('position');
  const [joints, weights]: [number[], number[]] = [[], []];
  for (let i = 0; i < at.count; i++) {
    const up = THREE.MathUtils.clamp((at.getY(i) - 1.2) / 0.5 + 0.5, 0, 1);
    joints.push(0, 1, 0, 0);
    weights.push(1 - up, up, 0, 0);
  }
  tube.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
  tube.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const mesh = new THREE.SkinnedMesh(tube, new THREE.MeshStandardMaterial({ color: 'blue' }));
  mesh.name = 'body';
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([hips, head]));
  const prop = Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), { name: 'prop:sword' });
  head.add(prop);
  return { root, hips, head, mesh, lock };
}

const clip = () => {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0, 0.3));
  const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.6, 0));
  return new THREE.AnimationClip('nod', 1, [
    // Clips say how far a bone is from the bind pose, so this rig's turned head is only used at rest.
    new THREE.QuaternionKeyframeTrack('hips.quaternion', [0, 1], [0, 0, 0, 1, ...turn.toArray()]),
    new THREE.VectorKeyframeTrack('hips.position', [0, 1], [0, 1, 0, 0, 0.9, 0.2]),
    new THREE.QuaternionKeyframeTrack('elsewhere.quaternion', [0], rest.toArray()),
  ]);
};

const corners = (mesh: THREE.Mesh, vertices: Iterable<number>) => [...vertices].map((i) => mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));

async function reloaded(data: Uint8Array) {
  return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, '');
}

describe('skeleton and shapes', () => {
  it('writes unturned bones and leaves out what is held', () => {
    const { root } = body();
    const rig = new ExportRig(root);
    expect(rig.bones.map((b) => [b.name, b.parent])).toEqual([['hips', -1], ['head', 0], ['hair_0', 1]]);
    expect(rig.bones[1]!.at.y).toBeCloseTo(1.2);
    // The body's height is in its bones; only the extra width is left for the root.
    expect(rig.stretch.toArray().map((x) => +x.toFixed(3))).toEqual([1.5, 1, 1.5]);
    const { roots, skeleton } = rig.build();
    expect(roots).toHaveLength(1);
    expect(skeleton.bones.every((b) => b.quaternion.w === 1 && b.scale.x === 1)).toBe(true);
    expect(meshesUnder(root).map((m) => m.name)).not.toContain('prop:sword');
  });

  it('stands and moves like the maker once it is loaded back', async () => {
    const { root, mesh, lock, hips } = body();
    const rig = new ExportRig(root);
    const pieces = meshesUnder(root).flatMap((m) => piecesOf(m, rig, rig.toFile));
    const tube = pieces.find((p) => p.name === 'body')!;
    tube.states.set('happy', tube.position.map((v, i) => (i < 30 && i % 3 === 0 ? v + 0.05 : v)));
    const { roots, skeleton } = rig.build();
    const meshes = meshesOf(pieces.map((piece) => ({ piece, material: piece.material as THREE.MeshStandardMaterial })), skeleton);
    const top = new THREE.Group();
    top.scale.copy(rig.stretch);
    top.add(...roots, ...meshes);
    top.userData = { name: 'Test' };
    const move = clip();
    const data = await writeGlb(top, [new ClipMaker(rig, undefined).write('nod', move, { label: 'Nod', group: 'Basics', loop: true })], 'Someone, CC BY 4.0');
    const gltf = await reloaded(data);

    expect(gltf.asset.copyright).toBe('Someone, CC BY 4.0');
    expect(gltf.parser.json.skins).toHaveLength(1);
    const found: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && found.push(o as THREE.SkinnedMesh));
    // Still parts apart from the ones the face moves.
    const faces = found.filter((m) => m.morphTargetDictionary);
    expect(faces).toHaveLength(1);
    expect(Object.keys(faces[0]!.morphTargetDictionary!)).toEqual(['happy']);
    expect(triangles(found)).toBe(pieces.reduce((n, p) => n + p.index.length / 3, 0));

    const action = gltf.animations[0]!;
    expect(action.name).toBe('nod');
    expect(action.userData).toMatchObject({ label: 'Nod', loop: true });
    const mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.clipAction(action).play();
    for (const time of [0, 0.6]) {
      mixer.setTime(time);
      gltf.scene.updateMatrixWorld(true);
      hips.quaternion.slerpQuaternions(new THREE.Quaternion(), new THREE.Quaternion().fromArray([...move.tracks[0]!.values].slice(4) as [number, number, number, number]), time);
      hips.position.set(0, 1 - 0.1 * time, 0.2 * time);
      root.updateMatrixWorld(true);
      const now = found.flatMap((m) => corners(m, new Set(m.geometry.index!.array)));
      for (const p of [...corners(mesh, [0, 20, 60]), ...corners(lock, [0, 7])]) {
        // A leaning body is a little off: the stretch stays on the root, or its arms would change length.
        expect(Math.min(...now.map((q) => q.distanceTo(p)))).toBeLessThan(time ? 0.06 : 1e-4);
      }
    }
  });

  it('gives loose hair to the maker’s springs again', async () => {
    const { root } = body();
    const rig = new ExportRig(root);
    const { roots } = rig.build();
    const top = new THREE.Group().add(...roots);
    const { scene } = await reloaded(await writeGlb(top, []));
    const joint = scene.getObjectByName('hair_0')!;
    // 0.2 on a body at 0.8 of its height.
    expect(joint.userData.spring.length).toBeCloseTo(0.16);
    const springs = new SpringBones(scene);
    springs.rebuild();
    const before = joint.quaternion.clone();
    scene.updateMatrixWorld(true);
    springs.wind.set(3, 0, 0);
    for (let i = 0; i < 30; i++) springs.update(1 / 60);
    expect(joint.quaternion.angleTo(before)).toBeGreaterThan(0.02);
  });

  it('gives a vertex each bone only once', () => {
    const { root, mesh, head } = body();
    // A bone the file doesn't have counts as the one it hangs on.
    const helper = new THREE.Group();
    head.add(helper);
    root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([head, helper as unknown as THREE.Bone]));
    const [piece] = piecesOf(mesh, new ExportRig(root), new THREE.Matrix4());
    for (let v = 0; v < piece!.position.length / 3; v++) {
      const used = [0, 1, 2, 3].filter((k) => piece!.weights[v * 4 + k]);
      expect(new Set(used.map((k) => piece!.joints[v * 4 + k])).size).toBe(used.length);
      expect(used.reduce((n, k) => n + piece!.weights[v * 4 + k]!, 0)).toBeCloseTo(1);
    }
  });
});

const surface = (geometry: THREE.BufferGeometry): Piece => piecesOf(Object.assign(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()), { name: 'surface' }), null, new THREE.Matrix4())[0]!;

describe('faces that are drawn', () => {
  it('swaps triangles instead of bending them', () => {
    const base = surface(new THREE.PlaneGeometry(1, 1, 2, 1).translate(0, 0, 1));
    const extra = surface(new THREE.PlaneGeometry(0.5, 1).translate(-0.25, 0, 1));
    const middle = new THREE.Vector3();
    const face = swapped(base, new Map([['happy', new Set([0, 1])]]), [{ piece: extra, names: ['happy'] }], middle);
    const g = merged([face], { skinned: false, colors: false, uvs: false });
    expect(g.index!.count / 3).toBe(6);
    const z = (states: Float32Array, t: number) => states[t * 9 + 2]!;
    // At rest the extra set waits inside the head; with the expression on, the two change places.
    expect([z(face.position, 0), z(face.position, 4)].map((v) => v.toFixed(1))).toEqual(['1.0', '0.6']);
    const on = face.states.get('happy')!;
    expect([z(on, 0), z(on, 3), z(on, 4)].map((v) => v.toFixed(1))).toEqual(['0.6', '1.0', '1.0']);
  });
});

describe('triangles and textures', () => {
  it('saves triangles on flat ground, and keeps round things and faces', async () => {
    const slim = (await slimmer())!;
    const flat = welded(surface(new THREE.PlaneGeometry(1, 1, 20, 20)));
    expect(slim(flat, 0.0012).index.length / 3).toBeLessThan(40);
    const ball = welded(surface(new THREE.IcosahedronGeometry(0.2, 16)));
    const less = slim(ball, 0.0012);
    expect(less.index.length).toBeLessThan(ball.index.length);
    for (let i = 0; i < less.position.length; i += 3) expect(Math.hypot(less.position[i]!, less.position[i + 1]!, less.position[i + 2]!)).toBeCloseTo(0.2, 5);
    const face = { ...flat, states: new Map([['happy', flat.position.map((v) => v + 0.1)]]) };
    expect(slim(face, 0.0012).index.length).toBe(flat.index.length);
  });

  it('moves a layer that lies right under another one further in', () => {
    const sheet = (z: number) => surface(new THREE.PlaneGeometry(0.1, 0.1, 10, 10).translate(0, 0, z));
    const [under, over, far] = tucked([sheet(0), sheet(0.002), sheet(-0.02)], 0.001);
    expect(under!.position[2]).toBeCloseTo(-0.001);
    expect(over!.position[2]).toBeCloseTo(0.002);
    expect(far!.position[2]).toBeCloseTo(-0.02);
  });

  it('gives every surface a place of its own', () => {
    // Three corners per triangle.
    expect(unfold(new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed().getAttribute('position').array).length).toBeGreaterThan(1);
    const { scale, at } = pack([{ width: 1, height: 2 }, { width: 2, height: 1 }, { width: 1, height: 1 }], 256, 4);
    expect(scale).toBeGreaterThan(40);
    const boxes = at.map(({ x, y, turned }: { x: number; y: number; turned?: boolean }, i) => {
      const [w, h] = [[1, 2], [2, 1], [1, 1]][i]!.map((s) => s * scale) as [number, number];
      return turned ? [x, y, x + h, y + w] : [x, y, x + w, y + h];
    }) as [number, number, number, number][];
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]).toBe(true)));
    boxes.forEach((b) => expect(Math.min(...b) >= 0 && Math.max(...b) <= 256).toBe(true));
    expect(overlap([0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 1, 2], 1, 1)).toBeGreaterThan(0.4);
  });

  it('lights faceted surfaces per triangle', () => {
    const { normal, index } = faceted(surface(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true)));
    for (let t = 0; t < index.length; t += 3) expect([0, 1, 2].map((k) => normal[(t + k) * 3])).toEqual(Array(3).fill(normal[t * 3]));
  });
});

describe('credits', () => {
  it('names edisonlee55 for the low-poly Alice, in the file and next to it', () => {
    const alice = createFromPreset(registry, PLACEHOLDER_CHARACTERS.find((c) => c.id === 'alice-lowpoly')!).character;
    const credits = partCredits(registry, alice);
    expect(credits).toHaveLength(1);
    expect(copyright(credits)).toContain('edisonlee55');
    const text = creditsText(alice.name, credits);
    expect(text).toContain('CC BY-SA 4.0');
    expect(text).toContain('Share-alike');
  });

  it('asks for none otherwise', () => {
    const character = createCharacter(registry);
    expect(partCredits(registry, character)).toEqual([]);
    expect(copyright([])).toBeUndefined();
    expect(creditsText('A', [], [{ text: 'Clips by Q', license: 'CC0 1.0' }])).toMatch(/Nothing here asks for credit[^]*Clips by Q, CC0 1.0/);
  });

  it('makes safe file names', () => {
    expect([fileName('Alice Chan!'), fileName('  ../é ')]).toEqual(['alice-chan', 'character']);
  });
});

describe('the export window', () => {
  const clips = { idle: { label: 'Idle', group: 'Basics' }, wave: { label: 'Wave', group: 'Basics' }, run: { label: 'Run', group: 'Move' } };
  const show = (source: Partial<GameExport>, run = vi.fn(async () => ({ name: 'a.zip', data: new Uint8Array(3), summary: '3 bytes.' }))) => {
    const [save, onChoose] = [vi.fn(), vi.fn()];
    const panel = new GameExportPanel({ about: 'About', run, ...source }, { onChoose, run, save });
    document.body.replaceChildren(...panel.elements);
    const press = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name)!.click();
    return { run, save, onChoose, press };
  };

  it('starts with the game set and hands over what is ticked, in order', async () => {
    const { run, save, press, onChoose } = show({ clips, gameSet: ['run', 'idle'], textureSizes: [2048, 512], details: ['balanced', 'light'], props: true });
    expect(document.querySelector('.cd-export-count')!.textContent).toBe('2 of 3');
    document.querySelector<HTMLInputElement>('[data-clip="wave"]')!.click();
    press('Export');
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    const [choice] = run.mock.calls[0] as unknown as [GameExportChoice];
    expect(choice).toEqual({ clips: ['idle', 'wave', 'run'], textureSize: 2048, detail: 'balanced', props: true });
    expect(onChoose).toHaveBeenLastCalledWith(choice);
    expect(document.querySelector('.cd-export-status')!.textContent).toBe('Saved a.zip: 3 bytes.');
  });

  it('switches whole groups', () => {
    show({ clips, gameSet: ['idle'] });
    const basics = document.querySelector<HTMLInputElement>('[aria-label="All of Basics"]')!;
    expect(basics.indeterminate).toBe(true);
    basics.click();
    expect(document.querySelector<HTMLInputElement>('[data-clip="wave"]')!.checked).toBe(true);
    basics.click();
    expect(document.querySelector('.cd-export-count')!.textContent).toBe('0 of 3');
  });

  it('needs an animation for a sheet, but not for a model', () => {
    const go = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Export')!.disabled;
    show({ clips, needsClips: true }).press('None');
    expect(go()).toBe(true);
    show({ clips }).press('None');
    expect(go()).toBe(false);
  });

  it('says what went wrong', async () => {
    const { press, save } = show({}, vi.fn(async () => { throw new Error('no space'); }));
    press('Export');
    await vi.waitFor(() => expect(document.querySelector('.cd-export-status')!.textContent).toBe('Export failed: no space'));
    expect(save).not.toHaveBeenCalled();
  });

  it('has the game set in the clips', () => {
    for (const name of GAME_SET) expect(HUMANOID_ANIMATIONS[name]).toBeDefined();
  });
});
