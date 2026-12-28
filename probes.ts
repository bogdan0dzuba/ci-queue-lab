import { protocol, types as codecs, type PGlite } from '@electric-sql/pglite';

// Each probe gets a brand new database. They have no filesystem or network inputs.
export async function types(db: PGlite) {
  await db.exec("CREATE TYPE slot AS (worker int, task text); CREATE TYPE phase AS ENUM ('ready','done')");
  const statement = `SELECT 4::integer AS workers, 9007199254740993::bigint AS ticks,
    12.30::numeric AS cost, true AS busy, '{"jobs":[4]}'::jsonb AS graph,
    ARRAY[3,5]::int[] AS queue, ARRAY['test','ship'] AS names, ARRAY[[0],[4]] AS levels,
    NULL::int[] AS absent, decode('00cafeff','hex') AS bytes,
    '2000-01-02T03:04:05Z'::timestamptz AS issued, ARRAY['2001-02-03Z'::timestamptz] AS dates,
    ARRAY[ROW(4,'lint')::slot] AS running, ROW(6,'test')::slot AS next,
    'done'::phase AS state, ARRAY['ready']::phase[] AS states,
    ARRAY['{"task":4}'::jsonb] AS items, interval '2 days 3 minutes' AS duration`;
  const output = [];
  for (const refresh of [false, true]) {
    if (refresh) await db.refreshArrayTypes();
    output.push([
      await db.query(statement),
      await db.query(statement),
      await db.query(statement, [], { rowMode: 'array' }),
    ]);
  }
  return output;
}

export async function stream(db: PGlite) {
  await db.exec('CREATE TABLE logs (seq int PRIMARY KEY, line text)');
  return [
    await db.query('INSERT INTO logs VALUES (8,$1), (9,NULL), (10,$2), (11,$3) RETURNING *', [
      '\uFEFFjob \uFEFF Сборка 🚲',
      '',
      'log\npart\t"\\',
    ]),
    await db.query('SELECT line AS "Лог \uFEFF", seq FROM logs ORDER BY seq'),
    await db.query('SELECT FROM logs'),
    await db.query('SELECT seq FROM logs WHERE seq < 0'),
    await db.query("SELECT i, repeat('Ж' || i, 720) AS chunk FROM generate_series(1,5120) AS s(i) ORDER BY i"),
    await db.query("SELECT repeat('ci-output:', 420000) AS big"),
    await db.exec('UPDATE logs SET seq = seq + 50; DELETE FROM logs WHERE seq > 59; SELECT 5 AS n, 6 AS n'),
    await db.exec(''),
    await db.exec('-- end of log'),
    await db.describeQuery('SELECT line FROM logs WHERE seq = $1'),
  ];
}

export async function catalog(db: PGlite) {
  await db.exec('CREATE TABLE pool (worker int); INSERT INTO pool VALUES (6)');
  const read = () => db.query('TABLE pool');
  const before = await read();
  await db.exec("ALTER TABLE pool ADD COLUMN job text DEFAULT 'lint', ALTER COLUMN worker TYPE text");
  return [before, await read(), await read()];
}

export async function rollback(db: PGlite) {
  await db.exec('CREATE TABLE tasks (task int PRIMARY KEY, slots int CONSTRAINT capacity CHECK (slots >= 1))');
  const attempts = [
    () => db.query('INSERT INTO tasks VALUES (8,2), (8,4)'),
    () => db.query('INSERT INTO tasks VALUES (9, $1)', [0]),
    () => db.query('SELECT missing_column FROM tasks'),
    () => db.exec('SELECT 8; SELECT 9/0; SELECT 10'),
    () => db.query('SELECT 32 / (i - 4) FROM generate_series(0,8) AS s(i)'),
    () =>
      db.transaction(async (tx) => {
        await tx.query('INSERT INTO tasks VALUES (3,1)');
        await tx.query('SLECT 3');
      }),
  ];
  const output = [];
  for (const attempt of attempts) {
    const failure: unknown = await attempt().then(
      () => null,
      (err: unknown) => err,
    );
    if (!(failure instanceof Error)) throw new Error('Expected a database error');
    const details = { ...failure, name: failure.name, message: failure.message, type: failure.constructor.name };
    output.push({ details, snapshot: await db.query('SELECT count(*)::int AS remaining FROM tasks') });
  }
  return output;
}

export async function events(db: PGlite) {
  const values: (string | undefined)[] = [];
  const announce = "DO $$ BEGIN RAISE NOTICE 'queued %', 5; END $$";
  await db.query('SELECT 0');
  await db.exec(announce, { onNotice: (event) => values.push(event.message) });
  await db.exec(announce);
  const bytes = Array.from(await db.execProtocolRaw(protocol.serialize.query('SELECT 17 AS duration')));
  await db.query('SELECT 18');
  const packets = (await db.execProtocol(protocol.serialize.query('SELECT 19 AS duration'))).messages;
  const rows = await db.query('SELECT 20 AS duration');
  const end = await db.listen('runs', (payload) => values.push(payload));
  await db.query("SELECT pg_notify('runs','build')");
  await db.exec("NOTIFY runs, 'test'");
  await end();
  await db.query("SELECT pg_notify('runs','ignored')");
  return { values, bytes, packets, rows };
}

export const probes = { types, stream, catalog, rollback, events };

// JSON by itself loses undefined, type information and some numeric values.
// Describe the complete, ordered set of enumerable properties, including packet fields.
export function observe(value: unknown): unknown {
  if (value === undefined) return ['undefined'];
  if (typeof value === 'bigint') return ['bigint', String(value)];
  if (typeof value === 'number' && !Number.isFinite(value)) return ['number', String(value)];
  if (Object.is(value, -0)) return ['number', '-0'];
  // A prepared query can return built-in parser and serializer references.
  // Match by identity against the installed package. Never serialize executable code.
  if (typeof value === 'function') {
    for (const [family, entries] of Object.entries({ parsers: codecs.parsers, serializers: codecs.serializers })) {
      for (const [id, fn] of Object.entries(entries)) if (value === fn) return ['codec', family, id];
    }
    throw new TypeError('Unexpected codec');
  }
  if (typeof value === 'symbol') throw new TypeError('Unsupported result');
  if (value === null || typeof value !== 'object') return value;
  const tag = Object.prototype.toString.call(value);
  if (tag === '[object Date]') return ['date', Date.prototype.toISOString.call(value)];
  if (!['[object Array]', '[object Object]', '[object Uint8Array]'].includes(tag))
    throw new TypeError('Unsupported result shape');
  if (Object.getOwnPropertySymbols(value).some((key) => Object.prototype.propertyIsEnumerable.call(value, key)))
    throw new TypeError('Unsupported result key');
  const fields = Object.entries(value).map(([name, item]) => [name, observe(item)]);
  return [
    tag,
    Object.getPrototypeOf(value)?.constructor?.name ?? null,
    Array.isArray(value) ? value.length : null,
    fields,
  ];
}
