import { expect, expectTypeOf, it, vi } from 'vite-plus/test';

import { z } from 'zod';

import { createQuery, defineQuery, QueryParameterError, QuerySyntaxError } from '../../src/index.js';

import * as parser from '../../src/runtime/parse.js';

const input = z.object({ id: z.number(), archived: z.boolean(), kind: z.enum(['web', 'backend']) });
type Part = z.output<typeof input>;
const definition = defineQuery({ input, extras: { open: (part) => !part.archived } });
const parts = [
  { id: 1, archived: false, kind: 'web' as const, label: 'App' },
  { id: 2, archived: true, kind: 'web' as const, label: 'Archived' },
  { id: 3, archived: false, kind: 'backend' as const, label: 'Backend' },
];

it('returns immutable query functions that refine earlier conditions', () => {
  const open = definition.build('first where open');
  const web = open('and kind is web');
  const backend = open('and kind is backend');
  const selected = web('and id is $id?');

  expect(web(parts)).toBe(parts[0]);
  expect(backend(parts)).toBe(parts[2]);
  expect(open(parts)).toBe(parts[0]);
  expect(selected(parts)).toBe(parts[0]);
  expect(selected(parts, { id: 3 })).toBeUndefined();
  expect(selected(parts, { id: 1 })).toBe(parts[0]);
  expect(web(parts.slice(1))).toBeUndefined();
  expectTypeOf(web(parts)).toEqualTypeOf<(typeof parts)[number] | undefined>();
  expect(definition.build('  first where open  ')('  and kind is web  ')(parts)).toBe(parts[0]);
});

it('fixes all four result operations when preparing the expression', () => {
  const all = definition.build('where open');
  const first = definition.build('first');
  const any = definition.build('any where open');
  const none = definition.build('none where open');

  expect(all(parts)).toEqual([parts[0], parts[2]]);
  expect(first('where kind is backend')(parts)).toBe(parts[2]);
  expect(any(parts)).toBe(true);
  expect(none([])).toBe(true);
  expectTypeOf(all(parts)).toEqualTypeOf<(typeof parts)[number][]>();
  expectTypeOf(any(parts)).toEqualTypeOf<boolean>();
});

it('infers parameters across refinements and rejects invalid terminal arguments', () => {
  const selected = definition.build('first where kind is $kind')('and id is $id?');

  expect(selected(parts, { kind: 'web' })).toBe(parts[0]);
  expect(selected(parts, { kind: 'web', id: 2 })).toBe(parts[1]);
  expect(() => Reflect.apply(selected, undefined, [parts])).toThrow(QueryParameterError);
});

it('supports bound sources and registry accessors with execution-time getters', () => {
  let current = parts;
  const query = createQuery(() => current, { extras: { open: (part) => !part.archived } });
  const registry = createQuery({ part: { collection: () => current, extras: { open: (part) => !part.archived } } });
  const selected = query.build('first where open')('and id is $id');

  expect(selected({ id: 1 })).toBe(parts[0]);
  expect(registry.parts.build('where not open')()).toEqual([parts[1]]);
  current = [];
  expect(selected({ id: 1 })).toBeUndefined();
  expect(query.build('none')()).toBe(true);
});

it('dispatches execution arguments according to whether collection data is already bound', () => {
  const reusable = definition.build('first where kind is web');
  const bound = definition.on(parts).build('first where kind is web');
  const required = bound('and id is $id');
  const optional = bound('and id is $id?');

  expect(reusable(parts)).toBe(parts[0]);
  expect(reusable(() => parts)).toBe(parts[0]);
  expect(bound()).toBe(parts[0]);
  expect(required({ id: 2 })).toBe(parts[1]);
  expect(optional()).toBe(parts[0]);
  expect(optional({ id: 2 })).toBe(parts[1]);
  expect(required('and not open')({ id: 2 })).toBe(parts[1]);
  expect(() => Reflect.apply(required, undefined, [])).toThrow(QueryParameterError);
  expect(() => Reflect.apply(reusable, undefined, ['and open', parts])).toThrow(QuerySyntaxError);
});

it('preserves generic collection subtypes without passing data during preparation', () => {
  const web = definition.build('first where kind is web');
  const getter = vi.fn(() => parts);

  function select<T extends Part>(items: readonly T[]): T | undefined {
    return web(items);
  }

  expect(getter).not.toHaveBeenCalled();
  expect(web(getter)).toBe(parts[0]);
  expect(getter).toHaveBeenCalledTimes(1);
  expect(select(parts)).toBe(parts[0]);
});

it('parses a prepared query and its refinement once, then executes without parsing again', () => {
  const parse = vi.spyOn(parser, 'parseQuery');

  try {
    const fresh = defineQuery({ input, extras: { open: (part) => !part.archived } });
    const base = fresh.build('first where open');
    const refined = base('and kind is web');

    expect(parse).toHaveBeenCalledTimes(2);
    base(parts);
    refined(parts);
    refined(parts.slice(1));
    fresh.build('first where open')(parts);
    fresh.on(parts)('first where open');
    expect(parse).toHaveBeenCalledTimes(2);
  } finally {
    parse.mockRestore();
  }
});

it('keeps caller-facing accumulated expressions in errors', () => {
  const base = definition.build('first where open');

  expect(() => Reflect.apply(base, undefined, ['and kind is'])).toThrow(QuerySyntaxError);
  expect(() => Reflect.apply(base, undefined, ['and kind is'])).toThrow('first where open and kind is');
  expect(() => Reflect.apply(base, undefined, ['first where kind is web'])).toThrow(QuerySyntaxError);
});

it('preserves significant non-ASCII characters when refining string operands', () => {
  const query = createQuery([
    { label: 'web\u00a0', active: true },
    { label: 'web', active: true },
  ]);
  const base = query.build('first where label is web\u00a0');

  expect(base()?.label).toBe('web\u00a0');
  expect(base('and active is true')()?.label).toBe('web\u00a0');
});
