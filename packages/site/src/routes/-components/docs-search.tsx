import { useState } from 'react';

import {
  SearchDialog,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  SearchDialogClose,
} from 'fumadocs-ui/components/dialog/search';

import type { SharedProps } from 'fumadocs-ui/contexts/search';

import type { SortedResult } from 'fumadocs-core/search';

import pages from '../../generated/docs.json';

export function DocsSearch(props: SharedProps) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const results: SortedResult[] = pages
    .filter((page) => `${page.title} ${page.description} ${page.text}`.toLowerCase().includes(query))
    .map((page) => ({ id: page.slug, type: 'page', content: page.title, url: `/docs/v0/${page.slug}` }));

  return (
    <SearchDialog {...props} search={search} onSearchChange={setSearch}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogInput placeholder="Search documentation…" />
          <SearchDialogClose>Close</SearchDialogClose>
        </SearchDialogHeader>
        <SearchDialogList items={results} />
      </SearchDialogContent>
    </SearchDialog>
  );
}
