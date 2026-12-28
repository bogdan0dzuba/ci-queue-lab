import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { emptyDatabases } from './empty.ts';

const fresh = emptyDatabases();
for (const [mode, create] of [['cold', () => PGlite.create()], ['snapshot', fresh]]) {
  const started = performance.now();
  for (let i = 0; i < 10; i++) {
    const db = await create();
    try {
      await db.exec(`CREATE ROLE reader; CREATE TABLE sample(id serial, value text);
        INSERT INTO sample(value) VALUES ('example'); CREATE TEMP TABLE scratch(x int)`);
      assert.deepEqual((await db.query('SELECT * FROM sample')).rows, [{id: 1, value: 'example'}]);
    } finally {
      await db.close();
    }
  }
  console.log(mode, Math.round(performance.now()-started), 'ms');
}
