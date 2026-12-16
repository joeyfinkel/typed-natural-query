import { getRouteApi } from '@tanstack/react-router';

import { createServerFn } from '@tanstack/react-start';

const latestManifest = 'https://registry.npmjs.org/typed-natural-query/latest';
const rootRoute = getRouteApi('__root__');

/** Reads the published version from npm on the server, cached at the edge; a failed lookup hides version labels instead of showing a stale one. */
export const getPackageVersion = createServerFn({ method: 'GET' }).handler(async () => {
  try {
    const response = await fetch(latestManifest, {
      headers: { accept: 'application/json' },
      cf: { cacheTtl: 300, cacheEverything: true },
    });

    if (!response.ok) {
      return null;
    }

    const manifest: unknown = await response.json();

    if (typeof manifest === 'object' && manifest !== null && 'version' in manifest && typeof manifest.version === 'string') {
      return manifest.version;
    }

    return null;
  } catch {
    return null;
  }
});

export function usePackageVersion() {
  return rootRoute.useLoaderData();
}
