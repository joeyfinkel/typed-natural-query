import { resolve, dirname } from 'node:path';

import { fileURLToPath } from 'node:url';

import { gzipSync } from 'node:zlib';

import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packages = resolve(root, 'packages').replaceAll('\\', '/');
const entryId = 'virtual:bundle-size';
const core = `export { createQuery, defineQuery } from '${packages}/core/dist/index.mjs';`;
const scenarios = [
  ['createQuery and defineQuery', core],
  ['with typed-natural-query-postgres', `${core}\nexport { toPostgres } from '${packages}/postgres/dist/index.mjs';`],
];

/** Bundle what an application imports from the built packages, including its dependencies. */
async function measure(source) {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    root,
    plugins: [
      {
        name: 'bundle-size-entry',
        resolveId: (id) => (id === entryId ? `\0${id}` : undefined),
        load: (id) => (id === `\0${entryId}` ? source : undefined),
      },
    ],
    build: {
      write: false,
      minify: 'oxc',
      target: 'es2024',
      rolldownOptions: { input: entryId, preserveEntrySignatures: 'strict', output: { format: 'es' } },
    },
  });
  const code = result.output.map((chunk) => (chunk.type === 'chunk' ? chunk.code : '')).join('');

  return { minified: Buffer.byteLength(code), gzip: gzipSync(code).length };
}

for (const [name, source] of scenarios) {
  const { minified, gzip } = await measure(source);

  process.stdout.write(`${name}: ${minified} bytes minified, ${gzip} bytes gzipped\n`);
}
