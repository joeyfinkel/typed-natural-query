import { Link, useRouterState } from '@tanstack/react-router';

import { cn } from '../lib/cn';

export function SiteHeader() {
  const isDocs = useRouterState({ select: (state) => state.location.pathname.startsWith('/docs/') });

  return (
    <header className="site-header">
      <Link className="site-brand" to="/">
        <img src="/mark.svg" width="30" height="30" alt="" />
        typed-natural-query
      </Link>
      <nav aria-label="Main navigation">
        <Link to="/" hash="the-idea">
          The idea
        </Link>
        <Link to="/docs/v0/$slug" params={{ slug: 'getting-started' }} className={cn({ active: isDocs })}>
          Documentation
        </Link>
        <a href="https://github.com/joeyfinkel/typed-natural-query">GitHub ↗</a>
      </nav>
    </header>
  );
}
