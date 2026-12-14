import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const origin = import.meta.env.VITE_SITE_URL || new URL(request.url).origin;

        return new Response(`User-agent: *\nAllow: /\nSitemap: ${new URL('/sitemap.xml', origin).href}\n`, {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      },
    },
  },
});
