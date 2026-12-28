import assert from 'node:assert/strict';
import { hasNamedCall } from './calls.ts';

let total = 0;
function check(file, text, expected) {
  const full = hasNamedCall(file, text, 'queue', 'push');
  assert.equal(full, expected, text);
  assert.equal(hasNamedCall(file, text, 'queue', 'push', true), full, text);
  total++;
}
for (const file of ['task.ts', 'task.tsx', 'task.js', 'task.html']) {
  const wrap = text => file.endsWith('.html') ? '<script>' + text + '</script>' : text;
  for (const [body, expected] of [['// queue.push()', false], ['"queue.push()"', false],
    ['other.push()', false], ['queue.pop()', false], ['queue.push', false], ['const a = 1', false],
    ['queue?.push?.()', true], ['q\\u0075eue.p\\u{75}sh()', true]]) check(file, wrap(body), expected);
  for (let bits = 0; bits < 512; bits++) {
    const name = [...'queuepush'].map((c, i) => bits & (1 << i) ? '\\u00' + c.charCodeAt(0).toString(16) : c);
    for (const dot of ['.', '?.', ' /* item */ . ']) {
      const call = name.slice(0, 5).join('') + dot + name.slice(5).join('') + '()';
      check(file, wrap('function run() { return ' + call + ' }'), true);
    }
  }
}
console.log(total, 'direct call comparisons passed');
