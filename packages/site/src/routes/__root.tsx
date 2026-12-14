import { createRootRoute, HeadContent, Link, Outlet, Scripts, useRouterState } from '@tanstack/react-router';

import type { ReactNode } from 'react';

import styles from '../style.css?url';

import landingStyles from '../landing.css?url';

export const Route = createRootRoute({
  component: RootLayout,
  shellComponent: RootDocument,
  notFoundComponent: NotFound,
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'theme-color', content: '#101711' },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'stylesheet', href: landingStyles },
      { rel: 'icon', href: '/mark.svg', type: 'image/svg+xml' },
    ],
  }),
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootLayout() {
  const isDocs = useRouterState({ select: (state) => state.location.pathname.startsWith('/docs/') });

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {isDocs ? null : (
        <header className="site-header">
          <Link className="site-brand" to="/">
            <img src="/mark.svg" width="30" height="30" alt="" />
            typed-natural-query
          </Link>
          <nav aria-label="Main navigation">
            <Link to="/" hash="the-idea">
              The idea
            </Link>
            <Link to="/docs/v0/$slug" params={{ slug: 'getting-started' }}>
              Documentation
            </Link>
            <a href="https://github.com/joeyfinkel/typed-natural-query">GitHub ↗</a>
          </nav>
        </header>
      )}
      <Outlet />
      {isDocs ? null : (
        <footer className="site-footer">typed-natural-query · Open source · Built for the way you think about your data.</footer>
      )}
    </>
  );
}

function NotFound() {
  return (
    <main id="main-content" className="not-found">
      <h1>Page not found</h1>
      <p>That page does not exist.</p>
      <Link to="/docs/v0/$slug" params={{ slug: 'getting-started' }}>
        Read the getting started guide →
      </Link>
    </main>
  );
}
