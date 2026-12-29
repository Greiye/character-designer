const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Puts a few files in one .zip without compressing them (PNGs already are), so an export is a single download. */
export function zip(files: Record<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const entries = Object.entries(files).map(([name, bytes]) => ({ name: new TextEncoder().encode(name), bytes, crc: crc32(bytes), at: 0 }));
  const size = entries.reduce((sum, e) => sum + 30 + 46 + 2 * e.name.length + e.bytes.length, 22);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (...values: number[]) => values.forEach((v) => (view.setUint16(at, v, true), (at += 2)));
  const u32 = (...values: number[]) => values.forEach((v) => (view.setUint32(at, v, true), (at += 4)));
  const put = (bytes: Uint8Array) => (out.set(bytes, at), (at += bytes.length));
  // Version, flags (UTF-8 names), stored, 1 January 1980, then checksum and sizes.
  const common = (e: (typeof entries)[number]) => {
    u16(20, 0x800, 0, 0, 0x21);
    u32(e.crc, e.bytes.length, e.bytes.length);
    u16(e.name.length, 0);
  };
  for (const e of entries) {
    e.at = at;
    u32(0x04034b50);
    common(e);
    put(e.name);
    put(e.bytes);
  }
  const directory = at;
  for (const e of entries) {
    u32(0x02014b50);
    u16(20);
    common(e);
    u16(0, 0, 0);
    u32(0, e.at);
    put(e.name);
  }
  const length = at - directory;
  u32(0x06054b50);
  u16(0, 0, entries.length, entries.length);
  u32(length, directory);
  u16(0);
  return out;
}
