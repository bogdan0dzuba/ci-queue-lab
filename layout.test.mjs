import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { compileLayout } from './layout.mjs';
import { indexedFilesystems } from './indexed.ts';

// Inputs are generated in this job. Never open a third-party image.
const zone = process.argv[2];
assert.ok(zone === '0' || zone === '3');
process.env.TZ = zone === '0' ? 'UTC' : 'Etc/GMT-3';
const raw = brotliDecompressSync(await readFile('empty.tar.br'), { maxOutputLength: 64 * 1024 ** 2 });
const digest = value => createHash('sha256').update(value).digest('hex');
const original = digest(raw);
const image = new Blob([raw]);
const layout = await readFile('layout.json', 'utf8');
assert.equal(layout, compileLayout(raw));
const rows = JSON.parse(layout);
const fresh = indexedFilesystems(image, layout);
const broken = Buffer.from(raw);
broken[0] ^= 1;
assert.throws(() => compileLayout(broken));
assert.throws(() => compileLayout(raw.subarray(0, -512)));
const invalid = change => {
  const copy = structuredClone(rows);
  change(copy);
  assert.throws(() => indexedFilesystems(image, JSON.stringify(copy)));
};
invalid(a => { a[0][0] = '/../escape'; });
invalid(a => { a[1][0] = a[0][0]; });
invalid(a => { a[2][1] += 512; });
invalid(a => { a[3][2] = -9; });
invalid(a => { a.pop(); });
assert.throws(() => indexedFilesystems(new Blob([raw.subarray(1)]), layout));

// Simulate a filesystem that keeps a writable view. A later restore must see pristine bytes.
async function replay(factory) {
  const instance = factory();
  const files = new Map();
  instance.pg = { Module: { FS: {
    analyzePath: () => ({ exists: false }),
    mkdirTree() {},
    writeFile(name, bytes) { files.set(name, bytes); },
    utime() {},
  } } };
  await instance.initialSyncFs();
  return files;
}
const versionPath = '/pglite/data/PG_VERSION';
const first = (await replay(fresh)).get(versionPath);
const version = first[0];
first[0] ^= 1;
assert.equal((await replay(fresh)).get(versionPath)[0], version);
await assert.rejects(replay(indexedFilesystems(new Blob([broken]), layout)), /Invalid PGlite layout/);
const changedSize = Buffer.from(raw);
changedSize[124] = 56;
await assert.rejects(replay(indexedFilesystems(new Blob([changedSize]), layout)), /Invalid PGlite header/);

const inspect = async db => (await db.query('SELECT system_identifier::text AS cluster, ' +
  "current_setting('TimeZone') AS zone, current_user, current_database(), " +
  "(SELECT count(*)::int FROM pg_class WHERE relnamespace = 'public'::regnamespace) AS objects " +
  'FROM pg_control_system()')).rows[0];
const ordinary = await PGlite.create({ loadDataDir: image });
const baseline = await inspect(ordinary);
await ordinary.close();
assert.equal(baseline.objects, 0);
assert.equal(baseline.zone, zone === '0' ? 'Etc/GMT0' : 'Etc/GMT-3');
for (let round = 0; round < 6; round++) {
  const left = await PGlite.create({ fs: fresh() });
  try {
    assert.deepEqual(await inspect(left), baseline);
    await left.exec('CREATE ROLE sample_role; CREATE TABLE sample(id integer); INSERT INTO sample VALUES (1); CHECKPOINT');
    const right = await PGlite.create({ fs: fresh() });
    try {
      assert.deepEqual(await inspect(right), baseline);
      await right.exec('CREATE ROLE sample_role; CREATE TABLE sample(id integer); INSERT INTO sample VALUES (2); CHECKPOINT');
      for (const [db, id] of [[left, 1], [right, 2]]) {
        assert.deepEqual((await db.query('SELECT * FROM sample')).rows, [{ id }]);
      }
    } finally { await right.close(); }
  } finally { await left.close(); }
}
assert.equal(digest(new Uint8Array(await image.arrayBuffer())), original);
console.log('verified 12 indexed restores', JSON.stringify({
  zone, entries: rows.length, bytes: Buffer.byteLength(layout), layoutSha256: digest(layout), rawSha256: original
}));
