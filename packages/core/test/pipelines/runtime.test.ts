import { expect, expectTypeOf, it } from 'vite-plus/test';

import { z } from 'zod';

import {
  createQuery,
  defineQuery,
  QueryEvaluationError,
  QueryParameterError,
  QueryRegistrationError,
  QuerySyntaxError,
} from '../../src/index.js';

import { createQueryDevtools } from '../../src/devtools/index.js';

interface Part {
  id: number;
  kind: 'web' | 'backend';
  archived: boolean;
}

const items: Part[] = [
  { id: 1, kind: 'web', archived: false },
  { id: 2, kind: 'backend', archived: true },
  { id: 3, kind: 'web', archived: false },
];
const definition = defineQuery<Part>()();
const expression = 'select id, kind, archived as hidden where hidden = $hidden select id, kind';

it('executes trailing string terminals with the same shape and options as prepared methods', () => {
  const query = createQuery({ collection: items });
  const options = { where: { minimum: 1 } };
  const text = 'where id > $minimum select id';

  expect(query(`${text} first`, options)).toEqual({ id: 2 });
  expect(query(`${text} any`, options)).toBe(true);
  expect(query(`${text} none`, options)).toBe(false);
  expect(query(`${text} all`, options)).toEqual([{ id: 2 }, { id: 3 }]);
  expect(query.build(`${text} first`).run(options)).toEqual(query.build(text).first().run(options));
  expect(query.where('id > $minimum')('select id first').run(options)).toEqual({ id: 2 });
  expect(query.select('id')('first').run()).toEqual({ id: 1 });
  expect(definition.build('select id first').run(items)).toEqual({ id: 1 });
  expect(definition.build('first where id > 0')('where id = 2').run(items)).toBe(items[1]);
  const registry = createQuery({ sources: { part: items } });

  expect(registry('parts select id first')).toEqual({ id: 1 });
  expect(registry.parts('parts select id first')).toEqual({ id: 1 });
  const terminal = query.build('select id first');

  expect(Object.hasOwn(terminal, 'select')).toBe(false);
  expect(() => Reflect.apply(terminal, undefined, ['where id = 1'])).toThrow(QuerySyntaxError);

  for (const invalid of ['select id first where id = 1', 'first select id first', 'select id first none']) {
    expect(() => Reflect.apply(query, undefined, [invalid])).toThrow(QuerySyntaxError);
  }

  expect(() => Reflect.apply(query.build('first where id > 0'), undefined, ['select id none'])).toThrow(QuerySyntaxError);
  expect(() => Reflect.apply(query.select, undefined, ['id first'])).toThrow(QuerySyntaxError);
  expect(() => Reflect.apply(query.where, undefined, ['id > 0 first'])).toThrow(QuerySyntaxError);
  const empty = createQuery({ collection: [] as Part[] });

  expect(empty('select id first')).toBeUndefined();
  expect(empty('select id any')).toBe(false);
  expect(empty('select id none')).toBe(true);
  expect(query.build('where id > $id? select id first').run(undefined)).toEqual({ id: 1 });
  const failing = createQuery({
    collection: items,
    extras: {
      valid: (part) => {
        if (part.id === 2) {
          throw new Error('Later row failed');
        }

        return true;
      },
    },
  });

  expect(() => failing('where valid select id first')).toThrow(QueryEvaluationError);
  const store = createQueryDevtools({ enabled: true });
  const observed = store.run(() => createQuery({ collection: items }).build('select id first'));

  observed.run();
  expect(store.getSnapshot().executions[0]?.expression).toBe('select id first');
  store.dispose();
});

it('filters scalar fields against typed membership lists across query forms', () => {
  const query = createQuery({ collection: items });
  const options = { where: { kinds: ['web'] as const } };

  expect(query('where kind in $kinds select id', options)).toEqual([{ id: 1 }, { id: 3 }]);
  expect(query.where('kind in $kinds').select('id').run(options)).toEqual([{ id: 1 }, { id: 3 }]);
  expect(query('where kind in $kinds', { where: { kinds: [] } })).toEqual([]);
  expect(query('select kind as category where category in $kinds', options)).toEqual([{ category: 'web' }, { category: 'web' }]);
  expect(query.where('id > 1')('and kind in $kinds').run(options)).toEqual([items[2]]);
  expect(query.where('kind in $kinds?').run()).toEqual(items);
  expect(query.where('kind in $value? and kind = $value?').run()).toEqual(items);
  expect(query.where('kind in $kinds?').run({ where: { kinds: undefined } })).toEqual(items);
  expect(definition.where('kind in $kinds').run(items, options)).toEqual([items[0], items[2]]);
  const registry = createQuery({ sources: { part: items } });

  expect(registry('parts where kind in $kinds', options)).toEqual([items[0], items[2]]);
  expect(registry.parts('first part where kind in $kinds', options)).toBe(items[0]);
  const nullish = createQuery({ collection: [{ value: null }, { value: undefined }, { value: 0 }, { value: '0' }] });

  expect(nullish('where value in $values', { where: { values: [null, undefined, 0] } })).toEqual([
    { value: null },
    { value: undefined },
    { value: 0 },
  ]);

  for (const values of [null, 'web', [new Date()], new Array(1)]) {
    expect(() => Reflect.apply(query, undefined, ['where kind in $kinds', { where: { kinds: values } }])).toThrow(QueryParameterError);
  }

  expect(() => Reflect.apply(query, undefined, ["where kind in 'web'"])).toThrow(QuerySyntaxError);
  expect(() => Reflect.apply(query, undefined, ['where kind in $value and kind = $value', { where: { value: ['web'] } }])).toThrow(
    QueryParameterError,
  );
});

it('snapshots membership arrays before reading a changing source', () => {
  const kinds: ('web' | 'backend')[] = ['web'];
  const query = createQuery({
    collection: () => {
      kinds[0] = 'backend';

      return items;
    },
  });

  expect(query('where kind in $kinds', { where: { kinds } })).toEqual([items[0], items[2]]);
});

it('continues only the preceding filter with immutable conjunctions', () => {
  const query = createQuery({ collection: items, extras: { open: (part) => !part.archived } });
  const base = query.build('where open');
  const web = base('and kind = $kind').select('id');

  expect(web.run({ where: { kind: 'web' } })).toEqual([{ id: 1 }, { id: 3 }]);
  expect(base.run()).toEqual([items[0], items[2]]);
  expect(query("where open and kind = 'web' select id")).toEqual([{ id: 1 }, { id: 3 }]);
  expect(query.where("open and kind = 'web'").select('id').run()).toEqual([{ id: 1 }, { id: 3 }]);
  expect(query('select id, kind where id > $minimum and kind = $kind?', { where: { minimum: 0 } })).toEqual(
    items.map(({ id, kind }) => ({ id, kind })),
  );
  expect(definition.build('first where id > 0')('and id = 3').run(items)).toBe(items[2]);
  const registry = createQuery({ sources: { part: items } });

  expect(registry("parts where id > 0 and kind = 'web' select id")).toEqual([{ id: 1 }, { id: 3 }]);
  expect(registry.parts.where('id > 0')('and id = 1').run()).toEqual([items[0]]);

  for (const expression of ['and id = 1', 'select id and id = 1', 'where id > 0 select id and id = 1', 'where id > 0 and']) {
    expect(() => Reflect.apply(query, undefined, [expression])).toThrow(QuerySyntaxError);
  }

  expect(() => Reflect.apply(base.select('id'), undefined, ['and id = 1'])).toThrow(QuerySyntaxError);
  expect(() => Reflect.apply(base('first'), undefined, ['and id = 1'])).toThrow(QuerySyntaxError);
  expect(createQuery({ collection: [{ label: 'and' }] })("where label = 'and' and label = 'and'")).toEqual([{ label: 'and' }]);
});

it('evaluates conjunctions per row while keeping distinct where stages eager', () => {
  const calls: string[] = [];
  const query = createQuery({
    collection: items,
    extras: {
      one: (part) => {
        calls.push(`one:${part.id}`);

        return part.id !== 2;
      },
      two: (part) => {
        calls.push(`two:${part.id}`);

        return true;
      },
    },
  });
  const base = query.build('where one');

  expect(base('and two').first().run()).toBe(items[0]);
  expect(calls).toEqual(['one:1', 'two:1', 'one:2', 'one:3', 'two:3']);
  calls.length = 0;
  base.where('two').run();
  expect(calls).toEqual(['one:1', 'one:2', 'one:3', 'two:1', 'two:3']);
  calls.length = 0;
  base('and two')('and id = 1').run();
  expect(calls).toEqual(['one:1', 'two:1', 'one:2', 'one:3', 'two:3']);
});

it('evaluates nested coalesce lazily and preserves falsy values and projected aliases', () => {
  const rows: { value: string | number | boolean | null | undefined }[] = [
    { value: null },
    { value: undefined },
    { value: '' },
    { value: 0 },
    { value: false },
  ];
  const query = createQuery({ collection: rows });
  const expected = [{ label: 'fallback' }, { label: 'fallback' }, { label: '' }, { label: 0 }, { label: false }];

  expect(query('select coalesce(value, coalesce(null, $fallback)) as label', { select: { fallback: 'fallback' } })).toEqual(expected);
  expect(query.select('coalesce(value, $fallback) as label').run({ select: { fallback: 'fallback' } })).toEqual(expected);
  expect(
    query("select coalesce(value, 'fallback') as label where label = $label select label as title", { where: { label: 'fallback' } }),
  ).toEqual([{ title: 'fallback' }, { title: 'fallback' }]);
  expect(query('select coalesce(null, undefined) as value')).toEqual(rows.map(() => ({ value: undefined })));
  const lazy = createQuery({
    collection: [
      {
        value: 'present',
        get fallback(): string {
          throw new Error('must not read');
        },
      },
    ],
  });

  expect(lazy('select coalesce(value, fallback) as value')).toEqual([{ value: 'present' }]);

  for (const expression of [
    'select coalesce(value) as x',
    'select coalesce(value, ) as x',
    'select coalesce(value, null as x',
    'select unknown(value, null) as x',
    'select coalesce(value, $x?) as x',
  ]) {
    expect(() => Reflect.apply(query, undefined, [expression])).toThrow(QuerySyntaxError);
  }
});

it('shares coalesce across reusable definitions and registry entry points', () => {
  const rows: { name: string | null }[] = [{ name: null }, { name: 'Ada' }];
  const registry = createQuery({ sources: { person: { collection: rows, plural: 'people' } } });
  const definition = defineQuery<{ name: string | null }>()();
  const options = { select: { fallback: 'Unknown' } };
  const expected = [{ title: 'Unknown' }, { title: 'Ada' }];

  expect(registry('people select coalesce(name, $fallback) as title', options)).toEqual(expected);
  expect(registry.people.select('coalesce(name, $fallback) as title').run(options)).toEqual(expected);
  expect(definition.select('coalesce(name, $fallback) as title').on(rows).run(options)).toEqual(expected);
  expect(createQuery({ collection: [{ where: null }] })('select coalesce("where", \'select, )\') as title')).toEqual([
    { title: 'select, )' },
  ]);
  const empty = createQuery({ collection: [] as { name: string | null }[] });

  expect(() => Reflect.apply(empty, undefined, ['select coalesce(name, $fallback) as title'])).toThrow(QueryParameterError);
  expect(() => Reflect.apply(empty.select('name'), undefined, ['select coalesce(missing, null) as title'])).toThrow(QuerySyntaxError);
});

it('keeps fluent stage bodies independent of other source aliases', () => {
  const query = createQuery({ sources: { part: items, other: { collection: items, plural: 'select' } } });

  expect(query.parts.select('id').run()).toEqual(items.map(({ id }) => ({ id })));
});

it('accepts forwarded undefined options only when execution values are optional', () => {
  const query = createQuery({ collection: items });
  const optional = query.where('id = $id?');

  expect(optional.run(undefined)).toEqual(items);
  expect(optional.first()(undefined)).toBe(items[0]);
  expect(optional.any().run(undefined)).toBe(true);
  expect(optional.none().run(undefined)).toBe(false);
  expect(definition.where('id = $id?').run(items, undefined)).toEqual(items);
  expect(() => Reflect.apply(query.where('id = $id').run, undefined, [undefined])).toThrow(QueryParameterError);
  expect(() => Reflect.apply(query.select('id').run, undefined, [undefined])).toThrow(QueryParameterError);
  expect(() => Reflect.apply(optional.run, undefined, [null])).toThrow(QueryParameterError);
});

it('shares source predicates across bindings and definitions and rejects them after projection', () => {
  let calls = 0;
  const extras = {
    open: (part: Part) => {
      calls++;

      return !part.archived;
    },
  };
  const query = createQuery({ collection: items, extras });
  const reusable = defineQuery<Part>()({ extras });
  const schema = defineQuery({ input: z.object({ id: z.number(), kind: z.enum(['web', 'backend']), archived: z.boolean() }), extras });

  expect(calls).toBe(0);
  expect(query('where open select id')).toEqual([{ id: 1 }, { id: 3 }]);
  expect(calls).toBe(items.length);
  expect(reusable.where('open').select('id').on(items).run()).toEqual([{ id: 1 }, { id: 3 }]);
  expect(schema.where('not open').select('id').on(items).run()).toEqual([{ id: 2 }]);
  expect(() => Reflect.apply(query, undefined, ['select id where open'])).toThrow(QuerySyntaxError);
  const failing = createQuery({
    collection: items,
    extras: {
      broken: () => {
        throw new Error('predicate failure');
      },
    },
  });

  expect(() => failing('where broken select id')).toThrow(QueryEvaluationError);
});

it('shares ordered stages across direct, schema, reusable, registry and callable/fluent forms', () => {
  const expected = [
    { id: 1, kind: 'web' },
    { id: 3, kind: 'web' },
  ];
  const options = { where: { hidden: false } };
  const bound = createQuery({ collection: items });
  const configured = createQuery({ collection: items });
  const schema = defineQuery({
    input: z.object({
      id: z.number(),
      kind: z.enum(['web', 'backend']),
      archived: z.boolean(),
    }),
  });
  const registry = createQuery({ sources: { part: items } });
  const custom = createQuery({ sources: { part: { collection: items, plural: 'components' } } });
  const prepared = definition.build('select id, kind, archived as hidden')('where hidden = $hidden')('select id, kind');
  const fluent = definition.select('id, kind, archived as hidden').where('hidden = $hidden').select('id, kind');

  expect(bound(expression, options)).toEqual(expected);
  expect(configured(expression, options)).toEqual(expected);
  expect(schema.on(items)(expression, options)).toEqual(expected);
  expect(definition.on(items)(expression, options)).toEqual(expected);
  expect(registry.parts(expression, options)).toEqual(expected);
  expect(registry(`parts ${expression}`, options)).toEqual(expected);
  expect(custom(`components ${expression}`, options)).toEqual(expected);
  expect(prepared(items, options)).toEqual(expected);
  expect(fluent.run(() => items, options)).toEqual(expected);
  expect(bound.build(expression)(options)).toEqual(expected);
  expect(bound.select('id, kind, archived as hidden').where('hidden = $hidden').select('id, kind').run(options)).toEqual(expected);
  expect(definition.build(expression)([], options)).toEqual([]);
});

it('uses one configuration shape for named queries and bound fluent selection', () => {
  const users = [
    { id: 1, name: 'John Doe' },
    { id: 2, name: 'Jane Doe' },
  ];
  const queries = createQuery({ sources: { user: users } });

  expect(queries('users where name = $name', { where: { name: 'John Doe' } })).toEqual([users[0]]);
  expect(queries.users.select('id, name').run()).toEqual(users);
  expect(queries.users('select name')).toEqual([{ name: 'John Doe' }, { name: 'Jane Doe' }]);
});

it('retains immutable branches, original row subtypes and independent parameter namespaces', () => {
  const base = definition.select('id, $label as label');
  const filtered = base.where('label = $expected');
  const numeric = base.where('label > $minimum');
  const named = filtered.run(items, {
    select: { label: 'app' },
    where: { expected: 'app' },
  });

  expectTypeOf(named).toEqualTypeOf<{ id: number; label: 'app' }[]>();
  expect(named).toEqual(items.map(({ id }) => ({ id, label: 'app' })));
  expect(numeric.run(items, { select: { label: 3 }, where: { minimum: 2 } })).toHaveLength(3);
  expect(base.run(items, { select: { label: 'still independent' } })).toHaveLength(3);
  expect(
    definition
      .select('id, $id as label')
      .where('id = $id')
      .run(items, { select: { id: 'text' }, where: { id: 1 } }),
  ).toEqual([{ id: 1, label: 'text' }]);
  const extended = items.map((item) => ({ ...item, extra: true }));
  const rows = definition.where('id > $minimum').run(extended, { where: { minimum: 1 } });

  expectTypeOf(rows).toEqualTypeOf<typeof extended>();
  expectTypeOf(
    definition
      .on(extended)
      .where('id > $minimum')
      .run({ where: { minimum: 1 } }),
  ).toEqualTypeOf<typeof extended>();
  expect(rows[0]).toBe(extended[1]);
  expect(rows).not.toBe(extended);
  expect(items).toEqual([
    { id: 1, kind: 'web', archived: false },
    { id: 2, kind: 'backend', archived: true },
    { id: 3, kind: 'web', archived: false },
  ]);
});

it('evaluates scalar literals without interpreting markers, commas or keywords inside text', () => {
  const query = createQuery({ collection: items });
  const rows = query(
    "select id, archived as hidden where hidden = false select id, 'where, select $notAParameter' as title, null as empty, 0 as zero",
  );

  expectTypeOf(rows).toEqualTypeOf<
    {
      id: number;
      title: 'where, select $notAParameter';
      empty: null;
      zero: 0;
    }[]
  >();
  expect(rows).toEqual(
    [1, 3].map((id) => ({
      id,
      title: 'where, select $notAParameter',
      empty: null,
      zero: 0,
    })),
  );
  expect(query.where('id > 1').select('id').run()).toEqual([{ id: 2 }, { id: 3 }]);
  expect(query("where kind = 'web' select id")).toEqual([{ id: 1 }, { id: 3 }]);
  const nullable = createQuery({ collection: [{ value: null }, { value: undefined }] });

  expect(nullable('where value = undefined')).toEqual([{ value: undefined }]);
  expect(nullable('where value = null')).toEqual([{ value: null }]);
  const object = { parameter: 'ordinary object' };
  const objectRows = createQuery({ collection: [{ object }] })('select object');

  expectTypeOf(objectRows).toEqualTypeOf<{ object: { parameter: string } }[]>();
  expect(objectRows[0]?.object).toBe(object);
});

it('validates exact accumulated options before reading the source', () => {
  let reads = 0;
  const query = createQuery({
    collection: () => {
      reads++;

      return items;
    },
  });

  const prepared = query.select('id, $label as label').where('label > $minimum').select('id');
  expect(() => Reflect.apply(prepared.run, undefined, [{ select: { label: 'wrong' }, where: { minimum: 0 } }])).toThrow(
    QueryParameterError,
  );
  expect(() => Reflect.apply(prepared.run, undefined, [{ where: { minimum: 0 } }])).toThrow(QueryParameterError);
  expect(() => Reflect.apply(prepared.run, undefined, [{ select: { label: 3 }, where: { minimum: 0, extra: 1 } }])).toThrow(
    QueryParameterError,
  );
  expect(reads).toBe(0);
  expect(prepared.run({ select: { label: 3 }, where: { minimum: 0 } })).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  expect(reads).toBe(1);
  expect(query.where('id = $id?').run()).toHaveLength(3);
  expect(query.where('id = $id?').run({ where: { id: undefined } })).toHaveLength(3);
  const nullable = createQuery({ collection: [{ value: null }, { value: undefined }, { value: 0 }] });

  expect(nullable('where value = $value?', { where: { value: null } })).toEqual([{ value: null }]);
  expect(() => Reflect.apply(query, undefined, ['select id', {}])).toThrow(QueryParameterError);
  expect(() => Reflect.apply(query, undefined, ['where id = $id', Object.create({ where: { id: 1 } })])).toThrow(QueryParameterError);
});

it('uses eager stage order, reads getters once, and executes terminal objects without refinement', () => {
  const events: string[] = [];
  const rows = [1, 2].map((id) => ({
    get id() {
      events.push(`id:${id}`);

      return id;
    },
  }));
  let reads = 0;
  const query = createQuery({
    collection: () => {
      reads++;

      return rows;
    },
  });
  const first = query.select('id as value').where('value > $minimum').first();

  expect(reads).toBe(0);
  expect(first({ where: { minimum: 0 } })).toEqual({ value: 1 });
  expect(events).toEqual(['id:1', 'id:2']);
  expect(reads).toBe(1);
  expect(query.any().run()).toBe(true);
  expect(query.none()()).toBe(false);
  expect(createQuery({ collection: [] }).first()()).toBeUndefined();
  expect(Object.hasOwn(first, 'select')).toBe(false);
  expect(Object.hasOwn(first, 'build')).toBe(false);
  const throwing = createQuery({
    collection: [
      {
        get id(): number {
          throw new Error('row error');
        },
      },
    ],
  });

  expect(() => throwing.select('id').first()()).toThrow(QueryEvaluationError);
});

it('constructs own data properties safely and checks quoted and removed fields', () => {
  const query = createQuery({ collection: [{ where: 1, 'odd, field': 'ok', 'a"b': 2 }] });
  const rows = query('select "where" as "__proto__", "odd, field" as "group by", "a\\"b" as escaped');

  expect(Object.getPrototypeOf(rows[0])).toBe(Object.prototype);
  expect(Object.hasOwn(rows[0] ?? {}, '__proto__')).toBe(true);
  expect(Reflect.get(rows[0] ?? {}, '__proto__')).toBe(1);
  expect(rows[0]?.['group by']).toBe('ok');
  expect(rows[0]?.escaped).toBe(2);

  for (const text of [
    'select id, kind as id',
    'select id where kind = $kind',
    'select $label? as label',
    'select "id',
    'select id,',
    'select unsupported(id) as value',
  ]) {
    expect(() => Reflect.apply(createQuery({ collection: items }), undefined, [text])).toThrow(QuerySyntaxError);
  }

  try {
    Reflect.apply(createQuery({ collection: items }), undefined, ['select id where kind = $kind']);
  } catch (error) {
    expect(error).toBeInstanceOf(QuerySyntaxError);
    expect(Reflect.get(error as object, 'context')).toMatchObject({
      position: 16,
    });
  }
});

it('records one execution per whole pipeline', () => {
  const store = createQueryDevtools({ enabled: true });
  const query = store.run(() => createQuery({ collection: items }));

  query(expression, { where: { hidden: false } });
  expect(store.getSnapshot().executions).toHaveLength(1);
  expect(store.getSnapshot().executions[0]?.expression).toBe(expression);
  expect(store.getSnapshot().executions[0]?.pipeline?.map((stage) => JSON.parse(stage).kind)).toEqual(['select', 'where', 'select']);
  expect(() => Reflect.apply(createQuery, undefined, [items, { grammar: 'pipeline', extras: {} }])).toThrow(QueryRegistrationError);
  store.dispose();
});

const users = [
  { id: 1, name: 'John Doe' },
  { id: 2, name: 'Jane Doe' },
];
const query = createQuery({ sources: { user: users } });

it('uses the same source-aware grammar and execution options at the root and accessor', () => {
  const expression = 'first user where id > $id';
  const options = { where: { id: 1 } };
  const root = query(expression, options);
  const bound = query.users(expression, options);

  expectTypeOf(root).toEqualTypeOf<{ id: number; name: string } | undefined>();
  expectTypeOf(bound).toEqualTypeOf<typeof root>();
  expect(root).toBe(users[1]);
  expect(bound).toBe(root);
  expect(query.users('first where id > $id', options)).toBe(root);
  expect(query.users.build(expression).run(options)).toBe(root);
  expect(query('any users where id > 1')).toBe(true);
  expect(query.users('any users where id > 1')).toBe(true);
  expect(query('none users where id > 2')).toBe(true);
  expect(query.users('none users where id > 2')).toBe(true);
  expect(query('users select id')).toEqual(query.users('users select id'));

  for (const text of ['first wrong where id > $id', 'first users where id > $id', 'users where name > $id']) {
    const ErrorType = text.includes('name >') ? QueryEvaluationError : QuerySyntaxError;

    expect(() => Reflect.apply(query, undefined, [text, options])).toThrow(ErrorType);
    expect(() => Reflect.apply(query.users, undefined, [text, options])).toThrow(ErrorType);
  }
});

/** Compile-only reproduction: the expression is valid, but its required value must be supplied. */
function checkRequiredValue() {
  // @ts-expect-error The required id execution value is missing.
  query('first user where id > $id');
}

it('sorts by multiple keys and directions stably without mutating the source', () => {
  interface Task {
    id: number;
    kind: 'web' | 'backend';
    score: number | null;
    done: boolean;
  }

  const tasks: Task[] = [
    { id: 1, kind: 'web', score: 2, done: true },
    { id: 2, kind: 'backend', score: null, done: false },
    { id: 3, kind: 'web', score: 5, done: false },
    { id: 4, kind: 'backend', score: 2, done: true },
    { id: 5, kind: 'web', score: 2, done: false },
  ];
  const snapshot = structuredClone(tasks);
  const query = createQuery({ collection: tasks });
  const ids = (rows: { id: number }[]) => rows.map((row) => row.id);

  expect(ids(query('order by kind, id desc'))).toEqual([4, 2, 5, 3, 1]);
  expect(ids(query('order by score'))).toEqual([1, 4, 5, 3, 2]);
  expect(ids(query('order by score desc'))).toEqual([3, 1, 4, 5, 2]);
  expect(ids(query('order by score desc nulls first'))).toEqual([2, 3, 1, 4, 5]);
  expect(ids(query('order by score nulls last, done'))).toEqual([5, 1, 4, 3, 2]);
  expect(ids(query('order by done desc, kind asc'))).toEqual([4, 1, 2, 3, 5]);
  expect(query('select id as key, kind order by kind desc, key desc select key')).toEqual([
    { key: 5 },
    { key: 3 },
    { key: 1 },
    { key: 4 },
    { key: 2 },
  ]);
  expect(ids(query('order by kind order by score desc'))).toEqual([3, 4, 1, 5, 2]);
  expect(tasks).toEqual(snapshot);
  expect(query('order by id')).not.toBe(tasks);
  expect(ids(query.where('done = false').orderBy('score desc nulls last').run())).toEqual([3, 5, 2]);
  expect(ids(query.build('where done = false')('order by id desc').run())).toEqual([5, 3, 2]);
  expect(ids(defineQuery<Task>()().orderBy('id desc').run(tasks))).toEqual([5, 4, 3, 2, 1]);
});

it('treats sorting as a blocking stage before terminals', () => {
  const query = createQuery({ collection: items });

  expect(query('order by id desc first')).toBe(items[2]);
  expect(query('where archived = false order by id desc select id first')).toEqual({ id: 3 });
  expect(query.orderBy('id desc').first().run()).toBe(items[2]);
  expect(query.build('order by kind nulls first first').run()).toBe(items[1]);
  expect(query('first order by kind nulls first')).toBe(items[1]);
  expect(query('order by id none')).toBe(false);
  const reads: number[] = [];
  const observed = createQuery({
    collection: () =>
      items.map((item) => ({
        get id() {
          reads.push(item.id);

          return item.id;
        },
      })),
  });

  expect(observed('order by id desc first')?.id).toBe(3);
  expect(reads.slice(0, 3)).toEqual([1, 2, 3]);
});

it('orders strings by code unit and numbers with signed zero ties and NaN after numbers', () => {
  const words = createQuery({ collection: [{ word: 'b' }, { word: 'B' }, { word: 'a' }, { word: 'é' }, { word: 'A' }] });

  expect(words('order by word').map((row) => row.word)).toEqual(['A', 'B', 'a', 'b', 'é']);
  const numbers = createQuery({
    collection: [
      { id: 1, value: Number.NaN },
      { id: 2, value: 0 },
      { id: 3, value: Number.POSITIVE_INFINITY },
      { id: 4, value: -0 },
      { id: 5, value: Number.NEGATIVE_INFINITY },
      { id: 6, value: undefined as number | undefined },
    ],
  });

  expect(numbers('order by value').map((row) => row.id)).toEqual([5, 2, 4, 3, 1, 6]);
  expect(numbers('order by value desc').map((row) => row.id)).toEqual([3, 2, 4, 5, 1, 6]);
  expect(numbers('order by value desc nulls first').map((row) => row.id)).toEqual([6, 3, 2, 4, 5, 1]);
  const nullish = createQuery({
    collection: [
      { id: 1, value: undefined },
      { id: 2, value: null },
      { id: 3, value: 1 },
    ],
  });

  expect(nullish('order by value').map((row) => row.id)).toEqual([3, 1, 2]);
});

it('rejects invalid sort syntax and mixed runtime domains', () => {
  const query = createQuery({ collection: items });

  for (const invalid of [
    'order id',
    'order by',
    'order by id up',
    'order by id nulls',
    'order by id nulls middle',
    'order by id,',
    'where archived = false order by id and kind = $kind',
    'order by id and kind = $kind',
    'select id order by kind',
  ]) {
    expect(() => Reflect.apply(query, undefined, [invalid])).toThrow(QuerySyntaxError);
  }

  expect(() => Reflect.apply(query.orderBy, undefined, ['id first'])).toThrow(QuerySyntaxError);
  const mixed = createQuery({ collection: [{ value: 1 }, { value: '1' }] as { value: unknown }[] });

  expect(() => Reflect.apply(mixed, undefined, ['order by value'])).toThrow(QueryEvaluationError);
  const objects = createQuery({ collection: [{ value: {} }] as { value: unknown }[] });

  expect(() => Reflect.apply(objects, undefined, ['order by value'])).toThrow(QueryEvaluationError);
});

it('groups by primitive keys in first-seen order and resolves groups through select', () => {
  interface Order {
    id: number;
    kind: 'web' | 'backend';
    region: string | null;
    archived: boolean;
  }

  const orders: Order[] = [
    { id: 1, kind: 'web', region: 'eu', archived: false },
    { id: 2, kind: 'backend', region: null, archived: false },
    { id: 3, kind: 'web', region: 'us', archived: true },
    { id: 4, kind: 'web', region: 'eu', archived: false },
    { id: 5, kind: 'backend', region: null, archived: false },
  ];
  const snapshot = structuredClone(orders);
  const query = createQuery({ collection: orders });

  expect(query('group by kind select kind, count() as total')).toEqual([
    { kind: 'web', total: 3 },
    { kind: 'backend', total: 2 },
  ]);
  expect(query('where archived = false group by kind, region select region, kind as category, count() as total')).toEqual([
    { region: 'eu', category: 'web', total: 2 },
    { region: null, category: 'backend', total: 2 },
  ]);
  expect(
    query('group by kind select kind, count() as total where total > $minimum order by total select kind', { where: { minimum: 2 } }),
  ).toEqual([{ kind: 'web' }]);
  expect(query('group by kind select kind, count() as total order by total, kind group by total select total, count() as kinds')).toEqual([
    { total: 2, kinds: 1 },
    { total: 3, kinds: 1 },
  ]);
  expect(query('group by kind select count() as total, coalesce(kind, $fallback) as label first', { select: { fallback: '?' } })).toEqual({
    total: 3,
    label: 'web',
  });
  expect(query('group by kind select kind none')).toBe(false);
  expect(query.where('archived = false').groupBy('kind').select('kind, count() as total').orderBy('total desc').run()).toEqual([
    { kind: 'web', total: 2 },
    { kind: 'backend', total: 2 },
  ]);
  expect(query.build('where archived = false')('group by kind select count() as total').run()).toEqual([{ total: 2 }, { total: 2 }]);
  expect(defineQuery<Order>()().groupBy('archived').select('archived, count() as total').run(orders)).toEqual([
    { archived: false, total: 4 },
    { archived: true, total: 1 },
  ]);
  expect(orders).toEqual(snapshot);
  expect(createQuery({ collection: [] as Order[] })('group by kind select kind, count() as total')).toEqual([]);
});

it('distinguishes grouping keys by type and uses SameValueZero for numbers', () => {
  const query = createQuery({
    collection: [
      { value: 1 as unknown as string | number | null | undefined },
      { value: '1' },
      { value: null },
      { value: undefined },
      { value: Number.NaN },
      { value: Number.NaN },
      { value: -0 },
      { value: 0 },
      { value: null },
    ],
  });
  const groups = query('group by value select value, count() as total');

  expect(groups.map((group) => group.total)).toEqual([1, 1, 2, 1, 2, 2]);
  expect(Object.is(groups[5]?.value, -0)).toBe(true);
  const multi = createQuery({
    collection: [
      { a: 'x|y', b: 'z' },
      { a: 'x', b: 'y|z' },
      { a: 'x|y', b: 'z' },
    ],
  });

  expect(multi('group by a, b select a, b, count() as total')).toEqual([
    { a: 'x|y', b: 'z', total: 2 },
    { a: 'x', b: 'y|z', total: 1 },
  ]);
  const objects = createQuery({ collection: [{ value: {} }] as { value: unknown }[] });

  expect(() => Reflect.apply(objects, undefined, ['group by value select count() as total'])).toThrow(QueryEvaluationError);
});

it('evaluates the whole input before grouped terminals and rejects unresolved groups', () => {
  const reads: number[] = [];
  const query = createQuery({
    collection: () =>
      items.map((item) => ({
        get kind() {
          reads.push(item.id);

          return item.kind;
        },
      })),
  });

  expect(query('group by kind select kind first')).toEqual({ kind: 'web' });
  expect(reads).toEqual([1, 2, 3]);
  const plain = createQuery({ collection: items });

  for (const invalid of [
    'group by kind',
    'group kind select kind',
    'group by kind first',
    'group by kind where kind = $kind',
    'group by kind order by kind',
    'group by kind and kind = $kind',
    'group by kind select id',
    'group by kind select count() as total, count( id ) as other',
    'group by kind select count()',
    'select count() as total',
    'where count() = 1',
    'group by kind as category select category',
    'select id group by kind select kind',
    'group by kind select kind and id = 1',
  ]) {
    expect(() => Reflect.apply(plain, undefined, [invalid]), invalid).toThrow(QuerySyntaxError);
  }

  expect(() => Reflect.apply(plain.groupBy('kind').select, undefined, ['kind first'])).toThrow(QuerySyntaxError);
  expect(Object.keys(plain.groupBy('kind'))).toEqual(['select']);
  expect(() => Reflect.apply(plain.build('where id > 0'), undefined, ['group by kind'])).toThrow(QuerySyntaxError);
});

it('aggregates member fields with sum, avg, min and max contracts', () => {
  interface Sale {
    region: 'eu' | 'us' | 'apac';
    amount: number | null;
    product: string;
    rush: boolean;
  }

  const sales: Sale[] = [
    { region: 'eu', amount: 10, product: 'b', rush: false },
    { region: 'us', amount: null, product: 'a', rush: true },
    { region: 'eu', amount: 5, product: 'c', rush: true },
    { region: 'eu', amount: null, product: 'a', rush: false },
    { region: 'us', amount: null, product: 'd', rush: false },
    { region: 'apac', amount: 4, product: 'B', rush: false },
  ];
  const query = createQuery({ collection: sales });

  expect(
    query(
      'group by region select region, count() as rows, sum(amount) as total, avg(amount) as mean, min(amount) as low, max(product) as last, min(rush) as anyCalm, max(rush) as anyRush',
    ),
  ).toEqual([
    { region: 'eu', rows: 3, total: 15, mean: 7.5, low: 5, last: 'c', anyCalm: false, anyRush: true },
    { region: 'us', rows: 2, total: null, mean: null, low: null, last: 'd', anyCalm: false, anyRush: true },
    { region: 'apac', rows: 1, total: 4, mean: 4, low: 4, last: 'B', anyCalm: false, anyRush: false },
  ]);
  expect(
    query('group by region select region, coalesce(sum(amount), 0) as total where total > $minimum order by total desc select region', {
      where: { minimum: 3 },
    }),
  ).toEqual([{ region: 'eu' }, { region: 'apac' }]);
  expect(query.groupBy('rush').select('rush, max(amount) as high, min(product) as earliest').run()).toEqual([
    { rush: false, high: 10, earliest: 'B' },
    { rush: true, high: 5, earliest: 'a' },
  ]);
  expect(query('select region as area, amount as value group by area select area, sum(value) as total first')).toEqual({
    area: 'eu',
    total: 15,
  });
});

it('follows sort ordering for min and max and JavaScript arithmetic for sum and avg', () => {
  const numbers = createQuery({
    collection: [
      { team: 'a', value: Number.NaN },
      { team: 'a', value: 2 },
      { team: 'a', value: -1 },
      { team: 'b', value: Number.NaN },
      { team: 'c', value: Number.POSITIVE_INFINITY },
      { team: 'c', value: 1 },
    ],
  });

  const rows = numbers('group by team select team, min(value) as low, max(value) as high, sum(value) as total, avg(value) as mean');

  expect(rows[0]).toEqual({ team: 'a', low: -1, high: 2, total: Number.NaN, mean: Number.NaN });
  expect(rows[1]).toEqual({ team: 'b', low: Number.NaN, high: Number.NaN, total: Number.NaN, mean: Number.NaN });
  expect(rows[2]).toEqual({
    team: 'c',
    low: 1,
    high: Number.POSITIVE_INFINITY,
    total: Number.POSITIVE_INFINITY,
    mean: Number.POSITIVE_INFINITY,
  });
  const invalid = createQuery({
    collection: [
      { team: 'a', value: 1 as unknown },
      { team: 'a', value: '2' },
    ],
  });

  for (const text of [
    'group by team select sum(value) as total',
    'group by team select avg(value) as mean',
    'group by team select min(value) as low',
    'group by team select max(value) as high',
  ]) {
    expect(() => Reflect.apply(invalid, undefined, [text]), text).toThrow(QueryEvaluationError);
  }

  const query = createQuery({ collection: items });

  for (const text of [
    'select sum(id) as total',
    'group by kind select sum() as total',
    'group by kind select sum(id, archived) as total',
    'group by kind select sum(id)',

    'select id group by id select max(kind) as high',
    'group by kind select sum(id as total',
  ]) {
    expect(() => Reflect.apply(query, undefined, [text]), text).toThrow(QuerySyntaxError);
  }
});

it('filters with or, giving and the tighter precedence unless parentheses group it', () => {
  const query = createQuery({ collection: items, extras: { open: (part) => !part.archived } });
  const webOrArchived = [items[0], items[1], items[2]];

  expect(query("where kind = 'web' or archived = true")).toEqual(webOrArchived);
  expect(query.where("kind = 'web' or archived = true").run()).toEqual(webOrArchived);
  expect(query("where archived = true or kind = 'web' and id = 1")).toEqual([items[0], items[1]]);
  expect(query("where (archived = true or kind = 'web') and id = 1")).toEqual([items[0]]);
  expect(query.where("kind = 'web' or kind = 'backend'")('and id = 3').run()).toEqual([items[0], items[2]]);
  expect(query.where("(kind = 'web' or kind = 'backend')")('and id = 3').run()).toEqual([items[2]]);
  expect(query.where("kind = 'backend'")("or kind = 'web'").where('id = 1').run()).toEqual([items[0]]);
  expect(definition.build("where kind = 'web' or id = 2").run(items)).toEqual([items[0], items[1], items[2]]);
  const registry = createQuery({ sources: { part: items } });

  expect(registry('parts where archived = true or id = 1')).toEqual([items[0], items[1]]);
  expect(registry.parts("where kind = 'backend' or id = 1 select id")).toEqual([{ id: 1 }, { id: 2 }]);
  expect(query('where kind = $kind or id = $id', { where: { kind: 'backend', id: 1 } })).toEqual([items[0], items[1]]);
  expect(query('where kind = $kind? or id = 2')).toEqual(items);
  expect(query('where kind = $kind? or id = 2', { where: { kind: 'backend' } })).toEqual([items[1]]);
  expect(createQuery({ collection: [{ or: 1 }, { or: 2 }] })('where "or" = 1 or "or" = 2')).toEqual([{ or: 1 }, { or: 2 }]);

  for (const expression of ['or id = 1', 'where id = 1 or', 'where (id = 1', 'where id = 1)', 'select id or id = 1', 'order by id or id']) {
    expect(() => Reflect.apply(query, undefined, [expression]), expression).toThrow(QuerySyntaxError);
  }

  expect(() => Reflect.apply(query.select('id'), undefined, ["or kind = 'web'"])).toThrow(QuerySyntaxError);
});

it('short-circuits or and and per row without skipping a later where stage', () => {
  const calls: string[] = [];
  const query = createQuery({
    collection: items,
    extras: {
      passes: (part) => {
        calls.push(`passes:${part.id}`);

        return true;
      },
      fails: (part) => {
        calls.push(`fails:${part.id}`);

        return false;
      },
    },
  });

  expect(query('where passes or fails')).toEqual(items);
  expect(calls).toEqual(['passes:1', 'passes:2', 'passes:3']);
  calls.length = 0;
  expect(query('where fails or passes')).toEqual(items);
  expect(calls).toEqual(['fails:1', 'passes:1', 'fails:2', 'passes:2', 'fails:3', 'passes:3']);
  calls.length = 0;
  expect(query('where fails and passes')).toEqual([]);
  expect(calls).toEqual(['fails:1', 'fails:2', 'fails:3']);
  calls.length = 0;
  query.where('passes or fails').where('fails').run();
  expect(calls).toEqual(['passes:1', 'passes:2', 'passes:3', 'fails:1', 'fails:2', 'fails:3']);
});

it('lets a trailing terminal close a continued filter from a callable refinement', () => {
  const query = createQuery({ collection: items });

  expect(query.where('id > 0')('and id = 2 first').run()).toBe(items[1]);
  expect(query('where id > 0 and id = 2 first')).toBe(items[1]);
  expect(() => Reflect.apply(query.build('first where id > 0'), undefined, ['and id = 2 first'])).toThrow(QuerySyntaxError);
});

it('matches membership by strict equality, including nullish values, signed zeros and NaN', () => {
  const rows = [{ value: 0 }, { value: '0' }, { value: null }, { value: undefined }, { value: NaN }, { value: false }];
  const query = defineQuery<{ value: string | number | boolean | null | undefined }>()().where('value in $values');
  const matching = (values: (string | number | boolean | null | undefined)[]) => query.run(rows, { where: { values } });

  expect(matching([-0])).toEqual([rows[0]]);
  expect(matching(['0', false])).toEqual([rows[1], rows[5]]);
  expect(matching([null])).toEqual([rows[2]]);
  expect(matching([undefined])).toEqual([rows[3]]);
  expect(matching([NaN])).toEqual([]);
  expect(matching([])).toEqual([]);
});

it('reads a membership field once per row even when the list is empty', () => {
  let reads = 0;
  const rows = [
    {
      get id() {
        reads++;

        return 1;
      },
    },
  ];

  expect(createQuery({ collection: rows })('where id in $ids', { where: { ids: [] } })).toEqual([]);
  expect(reads).toBe(1);
});

it('binds fresh parameters whenever a prepared filter runs again', () => {
  const query = createQuery({ collection: items }).where('id in $ids? and (id > $minimum? or archived = $archived)');

  expect(query.run({ where: { ids: [1], minimum: 0, archived: true } })).toEqual([items[0]]);
  expect(query.run({ where: { ids: [2, 3], minimum: 2, archived: false } }).map((row) => row.id)).toEqual(
    items.filter((row) => (row.id === 2 || row.id === 3) && (row.id > 2 || !row.archived)).map((row) => row.id),
  );
  expect(query.run({ where: { archived: true } })).toEqual(items);
});

it('keeps the field and original cause when a compiled condition fails', () => {
  const failure = new Error('unreadable');
  const unreadable = [
    {
      get id(): number {
        throw failure;
      },
    },
  ];

  const fails = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      return error;
    }

    throw new Error('Expected the query to fail.');
  };

  for (const text of ['id = 1', 'id > 1', '(id = 1 or id = 2) and id = 1'] as const) {
    expect(fails(() => createQuery({ collection: unreadable }).where(text).run())).toMatchObject({
      context: { field: 'id' },
      cause: failure,
    });
  }

  expect(
    fails(() =>
      defineQuery<{ id: number }>()()
        .where('id > 1')
        .run([{ id: NaN }]),
    ),
  ).toMatchObject({
    context: { field: 'id' },
    cause: new TypeError('Numeric comparisons require finite numbers.'),
  });
});

it('names the filtered field when the collection fails after validation', () => {
  const failure = new Error('collection changed');
  let reads = 0;
  const rows = [{ id: 1 }];

  Object.defineProperty(rows, 0, {
    enumerable: true,
    get: () => {
      if (reads++ > 0) {
        throw failure;
      }

      return { id: 1 };
    },
  });

  expect(() => createQuery({ collection: rows })('where id = 1')).toThrow(
    expect.objectContaining({ context: { subject: 'source', field: 'id' }, cause: failure }),
  );
});
