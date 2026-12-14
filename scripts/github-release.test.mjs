import assert from 'node:assert/strict';

import { test } from 'node:test';

import { releaseTarget } from './github-release.mjs';

const published = 'a'.repeat(40);
const later = 'b'.repeat(40);

test('new publication uses the publishing run commit and validates existing tags', () => {
  assert.equal(releaseTarget(true, published, undefined, undefined), published);
  assert.equal(releaseTarget(true, published, undefined, published), published);
  assert.throws(() => releaseTarget(true, published, undefined, later), /does not point/);
});

test('repair uses npm commit metadata and rejects a later triggering tag', () => {
  assert.equal(releaseTarget(false, later, { gitHead: published }, undefined), published);
  assert.equal(releaseTarget(false, later, { gitHead: published }, published), published);
  assert.throws(() => releaseTarget(false, later, { gitHead: published }, later), /does not point/);
});

test('repair refuses absent or malformed publishing metadata', () => {
  for (const metadata of [undefined, {}, { gitHead: later + '\n' }, { gitHead: '--untrusted' }]) {
    assert.throws(() => releaseTarget(false, later, metadata, undefined), /Cannot verify/);
  }
});
