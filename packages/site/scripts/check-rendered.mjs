import { readFileSync, existsSync, readdirSync } from 'node:fs';

import assert from 'node:assert/strict';

const pages = JSON.parse(readFileSync('src/generated/docs.json', 'utf8'));
const html = pages.find((page) => page.slug === 'type-safety')?.html ?? '';
assert.ok(html.includes('twoslash-hover'), 'The built docs must render hoverable type information.');
assert.ok(html.includes('twoslash-query'), 'The built docs must render inferred type queries.');
assert.ok(html.includes('twoslash-popup-container'), 'Hover information must include its tooltip content.');
assert.ok(existsSync('docs/v0/getting-started.md'), 'Generating the reference must preserve authored pages.');
const worker = JSON.parse(readFileSync('dist/server/wrangler.json', 'utf8'));
assert.equal(worker.name, 'typed-natural-query-site');
assert.ok(existsSync(`dist/server/${worker.main}`), 'The build must emit the Worker SSR entry.');
assert.ok(worker.assets?.directory, 'The deployment must include the client assets.');
assert.ok(
  readdirSync('dist/client/assets').some((name) => name.startsWith('docs-') && name.endsWith('.js')),
  'Documentation must have a separate lazy chunk.',
);
console.log('Worker SSR entry, client assets, lazy documentation, hover types, and authored page preservation passed.');
