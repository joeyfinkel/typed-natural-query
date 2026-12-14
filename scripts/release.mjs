import { execFileSync } from 'node:child_process';

import { appendFileSync, readFileSync } from 'node:fs';

import { resolve } from 'node:path';

import { fileURLToPath } from 'node:url';

const manifestPath = 'packages/core/package.json';

export function releaseIntent(manifest, previous, tag) {
  const { name, version } = manifest;
  const match =
    typeof version === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/.exec(version);

  if (name !== 'typed-natural-query' || manifest.private || !match || match[0] !== version) {
    throw new Error('Expected a public typed-natural-query package with a valid semantic version.');
  }

  for (const [value, prerelease] of [
    [match[4], true],
    [match[5], false],
  ]) {
    if (value && value.split('.').some((part) => !/^[0-9A-Za-z-]+$/.test(part) || (prerelease && /^0\d+$/.test(part)))) {
      throw new Error('Invalid semantic version identifiers.');
    }
  }

  if (tag !== undefined && tag !== `v${version}`) {
    throw new Error('The release tag must match the package version.');
  }

  if (previous && previous.name !== name) {
    throw new Error('Automatic publishing cannot rename the package.');
  }

  return { name, version, publish: tag !== undefined || previous?.version !== version, distTag: match[4] ? 'next' : 'latest' };
}

export async function unpublishedRelease(intent, fetchVersion = fetch) {
  if (!intent.publish) {
    return { ...intent, reason: 'Package version is unchanged.' };
  }

  const response = await fetchVersion(
    `https://registry.npmjs.org/${encodeURIComponent(intent.name)}/${encodeURIComponent(intent.version)}`,
    {
      signal: AbortSignal.timeout(30000),
    },
  );

  if (response.status === 200) {
    return { ...intent, publish: false, reason: 'Package version is already published.' };
  }

  if (response.status !== 404) {
    throw new Error(`Could not verify npm publication status (${response.status}).`);
  }

  return { ...intent, reason: 'Unpublished package version selected.' };
}

function previousManifest(commit) {
  if (!/^[a-f0-9]{40,64}$/.test(commit)) {
    throw new Error('Expected the full previous commit SHA.');
  }

  execFileSync('git', ['cat-file', '-e', `${commit}^{commit}`]);

  try {
    return JSON.parse(execFileSync('git', ['show', `${commit}:${manifestPath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch (error) {
    if (error.status === 128) {
      return undefined;
    }

    throw error;
  }
}

async function main() {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const tag = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : undefined;
  const before = process.env.BEFORE_SHA ?? '';

  if (tag === undefined && (process.env.GITHUB_REF_TYPE !== 'branch' || process.env.GITHUB_REF_NAME !== process.env.DEFAULT_BRANCH)) {
    throw new Error('Automatic publishing only runs on the default branch.');
  }

  const initialPush = tag === undefined && /^0+$/.test(before);
  const previous = tag === undefined && !initialPush ? previousManifest(before) : undefined;
  const intent = releaseIntent(manifest, initialPush ? manifest : previous, tag);
  const release = await unpublishedRelease(intent);

  if (!process.env.GITHUB_OUTPUT) {
    throw new Error('Expected a GitHub Actions output file.');
  }

  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `publish=${release.publish}\nrelease=${intent.publish}\nversion=${release.version}\ndist-tag=${release.distTag}\n`,
  );
  console.log(release.reason);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
