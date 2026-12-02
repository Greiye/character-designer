#!/usr/bin/env node
// Checks a folder of layer PNGs against the art spec: every file the same
// pixel size and every file with transparency. Usage:
//   npm run check:art -- art/            (size taken from the first file)
//   npm run check:art -- art/ 512 768    (size given)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const [dir, w, h] = process.argv.slice(2);
if (!dir) {
  console.error('Usage: npm run check:art -- <folder> [width height]');
  process.exit(2);
}

const PNG_SIGNATURE = '89504e470d0a1a0a';

function walk(folder) {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return walk(path);
    return name.toLowerCase().endsWith('.png') ? [path] : [];
  });
}

/** Reads width, height, color type and whether a tRNS chunk exists. */
function readPng(path) {
  const buf = readFileSync(path);
  if (buf.subarray(0, 8).toString('hex') !== PNG_SIGNATURE) return { error: 'not a PNG file' };
  let offset = 8;
  let info = null;
  let hasTrns = false;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    if (type === 'IHDR') {
      info = { width: buf.readUInt32BE(offset + 8), height: buf.readUInt32BE(offset + 12), colorType: buf[offset + 17] };
    } else if (type === 'tRNS') {
      hasTrns = true;
    } else if (type === 'IDAT' || type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (!info) return { error: 'missing IHDR chunk' };
  // Color types 4 and 6 carry alpha; 0, 2 and 3 only with a tRNS chunk.
  const hasAlpha = info.colorType === 4 || info.colorType === 6 || hasTrns;
  return { ...info, hasAlpha };
}

const files = walk(dir).sort();
if (!files.length) {
  console.error(`No PNG files under ${dir}`);
  process.exit(1);
}

let expected = w && h ? { width: Number(w), height: Number(h) } : null;
const problems = [];
for (const file of files) {
  const name = relative(dir, file);
  const png = readPng(file);
  if (png.error) {
    problems.push(`${name}: ${png.error}`);
    continue;
  }
  expected ??= { width: png.width, height: png.height };
  if (png.width !== expected.width || png.height !== expected.height) {
    problems.push(`${name}: ${png.width}x${png.height}, expected ${expected.width}x${expected.height}`);
  }
  if (!png.hasAlpha) problems.push(`${name}: no transparency (export as RGBA PNG)`);
}

console.log(`Checked ${files.length} PNG file(s) at ${expected?.width}x${expected?.height}.`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('All layers match the art spec.');
