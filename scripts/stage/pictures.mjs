/**
 * Photographs every background into public/stage/scenes/<id>.webp: the
 * backdrop of the 2D view and the picture in the picker. Run it after
 * changing a scene, with `npm run dev` going:
 *
 *   npm i --no-save playwright sharp
 *   node scripts/stage/pictures.mjs [http://localhost:5173] [scene ...]
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const [url = 'http://localhost:5173', ...only] = process.argv.slice(2);
const out = fileURLToPath(new URL('../../public/stage/scenes/', import.meta.url));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 512, height: 768 } });
await page.goto(url);
const pictures = await page.evaluate(async (only) => {
  const load = (path) => import(/* @vite-ignore */ path);
  const [{ ThreeRenderer }, { createStage }, { loadStylizedPack }, { PartRegistry }, { placeholderRegistry }] = await Promise.all(
    ['/src/renderers/three/index.ts', '/src/content/stage/index.ts', '/src/content/stylized/index.ts', '/src/core/index.ts', '/src/content/placeholder/index.ts'].map(load),
  );
  document.body.replaceChildren();
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = 'position:fixed;inset:0;width:512px;height:768px';
  const pack = await loadStylizedPack('/stylized/');
  // Eye height, over the shoulder line of the 2D bust, the floor just out of sight below.
  const camera = { position: [0, 1.55, 4.6], target: [0, 1.65, 0], fov: 38 };
  const stage = createStage('/stage/');
  const renderer = new ThreeRenderer(new PartRegistry(placeholderRegistry), { ...pack, camera }, { stage, controls: false });
  renderer.mount(box);
  const pictures = {};
  for (const { id } of stage.scenes) {
    if (only.length && !only.includes(id)) continue;
    renderer.setOptions({ scene: id });
    await new Promise((done) => setTimeout(done, 2500));
    const blob = await renderer.exportImage();
    pictures[id] = await new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result.split(',')[1]);
      reader.readAsDataURL(blob);
    });
  }
  return pictures;
}, only);
await browser.close();
for (const [id, data] of Object.entries(pictures)) await sharp(Buffer.from(data, 'base64')).resize(512, 768).webp({ quality: 82 }).toFile(`${out}${id}.webp`);
console.log(Object.keys(pictures).join(' '));
