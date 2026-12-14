import assert from 'node:assert/strict';

import { test } from 'node:test';

import { verifyPack } from './check-package.mjs';

test('the package archive must contain built runtime and declaration exports', () => {
  const manifest = { name: 'typed-natural-query', version: '0.3.1' };
  const info = {
    ...manifest,
    filename: 'typed-natural-query-0.3.1.tgz',
    files: ['package.json', 'README.md', 'dist/index.mjs', 'dist/index.d.mts'].map((path) => ({ path })),
  };

  verifyPack(info, manifest);
  assert.throws(() => verifyPack({ ...info, files: [] }, manifest));
  assert.throws(() => verifyPack({ ...info, version: 'wrong' }, manifest));
  assert.throws(() => verifyPack({ ...info, filename: '../outside.tgz' }, manifest));
});
