import { performance } from 'node:perf_hooks';

import { cpus, platform, arch } from 'node:os';

import { resolve, dirname } from 'node:path';

import { fileURLToPath, pathToFileURL } from 'node:url';

import { mkdirSync, writeFileSync } from 'node:fs';

import assert from 'node:assert/strict';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argumentsByName = new Map(process.argv.slice(2).map((argument) => argument.replace(/^--/, '').split('=')));
const samples = Number(argumentsByName.get('samples') ?? 40);
const rowCount = Number(argumentsByName.get('rows') ?? 10_000);
const entries = [['current', argumentsByName.get('entry') ?? resolve(root, 'packages/core/dist/index.mjs')]];
const baseline = argumentsByName.get('baseline');

if (!Number.isInteger(samples) || samples < 1 || !Number.isInteger(rowCount) || rowCount < 1000) {
  throw new Error('Use --samples=<positive integer> and --rows=<integer >= 1000>.');
}

if (baseline) {
  entries.unshift(['baseline', baseline]);
}

const kinds = ['web', 'api', 'job', 'cli'];
const rows = Array.from({ length: rowCount }, (_, id) => ({ id, kind: kinds[id % kinds.length], size: (id * 7919) % 10_007 }));
const fewRows = rows.slice(0, 3);

function membershipList(length) {
  return Array.from({ length }, (_, index) => Math.floor((index * rowCount) / length));
}

/** Every scenario states its expected result, so a wrong but fast execution fails the run. */
function createScenarios({ createQuery, defineQuery }) {
  const query = createQuery({ collection: rows, extras: { large: (row) => row.size > 5000 } });
  const definition = defineQuery()();
  const short = membershipList(10);
  const long = membershipList(500);
  const large = rows.filter((row) => row.size > 5000);
  const membership = query.where('id in $ids');
  const conjunction = query.where("size > 5000 and kind = 'web'");
  const disjunction = query.where("kind = 'web' or kind = 'api' or size > 9000");
  const predicate = query.where('large');
  const projection = query.select('id, kind as label');
  const sorted = query.orderBy('size desc, id').first();
  const stages = definition.build("where id > 0 and kind = 'api' select id where id > 0 select id as value where value > 0");
  let unique = 0;

  return [
    { name: 'membership, 10 values', run: () => membership.run({ where: { ids: short } }).length, expected: short.length },
    { name: 'membership, 500 values', run: () => membership.run({ where: { ids: long } }).length, expected: long.length },
    { name: 'conjunction', run: () => conjunction.run().length, expected: large.filter((row) => row.kind === 'web').length },
    {
      name: 'disjunction',
      run: () => disjunction.run().length,
      expected: rows.filter((row) => row.kind === 'web' || row.kind === 'api' || row.size > 9000).length,
    },
    { name: 'named predicate', run: () => predicate.run().length, expected: large.length },
    { name: 'projection', run: () => projection.run().length, expected: rows.length },
    {
      name: 'sort then first',
      run: () => sorted.run().id,
      expected: rows.reduce((best, row) => (row.size > best.size ? row : best)).id,
    },
    { name: 'five stages over 3 rows', run: () => stages.run(fewRows).length, expected: 1 },
    {
      name: 'parse and run a new expression over 3 rows',
      run: () => definition.build(`where id > -${++unique}`).run(fewRows).length,
      expected: 3,
    },
  ];
}

/** Repeat short scenarios inside one sample so timer resolution does not dominate. */
function iterationsFor(run) {
  const end = performance.now() + 100;
  let count = 0;

  while (performance.now() < end) {
    run();
    count++;
  }

  return Math.max(1, Math.round(count / 20));
}

function sample(run, iterations) {
  const start = performance.now();

  for (let iteration = 0; iteration < iterations; iteration++) {
    run();
  }

  return ((performance.now() - start) * 1000) / iterations;
}

function quantile(values, fraction) {
  const ordered = values.toSorted((left, right) => left - right);

  return Number(ordered[Math.floor((ordered.length - 1) * fraction)].toFixed(2));
}

const suites = [];

for (const [label, path] of entries) {
  const scenarios = createScenarios(await import(pathToFileURL(resolve(path)).href));

  for (const { name, run, expected } of scenarios) {
    assert.deepEqual(run(), expected, `${label}: ${name} returned an unexpected result`);
  }

  suites.push({ label, scenarios });
}

const results = [];

for (const [index, { name }] of suites[0].scenarios.entries()) {
  const runs = suites.map(({ label, scenarios }) => {
    const { run } = scenarios[index];

    return { label, run, iterations: iterationsFor(run), timings: [] };
  });

  // Interleave builds so clock-speed and background-load drift affects both alike.
  for (let count = 0; count < samples; count++) {
    for (const { run, iterations, timings } of runs) {
      timings.push(sample(run, iterations));
    }
  }

  const row = { name };

  for (const { label, timings } of runs) {
    row[label] = { medianUs: quantile(timings, 0.5), p90Us: quantile(timings, 0.9) };
  }

  if (row.baseline) {
    row.speedup = Number((row.baseline.medianUs / row.current.medianUs).toFixed(2));
  }

  results.push(row);
  process.stderr.write(
    `${name}: ${row.current.medianUs}us${row.baseline ? ` (baseline ${row.baseline.medianUs}us, ${row.speedup}x)` : ''}\n`,
  );
}

const report = {
  measuredAt: new Date().toISOString(),
  node: process.version,
  platform: `${platform()} ${arch()}`,
  cpu: cpus()[0]?.model,
  rows: rowCount,
  samples,
  methodology:
    'Median and 90th percentile microseconds per execution. Each scenario warms up for 100 ms, then repeats enough times per sample to outlast timer resolution. With a baseline, samples of both builds alternate in one process. Results are checked before timing. Devtools are not enabled.',
  results,
};
const output = argumentsByName.get('output');

if (output) {
  mkdirSync(dirname(resolve(output)), { recursive: true });
  writeFileSync(resolve(output), JSON.stringify(report, null, 2) + '\n');
} else {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
