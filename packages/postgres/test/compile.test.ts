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
});

it('reuses one compiled query with different execution values', () => {
  const compile = toPostgres(definition.where('id in $ids'), source);
  const one = compile({ where: { ids: [1] } });
  const two = compile({ where: { ids: [2, 3] } });

  expect(one.params).toEqual([1]);
  expect(two.params).toEqual([2, 3]);
  expect(two.text).not.toBe(one.text);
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
