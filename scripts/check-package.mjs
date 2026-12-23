import { execFileSync } from 'node:child_process';

import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

import { tmpdir } from 'node:os';

import { basename, dirname, join, resolve } from 'node:path';

import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export function verifyPack(info, manifest) {
  const required = ['package.json', 'README.md', 'dist/index.mjs', 'dist/index.d.mts'];
  const paths = new Set(info.files?.map((file) => file.path));

  if (manifest.private || info.name !== manifest.name || info.version !== manifest.version || required.some((path) => !paths.has(path))) {
    throw new Error('The package archive does not match the public manifest and required exports.');
  }

  if (typeof info.filename !== 'string' || basename(info.filename) !== info.filename || !info.filename.endsWith('.tgz')) {
    throw new Error('Expected a package archive filename.');
  }
}

function runNpm(args, cwd) {
  const npmCli = process.env.npm_execpath;

  if (!npmCli || basename(npmCli) !== 'npm-cli.js') {
    throw new Error('Run this check with npm run check:package so it uses the npm publication CLI.');
  }

  return execFileSync(process.execPath, [npmCli, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

/** pnpm replaces workspace ranges with published ones, as Changesets does when it publishes. */
function packWithPnpm(directory, output) {
  const isWindows = process.platform === 'win32';
  const result = JSON.parse(
    execFileSync('pnpm', ['pack', '--json', '--pack-destination', isWindows ? `"${output}"` : output], {
      cwd: directory,
      encoding: 'utf8',
      shell: isWindows,
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, npm_config_ignore_scripts: 'true' },
    }),
  );
  const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  const filename = basename(result.filename);

  verifyPack({ ...result, filename }, manifest);

  return join(output, filename);
}

async function main() {
  const manifest = JSON.parse(readFileSync(join(root, 'packages/core/package.json'), 'utf8'));
  const output = resolve(process.env.PACKAGE_OUTPUT_DIR ?? mkdtempSync(join(tmpdir(), 'tnq-package-')));

  mkdirSync(output, { recursive: true });

  const [info] = JSON.parse(runNpm(['pack', '--ignore-scripts', '--json', '--pack-destination', output], join(root, 'packages/core')));

  verifyPack(info, manifest);

  const archive = join(output, info.filename);
  // Kept out of the output directory, whose single archive CI uploads.
  const companions = mkdtempSync(join(tmpdir(), 'tnq-companions-'));
  const consumer = mkdtempSync(join(tmpdir(), 'tnq-consumer-'));

  try {
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({
        private: true,
        type: 'module',
        dependencies: {
          'typed-natural-query': archive,
          'typed-natural-query-postgres': packWithPnpm(join(root, 'packages/postgres'), companions),
        },
        // The peer range can name a core version whose changeset has not been applied yet.
        overrides: { 'typed-natural-query': '$typed-natural-query' },
      }),
    );
    runNpm(['install', '--ignore-scripts', '--no-audit', '--no-fund'], consumer);
    writeFileSync(
      join(consumer, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          target: 'ES2024',
          types: [],
        },
        include: ['consumer.ts'],
      }),
    );
    writeFileSync(
      join(consumer, 'consumer.ts'),
      `
import {createQuery, defineQuery, type QueryDefinition} from 'typed-natural-query';
import {createQueryDevtools} from 'typed-natural-query/devtools';
import {toPostgres, type PostgresStatement} from 'typed-natural-query-postgres';
import {z} from 'zod';
interface Part {id: number; archived: boolean; kind: 'web' | 'backend'}
const parts: Part[] = [];
const pipeline = defineQuery<Part>()().select('id, $label as label').where('label = $expected');
const pipelineRows = pipeline(parts, {select: {label: 'app'}, where: {expected: 'app'}});
const pipelineLabel: 'app' = pipelineRows[0]!.label;
const projectedRows: {id: number}[] = createQuery({ collection: parts })('select id, archived as hidden where hidden = false select id');
const coalesced: {label: 'app'}[] = createQuery({ collection: parts })('select coalesce(null, $label) as label', {select: {label: 'app'}});
const conjunction: {id: number}[] = createQuery({ collection: parts }).where('id > 0')('and archived = false').select('id').run();
const disjunction: {id: number}[] = createQuery({ collection: parts }).where("kind = 'web' or archived = false").select('id').run();
const membership: {kind: 'web'}[] = createQuery({ collection: parts })('where kind in $kinds select kind', {where: {kinds: ['web']}});
const trailing: {id: number} | undefined = createQuery({ collection: parts }).build('select id first').run();
const sorted: {id: number} | undefined = createQuery({ collection: parts }).orderBy('id desc').select('id').first().run();
const grouped: {kind: 'web' | 'backend'; total: number}[] = createQuery({ collection: parts }).groupBy('kind').select('kind, count() as total').run();
const aggregated: {kind: 'web' | 'backend'; total: number; last: number}[] = createQuery({ collection: parts })('group by kind select kind, sum(id) as total, max(id) as last');
// @ts-expect-error Grouped selects only read grouping keys.
createQuery({ collection: parts })('group by kind select id');
// @ts-expect-error Sort keys must exist on the current shape.
createQuery({ collection: parts })('select id order by kind');
const pipelineRegistry = createQuery({ sources: {part: parts} });
const registeredProjection: {id: number}[] = pipelineRegistry('parts select id');
const registeredFirst: Part | undefined = pipelineRegistry('first part where id > $id', {where: {id: 0}});
const accessorFirst: Part | undefined = pipelineRegistry.parts('first part where id > $id', {where: {id: 0}});
// @ts-expect-error Both source-selection forms require referenced execution values.
pipelineRegistry('first part where id > $id');
const explicitPipelineRows: {id: number}[] = createQuery({ collection: parts }).select('id').run();
const configuredPipelineRows: {id: number}[] = createQuery({ collection: parts }).select('id').run();
const predicates = {open: (part: Part) => !part.archived};
createQuery({ collection: parts, extras: predicates, grammar: 'natural' })('where open');
createQuery({ collection: parts, extras: {open: part => !part.archived}, grammar: 'natural' })('where open');
const partsTable = {table: 'parts', columns: {id: 'number', archived: 'boolean', kind: 'text'}} as const;
const statement: PostgresStatement<{id: number}[]> = toPostgres(defineQuery<Part>()().where('id > $minimum').select('id'), partsTable)({where: {minimum: 0}});
// @ts-expect-error compiling requires the same execution values as running
toPostgres(defineQuery<Part>()().where('id > $minimum'), partsTable)();
// @ts-expect-error dependent projection values remain checked in generated declarations
pipeline(parts, {select: {label: 'app'}, where: {expected: 1}});
// @ts-expect-error projections remove original vocabulary in generated declarations
pipeline.where('archived = $value');
const schemaDefinition = defineQuery({ input: z.object({id: z.number(), archived: z.boolean(), kind: z.enum(['web', 'backend'])}), extras: {open: part => !part.archived}, grammar: 'natural' });
const reusable = schemaDefinition.build('first where open and kind is web');
const built: Part | undefined = reusable('and id is $id?')(parts, {id: undefined});
const boundBuilt: Part[] = createQuery({ collection: parts, grammar: 'natural' }).build('where kind is web')();
// @ts-expect-error builder parameters retain schema-derived operand types
reusable('and id is $id')(parts, {id: 'wrong'});
const inspection = createQueryDevtools({maxExecutions: 2});
const snapshot = inspection.client.getViewModel();
const definition = defineQuery<Part>()({ extras: {open: part => !part.archived}, grammar: 'natural' });
const conditional = defineQuery<Part>()({ extras: Math.random() > 0.5 ? {open: part => !part.archived} : undefined, grammar: 'natural' });
const optionalPredicates: {extras?: {open?: (part: Part) => boolean}} = {extras: {open: undefined}};
defineQuery<Part>()({ ...(optionalPredicates), grammar: 'natural' }).on(parts)('all');
// @ts-expect-error conditional predicates are not guaranteed to be registered
conditional.on(parts)('where open');
// @ts-expect-error the class is exported only as a type; use the factory
new QueryDefinition(undefined);
function select<T extends Part>(items: T[], id?: number): T | undefined {
  const all: T[] = definition.on(items)('where open and id is $id?', {id});
  return definition.on(all)('first where id is $id?');
}
const selected: (Part & {label: string}) | undefined = select([] as (Part & {label: string})[]);
// @ts-expect-error optional operands still use the shape's field type
definition.on(parts)('where id is $id?', {id: 'wrong'});
const query = createQuery({ collection: parts, extras: {open: part => !part.archived}, grammar: 'natural' });
const all: Part[] = query('where open and kind is web');
const first: Part | undefined = query('first where id is $id', {id: 1});
const queries = createQuery({ sources: {part: {collection: parts, extras: {open: part => !part.archived}}}, grammar: 'natural' });
queries.parts('any where open');
// @ts-expect-error parameter argument is required
query('where id is $id');
// @ts-expect-error finite literal values remain checked
query('where kind is weeb');
// @ts-expect-error parameter-free queries do not accept arguments
query('where open', {});
const surplus = {id: 1, extra: true};
// @ts-expect-error unreferenced keys from variables remain errors
query('where id is $id', surplus);
`,
    );
    const tsc = fileURLToPath(import.meta.resolve('typescript/lib/tsc.js'));

    execFileSync(process.execPath, [tsc, '-p', join(consumer, 'tsconfig.json')], { stdio: 'inherit' });
    writeFileSync(
      join(consumer, 'consumer.mjs'),
      `
import assert from 'node:assert/strict';
import {createQuery, defineQuery, QueryError, QueryParameterError} from 'typed-natural-query';
import * as publicApi from 'typed-natural-query';
import {createQueryDevtools} from 'typed-natural-query/devtools';
import {PostgresSourceError, toPostgres} from 'typed-natural-query-postgres';
import {z} from 'zod';
assert.equal('QueryDefinition' in publicApi, false);
const parts = [{id: 1, archived: false}];
const pipeline = createQuery({ collection: parts });
assert.deepEqual(pipeline('select id, archived as hidden where hidden = false select id'), [{id: 1}]);
assert.deepEqual(pipeline('select coalesce(null, coalesce(undefined, $label)) as label', {select: {label: 'app'}}), [{label: 'app'}]);
assert.deepEqual(pipeline.where('id > 0')('and archived = false').select('id').run(), [{id: 1}]);
assert.deepEqual(createQuery({collection: [{id: 1, kind: 'web'}, {id: 2, kind: 'backend'}]})("where kind = 'backend' or kind = 'web' and id = 1 select id"), [{id: 1}, {id: 2}]);
assert.deepEqual(createQuery({collection: [{id: 1, kind: 'web'}, {id: 2, kind: 'backend'}]})("where (kind = 'web' or kind = 'backend') and id = 1 select id"), [{id: 1}]);
assert.deepEqual(pipeline('where id in $ids select id', {where: {ids: [1]}}), [{id: 1}]);
assert.deepEqual(pipeline.build('select id first').run(), {id: 1});
assert.deepEqual(createQuery({collection: [{id: 1}, {id: 2}]})('order by id desc select id'), [{id: 2}, {id: 1}]);
assert.deepEqual(createQuery({collection: [{k: 'a'}, {k: 'b'}, {k: 'a'}]})('group by k select k, count() as total'), [{k: 'a', total: 2}, {k: 'b', total: 1}]);
assert.deepEqual(createQuery({collection: [{k: 'a', n: 1}, {k: 'a', n: null}, {k: 'a', n: 4}]})('group by k select sum(n) as total, avg(n) as mean, max(n) as high'), [{total: 5, mean: 2.5, high: 4}]);
assert.deepEqual(pipeline.select('id, $label as label').where('label = $expected')({select: {label: 'app'}, where: {expected: 'app'}}), [{id: 1, label: 'app'}]);
assert.deepEqual(createQuery({ sources: {part: parts} })('parts select id'), [{id: 1}]);
assert.deepEqual(toPostgres(pipeline.where('id > $minimum').select('id'), {table: 'parts', columns: {id: 'number', archived: 'boolean'}})({where: {minimum: 0}}).params, [0]);
assert.throws(() => toPostgres(pipeline, {table: 'parts', columns: {}})(), error => error instanceof PostgresSourceError && error instanceof QueryError);
const registry = createQuery({sources: {part: parts}});
assert.equal(registry('first part where id > $id', {where: {id: 0}}), parts[0]);
assert.equal(registry.parts('first part where id > $id', {where: {id: 0}}), parts[0]);
assert.deepEqual(pipeline.select('id').first()(), {id: 1});
const inspection = createQueryDevtools({enabled: true});
const schemaDefinition = inspection.run(() => defineQuery({ input: z.object({id: z.number(), archived: z.boolean()}), extras: {open: part => !part.archived}, grammar: 'natural' }));
assert.equal(schemaDefinition.build('first where open')(parts), parts[0]);
assert.equal(inspection.getSnapshot().executions.length, 1);
inspection.dispose();
assert.deepEqual(defineQuery()({ extras: {open: undefined}, grammar: 'natural' }).on(parts)('all'), parts);
const query = createQuery({ collection: parts, extras: {open: part => !part.archived}, grammar: 'natural' });
assert.equal(query('first where open and id is $id', {id: 1}), parts[0]);
class Filters { get id() { return 2; } }
assert.deepEqual(query('where id is $id?', new Filters()), []);
assert.equal(createQuery({ sources: {part: parts}, grammar: 'natural' }).parts('any'), true);
assert.throws(() => query('where id is $id'), QueryParameterError);
`,
    );
    execFileSync(process.execPath, [join(consumer, 'consumer.mjs')], { stdio: 'inherit' });
    cpSync(join(consumer, 'node_modules/typed-natural-query'), join(consumer, 'node_modules/typed-natural-query-copy'), {
      recursive: true,
    });
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
import assert from 'node:assert/strict';
import {createQuery} from 'typed-natural-query';
import {enableQueryDevtools} from 'typed-natural-query/devtools';
globalThis.window = {};
const store = enableQueryDevtools({enabled: true});
createQuery({ collection: [{id: 1}], grammar: 'natural' })('all');
const copiedTools = await import('typed-natural-query-copy/devtools');
const copiedCore = await import('typed-natural-query-copy');
assert.equal(copiedTools.enableQueryDevtools(), store);
copiedCore.createQuery({ collection: [{id: 2}], grammar: 'natural' })('all');
assert.equal(store.getSnapshot().executions.length, 2);
store.dispose();
`,
      ],
      { cwd: consumer, stdio: 'inherit' },
    );
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
import assert from 'node:assert/strict';
import {createQuery} from 'typed-natural-query';
import {createQueryDevtools} from 'typed-natural-query/devtools';
const store = createQueryDevtools();
assert.deepEqual(store.run(() => createQuery({ collection: [{id: 1}], grammar: 'natural' })('all')), [{id: 1}]);
assert.equal(store.isEnabled, false);
assert.equal(store.getSnapshot().executions.length, 0);
`,
      ],
      { cwd: consumer, env: { ...process.env, NODE_ENV: 'production' }, stdio: 'inherit' },
    );
  } finally {
    if (resolve(dirname(consumer)) !== resolve(tmpdir()) || !basename(consumer).startsWith('tnq-consumer-')) {
      throw new Error('Refusing to remove a consumer directory outside the allocated temporary scope.');
    }

    rmSync(consumer, { recursive: true, force: true });
  }

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `archive=${archive}\n`);
  }

  console.log(`Verified npm archive: ${archive}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
