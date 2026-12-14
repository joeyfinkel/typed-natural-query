import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { default: pages } = await import('../generated/docs.json');
        const origin = import.meta.env.VITE_SITE_URL || new URL(request.url).origin;
        const urls = ['/', ...pages.map((page) => `/docs/v0/${page.slug}`)].map((path) => new URL(path, origin).href);
        const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => `<url><loc>${url.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</loc></url>`).join('')}</urlset>`;

        return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
      },
    },
  },
});
