import type { StandardSchemaV1 } from '@standard-schema/spec';

import { expect, expectTypeOf, it, vi } from 'vite-plus/test';

import { z } from 'zod';

import { defineQuery, QueryRegistrationError } from '../../src/index.js';

const partSchema = z.object({ id: z.number(), archived: z.boolean(), kind: z.enum(['web', 'backend']) });
type Part = z.output<typeof partSchema>;

it('infers the item shape and predicates from one schema configuration', () => {
  const parts = defineQuery({
    input: partSchema,
    extras: {
      open: (part) => {
        expectTypeOf(part).toEqualTypeOf<Part>();

        return !part.archived;
      },
    },
  });
  const item = { id: 1, archived: false, kind: 'web' as const, label: 'App' };
  const query = parts.on([item]);

  expect(query('first where open and id is $id?', { id: 1 })).toBe(item);
  expectTypeOf(query('first where open')).toEqualTypeOf<typeof item | undefined>();
});

it('checks schema shapes while preserving generic collection results', () => {
  const parts = defineQuery({ input: partSchema });

  function select<T extends Part>(items: readonly T[]) {
    const selected = parts.on(items)('where kind is web');

    expectTypeOf(selected).toEqualTypeOf<T[]>();

    return selected;
  }

  expect(select([{ id: 1, archived: false, kind: 'web', label: 'App' }])).toHaveLength(1);
});

it('uses schema output types without parsing or transforming collection rows', () => {
  const validate = vi.fn(() => {
    throw new Error('Schema validation must be explicit.');
  });
  const input: StandardSchemaV1<unknown, { id: number }> = { '~standard': { version: 1, vendor: 'test', validate } };
  const item = { id: 2 };

  expect(defineQuery({ input }).on([item])('first where id is 2')).toBe(item);
  expect(validate).not.toHaveBeenCalled();

  const transformed = z.object({ id: z.string() }).transform((value) => ({ id: Number(value.id) }));

  expect(defineQuery({ input: transformed }).on([item])('first where id is 2')).toBe(item);
});

it('rejects malformed schema configurations at runtime', () => {
  for (const input of [null, {}, { '~standard': { version: 2, vendor: 'test', validate: () => ({ value: {} }) } }]) {
    expect(() => Reflect.apply(defineQuery, undefined, [{ input }])).toThrow(QueryRegistrationError);
  }
});

/** Compile-only negative contracts for the schema overload. */
function checkSchemaContracts(optionalExtras: { open?: (part: Part) => boolean }) {
  const parts = defineQuery({ input: partSchema });

  // @ts-expect-error Collections must satisfy the schema output shape.
  parts.on([{ id: 'wrong' }]);
  // @ts-expect-error Schema outputs must be object items.
  defineQuery({ input: z.string() });
  // @ts-expect-error Query parameters retain schema-derived field types.
  parts.on([])('where id is $id', { id: 'wrong' });
  // @ts-expect-error Optional predicates are not guaranteed vocabulary.
  defineQuery({ input: partSchema, extras: optionalExtras }).on([])('where open');
}
