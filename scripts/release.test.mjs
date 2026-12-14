import assert from 'node:assert/strict';

import { test } from 'node:test';

import { execFileSync, spawnSync } from 'node:child_process';

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';

import { tmpdir } from 'node:os';

import { basename, dirname, join, resolve } from 'node:path';

import { releaseIntent, unpublishedRelease } from './release.mjs';

import { verifyPack } from './check-package.mjs';

const manifest = { name: 'typed-natural-query', version: '0.1.0' };

test('only version changes or matching tags select a release', () => {
  assert.equal(releaseIntent(manifest, manifest).publish, false);
  assert.equal(releaseIntent(manifest, { ...manifest, version: '0.0.0' }).publish, true);
  assert.equal(releaseIntent(manifest, manifest, 'v0.1.0').publish, true);
  assert.throws(() => releaseIntent(manifest, manifest, 'v0.2.0'));
});

test('dist tags follow semantic prerelease identifiers rather than build metadata', () => {
  assert.equal(releaseIntent({ ...manifest, version: '1.0.0-beta.1' }).distTag, 'next');
  assert.equal(releaseIntent({ ...manifest, version: '1.0.0+build-1' }).distTag, 'latest');
});

test('invalid versions, private packages, and package renames cannot publish', () => {
  for (const version of ['01.0.0', '1.0', '1.0.0-beta..1', '1.0.0-01', '1.0.0+', '1.0.0+bad..meta', '1.0.0\n']) {
    assert.throws(() => releaseIntent({ ...manifest, version }));
  }

  assert.throws(() => releaseIntent({ ...manifest, private: true }));
  assert.throws(() => releaseIntent(manifest, { ...manifest, name: 'other' }));
});

test('unchanged and already-published versions are idempotent without masking registry failures', async () => {
  const unchanged = await unpublishedRelease(releaseIntent(manifest, manifest), () => {
    throw new Error('Should not fetch');
  });

  assert.equal(unchanged.publish, false);
  assert.equal((await unpublishedRelease(releaseIntent(manifest), async () => ({ status: 200 }))).publish, false);
  assert.equal((await unpublishedRelease(releaseIntent(manifest), async () => ({ status: 404 }))).publish, true);
  await assert.rejects(unpublishedRelease(releaseIntent(manifest), async () => ({ status: 500 })));
});

test('the package archive must contain built runtime and declaration exports', () => {
  const info = {
    ...manifest,
    filename: 'typed-natural-query-0.1.0.tgz',
    files: ['package.json', 'README.md', 'dist/index.mjs', 'dist/index.d.mts'].map((path) => ({ path })),
  };

  verifyPack(info, manifest);
  assert.throws(() => verifyPack({ ...info, files: [] }, manifest));
  assert.throws(() => verifyPack({ ...info, version: 'wrong' }, manifest));
  assert.throws(() => verifyPack({ ...info, filename: '../outside.tgz' }, manifest));
});

test('the workflow entry point skips unchanged/default-branch initialization and rejects feature branches or bad tags', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tnq-release-test-'));
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const output = join(directory, 'outputs');
  const env = {
    ...process.env,
    GITHUB_REF_TYPE: 'branch',
    GITHUB_REF_NAME: 'integration',
    DEFAULT_BRANCH: 'integration',
    BEFORE_SHA: head,
    GITHUB_OUTPUT: output,
  };

  try {
    execFileSync(process.execPath, ['scripts/release.mjs'], { env });
    assert.match(readFileSync(output, 'utf8'), /publish=false/);
    assert.match(readFileSync(output, 'utf8'), /release=false/);
    execFileSync(process.execPath, ['scripts/release.mjs'], { env: { ...env, BEFORE_SHA: '0'.repeat(40) } });
    assert.match(readFileSync(output, 'utf8'), /publish=false/);
    assert.notEqual(spawnSync(process.execPath, ['scripts/release.mjs'], { env: { ...env, GITHUB_REF_NAME: 'feature' } }).status, 0);
    assert.notEqual(
      spawnSync(process.execPath, ['scripts/release.mjs'], { env: { ...env, GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v-invalid' } })
        .status,
      0,
    );
  } finally {
    if (resolve(dirname(directory)) !== resolve(tmpdir()) || !basename(directory).startsWith('tnq-release-test-')) {
      throw new Error('Refusing to remove a release-test directory outside the allocated temporary scope.');
    }

    rmSync(directory, { recursive: true, force: true });
  }
});
