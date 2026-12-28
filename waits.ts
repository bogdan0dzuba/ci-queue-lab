type Job = readonly [arrival: number, start: number, finish: number];

// Earlier submissions only. Completions and starts precede arrivals at equal times.
export function pressure(jobs: readonly Job[]): [number, number][] {
  for (const row of jobs) {
    if (row.length !== 3 || !row.every(Number.isFinite) || row[0] > row[1] || row[1] > row[2])
      throw new RangeError('Expected ordered finite times');
  }
  const starts = jobs.map(r => r[1]).sort((a,b) => a-b);
  const ends = jobs.map(r => r[2]).sort((a,b) => a-b);
  const order = jobs.map((_,i) => i).sort((a,b) => jobs[a][0] - jobs[b][0]);
  const result: [number, number][] = [];
  let started = 0, finished = 0, first = 0;
  while (first < order.length) {
    const t = jobs[order[first]][0];
    while (started < starts.length && starts[started] <= t) started++;
    while (finished < ends.length && ends[finished] <= t) finished++;
    let next = first, fresh = 0, immediate = 0;
    while (next < order.length && jobs[order[next]][0] === t) {
      const [,s,e] = jobs[order[next++]];
      if (s === t) immediate++;
      if (s === t && e > t) fresh++;
    }
    const running = started - finished - fresh;
    const pending = first - (started - immediate);
    for (let j = first; j < next; j++) result[order[j]] = [running, pending];
    first = next;
  }
  return result;
}

export function summary(values: readonly number[]) {
  if (!values.length) return null;
  if (values.some(x => !Number.isFinite(x) || x < 0)) throw new RangeError('Invalid duration');
  const sorted = [...values].sort((a,b) => a-b);
  const total = sorted.reduce((a,b) => a+b, 0);
  if (!Number.isFinite(total)) throw new RangeError('Total overflow');
  return {n: sorted.length, total, p50: sorted[Math.ceil(sorted.length/2)-1],
          p95: sorted[Math.ceil(sorted.length*95/100)-1]};
}
