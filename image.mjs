import { compileLayout } from './layout.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';

// No input database, filesystem mount, extensions, credentials or application SQL.
const offset = process.argv[2] ?? '3';
if (process.argv.length > 3 || !['0', '3'].includes(offset)) throw new Error('Expected offset 0 or 3');
assert.equal(process.versions.node, '26.15.1');
const zone = offset === '0' ? 'Etc/GMT0' : 'Etc/GMT-3';
process.env.TZ = offset === '0' ? 'UTC' : zone;
assert.equal(new Date().getTimezoneOffset(), offset === '0' ? 0 : -180);
const catalog = async db => (await db.query(`
  select current_setting('TimeZone') as zone, current_setting('log_timezone') as log_zone, current_database(), current_user, current_setting('server_version') as version,
         current_setting('server_encoding') as encoding,
         (select array_agg(nspname order by nspname) from pg_namespace) as namespaces,
         (select array_agg(rolname order by rolname) from pg_roles) as roles,
         (select array_agg(extname order by extname) from pg_extension) as extensions,
         (select count(*)::int from pg_class where relnamespace='public'::regnamespace) as objects
`)).rows;

const source = await PGlite.create();
let raw, baseline;
try {
  await source.exec('CHECKPOINT');
  raw = Buffer.from(await (await source.dumpDataDir('none')).arrayBuffer());
  baseline = await catalog(source);
  assert.equal(baseline[0].objects, 0);
  assert.equal(baseline[0].zone, zone);
  assert.equal(baseline[0].log_zone, zone);
} finally {
  await source.close();
}

const packed = brotliCompressSync(raw, {params: { [constants.BROTLI_PARAM_QUALITY]: 7 }});
const decoded = brotliDecompressSync(packed, {maxOutputLength: raw.length});
assert.ok(decoded.equals(raw));
const image = new Blob([decoded]);
for (let i = 0; i < 12; i++) {
  const db = await PGlite.create({loadDataDir: image});
  try {
    assert.deepEqual(await catalog(db), baseline);
    await db.exec(`create role example_reader; create table sample(id serial, data text);
      insert into sample(data) values ('example'); checkpoint;`);
    assert.deepEqual((await db.query('select * from sample')).rows, [{id:1, data:'example'}]);
  } finally {
    await db.close();
  }
}
const digest = data => createHash('sha256').update(data).digest('hex');
assert.equal(digest(new Uint8Array(await image.arrayBuffer())), digest(raw));
await writeFile('layout.json', compileLayout(raw), {flag: 'wx'});
await writeFile('empty.tar.br', packed, {flag: 'wx'});
console.log('verified 12 restores', JSON.stringify({
  zone, bytes: packed.length, sha256: digest(packed), rawBytes: raw.length, rawSha256: digest(raw)
}));
