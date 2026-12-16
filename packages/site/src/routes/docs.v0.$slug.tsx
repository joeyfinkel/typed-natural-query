import { createFileRoute, notFound, useNavigate } from '@tanstack/react-router';

import type { MouseEvent } from 'react';

import { RootProvider } from 'fumadocs-ui/provider/tanstack';

import { DocsLayout } from 'fumadocs-ui/layouts/spacious';

import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/spacious/page';

import { DocsSearch } from './-components/docs-search';

import { DocContent } from './-components/doc-content';

import { DocsMobileHeader } from './-components/docs-mobile-header';

import { pageHead } from '../lib/seo';

import { PackageVersion } from '../components/package-version';

export const Route = createFileRoute('/docs/v0/$slug')({
  loader: async ({ params }) => {
    const { default: pages } = await import('../generated/docs.json');
    const page = pages.find((item) => item.slug === params.slug);

    if (!page) {
      throw notFound();
    }

    return { page, navigation: pages.map(({ slug, title, description }) => ({ slug, title, description })) };
  },
  head: ({ loaderData }) =>
    pageHead(
      `${loaderData?.page.title ?? 'Documentation'} · typed-natural-query`,
      loaderData?.page.description ?? 'Learn to write checked collection queries.',
      `/docs/v0/${loaderData?.page.slug ?? 'getting-started'}`,
    ),
  component: Documentation,
  pendingComponent: () => (
    <main id="main-content" className="not-found" role="status">
      Loading documentation…
    </main>
  ),
});

function Documentation() {
  const { page, navigation } = Route.useLoaderData();
  const navigate = useNavigate();
  const tree = {
    name: 'typed-natural-query',
    children: navigation.map((item) => ({
      type: 'page' as const,
      name: item.title,
      url: `/docs/v0/${item.slug}`,
      description: item.description,
    })),
  };

  function navigateContent(event: MouseEvent<HTMLDivElement>) {
    const anchor = event.target instanceof Element ? event.target.closest('a') : null;

    if (!anchor || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    const url = new URL(anchor.href);
    const slug = /^\/docs\/v0\/([^/]+)$/.exec(url.pathname)?.[1];

    if (url.origin === window.location.origin && slug) {
      event.preventDefault();
      void navigate({ to: '/docs/v0/$slug', params: { slug }, hash: url.hash.slice(1) });
    }
  }

  return (
    <RootProvider search={{ SearchDialog: DocsSearch }} theme={{ defaultTheme: 'dark', enableSystem: false }}>
      <div className="docs-shell">
        <DocsLayout
          tree={tree}
          slots={{ header: DocsMobileHeader }}
          nav={{
            title: (
              <span className="docs-label">
                DOCUMENTATION <PackageVersion />
              </span>
            ),
            url: '/docs/v0/getting-started',
          }}
          githubUrl="https://github.com/joeyfinkel/typed-natural-query"
          links={[{ text: 'Back to the idea', url: '/' }]}
        >
          <DocsPage key={page.slug} toc={page.headings.map((heading) => ({ title: heading.text, url: `#${heading.id}`, depth: 2 }))}>
            <div className="eyebrow docs-eyebrow">THE LIBRARY / {page.slug === 'reference' ? 'API REFERENCE' : 'LEARN'}</div>
            <DocsTitle>{page.title}</DocsTitle>
            <DocsDescription>{page.description}</DocsDescription>
            <DocsBody id="main-content" className="markdown-content" onClick={navigateContent}>
              <DocContent key={page.slug} html={page.html} />
            </DocsBody>
          </DocsPage>
        </DocsLayout>
      </div>
    </RootProvider>
  );
}
