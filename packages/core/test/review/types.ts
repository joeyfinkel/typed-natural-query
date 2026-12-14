import { expectTypeOf } from 'vite-plus/test';

import { createContextQuery as createQuery } from '../helpers/context-query.js';

import type { CheckedQuery, QueryParameters, QueryResult } from '../../src/types/query.js';

import type { IsConcrete } from '../../src/types/syntax.js';

interface Item {
  id: number;
  label: string;
  priority: -2 | 0 | 1 | 2;
  tags: readonly [];
}

/** Compiled, never executed: keeps negative call contracts checked by the project typecheck. */
export function verifyReviewContracts(
  suffix: string,
  numeric: number,
  whole: bigint,
  surplus: { id: number; a: string } | { id: number; b: string },
) {
  const items: Item[] = [];
  const query = createQuery({ item: items });

  // @ts-expect-error unresolved suffix must not be mistaken for the end of the query
  query(`items${suffix}`);
  // @ts-expect-error widened operand fragments can conceal additional clauses
  query(`items where label is pre${suffix}`);
  // @ts-expect-error quoted widened operands are still not fully known expressions
  query(`items where label is "${suffix}"`);
  // @ts-expect-error numeric template placeholders must be passed as parameters
  query(`items where id is ${numeric}`);
  // @ts-expect-error bigint placeholders are not fully literal query text
  query(`items where label is ${whole}`);
  // @ts-expect-error unresolved fragments in the middle of a query are unsafe too
  query(`items${suffix} where id is 1`);
  // @ts-expect-error union members cannot hide surplus parameter keys
  query('items where id is $id', surplus);
  // @ts-expect-error an empty tuple's membership operator still requires an operand
  query('items where tags contains');
  // @ts-expect-error negative membership still requires an operand
  query('items where tags does not contain');

  const literalSuffix = ' where id is $id';
  const literalNumber = 1;

  expectTypeOf(query(`items${literalSuffix}`, { id: 1 })).toEqualTypeOf<Item[]>();
  expectTypeOf(query(`items where id is ${literalNumber}`)).toEqualTypeOf<Item[]>();
  query('items where priority is 1.0');
  query('items where priority is 2.000');
  query('items where priority is -2.00');
  query('items where priority is -0.0');
  query('items where tags is empty');
  const fractions = createQuery({ item: [{ priority: 1.25 as const }] });

  fractions('items where priority is 1.2500');

  const patternExtras: Record<`rule_${string}`, (item: Item) => boolean> = { rule_real: () => true };
  const patterned = createQuery({ item: { collection: items, extras: patternExtras } });

  // @ts-expect-error a template-key index signature does not enumerate the registered extras
  patterned('items where rule_invented');
  const numericExtras: Record<`rule_${number}`, (item: Item) => boolean> = { rule_1: () => true };
  const numericVocabulary = createQuery({ item: { collection: items, extras: numericExtras } });

  // @ts-expect-error numeric index patterns are not concrete registered vocabulary either
  numericVocabulary('items where rule_999');

  const collision = createQuery({ item: { collection: items, extras: { id: (item) => item.id > 0 } } });

  collision('items where id');
  collision('items where id is 1');
  collision('items where id is $id', { id: 1 });

  type Context = { item: Item[]; user: { role: string }[] };

  expectTypeOf<CheckedQuery<Context, `items${string}`>>().toEqualTypeOf<never>();
  expectTypeOf<QueryParameters<Context, `items${string}`>>().toEqualTypeOf<{}>();
  expectTypeOf<QueryResult<Context, `items${string}`>>().toEqualTypeOf<never>();
  expectTypeOf<IsConcrete<`items${string}`>>().toEqualTypeOf<false>();
  expectTypeOf<IsConcrete<`items${number}`>>().toEqualTypeOf<false>();
  expectTypeOf<IsConcrete<`items${bigint}`>>().toEqualTypeOf<false>();
  expectTypeOf<IsConcrete<Lowercase<string>>>().toEqualTypeOf<false>();
  expectTypeOf<IsConcrete<'items where id is 1'>>().toEqualTypeOf<true>();
  expectTypeOf<QueryResult<Context, 'items' | 'users'>>().toEqualTypeOf<Item[] | { role: string }[]>();
  expectTypeOf<QueryResult<Context, 'first item' | 'any users'>>().toEqualTypeOf<Item | undefined | boolean>();
}
