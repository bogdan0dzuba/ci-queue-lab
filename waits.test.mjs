import assert from 'node:assert/strict';
import {pressure, summary} from './dist/waits.js';

const jobs = [[0, 0, 7], [1, 3, 5], [1, 1, 2], [3, 3, 7], [7, 9, 10]];
assert.deepEqual(pressure(jobs), [[0,0],[1,0],[1,0],[2,0],[0,0]]);
assert.deepEqual(summary([5,1,7,3]), {n:4, total:16, p50:3, p95:7});
assert.equal(summary([]), null);
for (const bad of [[1,0,1],[0,3,2],[0,NaN,2],[0,1,Infinity],[0,1]]) {
  assert.throws(() => pressure([bad]));
}
assert.throws(() => summary([-1]));
let seed = 42;
function random(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) % n;
}
let checked = 0;
for (let size = 0; size <= 192; size++) {
  const sample = Array.from({length:size}, () => {
    const t = random(120), s = t + random(30);
    return [t, s, s + random(40)];
  });
  const slow = sample.map(([t]) => [
    sample.filter(([a,b,c]) => a < t && b <= t && t < c).length,
    sample.filter(([a,b]) => a < t && t < b).length,
  ]);
  assert.deepEqual(pressure(sample), slow);
  checked += size;
}
console.log(checked, 'arrival loads matched the pairwise reference');
assert.throws(() => summary([Number.MAX_VALUE, Number.MAX_VALUE]));
const ranks = Array.from({length:100}, (_,i) => 100-i);
assert.deepEqual(summary(ranks), {n:100,total:5050,p50:50,p95:95});
assert.equal(ranks[0],100);
