import { useSpaciousLayout } from 'fumadocs-ui/layouts/spacious';

export function DocsMobileHeader() {
  const { slots } = useSpaciousLayout();
  const SearchTrigger = slots.searchTrigger && slots.searchTrigger.sm;

  return (
    <header id="nd-subnav" className="docs-mobile-tools">
      <span className="docs-label">
        DOCUMENTATION <span>v0.3</span>
      </span>
      {SearchTrigger ? <SearchTrigger hideIfDisabled /> : null}
    </header>
  );
}
