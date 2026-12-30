/** Reads .zip files piece by piece: only what is asked for gets unpacked. */
export type Files = Map<string, () => Promise<Uint8Array<ArrayBuffer>>>;

const END = 0x06054b50;
const ENTRY = 0x02014b50;

/** Names are UTF-8 when the file says so; older tools on Japanese Windows wrote Shift JIS. */
function nameOf(bytes: Uint8Array, utf8: boolean): string {
  if (!utf8) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('shift_jis').decode(bytes);
    }
  }
  return new TextDecoder().decode(bytes);
}

export async function unzip(file: Blob): Promise<Files> {
  const tail = file.slice(Math.max(0, file.size - 65_557));
  const end = new DataView(await tail.arrayBuffer());
  let at = end.byteLength - 22;
  while (at >= 0 && end.getUint32(at, true) !== END) at--;
  if (at < 0) throw new Error('it is not a .zip file');
  const [count, length, start] = [end.getUint16(at + 10, true), end.getUint32(at + 12, true), end.getUint32(at + 16, true)];
  if (start === 0xffffffff) throw new Error('.zip files over 4 GB are not supported');
  const directory = await file.slice(start, start + length).arrayBuffer();
  const view = new DataView(directory);
  const files: Files = new Map();
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > view.byteLength || view.getUint32(p, true) !== ENTRY) throw new Error('the .zip file is damaged');
    const [flags, method, packed] = [view.getUint16(p + 8, true), view.getUint16(p + 10, true), view.getUint32(p + 20, true)];
    const [nameLength, extra, comment, offset] = [view.getUint16(p + 28, true), view.getUint16(p + 30, true), view.getUint16(p + 32, true), view.getUint32(p + 42, true)];
    const name = nameOf(new Uint8Array(directory, p + 46, nameLength), !!(flags & 0x800)).replaceAll('\\', '/');
    p += 46 + nameLength + extra + comment;
    if (name.endsWith('/')) continue;
    files.set(name, async () => {
      if (flags & 1) throw new Error('the .zip file has a password');
      const head = new DataView(await file.slice(offset, offset + 30).arrayBuffer());
      const from = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const data = file.slice(from, from + packed);
      if (method === 0) return new Uint8Array(await data.arrayBuffer());
      if (method !== 8) throw new Error(`${name} is packed in a way that is not supported`);
      return new Uint8Array(await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    });
  }
  return files;
}
