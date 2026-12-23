import { PGlite } from '@electric-sql/pglite';

import { afterAll, beforeAll, expect, expectTypeOf, it } from 'vite-plus/test';

import { createQuery, defineQuery, QueryError, QueryParameterError } from 'typed-natural-query';

import { PostgresCompilationError, PostgresSourceError, toPostgres, type PostgresSource, type PostgresStatement } from '../src/index.js';

interface Todo {
  id: number;
  title: string | null;
  done: boolean;
  priority: number;
}

const source = {
  table: 'todos',
  columns: { id: 'number', title: 'text', done: 'boolean', priority: 'number' },
} as const satisfies PostgresSource<Todo>;
const definition = defineQuery<Todo>()();
const db = new PGlite();

beforeAll(async () => {
  await db.exec(`
    CREATE TABLE todos (id integer PRIMARY KEY, title text, done boolean NOT NULL, priority integer NOT NULL);
    INSERT INTO todos VALUES (1, 'Plan', false, 2), (2, NULL, false, 1), (3, 'Ship', true, 3);
  `);
});

afterAll(async () => {
  await db.close();
});

async function execute<Result>(statement: PostgresStatement<Result>) {
  const result = await db.query<Record<string, unknown>>(statement.text, [...statement.params]);

  return statement.mapRows(result.rows);
}

it('executes filtering, projection, alias filtering and ordering in Postgres', async () => {
  const query = definition
    .where('done = false')
    .select('id, priority as rank, coalesce(title, $fallback) as label')
    .where('rank > $minimum')
    .orderBy('rank desc, id');
  const statement = toPostgres(query, source)({ where: { minimum: 1 }, select: { fallback: 'Untitled' } });

  expectTypeOf(statement).toEqualTypeOf<PostgresStatement<{ id: number; rank: number; label: string }[]>>();
  expect(await execute(statement)).toEqual([{ id: 1, rank: 2, label: 'Plan' }]);
  expect(statement.text).toContain('WHERE "rank" >');
  expect(statement.text).toContain('COALESCE(');
  expect(statement.text).toContain('ORDER BY "rank" DESC NULLS LAST, "id" ASC NULLS LAST');
});

it('never reads the collection or runs JavaScript predicates while compiling', async () => {
  let reads = 0;
  const bound = createQuery({
    collection: (): Todo[] => {
      reads++;
      throw new Error('must not execute');
    },
  });
  const statement = toPostgres(bound.where('id = $id'), source)({ where: { id: 2 } });

  expect(await execute(statement)).toEqual([{ id: 2, title: null, done: false, priority: 1 }]);
  expect(reads).toBe(0);

  const predicates = defineQuery<Todo>()({
    extras: {
      open: () => {
        throw new Error('must not execute');
      },
    },
  });

  expect(() => toPostgres(predicates.where('open'), source)()).toThrow('JavaScript predicate');
});

it('binds hostile values instead of interpolating them into SQL', async () => {
  const title = "'); DROP TABLE todos; --";
  const statement = toPostgres(definition.where('title = $title'), source)({ where: { title } });

  expect(statement.text).not.toContain(title);
  expect(statement.params).toEqual([title]);
  expect(await execute(statement)).toEqual([]);
  expect((await db.query('SELECT * FROM todos')).rows).toHaveLength(3);
});

it('quotes identifiers and schema components separately', async () => {
  await db.exec(
    'CREATE SCHEMA "odd.schema"; CREATE TABLE "odd.schema"."odd""table" ("weird""field" text); INSERT INTO "odd.schema"."odd""table" VALUES (\'safe\');',
  );
  const query = defineQuery<{ 'weird"field': string }>()();
  const statement = toPostgres(query, { schema: 'odd.schema', table: 'odd"table', columns: { 'weird"field': 'text' } })();

  expect(await execute(statement)).toEqual([{ 'weird"field': 'safe' }]);
});

it('preserves boolean grouping and optional filter behavior', async () => {
  const query = definition.build('where (done = false or priority > $high) and id > $minimum? select id order by id');

  expect(await execute(toPostgres(query, source)({ where: { high: 2 } }))).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  expect(await execute(toPostgres(query, source)({ where: { high: 2, minimum: 1 } }))).toEqual([{ id: 2 }, { id: 3 }]);
});

it('supports null-safe equality, membership, empty lists and optional membership', async () => {
  expect(await execute(toPostgres(definition.where('title = null').select('id'), source)())).toEqual([{ id: 2 }]);
  expect(
    await execute(toPostgres(definition.where('title in $titles').select('id'), source)({ where: { titles: [null, 'Ship'] } })),
  ).toEqual([{ id: 2 }, { id: 3 }]);
  expect(await execute(toPostgres(definition.where('id in $ids'), source)({ where: { ids: [] } }))).toEqual([]);
  expect(await execute(toPostgres(definition.where('id in $ids?'), source)())).toHaveLength(3);
});

it('uses indexes for equality, range and membership filters, including on nullable columns', async () => {
  interface Entry {
    id: number;
    code: number | null;
    name: string | null;
  }

  await db.exec(`
    CREATE TABLE entries (id integer PRIMARY KEY, code integer UNIQUE, name text UNIQUE);
    INSERT INTO entries SELECT i, i, 'n' || i FROM generate_series(1, 20000) i;
    INSERT INTO entries VALUES (20001, NULL, NULL);
    ANALYZE entries;
  `);
  const entries = defineQuery<Entry>()();
  const entrySource = { table: 'entries', columns: { id: 'number', code: 'number', name: 'text' } } as const;
  const cases = [
    { statement: toPostgres(entries.where('id = $id').select('id'), entrySource)({ where: { id: 5 } }), ids: [5] },
    { statement: toPostgres(entries.where('id > $id').select('id'), entrySource)({ where: { id: 19999 } }), ids: [20000, 20001] },
    { statement: toPostgres(entries.where('id in $ids').select('id'), entrySource)({ where: { ids: [1, 2] } }), ids: [1, 2] },
    { statement: toPostgres(entries.where('code = $code').select('id'), entrySource)({ where: { code: 5 } }), ids: [5] },
    { statement: toPostgres(entries.where('code = null').select('id'), entrySource)(), ids: [20001] },
    { statement: toPostgres(entries.where('code in $codes').select('id'), entrySource)({ where: { codes: [null, 7] } }), ids: [7, 20001] },
    { statement: toPostgres(entries.where('name = $name').select('id'), entrySource)({ where: { name: 'n5' } }), ids: [5] },
  ];

  for (const { statement, ids } of cases) {
    const plan = await db.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement.text}`, [...statement.params]);
    const lines = plan.rows.map((row) => row['QUERY PLAN']).join('\n');

    expect(lines, statement.text).toContain('Index Cond');
    expect(lines, statement.text).not.toContain('Seq Scan');
    expect((await execute(statement)).map((row) => row.id).toSorted((a, b) => a - b)).toEqual(ids);
  }
});

it('keeps fractional operands exact against integer columns', async () => {
  const above = toPostgres(definition.where('id > $minimum').select('id').orderBy('id'), source);
  const members = toPostgres(definition.where('id in $ids').select('id'), source);

  expect(await execute(above({ where: { minimum: 1.5 } }))).toEqual([{ id: 2 }, { id: 3 }]);
  expect(await execute(toPostgres(definition.where('id = $id'), source)({ where: { id: 1.5 } }))).toEqual([]);
  expect(await execute(members({ where: { ids: [1.5, 2] } }))).toEqual([{ id: 2 }]);
  expect(await execute(toPostgres(definition.where('id > $minimum'), source)({ where: { minimum: 1e300 } }))).toEqual([]);
});

it('returns projected numbers exactly when the column is less precise', async () => {
  await db.exec('CREATE TABLE scores (score real); INSERT INTO scores VALUES (NULL)');
  const scores = defineQuery<{ score: number | null }>()();
  const scoreSource = { table: 'scores', columns: { score: 'number' } } as const;
  const parameter = toPostgres(scores.select('coalesce(score, $fallback) as value'), scoreSource)({ select: { fallback: 16_777_217 } });
  const literal = toPostgres(scores.select('coalesce(score, 16777217) as value'), scoreSource)();

  expect(await execute(parameter)).toEqual([{ value: 16_777_217 }]);
  expect(await execute(literal)).toEqual([{ value: 16_777_217 }]);
});

it('binds a membership list of any length and content as one parameter', async () => {
  const ids = Array.from({ length: 70_000 }, (_, index) => index + 2);
  const statement = toPostgres(definition.where('id in $ids').select('id').orderBy('id'), source)({ where: { ids } });

  expect(statement.params).toHaveLength(1);
  expect(await execute(statement)).toEqual([{ id: 2 }, { id: 3 }]);

  const titles = ['NULL', '', 'a,b', '{x}', 'say "hi"', 'back\\slash', "'); DROP TABLE todos; --"];

  await db.exec('CREATE TABLE titles (title text)');
  await db.query('INSERT INTO titles SELECT unnest($1::text[])', [[...titles, 'other', null]]);
  const named = defineQuery<{ title: string | null }>()();
  const matched = toPostgres(named.where('title in $titles'), { table: 'titles', columns: { title: 'text' } })({ where: { titles } });

  expect((await execute(matched)).map((row) => row.title)).toEqual(titles);
  expect(await execute(toPostgres(definition.where('done in $states').select('id'), source)({ where: { states: [true] } }))).toEqual([
    { id: 3 },
  ]);
});

it('keeps null-only expressions untyped through nesting and projection', async () => {
  const nested = definition.where('id = 1').select('coalesce(coalesce($a, $b), id) as value');
  const projected = definition.where('id = 1').select('id, null as empty').select('empty, coalesce(empty, id) as value');
  // @ts-expect-error Sort keys must be sortable, but runtime callers can still sort by a null-only column.
  const sorted = definition.select('id, null as empty').where('empty = null').orderBy('empty, id');

  expect(await execute(toPostgres(nested, source)({ select: { a: null, b: null } }))).toEqual([{ value: 1 }]);
  expect(await execute(toPostgres(projected, source)())).toEqual([{ empty: null, value: 1 }]);
  expect(await execute(toPostgres(sorted, source)())).toEqual([1, 2, 3].map((id) => ({ id, empty: null })));
});

it('executes first, any and none in SQL, including string terminals', async () => {
  const first = toPostgres(definition.select('id').orderBy('id desc').first(), source)();
  const any = toPostgres(definition.where('done = false').any(), source)();
  const none = toPostgres(definition.build('where id > 99 none'), source)();

  expectTypeOf(first).toEqualTypeOf<PostgresStatement<{ id: number } | undefined>>();
  expectTypeOf(any).toEqualTypeOf<PostgresStatement<boolean>>();
  expect(await execute(first)).toEqual({ id: 3 });
  expect(await execute(any)).toBe(true);
  expect(await execute(none)).toBe(true);
  expect(await execute(toPostgres(definition.where('id > 99').first(), source)())).toBeUndefined();
  expect(first.text).toContain('LIMIT 1');
  expect(any.text).toContain('EXISTS');
});

it('rejects unsupported stages, mixed coalesce domains and undefined values', () => {
  expect(() => toPostgres(definition.groupBy('done').select('done, count() as total'), source)()).toThrow('Grouping');
  expect(() => toPostgres(definition.orderBy('id').select('id'), source)()).toThrow('final stage');
  expect(() => toPostgres(definition.select('coalesce(title, 0) as label'), source)()).toThrow('same Postgres scalar domain');
  expect(() => toPostgres(definition.select('$value as value'), source)({ select: { value: undefined } })).toThrow('no undefined');
  // @ts-expect-error Runtime callers can bypass the scalar membership contract.
  expect(() => toPostgres(definition.where('title in $titles'), source)({ where: { titles: [undefined] } })).toThrow('no undefined');
});

it('validates namespaced parameters and columns before producing SQL', () => {
  expect(() => toPostgres(definition.where('id > $minimum'), source)({ where: { minimum: NaN } })).toThrow('finite numbers');
  expect(() => toPostgres(definition, { ...source, table: 'bad\0name' })()).toThrow('without NUL');
});

it('reports failures as typed members of the query error family', () => {
  const capture = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      return error;
    }

    throw new Error('Expected compilation to fail.');
  };

  const grouped = capture(() => toPostgres(definition.groupBy('done').select('done, count() as total'), source)());
  // @ts-expect-error Columns must match the declared input domains.
  const column = capture(() => toPostgres(definition, { table: 'todos', columns: { ...source.columns, id: 'uuid' } })());
  // @ts-expect-error Every field of the original row needs a column.
  const missing = capture(() => toPostgres(definition.where('id = 1'), { table: 'todos', columns: { title: 'text' } })());

  expect(grouped).toBeInstanceOf(PostgresCompilationError);
  expect(grouped).toBeInstanceOf(QueryError);
  expect(grouped).toMatchObject({ code: 'postgresCompilationFailed' });

  for (const error of [column, missing]) {
    expect(error).toBeInstanceOf(PostgresSourceError);
    expect(error).toBeInstanceOf(QueryError);
    expect(error).toMatchObject({ code: 'invalidPostgresSource', context: { column: 'id' } });
  }

  expect(capture(() => toPostgres(definition, { ...source, table: '' })())).toBeInstanceOf(PostgresSourceError);
  expect(capture(() => toPostgres(definition.where('id > $minimum'), source)({ where: { minimum: NaN } }))).toBeInstanceOf(
    QueryParameterError,
  );
  // The source mapping is checked before the options.
  // @ts-expect-error The options are missing.
  expect(capture(() => toPostgres(definition.where('id > $minimum'), { ...source, table: '' })())).toBeInstanceOf(PostgresSourceError);
});

it('reuses one compiled query with different execution values', () => {
  const compile = toPostgres(definition.where('id in $ids'), source);
  const one = compile({ where: { ids: [1] } });
  const two = compile({ where: { ids: [2, 3] } });

  expect(one.params).toEqual([[1]]);
  expect(two.params).toEqual([[2, 3]]);
  expect(two.text).toBe(one.text);
});

it('compiles bound, registered and terminal queries, and rejects values that are not prepared pipelines', () => {
  const rows: Todo[] = [];
  const bound = createQuery({ collection: rows }).where('id = 1');
  const registered = createQuery({ sources: { todo: rows } }).todos.where('id = 1');
  const terminal = definition.build('where id = 1 first');

  expect(toPostgres(bound, source)().text).toBe(toPostgres(definition.where('id = 1'), source)().text);
  expect(toPostgres(registered, source)().text).toBe(toPostgres(bound, source)().text);
  expect(toPostgres(terminal, source)().operation).toBe('first');
  expect('toPostgres' in bound).toBe(false);
  // @ts-expect-error Only prepared pipelines carry a plan.
  expect(() => toPostgres(() => [], source)).toThrow('Expected a prepared pipeline');
});

// Compile-only assertions exercise the public contract without evaluating invalid calls.
function checkTypes() {
  // @ts-expect-error Parameters remain required for compilation.
  toPostgres(definition.where('id = $id'), source)();
  // @ts-expect-error Operand domains follow the input shape.
  toPostgres(definition.where('id = $id'), source)({ where: { id: 'one' } });
  // @ts-expect-error Unreferenced option keys are rejected.
  toPostgres(definition.where('id = $id'), source)({ where: { id: 1, extra: true } });
  // @ts-expect-error Queries without parameters accept no options.
  toPostgres(definition.where('id = 1'), source)({});
  // @ts-expect-error Columns must match the declared input domains.
  toPostgres(definition, { ...source, columns: { ...source.columns, id: 'text' } })();
  // @ts-expect-error Postgres cannot represent an optional input property as undefined.
  toPostgres(defineQuery<{ id?: number }>()(), { table: 'todos', columns: { id: 'number' } })();
}

/** Compiling must promise the same result as running the query in memory. */
function checkResultParity(rows: Todo[]) {
  const options = { where: { id: 1 } } as const;
  const query = definition.where('id = $id').select('id, title');

  expectTypeOf(toPostgres(query, source)(options).mapRows([])).toEqualTypeOf(query.run(rows, options));
  expectTypeOf(toPostgres(definition.where('done = true').first(), source)().mapRows([])).toEqualTypeOf(
    definition.where('done = true').first().run(rows),
  );
}

void checkTypes;
void checkResultParity;
