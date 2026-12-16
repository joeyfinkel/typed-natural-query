import { useSpaciousLayout } from 'fumadocs-ui/layouts/spacious';

import { PackageVersion } from '../../components/package-version';

export function DocsMobileHeader() {
  const { slots } = useSpaciousLayout();
  const SearchTrigger = slots.searchTrigger && slots.searchTrigger.sm;

  return (
    <header id="nd-subnav" className="docs-mobile-tools">
      <span className="docs-label">
        DOCUMENTATION <PackageVersion />
      </span>
      {SearchTrigger ? <SearchTrigger hideIfDisabled /> : null}
    </header>
  );
}
