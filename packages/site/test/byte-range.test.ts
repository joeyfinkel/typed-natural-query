import assert from 'node:assert/strict';

import { test } from 'node:test';

import { parseByteRange } from '../src/lib/byte-range.ts';

test('resolves the ranges browsers request for video', () => {
  assert.deepEqual(parseByteRange('bytes=0-1', 100), { start: 0, end: 1 });
  assert.deepEqual(parseByteRange('bytes=40-', 100), { start: 40, end: 99 });
  assert.deepEqual(parseByteRange('bytes=90-500', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-500', 100), { start: 0, end: 99 });
});

test('ignores headers that are missing, malformed, or multi-part', () => {
  for (const header of [null, '', 'bytes=-', 'bytes=5-2', 'bytes=0-1,4-5', 'items=0-1']) {
    assert.equal(parseByteRange(header, 100), undefined);
  }
});

test('rejects ranges outside the file', () => {
  assert.equal(parseByteRange('bytes=100-', 100), null);
  assert.equal(parseByteRange('bytes=-0', 100), null);
});
