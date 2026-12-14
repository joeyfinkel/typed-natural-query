import { execFileSync, spawnSync } from 'node:child_process';

import { resolve } from 'node:path';

import { fileURLToPath } from 'node:url';

import { releaseIntent } from './release.mjs';

/** A repair must identify the npm publishing commit rather than trust the triggering ref. */
export function releaseTarget(publishedNow, currentCommit, metadata, tagCommit) {
  const commit = publishedNow ? currentCommit : metadata?.gitHead;

  if (typeof commit !== 'string' || commit.length !== 40 || !/^[a-f0-9]{40}$/.test(commit)) {
    throw new Error(
      'Cannot verify the npm publishing commit. Repair requires npm gitHead metadata; verify provenance manually when it is absent.',
    );
  }

  if (tagCommit !== undefined && tagCommit !== commit) {
    throw new Error(
      'The release tag does not point to the npm publishing commit. Refusing to move the tag or create a misleading release.',
    );
  }

  return commit;
}

async function main() {
  const version = process.env.VERSION;
  const intent = releaseIntent({ name: 'typed-natural-query', version });
  const tag = `v${version}`;
  const existing = spawnSync('gh', ['release', 'view', tag], { stdio: 'ignore' });

  if (existing.error) {
    throw existing.error;
  }

  if (existing.status === 0) {
    return;
  }

  const publishedNow = process.env.PUBLISHED_NOW === 'true';
  let metadata;

  if (!publishedNow) {
    const response = await fetch(`https://registry.npmjs.org/typed-natural-query/${encodeURIComponent(version)}`, {
      signal: AbortSignal.timeout(30000),
    });

    if (response.status !== 200) {
      throw new Error(`Cannot verify npm publishing metadata (${response.status}).`);
    }

    metadata = await response.json();

    if (metadata.name !== intent.name || metadata.version !== version) {
      throw new Error('The registry metadata does not match the requested package version.');
    }
  }

  const remote = execFileSync('git', ['ls-remote', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`], { encoding: 'utf8' });
  const refs = new Map(
    remote
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split(/\s+/).reverse()),
  );
  const tagCommit = refs.get(`refs/tags/${tag}^{}`) ?? refs.get(`refs/tags/${tag}`);
  const target = releaseTarget(publishedNow, process.env.GITHUB_SHA, metadata, tagCommit);
  const args = ['release', 'create', tag, '--target', target, '--title', tag, '--generate-notes'];

  if (intent.distTag === 'next') {
    args.push('--prerelease');
  }

  execFileSync('gh', args, { stdio: 'inherit' });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
