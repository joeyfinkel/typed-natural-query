import { readFileSync, readdirSync, existsSync } from 'node:fs';

import { resolve, dirname } from 'node:path';

import assert from 'node:assert/strict';

const root = resolve('docs/v0');
const orders = new Set();
const requiredPages = [
  'getting-started',
  'concepts',
  'type-safety',
  'parameters-and-predicates',
  'operators',
  'multiple-collections',
  'errors',
  'reference',
];

for (const page of requiredPages) {
  assert.ok(existsSync(resolve(root, `${page}.md`)), `Missing required page: ${page}`);
}

for (const name of readdirSync(root).filter((name) => name.endsWith('.md') && name !== 'reference.md')) {
  const path = resolve(root, name);
  const content = readFileSync(path, 'utf8');
  const order = /^order: (\d+)$/m.exec(content)?.[1];
  assert.match(content, /^---\r?\n\s*title: .+\r?\ndescription: .+\r?\norder: \d+\r?\n---/);
  assert.ok(!orders.has(order), `Duplicate order in ${name}`);
  orders.add(order);
  assert.ok(!/^# /m.test(content), `Page title must come from frontmatter: ${name}`);

  for (const link of content.matchAll(/\]\(([^)#]+\.md)(?:#[^)]*)?\)/g)) {
    assert.ok(existsSync(resolve(dirname(path), link[1])), `Broken link in ${name}: ${link[1]}`);
  }

  for (const block of content.matchAll(/```ts([^\n]*)\n/g)) {
    assert.ok(block[1].includes('twoslash'), `TypeScript block needs checked hovers in ${name}`);
  }
}

console.log('Documentation metadata, navigation order, links, and checked code blocks passed.');
