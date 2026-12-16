import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { createQuery } from '../src/index.js';

interface Part {
  id: string;
  archived: boolean;
  kind: 'web' | 'backend';
  name: string;
  priority: 1 | 2 | 3;
  tags: readonly ('featured' | 'internal')[];
  owner?: string | null;
}

const parts: Part[] = [
  {
    id: 'one',
    archived: false,
    kind: 'web',
    name: 'web and api',
    priority: 3,
    tags: ['featured'],
    owner: null,
  },
  {
    id: 'two',
    archived: false,
    kind: 'backend',
    name: 'api',
    priority: 2,
    tags: [],
  },
  {
    id: 'three',
    archived: true,
    kind: 'web',
    name: '$id',
    priority: 1,
    tags: ['internal'],
    owner: 'Ada',
  },
];
const configuration = {
  sources: {
    part: {
      collection: parts,
      extras: { open: (part: Part) => !part.archived },
    },
    user: [{ role: 'admin' as const }],
  },
};
const query = createQuery(configuration);

describe('pipeline filtering and selection through the public factory', () => {
  it('offers selection on the same predicate-configured source', () => {
    const selected = query('parts where open select id, kind');

    expectTypeOf(selected).toEqualTypeOf<{ id: string; kind: 'web' | 'backend' }[]>();
    expect(selected).toEqual([
      { id: 'one', kind: 'web' },
      { id: 'two', kind: 'backend' },
    ]);
    expect(query.parts.where('open').select('id, kind').run()).toEqual(selected);
    expect(query.parts('parts where open select id, kind')).toEqual(selected);
  });

  it('can filter source rows with predicates before selecting and filtering aliases', () => {
    expect(query("parts where open where kind = 'web' select id, name as title")).toEqual([{ id: 'one', title: 'web and api' }]);
    expect(query('parts where not open select id')).toEqual([{ id: 'three' }]);
    expect(query('parts select id')).toEqual(parts.map(({ id }) => ({ id })));
  });
});
