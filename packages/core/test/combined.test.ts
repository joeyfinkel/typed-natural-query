import { expect, expectTypeOf, it } from 'vite-plus/test';

import { createQuery } from '../src/index.js';

it('keeps named and bound queries on the same registered function', () => {
  const parts = [
    { id: 1, archived: false },
    { id: 2, archived: true },
  ];
  const query = createQuery({ part: { collection: parts, extras: { open: (part) => !part.archived } } });

  expectTypeOf(query('parts where open')).toEqualTypeOf<typeof parts>();
  expectTypeOf(query('first part where open')).toEqualTypeOf<(typeof parts)[number] | undefined>();
  expectTypeOf(query('any parts where open')).toEqualTypeOf<boolean>();
  expectTypeOf(query('no parts where open')).toEqualTypeOf<boolean>();
  expect(query('parts where open')).toEqual(query.parts('where open'));
  expect(query('first part where id is $id', { id: 2 })).toEqual(query.parts('first where id is $id', { id: 2 }));
  expect(query('any parts where open')).toBe(query.parts('any where open'));
  expect(query('no parts where open')).toBe(query.parts('none where open'));
});

/** Compile-only parity checks for the two public call forms. */
export function verifyCombinedQueries() {
  const query = createQuery({ part: [{ id: 1 }], user: [{ role: 'admin' as const }] });

  // @ts-expect-error named calls retain subject-specific field validation
  query('parts where role is admin');
  // @ts-expect-error named calls require correctly typed parameters
  query('parts where id is $id', { id: 'wrong' });
  // @ts-expect-error named calls do not accept arguments without parameters
  query('parts', {});
  // @ts-expect-error a subject is required on the registered query
  query('where id is 1');
}
