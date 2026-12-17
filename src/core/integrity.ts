/**
 * A checksum stamped on exported characters so a game can tell when a file
 * was edited by hand. It is not a security feature: anyone can recompute it.
 * Edited files still load; they are only reported as `modified`.
 */

/** `ok`: matches. `modified`: edited after export. `unsealed`: no checksum (older or hand-made file). */
export type Integrity = 'ok' | 'modified' | 'unsealed';

const SALT = 'greiye.character/check/v1';

/** JSON with object keys sorted at every level, so the same data always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

/** 53-bit string hash (cyrb53) as 14 hex digits. */
export function hash53(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(14, '0');
}

/** Checksum of a saved character object, ignoring its own `check` field. */
export function characterChecksum(obj: Record<string, unknown>): string {
  const { check: _ignored, ...rest } = obj;
  return hash53(`${SALT}\n${canonicalJson(rest)}`);
}

export function checkIntegrity(obj: Record<string, unknown>): Integrity {
  if (typeof obj.check !== 'string') return 'unsealed';
  return obj.check === characterChecksum(obj) ? 'ok' : 'modified';
}
