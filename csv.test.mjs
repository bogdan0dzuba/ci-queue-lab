import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { csvCell } from './csv.ts';

test('prefixes formula-like strings', () => {
  for (const value of ['=1+1', '+SUM(A1)', '-1+2', '@SUM(A1)', ' \t=1+1',
                       '\r\n@SUM(A1)', '\u0000=1+1', '\ufeff=1+1']) {
    const cell = csvCell(value);
    const decoded = cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell;
    assert.equal(decoded, "'" + value);
  }
});

test('preserves numbers and quotes separators', () => {
  assert.deepEqual([-12.5, 0, 'Example', null, 'a;b', 'a"b', 'a\rb', 'a\nb'].map(csvCell),
    ['-12.5', '0', 'Example', '', '"a;b"', '"a""b"', '"a\rb"', '"a\nb"']);
});

test('exports a schedule with quoted job names', () => {
  const input = JSON.stringify({jobs: {'=x;"y': {worker: 1, start: 0, end: 3, wait: 0}}});
  const csv = execFileSync(process.execPath, ['export.mjs'], {input, encoding: 'utf8'});
  assert.equal(csv, 'job;worker;start;end;wait\r\n"\'=x;""y";1;0;3;0\r\n');
});

test('keeps alternate delimiters inside the quoted job field', () => {
  const input = JSON.stringify({jobs: {'x,=1+1,y': {worker: 1, start: 0, end: 3, wait: 0}}});
  const csv = execFileSync(process.execPath, ['export.mjs'], {input, encoding: 'utf8'});
  assert.equal(csv.split('\r\n')[1], '"x,=1+1,y";1;0;3;0');
});
