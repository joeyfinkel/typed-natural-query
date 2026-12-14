import { expectTypeOf } from 'vite-plus/test';

import { createQuery, type QueryParameters, type QueryResult } from '../../src/index.js';

interface Part {
  id: number;
  kind: 'web' | 'backend';
  archived: boolean;
}

/** Compile-only public contracts for both source-selection forms. */
export function verifyBoundContracts(parts: Part[], suffix: string, extraKeys: { id: number; a: true } | { id: number; b: true }) {
  const query = createQuery(parts, { extras: { open: (part) => !part.archived } });
  const queries = createQuery({
    part: { collection: parts, extras: { open: (part) => !part.archived } },
    person: { collection: parts, plural: 'people' },
    user: [{ role: 'admin' as const }],
  });

  query('where open and kind is web');
  query('first where id is $id', { id: 1 });
  queries.parts('none where not open');
  queries.people('all');
  queries.users('where role is admin');
  const literal = ' where id is $id';

  expectTypeOf(query(`first${literal}`, { id: 1 })).toEqualTypeOf<Part | undefined>();
  expectTypeOf<QueryParameters<typeof parts, 'where id is $id'>>().toEqualTypeOf<Record<'id', number>>();
  expectTypeOf<QueryResult<typeof parts, 'all' | 'first'>>().toEqualTypeOf<Part[] | Part | undefined>();
  // @ts-expect-error sources are selected outside the string
  query('parts where open');
  // @ts-expect-error registry form exposes functions rather than an ambiguous callable
  queries('where open');
  // @ts-expect-error only plural accessors are exposed
  queries.part('where open');
  // @ts-expect-error explicit plural overrides replace the default accessor
  queries.persons('all');
  // @ts-expect-error vocabulary stays with the selected source
  queries.users('where open');
  // @ts-expect-error fields stay with the selected source
  queries.parts('where role is admin');
  // @ts-expect-error a where clause must be complete
  query('where');
  // @ts-expect-error empty input is an editing state, not an executable query
  query('');
  // @ts-expect-error no source-free 'no' operation
  query('no where open');
  // @ts-expect-error typed finite field values
  query('where kind is weeb');
  // @ts-expect-error required parameter object
  query('where id is $id');
  // @ts-expect-error numeric field parameter
  query('where id is $id', { id: 'wrong' });
  // @ts-expect-error no argument without parameters
  query('where open', {});
  // @ts-expect-error union parameter objects cannot hide extra keys
  query('where id is $id', extraKeys);
  // @ts-expect-error unresolved template fragments remain unsafe
  query(`where open${suffix}`);
  // @ts-expect-error an unresolved operation suffix must not hide clauses or parameters
  query(`all${suffix}`);
  // @ts-expect-error returned predicates must be boolean
  createQuery(parts, { extras: { wrong: (part) => part.id } });
  const ambiguousPlural = parts.length ? ('people' as const) : ('persons' as const);
  // @ts-expect-error a registry accessor must have one definite name
  createQuery({ person: { collection: parts, plural: ambiguousPlural } });
  const optionalPlural: { collection: Part[]; plural?: 'people' } = { collection: parts };
  // @ts-expect-error optional naming metadata must be narrowed before deriving accessors
  createQuery({ person: optionalPlural });
}
