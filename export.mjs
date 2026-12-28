import { readFileSync } from 'node:fs';
import { csvCell } from './csv.ts';

const { jobs } = JSON.parse(readFileSync(0, 'utf8'));
const columns = ['worker', 'start', 'end', 'wait'];
const rows = [['job', ...columns]];
for (const [name, job] of Object.entries(jobs)) {
  const values = columns.map(key => job[key]);
  if (!values.every(Number.isSafeInteger)) throw new Error('Expected integer schedule fields');
  rows.push([name, ...values]);
}
function render([name, ...numbers], index) {
  const cell = csvCell(name);
  // Quote every job name even if a reader guesses a different separator.
  const label = index && !cell.startsWith('"') ? `"${cell}"` : cell;
  return [label, ...numbers.map(csvCell)].join(';');
}
process.stdout.write(rows.map(render).join('\r\n') + '\r\n');
