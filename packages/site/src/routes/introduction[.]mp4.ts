import { env } from 'cloudflare:workers';

import { createFileRoute } from '@tanstack/react-router';

import { parseByteRange } from '../lib/byte-range';

// Static Assets ignores Range headers, and Safari only plays video from servers that honor them.
export const Route = createFileRoute('/introduction.mp4')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const asset = await env.ASSETS.fetch(new URL('/media/introduction.mp4', request.url));

        if (!asset.ok) {
          return new Response('Not found', { status: 404 });
        }

        const headers = new Headers({
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=3600',
        });
        const etag = asset.headers.get('ETag');
        const ifRange = request.headers.get('If-Range');

        if (etag) {
          headers.set('ETag', etag);
        }

        const rangeHeader = ifRange && ifRange !== etag ? null : request.headers.get('Range');

        if (!rangeHeader) {
          return new Response(asset.body, { headers });
        }

        const video = await asset.arrayBuffer();
        const range = parseByteRange(rangeHeader, video.byteLength);

        if (range === undefined) {
          return new Response(video, { headers });
        }

        if (range === null) {
          headers.set('Content-Range', `bytes */${video.byteLength}`);

          return new Response(null, { status: 416, headers });
        }

        headers.set('Content-Range', `bytes ${range.start}-${range.end}/${video.byteLength}`);

        return new Response(video.slice(range.start, range.end + 1), { status: 206, headers });
      },
    },
  },
});
