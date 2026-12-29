# CI Queue Lab

Estimate how many identical workers a build graph can use. Python 3.10+
and the standard library are enough. The simulator reads local JSON and
never executes jobs or contacts a CI provider.

```sh
python3 queue_lab.py example.json --workers 1
python3 queue_lab.py example.json --workers 2
python3 queue_lab.py example.json --workers 3
```

The example finishes in 25, 17 and 17 seconds respectively. The third
worker removes three seconds of waiting but cannot shorten the chain
from compile through test to package.

Each job has a positive integer duration in `seconds` and an optional
`needs` list of unique prerequisite names. All roots arrive at time zero.
The oldest ready job takes the lowest free worker number. JSON input order
breaks simultaneous ties. Jobs run to completion. The model excludes
startup, retries, resource contention and transfer costs.

Output times are in seconds. Each job's `wait` starts once all prerequisites
finish. `total_wait` sums those delays across jobs and can exceed wall time.
`elapsed` measures time to the last finish. Invalid graphs exit with an error.
Keep private inputs local.

Export a schedule as semicolon-separated CSV with Node.js 26.15.1.

```sh
python3 queue_lab.py example.json --workers 2 | node export.mjs
```


## Verification

Run from the repository root.

```sh
python3 -B -m unittest -v
python3 -B compare.py 5
```

On main pushes CI runs the tests, example and `python3 -B compare.py 6`.
The last command checks all 32,768 edge subsets for six vertices in a fixed
topological order, two duration patterns and three worker counts against
a second-by-second simulator. It compares assignments, start and finish
times, individual and aggregate waits and elapsed time.

## License

MIT

## DOM test helper

For large form tests on jsdom 26.1.0, import `labels.ts` after installing
the DOM globals in an isolated test process. It replaces control labels
with a snapshot for immediate reads. Do not retain it as a live NodeList.
Run `npm ci --ignore-scripts` and `node labels.test.mjs` to compare with
the native getters on synthetic queue forms.

## Empty PostgreSQL databases for sequential CI tests

With Node 26.15.1 and PGlite 0.5.8, call `const fresh = emptyDatabases()`
from `empty.ts` once per test file. Await `fresh()` for each case and close
the returned database afterwards. Only the empty image is reused in memory.
Use separate cold starts for tests of initialization or unique cluster IDs.
Run `node empty.test.mjs` to compare ten cold starts with ten isolated
databases. Timing is informational.

## Find direct calls in CI scripts

Use `hasNamedCall('script.ts', source, 'queue', 'push', true)` to check for
direct calls, including optional chaining. The fast mode avoids parsing files
missing either name unless Unicode escapes could hide one. Omit the final
argument for a full parse. HTML support only scans simple inline script
bodies. This syntax check does not resolve aliases or computed properties.
Run `node calls.test.mjs` to compare both modes.

## Empty database image

Run `node image.mjs` in a clean working directory with Node 26.15.1 and
the locked dependencies. It builds an empty PGlite 0.5.8 database in memory,
compresses its data directory with Brotli and checks twelve independent
restores. By default both time zones use UTC+03:00 (`Etc/GMT-3`). Run
`node image.mjs 0` for UTC (`Etc/GMT0`). The corresponding CI artifacts are
`empty-pglite` and `empty-pglite-utc`. Each has its own isolated runner.
Use a cold start when that differs from your environment. The CI artifact
contains `empty.tar.br`, `layout.json` and the PostgreSQL notice and expires after one day.
Image bytes vary per build. Require every job of the reviewed run to pass,
including the other image build. Verify the commit, version, lengths and
both SHA-256 digests before using a trusted image in an isolated test.
Never load arbitrary archives. Do not use for durable databases or tests
that need distinct cluster identities, real initialization or credentials.

### Indexed restores

The image job compiles the directories, file offsets and sizes of its own
empty database. Run `node layout.test.mjs 3` after `node image.mjs 3` (or
use 0 for both). CI compares the catalog and cluster identity with a normal
restore and exercises six pairs of concurrent, isolated databases per zone.
A new filesystem gets a private copy of the immutable image on every use.

Verify the image and layout digests against a trusted build before calling
`const fresh = indexedFilesystems(image, layoutText)` from `indexed.ts`.
Here `image` is a Blob of the uncompressed data directory. Use
`await PGlite.create({fs: fresh()})` for each database. The layout excludes
timestamps and file contents, so its digest alone cannot authenticate an
image. This helper supports only these pristine in-memory test images.

## Compare waits at similar load

Run `npm ci --ignore-scripts`, `node_modules/.bin/tsc -p tsconfig.json` and
`node waits.test.mjs` with Node 26. The build checks all TypeScript modules.
The test compares a sorted sweep against direct pair counting on synthetic queues.

```js
import { pressure, summary } from './dist/waits.js';
const jobs = [[0, 0, 6], [1, 6, 8], [2, 8, 9]];
console.log(pressure(jobs)); // [[0, 0], [1, 0], [1, 1]]
console.log(summary(jobs.map(([arrival, start]) => start - arrival)));
```

Use one time unit per queue. Each triple gives arrival, start and finish.
Each result gives running and pending counts among earlier arrivals.
Jobs arriving together see the same load. A finish at arrival frees capacity.
Include jobs queued or running at the start of the observation window.
For pressure only, use a time after the last event for unknown starts and
finishes of unfinished jobs. Report the count of jobs still waiting separately.
Exclude those waits from summary and disclose the resulting bias.
Compare similar job classes and load levels. The nearest-rank percentiles and
sum describe individual waits. They do not measure elapsed time saved.

## Compare PostgreSQL clients

Run `node reference.mjs` on Node 26.15.1 with the locked dependencies.
Five independent, in-memory PGlite instances exercise a synthetic queue.
They check type decoding, large result streams, schema changes, rollback
and notifications. CI keeps `reference.json.br` in `protocol-reference`
for one day. It contains typed observations of query results in UTC.

For a compatible client run each function in `probes.ts` in a separate
empty database. Compare `observe(result)` with the corresponding entry in
`answers`. The representation tracks enumerable fields in order, distinguishes
undefined from missing entries and records built-in codecs by identity.
It is specific to the locked engine and these example queries.

Use only reviewed runs. Check the workflow commit, all jobs, runtime, engine
integrity, probe source, lengths and digests before reading the bounded JSON.
For different inputs generate fresh reference answers locally.

Pushes to main run the simulator and compiler, form labels, database isolation,
two image builds and the reference generator independently. No runner consumes
another runner's artifacts.
