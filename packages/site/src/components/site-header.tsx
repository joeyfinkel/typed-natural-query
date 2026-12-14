import { Link, useRouterState } from '@tanstack/react-router';

import { cn } from '../lib/cn';

import { ArrowUpRightIcon } from './arrow-up-right-icon';

import { BrandMark } from './brand-mark';

import { SiteMenu } from './site-menu';

export function SiteHeader() {
  const isDocs = useRouterState({ select: (state) => state.location.pathname.startsWith('/docs/') });

  return (
    <header className="site-header">
      <Link className="site-brand" to="/">
        <BrandMark />
        typed-natural-query
      </Link>
      <nav className="desktop-navigation" aria-label="Main navigation">
        <Link to="/" hash="the-idea">
          The idea
        </Link>
        <Link to="/docs/v0/$slug" params={{ slug: 'getting-started' }} className={cn({ active: isDocs })}>
          Documentation
        </Link>
        <a href="https://github.com/joeyfinkel/typed-natural-query">
          GitHub <ArrowUpRightIcon />
        </a>
      </nav>
      <SiteMenu />
    </header>
  );
}
