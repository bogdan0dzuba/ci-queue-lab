import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { probes, observe } from './probes.ts';

process.env.TZ = 'UTC';
assert.equal(process.versions.node, '26.15.1');
const digest = (data) => createHash('sha256').update(data).digest('hex');
const lock = await readFile(new URL('./package-lock.json', import.meta.url));
const pkg = JSON.parse(lock).packages['node_modules/@electric-sql/pglite'];
assert.equal(pkg.version, '0.5.8');
assert.equal(new Date().getTimezoneOffset(), 0);

for (const [a, b] of [
  [undefined, null],
  [NaN, null],
  [-0, 0],
  [1n, '1'],
  [new Date(0), new Date(0).toISOString()],
  [new Uint8Array([0]), [0]],
  [[], {}],
  [[undefined], Array(1)],
  [{ a: undefined }, {}],
  [{ f: 1 }, { g: 1 }],
  [{ rows: [1, 2] }, { rows: [2, 1] }],
]) {
  assert.notDeepEqual(observe(a), observe(b));
}
assert.throws(() => observe(new Map()), TypeError);
assert.throws(() => observe(() => null), TypeError);
assert.throws(() => observe({ [Symbol()]: 1 }), TypeError);

const checks = {
  types(phases) {
    assert.equal(phases.length, 2);
    for (const [row, repeat, tuple] of phases) {
      assert.deepEqual(row, repeat);
      assert.equal(row.fields.length, 18);
      assert.deepEqual(Object.values(row.rows[0]), tuple.rows[0]);
      assert.equal(row.rows[0].ticks, 9007199254740993n);
      assert.equal(row.rows[0].issued.toISOString(), '2000-01-02T03:04:05.000Z');
    }
  },
  stream(results) {
    assert.equal(results.length, 10);
    // The decoder consumes the leading byte order mark and retains the interior one.
    assert.deepEqual(
      results[0].rows.map((r) => r.line),
      ['job \uFEFF Сборка 🚲', null, '', 'log\npart\t"\\'],
    );
    assert.equal(results[2].rows.length, 4);
    assert.equal(results[3].rows.length, 0);
    assert.equal(results[4].rows.length, 5120);
    assert.equal(results[4].rows[5119].chunk, 'Ж5120'.repeat(720));
    assert.equal(results[5].rows[0].big.length, 4200000);
    // This driver reports cumulative affected rows in a multi-statement batch.
    assert.equal(results[6][0].affectedRows, 4);
    assert.equal(results[6][1].affectedRows, 6);
    assert.deepEqual(results[6][2].rows, [{ n: 6 }]);
  },
  catalog([first, second, third]) {
    assert.deepEqual(first.rows, [{ worker: 6 }]);
    assert.deepEqual(second.rows, [{ worker: '6', job: 'lint' }]);
    assert.deepEqual(second, third);
  },
  rollback(failures) {
    assert.deepEqual(
      failures.map((f) => f.details.code),
      ['23505', '23514', '42703', '22012', '22012', '42601'],
    );
    assert.equal(failures[0].details.constraint, 'tasks_pkey');
    for (const f of failures) assert.deepEqual(f.snapshot.rows, [{ remaining: 0 }]);
  },
  events({ values, bytes, packets, rows }) {
    assert.deepEqual(values, ['queued 5', 'build', 'test']);
    // DataRow with one two-byte text field containing 17.
    assert.ok(Buffer.from(bytes).includes(Buffer.from([68, 0, 0, 0, 12, 0, 1, 0, 0, 0, 2, 49, 55])));
    assert.deepEqual(
      packets.map((p) => p.name),
      ['rowDescription', 'dataRow', 'commandComplete', 'readyForQuery'],
    );
    assert.deepEqual(rows.rows, [{ duration: 20 }]);
  },
};

const answers = {};
assert.deepEqual(Object.keys(probes), Object.keys(checks));
for (const [name, run] of Object.entries(probes)) {
  const started = performance.now();
  const db = await PGlite.create();
  try {
    assert.equal((await db.query('show TimeZone')).rows[0].TimeZone, 'Etc/GMT0');
    const actual = await run(db);
    checks[name](actual);
    answers[name] = observe(actual);
  } finally {
    await db.close();
  }
  console.log(name, 'verified', Math.round(performance.now() - started), 'ms');
}
const source = await readFile(new URL('./probes.ts', import.meta.url));
const engine = new URL('./node_modules/@electric-sql/pglite/', import.meta.url);
const runtime = createHash('sha256');
const modules = (await readdir(new URL('dist/', engine), { recursive: true }))
  .filter((name) => /\.(?:[cm]?js|wasm|data)$/.test(name))
  .sort()
  .map((name) => 'dist/' + name);
for (const name of ['package.json', ...modules]) {
  const file = await readFile(new URL(name, engine));
  runtime.update(name + '\n' + file.length + '\n').update(file);
}
const reference = {
  format: 1,
  node: process.versions.node,
  zone: 'UTC',
  engine: pkg.version,
  integrity: pkg.integrity,
  probes: digest(source),
  answers,
};
const raw = Buffer.from(JSON.stringify(reference));
const packed = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
assert.deepEqual(JSON.parse(brotliDecompressSync(packed, { maxOutputLength: raw.length })), reference);
await writeFile('reference.json.br', packed, { flag: 'wx' });
console.log(
  'verified answers',
  JSON.stringify({
    probes: digest(source),
    lock: digest(lock),
    runtime: runtime.digest('hex'),
    bytes: packed.length,
    sha256: digest(packed),
    rawBytes: raw.length,
    rawSha256: digest(raw),
  }),
);
