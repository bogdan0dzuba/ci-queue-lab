import { MemoryFS } from '@electric-sql/pglite';

type Entry = readonly [path: string, start: number, size: number];
const root = '/pglite/data';

function octal(data: Uint8Array, start: number): number {
  let n = 0;
  for (let i = start; i < start + 11; i++) {
    const digit = data[i] - 48;
    if (digit < 0 || digit > 7) throw new Error('Invalid PGlite header');
    n = 8 * n + digit;
  }
  if (data[start + 11] !== 0) throw new Error('Invalid PGlite header');
  return n;
}

/**
 * For an authenticated pair of a pristine PGlite 0.5.8 image and its layout.
 * The caller must pin both digests. Never accept user-supplied archives.
 * Each invocation returns a new in-memory filesystem and independent writable bytes.
 */
export function indexedFilesystems(image: Blob, layout: string): () => MemoryFS {
  const invalid = () => { throw new Error('Invalid PGlite layout'); };
  if (image.size > 64 * 1024 ** 2 || layout.length > 512 * 1024) invalid();
  const rows: Entry[] = JSON.parse(layout);
  if (!Array.isArray(rows) || rows.length > 4096) invalid();
  const entries = new Map<string, number>();
  let next = 512;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 3) invalid();
    const [path, start, size] = row;
    if (typeof path !== 'string' || path.length >= 100 || !/^\/[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(path) ||
        entries.has(path) || start !== next || !Number.isSafeInteger(size) || size < -1 || size > image.size) invalid();
    const parent = path.slice(0, path.lastIndexOf('/'));
    if (parent && entries.get(parent) !== -1) invalid();
    entries.set(path, size);
    next += 512 + Math.ceil(Math.max(size, 0) / 512) * 512;
  }
  if (next + 512 !== image.size || !((entries.get('/PG_VERSION') ?? 0) > 0) ||
      !((entries.get('/global/pg_control') ?? 0) > 0)) invalid();

  class Indexed extends MemoryFS {
    override async initialSyncFs() {
      const fs = this.pg!.Module.FS;
      if (fs.analyzePath(root + '/PG_VERSION').exists) throw new Error('Database already exists');
      // writeFile can retain its argument, so do not share even an apparently read-only view.
      const bytes = new Uint8Array(await image.arrayBuffer());
      for (const [path, start, size] of rows) {
        const h = start - 512;
        if (bytes[h + 156] !== (size < 0 ? 53 : 48) || octal(bytes, h + 124) !== Math.max(size, 0) ||
            bytes[h + path.length] !== 0) invalid();
        for (let i = 0; i < path.length; i++) if (bytes[h + i] !== path.charCodeAt(i)) invalid();
        if (size < 0) {
          fs.mkdirTree(root + path);
        } else {
          const time = octal(bytes, h + 136);
          fs.writeFile(root + path, bytes.subarray(start, start + size));
          fs.utime(root + path, time, time);
        }
      }
    }
  }
  return () => new Indexed();
}
