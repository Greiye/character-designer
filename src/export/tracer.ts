/**
 * Turns pixels into vector shapes with vtracer (MIT or Apache-2.0), which
 * ships as WebAssembly for Node. Its loader is run here with the two things
 * it asks Node for, so the same package works in a browser.
 */
import loader from '@visioncortex/vtracer/pkg/vtracer_wasm.js?raw';
import wasm from '@visioncortex/vtracer/pkg/vtracer_wasm_bg.wasm?url';

/** RGBA pixels, rows top first, to the inside of an `<svg>`: one `<path>` per shape. */
export type Tracer = (pixels: Uint8Array | Uint8ClampedArray, width: number, height: number) => string;

/** Few colors, smooth outlines, nothing smaller than a few pixels. */
const OPTIONS = { mode: 'spline', hierarchical: 'stacked', filterSpeckle: 4, colorPrecision: 6, layerDifference: 16, cornerThreshold: 60, lengthThreshold: 4, spliceThreshold: 45, pathPrecision: 1 };

let loaded: Promise<Tracer> | null = null;

export function loadTracer(): Promise<Tracer> {
  loaded ??= (async () => {
    const answer = await fetch(wasm);
    if (!answer.ok) throw new Error('The tracer could not be loaded');
    const bytes = new Uint8Array(await answer.arrayBuffer());
    const made: { vectorize_rgba?(data: Uint8Array, width: number, height: number, options: object): string } = {};
    const node = (name: string) => (name === 'fs' ? { readFileSync: () => bytes } : {});
    new Function('require', 'exports', '__dirname', loader)(node, made, '');
    return (pixels, width, height) => made.vectorize_rgba!(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), width, height, OPTIONS).replace(/^[\s\S]*?<svg[^>]*>\s*|\s*<\/svg>\s*$/g, '');
  })();
  loaded.catch(() => (loaded = null));
  return loaded;
}
