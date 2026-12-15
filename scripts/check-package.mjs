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

async function main() {
  const manifest = JSON.parse(readFileSync(join(root, 'packages/core/package.json'), 'utf8'));
  const output = resolve(process.env.PACKAGE_OUTPUT_DIR ?? mkdtempSync(join(tmpdir(), 'tnq-package-')));

  mkdirSync(output, { recursive: true });

  const [info] = JSON.parse(runNpm(['pack', '--ignore-scripts', '--json', '--pack-destination', output], join(root, 'packages/core')));

  verifyPack(info, manifest);

  const archive = join(output, info.filename);
  const consumer = mkdtempSync(join(tmpdir(), 'tnq-consumer-'));

  try {
    writeFileSync(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    runNpm(['install', '--ignore-scripts', '--no-audit', '--no-fund', archive], consumer);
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
import {z} from 'zod';
interface Part {id: number; archived: boolean; kind: 'web' | 'backend'}
const parts: Part[] = [];
const schemaDefinition = defineQuery({input: z.object({id: z.number(), archived: z.boolean(), kind: z.enum(['web', 'backend'])}), extras: {open: part => !part.archived}});
const reusable = schemaDefinition.build('first where open and kind is web');
const built: Part | undefined = reusable('and id is $id?')(parts, {id: undefined});
const boundBuilt: Part[] = createQuery(parts).build('where kind is web')();
// @ts-expect-error builder parameters retain schema-derived operand types
reusable('and id is $id')(parts, {id: 'wrong'});
const inspection = createQueryDevtools({maxExecutions: 2});
const snapshot = inspection.client.getViewModel();
const definition = defineQuery<Part>()({extras: {open: part => !part.archived}});
const conditional = defineQuery<Part>()(Math.random() > 0.5 ? {extras: {open: part => !part.archived}} : undefined);
const optionalPredicates: {extras?: {open?: (part: Part) => boolean}} = {extras: {open: undefined}};
defineQuery<Part>()(optionalPredicates).on(parts)('all');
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
const query = createQuery(parts, {extras: {open: part => !part.archived}});
const all: Part[] = query('where open and kind is web');
const first: Part | undefined = query('first where id is $id', {id: 1});
const queries = createQuery({part: {collection: parts, extras: {open: part => !part.archived}}});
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
import {createQuery, defineQuery, QueryParameterError} from 'typed-natural-query';
import * as publicApi from 'typed-natural-query';
import {createQueryDevtools} from 'typed-natural-query/devtools';
import {z} from 'zod';
assert.equal('QueryDefinition' in publicApi, false);
const parts = [{id: 1, archived: false}];
const inspection = createQueryDevtools({enabled: true});
const schemaDefinition = inspection.run(() => defineQuery({input: z.object({id: z.number(), archived: z.boolean()}), extras: {open: part => !part.archived}}));
assert.equal(schemaDefinition.build('first where open')(parts), parts[0]);
assert.equal(inspection.getSnapshot().executions.length, 1);
inspection.dispose();
assert.deepEqual(defineQuery()({extras: {open: undefined}}).on(parts)('all'), parts);
const query = createQuery(parts, {extras: {open: part => !part.archived}});
assert.equal(query('first where open and id is $id', {id: 1}), parts[0]);
class Filters { get id() { return 2; } }
assert.deepEqual(query('where id is $id?', new Filters()), []);
assert.equal(createQuery({part: parts}).parts('any'), true);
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
createQuery([{id: 1}])('all');
const copiedTools = await import('typed-natural-query-copy/devtools');
const copiedCore = await import('typed-natural-query-copy');
assert.equal(copiedTools.enableQueryDevtools(), store);
copiedCore.createQuery([{id: 2}])('all');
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
assert.deepEqual(store.run(() => createQuery([{id: 1}])('all')), [{id: 1}]);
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
