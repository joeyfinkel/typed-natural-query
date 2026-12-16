import ts from 'typescript';

import { performance } from 'node:perf_hooks';

import { cpus, platform, arch } from 'node:os';

import { resolve, dirname } from 'node:path';

import { fileURLToPath } from 'node:url';

import { mkdirSync, writeFileSync } from 'node:fs';

import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = resolve(root, 'packages/core/test/performance-fixture.ts').replaceAll('\\', '/');
const argumentsByName = new Map(process.argv.slice(2).map((argument) => argument.replace(/^--/, '').split('=')));
const samples = Number(argumentsByName.get('samples') ?? 3);
const counts = (argumentsByName.get('stages') ?? '2,5,10,20').split(',').map(Number);

if (!Number.isInteger(samples) || samples < 1 || counts.some((count) => !Number.isInteger(count) || count < 2)) {
  throw new Error('Use --samples=<positive integer> and --stages=<comma-separated integers >= 2>.');
}

function createService(initial) {
  let text = initial;
  let version = 0;
  const options = {
    target: ts.ScriptTarget.ES2024,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
  };
  const host = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [fixture],
    getScriptVersion: (file) => (file === fixture ? String(version) : '0'),
    getScriptSnapshot: (file) => {
      const content = file === fixture ? text : ts.sys.readFile(file);

      return content === undefined ? undefined : ts.ScriptSnapshot.fromString(content);
    },
    getCurrentDirectory: () => root,
    getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
    fileExists: (file) => file === fixture || ts.sys.fileExists(file),
    readFile: (file) => (file === fixture ? text : ts.sys.readFile(file)),
    readDirectory: ts.sys.readDirectory,
  };
  const service = ts.createLanguageService(host);

  return {
    service,
    update: (next) => {
      text = next;
      version++;
    },
  };
}

function scenario(style, count, completion) {
  const stages = ['select id, kind, coalesce(note, $fallback) as label', 'where id > $minimum'];

  while (stages.length < count) {
    stages.push(stages.length % 2 === 0 ? 'select id, kind, label' : 'where id > $minimum');
  }

  const prelude = `import { createQuery } from '../src/index.js';
interface Row { id: number; kind: 'web' | 'backend'; note: string | null }
const rows: Row[] = [];
const query = createQuery({ collection: rows });
`;
  const options = "{ select: { fallback: 'Unknown' }, where: { minimum: 0 } }";
  const expression =
    style === 'string'
      ? `query(${JSON.stringify(stages.join(' ') + (completion ? ' select __CURSOR__' : ''))}${completion ? '' : `, ${options}`})`
      : `query${stages
          .map((stage) => {
            const space = stage.indexOf(' ');

            return `.${stage.slice(0, space)}(${JSON.stringify(stage.slice(space + 1))})`;
          })
          .join('')}${completion ? '.select("__CURSOR__")' : `.run(${options})`}`;
  const text = prelude + `const result = ${expression};`;

  return { text: text.replace('__CURSOR__', ''), position: text.indexOf('__CURSOR__') };
}

function timed(callback) {
  const start = performance.now();
  const value = callback();

  return { value, milliseconds: performance.now() - start };
}

function median(values) {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  const value = ordered.length % 2 === 0 ? (ordered[middle - 1] + ordered[middle]) / 2 : ordered[middle];

  return Number(value.toFixed(2));
}

const results = [];

for (const style of ['string', 'fluent']) {
  for (const stages of counts) {
    const semantic = [];
    const edited = [];
    const warm = [];
    const errors = new Set();
    let candidates = 0;

    for (let sample = 0; sample < samples; sample++) {
      const full = scenario(style, stages, false);
      const editing = scenario(style, stages, true);
      const start = performance.now();
      const { service, update } = createService(full.text);

      try {
        const diagnostics = [...service.getSyntacticDiagnostics(fixture), ...service.getSemanticDiagnostics(fixture)];
        semantic.push(performance.now() - start);

        for (const diagnostic of diagnostics) {
          errors.add(`${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`);
        }

        update(editing.text);
        const request = () => service.getCompletionsAtPosition(fixture, editing.position, {})?.entries ?? [];
        const completion = timed(request);
        candidates = completion.value.filter((entry) => entry.kind === ts.ScriptElementKind.string).length;
        edited.push(completion.milliseconds);

        if (!completion.value.some((entry) => entry.name.endsWith('id'))) {
          errors.add('Expected current-row id completion was absent.');
        }

        warm.push(timed(request).milliseconds);
      } finally {
        service.dispose();
      }
    }

    const row = {
      style,
      stages,
      coldSemanticMs: median(semantic),
      editedCompletionMs: median(edited),
      warmCompletionMs: median(warm),
      candidates,
      errors: [...errors],
    };
    results.push(row);
    process.stderr.write(
      `${style} ${stages} stages: ${row.coldSemanticMs}ms semantic, ${row.editedCompletionMs}ms edited completion, ${row.errors.length} errors\n`,
    );
  }
}

const report = {
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  measuredAt: new Date().toISOString(),
  node: process.version,
  typescript: ts.version,
  platform: `${platform()} ${arch()}`,
  cpu: cpus()[0]?.model,
  samples,
  methodology:
    'Median per scenario. Fresh language service per sample, semantic diagnostics on a complete expression, then an edit to an incomplete select followed by first and repeated completion requests. OS caches are not cleared. Source declarations, not bundled declaration output. No runtime execution is measured.',
  results,
};
const output = argumentsByName.get('output');

if (output) {
  mkdirSync(dirname(resolve(output)), { recursive: true });
  writeFileSync(resolve(output), JSON.stringify(report, null, 2) + '\n');
} else {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

if (results.some((row) => row.errors.length > 0)) {
  process.exitCode = 1;
}
