import type { Credit } from '../../core/model';

export interface GlbInfo {
  title: string;
  /** Who made it, where the file says so. Sketchfab writes this into its downloads. */
  credit: Credit | null;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
/** `name (https://address)`, as Sketchfab writes authors and licenses. */
function named(value: unknown): { name: string; url?: string } {
  const all = text(value);
  const [, name, url] = /^(.*?)\s*\((https?:\/\/[^\s)]+)\)$/.exec(all) ?? [];
  return url ? { name: name!, url } : { name: all };
}
const web = (value: unknown) => (/^https?:\/\//.test(text(value)) ? text(value) : undefined);

/** Reads what a GLB says about itself, without loading its shapes. */
export function readGlb(data: ArrayBuffer): GlbInfo {
  const view = new DataView(data);
  if (data.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(16, true) !== 0x4e4f534a) throw new Error('this is not a GLB file');
  const length = view.getUint32(12, true);
  if (20 + length > data.byteLength) throw new Error('the file is cut off');
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, length))) as { asset?: { extras?: Record<string, unknown>; copyright?: unknown } };
  const { extras = {}, copyright } = json.asset ?? {};
  const [author, license, title] = [named(extras.author), named(extras.license), text(extras.title)];
  const by = author.name || text(copyright);
  return {
    title,
    credit: by ? {
      text: author.name ? `${title || 'Model'} by ${author.name}` : by,
      ...(web(extras.source) ?? author.url ? { url: web(extras.source) ?? author.url } : {}),
      ...(license.name ? { license: license.name, ...(license.url ? { licenseUrl: license.url } : {}) } : {}),
    } : null,
  };
}
