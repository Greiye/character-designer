import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { vrmFiles } from '../src/content/vrm/files';
import { readGlb, restingClip } from '../src/renderers/models';

function glb(asset: object): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify({ asset }));
  const data = new ArrayBuffer(20 + json.length);
  const view = new DataView(data);
  [0x46546c67, 2, data.byteLength, json.length, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
  new Uint8Array(data, 20).set(json);
  return data;
}
const sketchfab = glb({
  version: '2.0',
  extras: { author: 'Someone (https://sketchfab.com/someone)', license: 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)', source: 'https://sketchfab.com/3d-models/thing-1', title: 'Thing' },
});

describe('unstandardized models', () => {
  it('reads who made a Sketchfab download', () => {
    expect(readGlb(sketchfab)).toEqual({
      title: 'Thing',
      credit: { text: 'Thing by Someone', url: 'https://sketchfab.com/3d-models/thing-1', license: 'CC-BY-4.0', licenseUrl: 'http://creativecommons.org/licenses/by/4.0/' },
    });
  });

  it('takes files that say nothing, and only web links', () => {
    expect(readGlb(glb({ version: '2.0' }))).toEqual({ title: '', credit: null });
    expect(readGlb(glb({ extras: { author: 'A', source: 'javascript:alert(1)' } })).credit).toEqual({ text: 'Model by A' });
  });

  it('refuses other files', () => {
    expect(() => readGlb(new TextEncoder().encode('<!doctype html><html></html>').buffer as ArrayBuffer)).toThrow('not a GLB');
    expect(() => readGlb(sketchfab.slice(0, 60))).toThrow('cut off');
  });

  it('rests in the idle clip, or the first', () => {
    expect(restingClip(['Run', 'Armature|Idle_01'])).toBe('Armature|Idle_01');
    expect(restingClip(['Run', 'Jump'])).toBe('Run');
    expect(restingClip([])).toBeNull();
  });

  it('keeps, lists and removes added files', async () => {
    const files = vrmFiles({ built: '/built.glb' }, { database: 'test-glb', nameOf: (d) => readGlb(d).title });
    const { id } = await files.add(sketchfab, 'thing.glb');
    expect(await files.list()).toEqual([{ id, name: 'Thing' }]);
    expect(await files.get(id)).toBeTruthy();
    await files.remove(id);
    expect(await files.list()).toEqual([]);
  });

  it('keeps the courier to the ultra low poly standard', () => {
    const file = readFileSync('public/models/courier/courier.glb');
    const size = file.readUInt32LE(12);
    const gltf = JSON.parse(file.toString('utf8', 20, 20 + size));
    const triangles = gltf.meshes.flatMap((m: { primitives: { indices: number }[] }) => m.primitives).reduce((n: number, p: { indices: number }) => n + gltf.accessors[p.indices].count / 3, 0);
    expect(triangles).toBeLessThanOrEqual(2000);
    expect(gltf.images).toHaveLength(3);
    for (const { bufferView } of gltf.images) {
      const png = 28 + size + (gltf.bufferViews[bufferView].byteOffset ?? 0);
      expect([file.readUInt32BE(png + 16), file.readUInt32BE(png + 20)]).toEqual([256, 256]);
    }
    for (const s of gltf.samplers) expect([s.magFilter, s.minFilter]).toEqual([9728, 9728]);
    for (const m of gltf.materials) expect(m.extensions).toHaveProperty('KHR_materials_unlit');
    expect(gltf.animations.map((a: { name: string }) => a.name).sort()).toEqual(['idle_loop', 'walk_loop']);
  });
});
