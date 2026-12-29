/**
 * Packs models from Quaternius' MegaKits (Standard, CC0) into the small GLB
 * kits the backgrounds and props use: public/stage/<kit>.glb, one top-level
 * node per model, textures shared and shrunk.
 *
 *   npm i --no-save @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions sharp
 *   node scripts/stage/build.mjs <folder with the unpacked packs> [kit ...]
 *
 * `kits.json` lists what goes in. The packs are at
 * https://opengameart.org/users/quaternius and https://quaternius.com.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, prune, quantize, textureCompress, unpartition, weld } from '@gltf-transform/functions';
import sharp from 'sharp';

const [folder, ...only] = process.argv.slice(2);
if (!folder) throw new Error('Usage: node scripts/stage/build.mjs <folder with the unpacked packs> [kit ...]');
const kits = JSON.parse(readFileSync(new URL('kits.json', import.meta.url), 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

for (const [kit, { pack, models, size = 512, scale = 1 }] of Object.entries(kits)) {
  if (only.length && !only.includes(kit)) continue;
  // By name: some packs keep their textures in another folder than the models look in.
  const files = new Map(readdirSync(join(folder, pack), { recursive: true }).map((f) => [basename(f), join(folder, pack, f)]));
  const read = (name) => {
    const path = files.get(basename(name));
    if (!path) throw new Error(`${pack} has no ${name}`);
    return readFileSync(path);
  };
  const target = await io.readJSON({ json: { asset: { version: '2.0' }, scenes: [{ name: kit }] }, resources: {} });
  for (const model of models) {
    const json = JSON.parse(read(`${model}.gltf`));
    const uris = [...(json.buffers ?? []), ...(json.images ?? [])].map((r) => r.uri).filter((uri) => uri && !uri.startsWith('data:'));
    const source = await io.readJSON({ json, resources: Object.fromEntries(uris.map((uri) => [uri, new Uint8Array(read(decodeURIComponent(uri)))])) });
    source.getRoot().listAnimations().forEach((a) => a.dispose());
    source.getRoot().listSkins().forEach((s) => s.dispose());
    const from = source.getRoot().getDefaultScene() ?? source.getRoot().listScenes()[0];
    const holder = source.createNode(model).setScale([scale, scale, scale]);
    for (const child of from.listChildren()) holder.addChild(child);
    from.addChild(holder);
    mergeDocuments(target, source);
  }
  const root = target.getRoot();
  const [scene, ...others] = root.listScenes();
  for (const other of others) {
    for (const node of other.listChildren()) scene.addChild(node);
    other.dispose();
  }
  root.setDefaultScene(scene);
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      // Occlusion and wear masks aren't worth their weight here.
      for (const name of primitive.listSemantics()) if (/^(TEXCOORD_[1-9]|TANGENT|JOINTS|WEIGHTS)/.test(name)) primitive.setAttribute(name, null);
    }
  }
  for (const material of root.listMaterials()) {
    material.setOcclusionTexture(null);
    if (/glass/i.test(material.getName())) material.setAlphaMode('BLEND').setBaseColorFactor([0.6, 0.8, 0.9, 0.12]);
  }
  await target.transform(
    dedup({ propertyTypes: [PropertyType.TEXTURE, PropertyType.MATERIAL, PropertyType.ACCESSOR, PropertyType.MESH] }),
    prune({ keepAttributes: false }),
    weld(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 80, slots: /^(baseColor|emissive)/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size / 2, size / 2], quality: 70, slots: /^(normal|metallicRoughness)/ }),
    quantize(),
    unpartition(),
  );
  const out = fileURLToPath(new URL(`../../public/stage/${kit}.glb`, import.meta.url));
  await io.write(out, target);
  console.log(`${kit}: ${root.listTextures().length} textures, ${root.listMaterials().length} materials, ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
