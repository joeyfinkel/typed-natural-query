import { expect, it } from 'vite-plus/test';

import { createService, fixturePath } from '../helpers/language-service.js';

const prelude = `
import { defineQuery } from '../src/index.js';
function prototype<Input extends object>() { return defineQuery<Input>()(); }
const query = prototype<{ id: number; kind: 'web' | 'backend'; archived: boolean }>();
const items = [{ id: 1, kind: 'web' as const, archived: false }];
const projected = query.select('id, $label as label');
`;

it('suggests trailing terminals only after complete collection stages without a prefix', () => {
  const prefix = `import { createQuery } from '../src/index.js'; const query = createQuery({ collection: [{ id: 1 }] });\n`;
  const calls = ['query("select id ");', 'query("select id fi");', 'query("first select id ");'];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    const candidates = calls.map((call) =>
      service
        .getCompletionsAtPosition(fixturePath, text.indexOf(call, prefix.length) + call.length - 3, {})
        ?.entries.map((entry) => entry.name),
    );

    for (const terminal of ['first', 'any', 'none', 'all']) {
      expect(candidates[0]).toContain(`select id ${terminal}`);
      expect(candidates[2]).not.toContain(`first select id ${terminal}`);
    }

    expect(candidates[1]).toContain('select id first');
  } finally {
    service.dispose();
  }
});

it('types trailing terminals as execution-only while preserving refinable prefix queries', () => {
  const text = `import { createQuery, defineQuery } from '../src/index.js';
type Part = { id: number; kind: 'web' | 'backend' };
const parts: Part[] = [];
const query = createQuery({ collection: parts });
const first: { id: number } | undefined = query('select id first');
const all: { id: number }[] = query('select id all');
const exists: boolean = query('where id > $id select id any', { where: { id: 0 } });
const terminal = query.build('where kind = $kind select id, kind first');
const row: { id: number; kind: 'web' } | undefined = terminal.run({ where: { kind: 'web' } });
const refined: { id: number } | undefined = query.select('id')('first').run();
const definition = defineQuery<Part>()();
const reusable: { id: number } | undefined = definition.build('select id first').run(parts);
const prefix = definition.build('first where id > 0')('where kind = $kind');
prefix.run(parts, { where: { kind: 'web' } });
const registry = createQuery({ sources: { part: parts } });
const registered: { id: number } | undefined = registry('parts select id first');
const accessed: { id: number } | undefined = registry.parts('parts select id first');
// @ts-expect-error A terminal callable only accepts execution arguments.
terminal('where id = 1');
// @ts-expect-error Terminals expose no field methods.
terminal.select('id');
// @ts-expect-error Required parameters still apply after termination.
terminal.run();
// @ts-expect-error Stages cannot follow a trailing terminal.
query('select id first where id = 1');
// @ts-expect-error A string cannot combine prefix and trailing operations.
query('first select id first');
// @ts-expect-error A prefix cannot be mixed with a terminal in a later refinement.
prefix('select id first');
// @ts-expect-error Fluent methods only accept stage bodies.
query.select('id first');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('suggests collection stages and membership on the public collection binding', () => {
  const prefix = `import { createQuery } from '../src/index.js';
const items: { id: number; kind: 'web' | 'backend' }[] = [];
const query = createQuery({ collection: items });\n`;
  const calls = ["query('');", "query('where kind ');", "query('where kind in ');"];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    const entries = calls.map((call) =>
      service
        .getCompletionsAtPosition(fixturePath, text.indexOf(call, prefix.length) + call.length - 3, {})
        ?.entries.map((entry) => entry.name),
    );

    expect(entries[0]).toContain('where');
    expect(entries[0]).toContain('select');
    expect(entries[0]).not.toContain('users');
    expect(entries[1]).toContain('where kind in $');
    expect(entries[2]).toContain('where kind in $');
  } finally {
    service.dispose();
  }
});

it('checks membership lists and narrows supplied elements through projections and unions', () => {
  const text = `import { createQuery } from '../src/index.js';
type Item = { kind: 'web'; value: string } | { kind: 'backend'; value: number };
const query = createQuery({ collection: [] as Item[] });
const selected: { kind: 'web'; value: string }[] = query('where kind in $kinds', { where: { kinds: ['web'] } });
const projected: { category: 'backend'; value: number }[] = query.select('kind as category, value').where('category in $kinds').run({ where: { kinds: ['backend'] } });
const empty: never[] = query('where kind in $kinds', { where: { kinds: [] } });
const optional = query.where('kind in $kinds?');
const supplied: { kind: 'web'; value: string }[] = optional.run({ where: { kinds: ['web'] } });
const skipped: Item[] = optional.run();
// @ts-expect-error An omitted optional list cannot narrow.
const unsafe: { kind: 'web'; value: string }[] = optional.run();
// @ts-expect-error Elements must belong to the field vocabulary.
query('where kind in $kinds', { where: { kinds: ['other'] } });
// @ts-expect-error Membership requires an array rather than a scalar.
query('where kind in $kinds', { where: { kinds: 'web' } });
// @ts-expect-error Membership requires a named parameter rather than a scalar literal.
query("where kind in 'web'");
// @ts-expect-error A shared parameter cannot be both a list and a scalar.
query('where kind in $value and kind = $value', { where: { value: ['web'] } });
const dependent = query.select('$label as label').where('label in $labels');
dependent.run({ select: { label: 'app' }, where: { labels: ['app'] } });
// @ts-expect-error Lists resolve the supplied projection value too.
dependent.run({ select: { label: 'app' }, where: { labels: ['wrong'] } });
const kinds: readonly ('web' | 'backend')[] = ['web'];
const widened: Item[] = query('where kind in $kinds', { where: { kinds } });
const arrays = createQuery({ collection: [{ tags: ['web'], date: new Date() }] });
// @ts-expect-error Membership tests scalar fields rather than array containment.
arrays('where tags in $tags', { where: { tags: [] } });
// @ts-expect-error Object-valued fields are not scalar membership operands.
arrays('where date in $dates', { where: { dates: [] } });
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('checks and continuations, narrowing and accumulated options at filter boundaries', () => {
  const text = `import { createQuery, defineQuery } from '../src/index.js';
interface Part { id: number; kind: 'web' | 'backend' }
const items: Part[] = [];
const query = createQuery({ collection: items });
const base = query.where('id > $minimum');
const prepared = base('and kind = $kind').select('id, kind');
const rows: { id: number; kind: 'web' }[] = prepared.run({ where: { minimum: 0, kind: 'web' } });
const direct: { id: number; kind: 'web' }[] = query("where id > 0 and kind = 'web' select id, kind");
const fluent: { kind: 'web' }[] = query.where("id > 0 and kind = 'web'").select('kind').run();
const definition = defineQuery<Part>()().where('id > $id')('and kind = $kind');
definition.run(items, { where: { id: 0, kind: 'web' } });
const registry = createQuery({ sources: { part: items } });
registry("parts where id > 0 and kind = 'web' select id");
registry.parts.where('id > 0')('and kind = $kind').run({ where: { kind: 'web' } });
// @ts-expect-error A continuation requires a preceding filter.
query.build('and id = 1');
// @ts-expect-error A continuation cannot cross a projection.
base.select('id')('and id = 1');
// @ts-expect-error Direct strings enforce the same stage boundary.
query('where id > 0 select id and id = 1');
// @ts-expect-error A standalone result operation interrupts a continuation.
base('first')('and id = 1');
// @ts-expect-error Both refinements contribute required values.
prepared.run({ where: { kind: 'web' } });
// @ts-expect-error The final conjunction must be complete.
query.where('id > 0 and');
// @ts-expect-error A numeric requirement cannot share a string parameter.
query.where('id > $value and kind = $value').run({ where: { value: 'web' } });
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('suggests the current vocabulary after and in strings and fluent condition bodies', () => {
  const prefix = `import { createQuery } from '../src/index.js'; const query = createQuery({ collection: [] as { id: number; kind: 'web' | 'backend' }[] });\n`;
  const calls = ['query("where id > 0 and " );', 'query.where("id > 0 and " );', 'query.where(\'id > 0\')("and " );'];
  const expected = ["where id > 0 and kind = 'web'", "id > 0 and kind = 'web'", "and kind = 'web'"];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    for (const [index, call] of calls.entries()) {
      const position = text.indexOf(call, prefix.length) + call.lastIndexOf('"');
      const entries = service.getCompletionsAtPosition(fixturePath, position, {})?.entries.map((entry) => entry.name);

      expect(entries).toContain(expected[index]);
      expect(entries).toContain(expected[index]!.replace("kind = 'web'", 'kind in $'));
    }
  } finally {
    service.dispose();
  }
});

it('infers nested coalesce values and exact dependent projection parameters', () => {
  const text = `import { createQuery } from '../src/index.js';
const query = createQuery({ collection: [] as { name: string | null; count: number | undefined }[] });
const rows: { title: string }[] = query('select coalesce(name, $fallback) as title', { select: { fallback: 'missing' } });
const nested: { value: number }[] = query.select('coalesce(count, coalesce(null, $fallback)) as value').run({ select: { fallback: 0 } });
const nullish: { value: undefined }[] = query('select coalesce(null, undefined) as value');
const prepared = query.select('coalesce(name, $fallback) as label').where('label = $expected');
const filtered: { label: string }[] = prepared.run({ select: { fallback: 'missing' }, where: { expected: 'missing' } });
const numeric = query.select('coalesce(count, $fallback) as value').where('value > $minimum');
const numbers: { value: number }[] = numeric.run({ select: { fallback: 0 }, where: { minimum: 1 } });
// @ts-expect-error Numeric downstream filters constrain the fallback parameter.
numeric.run({ select: { fallback: 'wrong' }, where: { minimum: 1 } });
const literal: { label: 'missing' }[] = prepared.run({ select: { fallback: 'missing' }, where: { expected: 'missing' } });
const literalFilter = query.select('coalesce(name, $fallback) as label').where("label = 'app'");
literalFilter.run({ select: { fallback: 'app' } });
literalFilter.run({ select: { fallback: 'other' } });
// @ts-expect-error Literal comparisons keep a fallback within the literal's primitive type.
literalFilter.run({ select: { fallback: false } });
// @ts-expect-error The fallback is required even when the input may be empty.
query('select coalesce(name, $fallback) as label');
// @ts-expect-error Nested references remain exact.
query.select('coalesce(name, $fallback) as label').run({ select: { fallback: 'missing', extra: 1 } });
// @ts-expect-error Optional projection values are forbidden inside functions too.
query.select('coalesce(name, $fallback?) as label');
// @ts-expect-error Functions require an alias.
query.select('coalesce(name, null)');
// @ts-expect-error coalesce requires two or more arguments.
query.select('coalesce(name) as label');
// @ts-expect-error Removed fields are unavailable within expressions.
query.select('count').select('coalesce(name, null) as label');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('completes coalesce arguments, nested expressions and the alias boundary', () => {
  const prefix = `import { createQuery } from '../src/index.js'; const query = createQuery({ collection: [] as { name: string | null; fallback: string }[] });\n`;
  const cases = [
    ['coalesce(', 'coalesce(name'],
    ['coalesce(name, ', 'coalesce(name, fallback'],
    ['coalesce(name, coalesce(', 'coalesce(name, coalesce(fallback'],
    ['coalesce(name, coalesce(null, fallback', 'coalesce(name, coalesce(null, fallback)'],
    ['coalesce(name, fallback)', 'coalesce(name, fallback) as'],
  ] as const;
  const calls = cases.map(([input]) => `query.select(${JSON.stringify(input)});`);
  const direct = 'query("select coalesce(name, ");';
  const text = prefix + calls.join('\n') + '\n' + direct;
  const service = createService(text);

  try {
    for (const [index, call] of calls.entries()) {
      const entries = service
        .getCompletionsAtPosition(fixturePath, text.indexOf(call, prefix.length) + call.length - 3, {})
        ?.entries.map((entry) => entry.name);

      expect(entries).toContain(cases[index]![1]);
    }

    expect(
      service.getCompletionsAtPosition(fixturePath, text.indexOf(direct) + direct.length - 3, {})?.entries.map((entry) => entry.name),
    ).toContain('select coalesce(name, fallback');
  } finally {
    service.dispose();
  }
});

it('keeps registration, scalar parameters, callable rows and decimal literals sound', () => {
  const text = `import { createQuery } from '../src/index.js';
const rows = [{ id: 1 }];
declare const enabled: boolean;
// @ts-expect-error Conditional plural names must be narrowed before registration.
createQuery({ sources: { person: enabled ? rows : { collection: rows, plural: 'people' as const } } });
const conditional = createQuery({ sources: { item: enabled ? { collection: rows, extras: { open: (row: { id: number }) => row.id > 0 } } : { collection: rows } } });
// @ts-expect-error A predicate absent from one branch is not guaranteed.
conditional('items where open');
// @ts-expect-error Accessors use the same guaranteed vocabulary.
conditional.items.where('open');
const callable = Object.assign(() => 42, { id: 1 });
const result: number | undefined = createQuery({ collection: [callable] })('first')?.();
const dates = createQuery({ collection: [{ date: new Date() }] });
// @ts-expect-error Runtime equality parameters only accept scalar values.
dates('where date = $date', { where: { date: new Date() } });
const decimals = createQuery({ collection: [] as { price: 1.5 }[] });
const narrowed: { price: 1.5 }[] = decimals('where price = 1.50');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('preserves correlations when selecting and filtering discriminated unions', () => {
  const text = `import { createQuery } from '../src/index.js';
type Item = { kind: 'a'; value: number } | { kind: 'b'; value: string };
const query = createQuery({ collection: [] as Item[] });
const direct: { kind: 'a'; value: number }[] = query("select kind, value where kind = 'a'");
const fluent: { kind: 'b'; value: string }[] = query.select('kind, value').where("kind = 'b'").run();
const parameter: { category: 'a'; value: number }[] = query.select('kind as category, value').where('category = $kind').run({ where: { kind: 'a' } });
const preserved: Item[] = query('select kind, value');
// @ts-expect-error Filtering to a cannot produce a string value.
const wrong: { kind: 'a'; value: string }[] = query("select kind, value where kind = 'a'");
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('narrows parameter equality using execution values without narrowing skipped optional filters', () => {
  const text = `import { createQuery, defineQuery } from '../src/index.js';
type Part = { id: number; kind: 'web' | 'backend'; owner: string | null | undefined };
const parts: Part[] = [];
const query = createQuery({ sources: { part: parts } });
const before: { kind: 'backend' }[] = query('parts where kind = $kind select kind', { where: { kind: 'backend' } });
const after: { kind: 'backend' }[] = query.parts('select kind where kind = $kind', { where: { kind: 'backend' } });
const prepared = query.parts.where('kind = $kind').select('kind as category').where('category = $category');
const alias: { category: 'backend' }[] = prepared.run({ where: { kind: 'backend', category: 'backend' } });
const first: { category: 'backend' } | undefined = prepared.first().run({ where: { kind: 'backend', category: 'backend' } });
const reusable = defineQuery<Part>()().where('kind = $kind').select('kind');
const bound: { kind: 'backend' }[] = reusable.on(parts).run({ where: { kind: 'backend' } });
const nullValue: { owner: null }[] = query.parts.select('owner').where('owner = $owner').run({ where: { owner: null } });
const undefinedValue: { owner: undefined }[] = query.parts.select('owner').where('owner = $owner').run({ where: { owner: undefined } });
const optional = query.parts.select('kind').where('kind = $kind?');
const supplied: { kind: 'backend' }[] = optional.run({ where: { kind: 'backend' } });
const missing: { kind: Part['kind'] }[] = optional.run();
const skipped: { kind: Part['kind'] }[] = optional.run({ where: { kind: undefined } });
// @ts-expect-error An omitted optional filter cannot narrow.
const unsafeMissing: { kind: 'backend' }[] = optional.run();
// @ts-expect-error Undefined skips an optional filter.
const unsafeSkip: { kind: 'backend' }[] = optional.run({ where: { kind: undefined } });
function dynamic(kind: Part['kind'], options: { kind?: Part['kind'] }) {
  // @ts-expect-error A union parameter cannot establish one specific literal.
  const widened: { kind: 'backend' }[] = query.parts.select('kind').where('kind = $kind').run({ where: { kind } });
  // @ts-expect-error An optional property may be missing at runtime.
  const absent: { kind: 'backend' }[] = optional.run({ where: options });
}
type Union = { kind: 'web'; url: string } | { kind: 'backend'; port: number };
const discriminated = createQuery({ collection: [] as Union[] });
const backend: { kind: 'backend'; port: number }[] = discriminated('where kind = $kind', { where: { kind: 'backend' } });
const replaced: { category: 'web' }[] = query.parts.where('kind = $kind').select("'web' as category").run({ where: { kind: 'backend' } });
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('narrows literal equality through strings, aliases, fluent stages and union members', () => {
  const text = `import { createQuery, defineQuery } from '../src/index.js';
type Part = { id: string; kind: 'web' | 'backend'; active: boolean };
const parts: Part[] = [];
const query = createQuery({ sources: { part: parts } });
const direct: { id: string; kind: 'backend' }[] = query("parts select id, kind where kind = 'backend'");
const before: { id: string; kind: 'backend' }[] = query("parts where kind = 'backend' select id, kind");
const fluent: { id: string; kind: 'backend' }[] = query.parts.select('id, kind').where("kind = 'backend'").run();
const alias: { category: 'backend' }[] = query.parts.select('kind as category').where("category = 'backend'").run();
const first: (Part & { kind: 'backend' }) | undefined = query("first part where kind = 'backend'");
const active: (Part & { active: true })[] = query.parts.where('active = true').run();
const definition = defineQuery<Part>()().where("kind = 'backend'");
const subtype: { id: string; kind: 'backend'; active: boolean; extra: number }[] = definition.on([] as (Part & { extra: number })[]).run();
type Union = { kind: 'web'; url: string } | { kind: 'backend'; port: number };
const union = createQuery({ collection: [] as Union[] });
const backend: { kind: 'backend'; port: number }[] = union("where kind = 'backend'");
const projected: { port: number }[] = union.build("where kind = 'backend'").select('port').run();
const parameter: { kind: 'backend' }[] = query('parts select kind where kind = $kind', { where: { kind: 'backend' } });
// @ts-expect-error Numeric ordering does not establish an exact numeric literal.
const numeric: { value: 2 }[] = createQuery({ collection: [] as { value: number }[] })('where value > 1');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('displays direct, fluent, prepared and unprojected results as concrete object shapes', () => {
  const text = `import { createQuery } from '../src/index.js';
const query = createQuery({ sources: { part: [{ id: 1, name: 'Ada' }] } });
const result = query('parts select id, name');
const fluent = query.parts.select('id, name').run();
const first = query('first part select id, name');
const all = query('parts');
const prepared = query.parts.build('select id, name').run();
const parameterized = query('parts select id, name where id = $id', { where: { id: 1 } });
function generic<T extends { id: number }>(items: T[]) {
  const bound = createQuery({ collection: items });
  const rows: T[] = bound('all');
  const first: T | undefined = bound('first');
  return { rows, first };
}`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath)).toEqual([]);

    for (const name of ['result', 'fluent', 'first', 'all', 'prepared', 'parameterized']) {
      const position = text.indexOf(`const ${name}`) + 6;
      const display = service
        .getQuickInfoAtPosition(fixturePath, position)
        ?.displayParts?.map((part) => part.text)
        .join('');

      expect(display).toContain('id: 1;');
      expect(display).toContain('name: "Ada";');
      expect(display).not.toContain('Output<');
      expect(display).not.toContain('Show<');
    }
  } finally {
    service.dispose();
  }
});

it('suggests literal equality values after projection in strings and fluent calls', () => {
  const prefix = `import { createQuery } from '../src/index.js';
const parts: { id: string; kind: 'web' | 'backend'; archived: boolean }[] = [];
const query = createQuery({ sources: { part: parts } });\n`;
  const cases = [
    ['query', 'parts select id, kind where kind = '],
    ['query.parts', 'parts select id, kind where kind = '],
    ["query.parts.select('id, kind').where", 'kind = '],
    ['query', "parts select id, kind where kind = 'w"],
    ["query.parts.select('id, kind').where", "kind = 'w"],
    ["query.parts.select('kind as category').where", 'category = '],
  ] as const;
  const calls = cases.map(([callee, expression]) => `${callee}(${JSON.stringify(expression)});`);
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    for (const [index, call] of calls.entries()) {
      const position = text.indexOf(call, prefix.length) + call.length - 3;
      const entries = service.getCompletionsAtPosition(fixturePath, position, {})?.entries.map((entry) => entry.name);
      const expression = cases[index]![1];
      const stem = expression.slice(0, expression.lastIndexOf('=') + 2);

      expect(entries).toContain(`${stem}'web'`);
      expect(entries).toContain(`${stem}'backend'`);
    }
  } finally {
    service.dispose();
  }
});

it('completes select fields through the public predicate-configured registry', () => {
  const prefix = `import { createQuery } from '../src/index.js';
const parts: { id: string; kind: 'web' | 'backend'; archived: boolean }[] = [];
const query = createQuery({ sources: { part: { collection: parts, extras: { open: part => !part.archived } } } });\n`;
  const calls = ["query('parts select ');", "query.parts('parts select ');", "query('parts where open select ');"];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    for (const call of calls) {
      const position = text.indexOf(call, prefix.length) + call.length - 3;
      const candidates = service.getCompletionsAtPosition(fixturePath, position, {})?.entries.map((entry) => entry.name);
      const expression = call.slice(call.indexOf("'") + 1, -3);

      expect(candidates).toContain(`${expression}id`);
      expect(candidates).toContain(`${expression}kind`);
    }
  } finally {
    service.dispose();
  }
});

it('keeps source-aware strings, return shapes and parameter checks consistent between registry and accessor', () => {
  const text = `
import { createQuery } from '../src/index.js';
const users: { id: number; name: string }[] = [];
const query = createQuery({ sources: { user: users, person: { collection: users, plural: 'people' } } });
const first = query('first user where id > $id', { where: { id: 1 } });
const same: typeof first = query.users('first user where id > $id', { where: { id: 1 } });
const row: { id: number; name: string } | undefined = first;
const any: boolean = query('any users where id > 0');
const none: boolean = query.users('none users where id > 0');
const alias = query('first person select name');
const aliasRow: { name: string } | undefined = query.people('first person select name');
// @ts-expect-error Both entry points require the referenced numeric value.
query('first user where id > $id');
// @ts-expect-error Both entry points require the referenced numeric value.
query.users('first user where id > $id');
// @ts-expect-error The operator and field vocabulary agree.
query('first user where name > $id', { where: { id: 1 } });
// @ts-expect-error The operator and field vocabulary agree.
query.users('first user where name > $id', { where: { id: 1 } });
// @ts-expect-error The selected accessor cannot switch to a different source.
query.users('first person where id > 0');
// @ts-expect-error A result operation uses its declared source-selection rule.
query('first users where id > 0');
// @ts-expect-error A result operation uses its declared source-selection rule.
query.users('first users where id > 0');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('shares source-aware completion candidates at the registry root and accessor', () => {
  const prefix = `import { createQuery } from '../src/index.js';
const query = createQuery({ sources: { user: [{ id: 1, name: 'John Doe' }] } });\n`;
  const expressions = ["query('first user where ');", "query.users('first user where ');"];
  const text = prefix + expressions.join('\n');
  const service = createService(text);

  try {
    const candidates = expressions.map((expression) => {
      const position = text.indexOf(expression, prefix.length) + expression.length - 3;

      return service
        .getCompletionsAtPosition(fixturePath, position, {})
        ?.entries.map((entry) => entry.name)
        .filter((entry) => entry.startsWith('first user where '))
        .sort();
    });

    expect(candidates[0]).toContain('first user where id > $');
    expect(candidates[0]).toEqual(candidates[1]);
  } finally {
    service.dispose();
  }
});

it('reports missing execution values as missing arguments rather than an invalid expression', () => {
  const text = `import { createQuery } from '../src/index.js';
const query = createQuery({ sources: { user: [{ id: 1, name: 'John Doe' }] } });
query('first user where id > $id');
query.users('first user where id > $id');`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.code)).toEqual([2554, 2554]);
  } finally {
    service.dispose();
  }
});

it('shows configuration option documentation in editor completions', () => {
  const prelude = `import { createQuery } from '../src/index.js'; const rows = [{ id: 1 }];\n`;
  const cases = [
    ['createQuery({  });', 'collection'],
    ['createQuery({  });', 'sources'],
    ['createQuery({ sources: { user: { collection: rows,  } } });', 'plural'],
    ['createQuery({ collection: rows,  });', 'extras'],
  ] as const;

  const text = prelude + [...new Set(cases.map(([call]) => call))].join('\n');
  const service = createService(text);

  try {
    for (const [call, property] of cases) {
      const position = text.indexOf(call, prelude.length) + call.indexOf('  ') + 1;
      const entry = service.getCompletionsAtPosition(fixturePath, position, {})?.entries.find((candidate) => candidate.name === property);
      const info = entry && service.getCompletionEntryDetails(fixturePath, position, entry.name, {}, entry.source, {}, entry.data);

      expect(info?.documentation?.map((part) => part.text).join(''), property).not.toBe('');
      expect(info?.documentation?.length, property).toBeGreaterThan(0);
    }
  } finally {
    service.dispose();
  }
});
it('offers stage and field completions in a bound direct string, including an empty string', () => {
  const prefix = `${prelude}
import { createQuery } from '../src/index.js';
const direct = createQuery({ collection: () => items });
`;

  const cases = [
    ['', ['select', 'where']],
    ['se', ['select']],
    ['select ', ['select id', 'select kind', 'select archived']],
    ['where ', ['where id = $', 'where kind = $']],
    [
      'select id, archived as hidden where ',
      ['select id, archived as hidden where id = $', 'select id, archived as hidden where hidden = $'],
    ],
  ] as const;
  const calls = cases.map(([input]) => `direct(${JSON.stringify(input)});`);
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    const diagnostics = service.getSemanticDiagnostics(fixturePath);

    for (const [index, [, expected]] of cases.entries()) {
      const call = calls[index] ?? '';
      const start = text.indexOf(call, prefix.length);
      const entries = service.getCompletionsAtPosition(fixturePath, start + call.length - 3, {})?.entries.map((entry) => entry.name);

      for (const suggestion of expected) {
        expect(entries).toContain(suggestion);
      }

      expect(
        diagnostics.some(
          (diagnostic) =>
            (diagnostic.start ?? -1) >= start &&
            (diagnostic.start ?? -1) < start + call.length &&
            (diagnostic.code === 2345 || diagnostic.code === 2769),
        ),
      ).toBe(true);
    }
  } finally {
    service.dispose();
  }
});

it('proves dependent values, numeric constraints, original input and bound execution with the installed compiler', () => {
  const text = `${prelude}
const rows = projected.where('label = $expected').run(items, { select: { label: 'app' }, where: { expected: 'app' } });
const label: 'app' = rows[0]!.label;
const numeric = projected.where('label > $minimum');
numeric.run(items, { select: { label: 3 }, where: { minimum: 2 } });
// @ts-expect-error Numeric operators constrain the projected parameter.
numeric.run(items, { select: { label: 'app' }, where: { minimum: 2 } });
// @ts-expect-error Downstream values depend on the supplied projection value.
projected.where('label = $expected').run(items, { select: { label: 'app' }, where: { expected: 1 } });
// @ts-expect-error Execution checks the original input, not the projection.
projected.run([{ id: 1, label: 'app' }], { select: { label: 'app' }, where: {} });
const bound = projected.on(items).where('label = $expected');
bound.run({ select: { label: 'app' }, where: { expected: 'app' } });
// @ts-expect-error Bound queries cannot accept another collection.
bound.run(items, { select: { label: 'app' }, where: { expected: 'app' } });
// @ts-expect-error Projection removes the original vocabulary.
projected.where('archived = $value');
const twice = query.select('id, archived as hidden').where('hidden = $hidden').select('id');
// @ts-expect-error A second projection drops aliases too.
twice.where('hidden = $value');
`;
  const service = createService(text);

  try {
    expect(
      service
        .getSemanticDiagnostics(fixturePath)
        .map((diagnostic) => ({ message: diagnostic.messageText, line: text.slice(0, diagnostic.start).split('\n').length })),
    ).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('continues quoted selections, literal aliases, comma lists and repeated stages in configured getter queries', () => {
  const prefix = `${prelude}
import { createQuery } from '../src/index.js';
const direct = createQuery({ collection: () => items });
`;
  const cases = [
    ['select "id" ', ['select "id" as', 'select "id",', 'select "id" where', 'select "id" select']],
    ["select 'something' ", ["select 'something' as"]],
    ["select 'something' as title ", ["select 'something' as title where", "select 'something' as title select"]],
    ['select id, ', ['select id, kind', 'select id, archived']],
    ['select id where id > 0 select ', ['select id where id > 0 select id']],
    ['select archived as hidden where hidden = false select ', ['select archived as hidden where hidden = false select hidden']],
  ] as const;
  const calls = cases.map(([input]) => `direct(${JSON.stringify(input)});`);
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    for (const [index, [, expected]] of cases.entries()) {
      const call = calls[index] ?? '';
      const position = text.indexOf(call, prefix.length) + call.length - 3;
      const entries = service.getCompletionsAtPosition(fixturePath, position, {})?.entries.map((entry) => entry.name);

      for (const suggestion of expected) {
        expect(entries).toContain(JSON.stringify(suggestion).slice(1, -1));
      }
    }
  } finally {
    service.dispose();
  }
});

it('offers pipeline completion through the normalized registry and its source accessor', () => {
  const prefix = `${prelude}
import { createQuery } from '../src/index.js';
const registry = createQuery({ sources: { part: items } });
`;
  const cases = [
    ['registry', '', ['parts']],
    ['registry', 'parts ', ['parts select', 'parts where']],
    ['registry', 'parts select ', ['parts select id', 'parts select kind']],
    ['registry', 'parts select id ', ['parts select id where', 'parts select id,']],
    ['registry.parts', 'select id ', ['select id where', 'select id,']],
  ] as const;
  const calls = cases.map(([query, input]) => `${query}(${JSON.stringify(input)});`);
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    for (const [index, [, , expected]] of cases.entries()) {
      const call = calls[index] ?? '';
      const position = text.indexOf(call, prefix.length) + call.length - 3;
      const entries = service.getCompletionsAtPosition(fixturePath, position, {})?.entries.map((entry) => entry.name);

      for (const suggestion of expected) {
        expect(entries).toContain(JSON.stringify(suggestion).slice(1, -1));
      }
    }
  } finally {
    service.dispose();
  }
});

it('offers current-shape fields and numeric operators in actual language-service completions', () => {
  const text = `${prelude}projected.where('');`;
  const service = createService(text);

  try {
    const entries = service.getCompletionsAtPosition(fixturePath, text.lastIndexOf("');"), {})?.entries.map((entry) => entry.name);

    expect(entries).toContain('id = $');
    expect(entries).toContain('label = $');
    expect(entries).toContain('label > $');
    expect(entries).not.toContain('archived = $');
  } finally {
    service.dispose();
  }
});

it('shares stage state across complete strings, callable refinements and fluent methods', () => {
  const text = `${prelude}
const complete = query('select id, $label as label where label = $expected select id');
const composed = query('select id, $label as label')('where label = $expected')('select id');
const fluent = projected.where('label = $expected').select('id');
const options = { select: { label: 'app' as const }, where: { expected: 'app' as const } };
const a: { id: number }[] = complete.run(items, options);
const b: typeof a = composed.run(() => items, options);
const c: typeof a = fluent.run(items, options);
// @ts-expect-error Dropped projection values are still required at execution.
complete.run(items, { where: { expected: 'app' } });
// @ts-expect-error Dropped aliases retain their dependent parameter constraints.
composed.run(items, { select: { label: 'app' }, where: { expected: false } });
// @ts-expect-error A later complete-string stage cannot access removed fields.
query('select id where archived = $hidden');
// @ts-expect-error Every comma-separated selection must resolve.
query.select('id, missing');
// @ts-expect-error No alias is visible within its own projection.
query.select('id as identifier, identifier');
const filters = query.where('id > $minimum').where('kind = $kind').select('id');
filters.run(items, { where: { minimum: 0, kind: 'web' } });
// @ts-expect-error Earlier filter parameters survive later filters and projections.
filters.run(items, { where: { kind: 'web' } });
const conflict = query.where('id = $same').where('kind = $same');
// @ts-expect-error Repeated incompatible filter requirements cannot be satisfied.
conflict.run(items, { where: { same: 1 } });
const independent = query.select('id, $id as label').where('id = $id');
independent.run(items, { select: { id: 'text' }, where: { id: 1 } });
// @ts-expect-error Only referenced projection parameters are allowed.
complete.run(items, { select: { label: 'app', extra: true }, where: { expected: 'app' } });
// @ts-expect-error Only referenced namespaces are allowed.
query.where('id = $id').run(items, { where: { id: 1 }, select: {} });
`;
  const service = createService(text);

  try {
    expect(
      service
        .getSemanticDiagnostics(fixturePath)
        .map((diagnostic) => ({ message: diagnostic.messageText, line: text.slice(0, diagnostic.start).split('\n').length })),
    ).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('prepares execution-only terminals without requiring collection data at construction', () => {
  const text = `${prelude}
const first = query.select('id').first();
const row: { id: number } | undefined = first.run(items);
const exists: boolean = query.any().run(items);
const absent: boolean = query.on(items).none().run();
const parameterized = projected.where('label = $expected').first();
const result = parameterized.run(items, { select: { label: 'app' }, where: { expected: 'app' } });
const label: 'app' | undefined = result?.label;
// @ts-expect-error Reusable terminals require their original collection at execution.
first.run();
// @ts-expect-error A terminal is no longer refinable.
first.select('id');
// @ts-expect-error A terminal is no longer callable with strings.
first('select id');
// @ts-expect-error Parameter-free execution accepts no options object.
first.run(items, {});
// @ts-expect-error Required parameters remain required after a terminal.
parameterized.run(items);
const extended = [{ id: 1, kind: 'web' as const, archived: false, extra: true }];
const unchanged: typeof extended = query.run(extended);
`;
  const service = createService(text);

  try {
    expect(
      service
        .getSemanticDiagnostics(fixturePath)
        .map((diagnostic) => ({ message: diagnostic.messageText, line: text.slice(0, diagnostic.start).split('\n').length })),
    ).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('completes conditions against projected fields in complete strings and callable branches', () => {
  for (const call of ["query('select id, $label as label where ');", "projected('where ');"]) {
    const text = `${prelude}${call}`;
    const service = createService(text);

    try {
      const entries = service.getCompletionsAtPosition(fixturePath, text.lastIndexOf("');"), {})?.entries.map((entry) => entry.name);
      const prefix = call.startsWith('query(') ? 'select id, $label as label where ' : 'where ';

      expect(entries).toContain(`${prefix}id = $`);
      expect(entries).toContain(`${prefix}label = $`);
      expect(entries).toContain(`${prefix}label > $`);
      expect(entries).not.toContain(`${prefix}archived = $`);
    } finally {
      service.dispose();
    }
  }
});

it('keeps optional filters optional and rejects extra execution keys from variables', () => {
  const text = `${prelude}
const optional = query.where('id = $id?');
optional.run(items);
optional.run(items, {});
optional.run(items, { where: {} });
optional.run(items, { where: { id: undefined } });
optional.on(items).first().run();
const mixed = optional.where('kind = $kind');
mixed.run(items, { where: { kind: 'web' } });
// @ts-expect-error Required conditions still require an options object.
mixed.run(items);
// @ts-expect-error Required values still require their namespace.
mixed.run(items, {});
// @ts-expect-error Optional parameters still have a field-specific value type.
optional.run(items, { where: { id: 'wrong' } });
// @ts-expect-error Null is supplied, not an omitted numeric value.
optional.run(items, { where: { id: null } });
const nullable = prototype<{ value: number | null }>().where('value = $value?');
nullable.run([{ value: null }], { where: { value: null } });
const extraWhere = { where: { id: 1, surprise: true } };
// @ts-expect-error Nested filter keys are exact even when options come from a variable.
optional.run(items, extraWhere);
const extraSelect = { select: { label: 'app', surprise: true } };
// @ts-expect-error Nested projection keys are exact even when options come from a variable.
projected.run(items, extraSelect);
const requiredAgain = optional.where('id = $id');
// @ts-expect-error A required occurrence overrides optional occurrences of the same name.
requiredAgain.run(items);
requiredAgain.run(items, { where: { id: 1 } });
const dropped = projected.where('label = $expected?').select('id');
dropped.run(items, { select: { label: 'app' } });
// @ts-expect-error Optional filters do not make projection values optional.
dropped.run(items);
// @ts-expect-error Projection parameters cannot use optional syntax.
query.select('$label? as label');
// @ts-expect-error Incomplete parameter markers are suggestions, not executable conditions.
query('where id = $');
`;
  const service = createService(text);

  try {
    expect(
      service
        .getSemanticDiagnostics(fixturePath)
        .map((diagnostic) => ({ message: diagnostic.messageText, line: text.slice(0, diagnostic.start).split('\n').length })),
    ).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('respects double-quoted identifiers, escaped names, commas and whitespace at stage boundaries', () => {
  const text = `${prelude}
const reserved = prototype<{ where: number; select: boolean; 'odd, field': string; 'a"b': number }>();
const source = [{ where: 1, select: true, 'odd, field': 'ok', 'a"b': 2 }];
const pipeline = reserved('select "where" as id,"select" as hidden where id = $id select id');
const result: { id: number }[] = pipeline.run(source, { where: { id: 1 } });
const fluent = reserved.select('"odd, field" as "group by"').select('"group by" as title');
const titles: { title: string }[] = fluent.run(source);
const escaped: { value: number }[] = reserved.select('"a\\\\"b" as value').run(source);
query('  select id,kind\\n where id=$id\\t select kind  ').run(items, { where: { id: 1 } });
// @ts-expect-error Reserved field names require quotes.
reserved.select('where');
// @ts-expect-error Reserved aliases require quotes too.
query.select('id as where');
// @ts-expect-error Duplicate output names are rejected.
query.select('id, kind as id');
// @ts-expect-error Quoting does not permit duplicate output names.
query.select('id, kind as "id"');
// @ts-expect-error Missing expressions after commas are rejected.
query.select('id,');
// @ts-expect-error Unterminated identifiers are rejected.
query('select "id');
// @ts-expect-error Single quotes do not identify fields.
query.select("'id'");
// @ts-expect-error Invalid escapes are rejected.
query.select('"i\\\\qd"');
`;
  const service = createService(text);

  try {
    expect(
      service
        .getSemanticDiagnostics(fixturePath)
        .map((diagnostic) => ({ message: diagnostic.messageText, line: text.slice(0, diagnostic.start).split('\n').length })),
    ).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('executes complete strings with the same inference and options as prepared bound queries', () => {
  const text = `${prelude}
const bound = query.on(items);
const direct = bound('select id, $label as label where label = $expected', { select: { label: 'app' }, where: { expected: 'app' } });
const label: 'app' = direct[0]!.label;
const prepared = bound.build('select id, $label as label')('where label = $expected');
const rows: typeof direct = prepared.run({ select: { label: 'app' }, where: { expected: 'app' } });
const selectedRows: { id: number }[] = bound('select id');
bound('where id = $id?');
const numeric = bound('select $value as value where value > $minimum', { select: { value: 3 }, where: { minimum: 2 } });
const value: 3 = numeric[0]!.value;
// @ts-expect-error Direct numeric comparisons constrain projection values too.
bound('select $value as value where value > $minimum', { select: { value: 'wrong' }, where: { minimum: 2 } });
// @ts-expect-error Direct strings retain dependent parameter checking.
bound('select $label as label where label = $expected', { select: { label: 'app' }, where: { expected: false } });
// @ts-expect-error Direct execution cannot omit required parameters.
bound('where id = $id');
// @ts-expect-error Parameter-free direct execution cannot accept options.
bound('select id', {});
// @ts-expect-error Bound direct execution cannot accept another collection.
bound('select id', items);
// @ts-expect-error Complete strings reject removed fields.
bound('select id where kind = $kind', { where: { kind: 'web' } });
`;
  const service = createService(text);

  try {
    expect(
      service
        .getSemanticDiagnostics(fixturePath)
        .map((diagnostic) => ({ message: diagnostic.messageText, line: text.slice(0, diagnostic.start).split('\n').length })),
    ).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('suggests quoted reserved fields while excluding numeric operators for text', () => {
  const text = `${prelude}const reserved = prototype<{ where: number; title: string }>(); reserved.where('');`;
  const service = createService(text);

  try {
    const entries = service.getCompletionsAtPosition(fixturePath, text.lastIndexOf("');"), {})?.entries.map((entry) => entry.name);

    expect(entries).toContain('"where" = $');
    expect(entries).toContain('"where" > $');
    expect(entries).toContain('title = $');
    expect(entries).not.toContain('where = $');
    expect(entries).not.toContain('title > $');
  } finally {
    service.dispose();
  }
});

it('checks actual factory declarations, literal expressions, registry selection and dynamic input boundaries', () => {
  const text = `${prelude}
import { createQuery } from '../src/index.js';
const bound = createQuery({ collection: items });
const rows = bound('select id, archived as hidden where hidden = false select id');
const id: number = rows[0]!.id;
const registry = createQuery({ sources: { part: items } });
registry('parts select id');
registry('  parts\\nselect id');
registry.parts.select('id').run();
// @ts-expect-error A registry root must select a source before field methods.
registry.select('id');
// @ts-expect-error Unknown source headers are rejected.
registry('other select id');
// @ts-expect-error The source name is plural for collection pipelines.
registry('part select id');
// @ts-expect-error The selected source determines the vocabulary.
registry('parts select missing');
// @ts-expect-error Literal equality checks field values.
bound('where kind = false');
// @ts-expect-error Numeric operators reject text literals.
bound("where id > 'wrong'");
function dynamic(text: string, union: 'select id' | 'select kind') {
  // @ts-expect-error Dynamic strings cannot bypass grammar validation.
  bound(text);
  // @ts-expect-error Dynamic projections cannot bypass grammar validation.
  bound.select(text);
  // @ts-expect-error Narrow expression unions before executing them.
  bound(union);
}
`;
  const service = createService(text);

  try {
    expect(service.getSyntacticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
    expect(
      service
        .getSemanticDiagnostics(fixturePath)
        .map((diagnostic) => ({ message: diagnostic.messageText, line: text.slice(0, diagnostic.start).split('\n').length })),
    ).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('types sort stages against the current shape and orderable primitive domains', () => {
  const text = `import { createQuery, defineQuery } from '../src/index.js';
type Part = { id: number; kind: 'web' | 'backend'; archived: boolean; score: number | null; tags: string[]; mixed: string | number; created: Date };
const parts: Part[] = [];
const query = createQuery({ collection: parts });
const sorted: Part[] = query('order by kind, id desc');
const projected: { key: number; kind: 'web' }[] = query("where kind = 'web' order by archived desc select id as key, kind order by key nulls first");
const first: { id: number } | undefined = query('order by score desc nulls last select id first');
const prefixed: Part | undefined = query('first order by score nulls first');
const fluent: { id: number }[] = query.where('archived = false').orderBy('score desc nulls last, id').select('id').run();
const reusable: Part | undefined = defineQuery<Part>()().orderBy('id desc').first().run(parts);
const fallback: { title: string }[] = query.select("coalesce(kind, 'none') as title").orderBy('title').run();
const narrowed: { kind: 'backend' }[] = query('where kind = $kind order by id select kind', { where: { kind: 'backend' } });
const chained = query.where('archived = false')('order by id')('select id');
chained.run();
// @ts-expect-error Removed fields cannot be sort keys.
query('select id order by kind');
// @ts-expect-error Arrays are not orderable.
query('order by tags');
// @ts-expect-error Objects are not orderable.
query('order by created');
// @ts-expect-error Mixed primitive domains are not orderable.
query('order by mixed');
// @ts-expect-error Parameter-valued projections have no static sort domain.
query.select('$label as label').orderBy('label');
// @ts-expect-error Unknown modifiers are rejected.
query('order by id up');
// @ts-expect-error nulls needs a placement.
query('order by id nulls');
// @ts-expect-error and cannot continue a sort stage.
query('where archived = false order by id and kind = $kind');
// @ts-expect-error A trailing comma is incomplete.
query.orderBy('id,');
// @ts-expect-error Fluent methods only accept one stage body.
query.orderBy('id first');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('completes sort stages, orderable keys and modifiers in strings and fluent calls', () => {
  const prefix = `import { createQuery } from '../src/index.js';
const query = createQuery({ collection: [{ id: 1, kind: 'web' as 'web' | 'backend', tags: ['a'], score: null as number | null }] });\n`;
  const calls = [
    "query('where id > 0 ');",
    "query('order ');",
    "query('order by ');",
    "query('order by id ');",
    "query('order by id desc, ');",
    "query('select id as key order by ');",
    "query.orderBy('');",
    "query.orderBy('score n');",
  ];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    const entries = calls.map((call) =>
      service
        .getCompletionsAtPosition(fixturePath, text.indexOf(call, prefix.length) + call.length - 3, {})
        ?.entries.map((entry) => entry.name),
    );

    expect(entries[0]).toContain('where id > 0 order by');
    expect(entries[1]).toContain('order by');
    expect(entries[2]).toEqual(expect.arrayContaining(['order by id', 'order by kind', 'order by score']));
    expect(entries[2]).not.toContain('order by tags');
    expect(entries[3]).toEqual(expect.arrayContaining(['order by id asc', 'order by id desc', 'order by id nulls last', 'order by id,']));
    expect(entries[3]).toEqual(expect.arrayContaining(['order by id first', 'order by id select']));
    expect(entries[4]).toEqual(expect.arrayContaining(['order by id desc, kind', 'order by id desc, score']));
    expect(entries[5]).toContain('select id as key order by key');
    expect(entries[5]).not.toContain('select id as key order by id');
    expect(entries[6]).toEqual(expect.arrayContaining(['id', 'kind', 'score']));
    expect(entries[7]).toEqual(expect.arrayContaining(['score nulls first', 'score nulls last']));
  } finally {
    service.dispose();
  }
});

it('infers grouped select output and rejects unresolved or ungrouped access', () => {
  const text = `import { createQuery, defineQuery } from '../src/index.js';
type Part = { id: number; kind: 'web' | 'backend'; region: string | null; archived: boolean; tags: string[]; created: Date };
const parts: Part[] = [];
const query = createQuery({ collection: parts });
const totals: { kind: 'web' | 'backend'; total: number }[] = query('group by kind select kind, count() as total');
const filtered: { kind: 'web' | 'backend'; total: number }[] = query('where archived = false group by kind select kind, count() as total where total > $minimum order by total desc', { where: { minimum: 1 } });
const multi: { category: 'web' | 'backend'; region: string | null; total: number }[] = query('group by kind, region select kind as category, region, count() as total');
const regrouped: { total: number; kinds: number }[] = query('group by kind select kind, count() as total group by total select total, count() as kinds');
const first: { total: number } | undefined = query('group by kind select count() as total first');
const narrowed: { kind: 'web'; total: number }[] = query("where kind = 'web' group by kind select kind, count() as total");
const fluent: { kind: 'web' | 'backend'; total: number }[] = query.where('archived = false').groupBy('kind').select('kind, count() as total').run();
const reusable: { archived: boolean; total: number }[] = defineQuery<Part>()().groupBy('archived').select('archived, count() as total').run(parts);
const refined: { total: number }[] = query.build('where archived = false')('group by kind select count() as total').run();
// @ts-expect-error Ungrouped fields are unavailable after group by.
query('group by kind select id');
// @ts-expect-error group by must be resolved by select.
query('group by kind');
// @ts-expect-error Terminals cannot follow an unresolved group.
query('group by kind first');
// @ts-expect-error Only select can follow group by.
query('group by kind where kind = $kind');
// @ts-expect-error count() is only available after group by.
query('select count() as total');
// @ts-expect-error count() requires an alias.
query('group by kind select count()');
// @ts-expect-error Arrays are not grouping keys.
query('group by tags select count() as total');
// @ts-expect-error Objects are not grouping keys.
query('group by created select count() as total');
// @ts-expect-error A grouped fluent state cannot execute.
query.groupBy('kind').run();
// @ts-expect-error A grouped fluent state cannot filter.
query.groupBy('kind').where('kind = $kind');
// @ts-expect-error The refinement must resolve its own group.
query.build('where archived = false')('group by kind');
// @ts-expect-error Parameter-valued projections are not grouping keys.
query.select('$label as label').groupBy('label');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('completes group keys, the resolving select and count in strings and fluent calls', () => {
  const prefix = `import { createQuery } from '../src/index.js';
const query = createQuery({ collection: [{ id: 1, kind: 'web' as 'web' | 'backend', tags: ['a'] }] });\n`;
  const calls = [
    "query('where id > 0 ');",
    "query('group by ');",
    "query('group by kind ');",
    "query('group by kind select ');",
    "query('group by kind select count() ');",
    "query.groupBy('');",
    "query.groupBy('kind').select('');",
  ];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    const entries = calls.map((call) =>
      service
        .getCompletionsAtPosition(fixturePath, text.indexOf(call, prefix.length) + call.length - 3, {})
        ?.entries.map((entry) => entry.name),
    );

    expect(entries[0]).toContain('where id > 0 group by');
    expect(entries[1]).toEqual(expect.arrayContaining(['group by id', 'group by kind']));
    expect(entries[1]).not.toContain('group by tags');
    expect(entries[2]).toEqual(expect.arrayContaining(['group by kind select', 'group by kind,']));
    expect(entries[2]).not.toContain('group by kind first');
    expect(entries[2]).not.toContain('group by kind where');
    expect(entries[3]).toEqual(expect.arrayContaining(['group by kind select kind', 'group by kind select count() as']));
    expect(entries[3]).not.toContain('group by kind select id');
    expect(entries[4]).toContain('group by kind select count() as');
    expect(entries[5]).toEqual(expect.arrayContaining(['id', 'kind']));
    expect(entries[6]).toEqual(expect.arrayContaining(['kind', 'count() as']));
  } finally {
    service.dispose();
  }
});

it('infers aggregate results, nullable fallbacks and valid argument domains', () => {
  const text = `import { createQuery } from '../src/index.js';
type Sale = { region: 'eu' | 'us'; amount: number | null; units: number; product: 'a' | 'b'; rush: boolean; label: string | number; tags: string[] };
const query = createQuery({ collection: [] as Sale[] });
const rows: { region: 'eu' | 'us'; total: number | null; mean: number | null; count: number; most: number; cheapest: 'a' | 'b'; rushed: boolean }[] =
  query('group by region select region, sum(amount) as total, avg(amount) as mean, sum(units) as count, max(units) as most, min(product) as cheapest, max(rush) as rushed');
const exact: { units: number }[] = query('group by region select sum(units) as units');
const fallback: { total: number }[] = query('group by region select coalesce(sum(amount), 0) as total');
const downstream: { region: 'eu' | 'us' }[] = query('group by region select region, sum(units) as total where total > $minimum order by total select region', { where: { minimum: 1 } });
const aliased: { area: 'eu' | 'us'; low: number }[] = query('select region as area, units as value group by area select area, min(value) as low');
const fluent: { rush: boolean; high: number | null }[] = query.groupBy('rush').select('rush, max(amount) as high').run();
// @ts-expect-error sum requires a number field.
query('group by region select sum(product) as total');
// @ts-expect-error avg requires a number field.
query('group by region select avg(rush) as mean');
// @ts-expect-error min requires a single primitive domain.
query('group by region select min(label) as low');
// @ts-expect-error Arrays cannot be aggregated.
query('group by region select max(tags) as high');
// @ts-expect-error Aggregates are only available after group by.
query('select sum(units) as total');
// @ts-expect-error Aggregates need an alias.
query('group by region select sum(units)');
// @ts-expect-error Aggregates read fields of the grouped rows.
query('select region group by region select sum(units) as total');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('completes aggregate names and their valid member fields', () => {
  const prefix = `import { createQuery } from '../src/index.js';
const query = createQuery({ collection: [{ id: 1, kind: 'web' as 'web' | 'backend', name: 'x', tags: ['a'] }] });\n`;
  const calls = [
    "query('group by kind select ');",
    "query('group by kind select sum(');",
    "query('group by kind select max(');",
    "query('group by kind select max(na');",
    "query('group by kind select sum(id) ');",
    "query('group by kind select coalesce(sum(');",
  ];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    const entries = calls.map((call) =>
      service
        .getCompletionsAtPosition(fixturePath, text.indexOf(call, prefix.length) + call.length - 3, {})
        ?.entries.map((entry) => entry.name),
    );

    expect(entries[0]).toEqual(
      expect.arrayContaining([
        'group by kind select sum(',
        'group by kind select avg(',
        'group by kind select min(',
        'group by kind select max(',
      ]),
    );
    expect(entries[1]).toContain('group by kind select sum(id)');
    expect(entries[1]).not.toContain('group by kind select sum(name)');
    expect(entries[2]).toEqual(
      expect.arrayContaining(['group by kind select max(id)', 'group by kind select max(kind)', 'group by kind select max(name)']),
    );
    expect(entries[2]).not.toContain('group by kind select max(tags)');
    expect(entries[3]).toContain('group by kind select max(name)');
    expect(entries[4]).toContain('group by kind select sum(id) as');
    expect(entries[5]).toContain('group by kind select coalesce(sum(id)');
  } finally {
    service.dispose();
  }
});

it('addresses review findings on unions, fallbacks, continuations and nullish aggregates', () => {
  const text = `import { createQuery } from '../src/index.js';
type Variant = { kind: 'a'; value: number } | { kind: 'b'; message: string };
const variants = createQuery({ collection: [] as Variant[] });
// @ts-expect-error A field from only one union member cannot be selected.
variants('select value');
// @ts-expect-error The fluent form rejects variant-only fields too.
variants.select('value');
const narrowed: { value: number }[] = variants("where kind = 'a' select value");
const shared: { tag: 'a' | 'b' }[] = variants('select kind as tag');
const numbers = createQuery({ collection: [{ id: 1 }] });
const reachable = numbers.select("coalesce($value, 'unset') as value").where('value > 0');
// @ts-expect-error A nullish first value would reach a non-numeric fallback.
reachable.run({ select: { value: null } });
reachable.run({ select: { value: 1 } });
const numeric = numbers.select('coalesce($value, $fallback) as value').where('value > 0');
numeric.run({ select: { value: null, fallback: 2 } });
type Person = { name: string | null };
const people = createQuery({ collection: [] as Person[] });
const alice: { label: 'Alice' }[] = people.select('coalesce(name, $fallback) as label').where("label = 'Alice'").run({ select: { fallback: 'Unknown' } });
const parameterOnly = numbers.select('$label as label').where("label = 'app'");
// @ts-expect-error A parameter-only projection must still be able to equal the literal.
parameterOnly.run({ select: { label: 'other' } });
const continued: { id: number } | undefined = numbers.where('id > 0')('and id > 0 first').run();
type Sale = { status: 'pending'; region: 'eu'; amount: null } | { status: 'paid'; region: 'eu'; amount: number };
const sales = createQuery({ collection: [] as Sale[] });
const pending: { region: 'eu'; total: null }[] = sales('where status = $status group by region select region, sum(amount) as total', { where: { status: 'pending' } });
const prepared: { region: 'eu'; total: null }[] = sales.build('where status = $status group by region select region, sum(amount) as total').run({ where: { status: 'pending' } });
const paid: { region: 'eu'; total: number | null }[] = sales('group by region select region, sum(amount) as total');
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('unions or branches, keeps and tighter, and preserves parentheses', () => {
  const text = `import { createQuery, defineQuery } from '../src/index.js';
type Part = { id: number; kind: 'web' | 'backend'; archived: boolean };
const parts: Part[] = [];
const query = createQuery({ collection: parts, extras: { open: (part: Part) => !part.archived } });
const either: ({ kind: 'web' } | { kind: 'backend' })[] = query("where kind = 'web' or kind = 'backend'");
const precedence: ({ kind: 'web'; id: number } | { kind: 'backend'; id: 1 })[] = query("where kind = 'web' or kind = 'backend' and id = 1");
// @ts-expect-error and binds only the last or branch, so the web branch keeps every id.
const overnarrowed: ({ kind: 'web'; id: 1 } | { kind: 'backend'; id: 1 })[] = query("where kind = 'web' or kind = 'backend' and id = 1");
const grouped: ({ kind: 'web'; id: 1 } | { kind: 'backend'; id: 1 })[] = query("where (kind = 'web' or kind = 'backend') and id = 1");
const continued: ({ kind: 'web'; id: number } | { kind: 'backend'; id: 1 })[] = query.where("kind = 'web' or kind = 'backend'")('and id = 1').run();
const sealed: ({ kind: 'web'; id: 1 } | { kind: 'backend'; id: 1 })[] = query.where("(kind = 'web' or kind = 'backend')")('and id = 1').run();
const widened: Part[] = query.where('open or kind = $kind?').run();
// @ts-expect-error A skipped optional branch matches every row, so kind stays broad.
const onlyWeb: { kind: 'web' }[] = query.where('open or kind = $kind?').run();
type Variant = { kind: 'web'; url: string } | { kind: 'backend'; port: number } | { kind: 'mobile'; store: string };
const variants = createQuery({ collection: [] as Variant[] });
const apps: ({ kind: 'web'; url: string } | { kind: 'backend'; port: number })[] = variants("where kind = 'web' or kind = 'backend'");
// @ts-expect-error A predicate branch leaves the original rows in the union.
const notNarrowed: { kind: 'web' }[] = query("where open or kind = 'web'");
// @ts-expect-error The other variant remains, so port is not available on every row.
variants("where kind = 'web' or kind = 'backend' select port");
const options = query.where('kind = $kind or id = $id');
options.run({ where: { kind: 'web', id: 1 } });
// @ts-expect-error Both or branches contribute required parameters.
options.run({ where: { kind: 'web' } });
// @ts-expect-error A continuation cannot cross a projection.
query.select('id')("or kind = 'web'");
// @ts-expect-error or requires a preceding filter.
query.build('or id = 1');
const definition = defineQuery<Part>()().where("kind = 'web' or kind = 'backend'");
const defined: ({ kind: 'web' } | { kind: 'backend' })[] = definition.on(parts).run();
`;
  const service = createService(text);

  try {
    expect(service.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
  } finally {
    service.dispose();
  }
});

it('suggests stages after a parenthesized or and accepts either projected literal', () => {
  const text = `import { createQuery } from '../src/index.js';
const query = createQuery({ collection: [] as { id: number }[] });
const chosen: { tag: 'b' }[] = query.select('$tag as tag').where("tag = 'a' or tag = 'b'").run({ select: { tag: 'b' } });
const other: { tag: 'a' }[] = query.select('$tag as tag').where("tag = 'a' or tag = 'b'").run({ select: { tag: 'a' } });
// @ts-expect-error The projected value must equal one of the or literals.
query.select('$tag as tag').where("tag = 'a' or tag = 'b'").run({ select: { tag: 'c' } });
// @ts-expect-error and requires the parameter to satisfy both literals.
query.select('$tag as tag').where("tag = 'a' and tag = 'b'").run({ select: { tag: 'a' } });
const ids: { id: 1 | 2 }[] = query('where id = 1 or id = 2');
const numericTag: { tag: number }[] = query.select('$tag as tag').where("tag = 'a' or tag > 1").run({ select: { tag: 2 } });
const textOrNumber: { tag: 'a' | 1 }[] = query.select('$tag as tag').where("tag = 1 or tag = 'a'").run({ select: { tag: 'a' } });
const numberOrText: { tag: 'a' | 1 }[] = query.select('$tag as tag').where("tag = 1 or tag = 'a'").run({ select: { tag: 1 } });
// @ts-expect-error A numeric comparison rejects text even on another branch.
query.select('$tag as tag').where("tag = 'a' or tag > 1").run({ select: { tag: 'a' } });
// @ts-expect-error One parameter cannot be both a scalar and a membership list.
query.where('id = $value or id in $value').run({ where: { value: 2 } });
`;
  const checked = createService(text);
  const prefix = `import { createQuery } from '../src/index.js'; const query = createQuery({ collection: [] as { id: number }[] });\n`;
  const calls = ['query("where (id = 1 or id = 2) select " );', "query.where('(id = 1 or id = 2) and ' );"];
  const completions = prefix + calls.join('\n');
  const service = createService(completions);

  try {
    expect(checked.getSemanticDiagnostics(fixturePath).map((diagnostic) => diagnostic.messageText)).toEqual([]);
    const selectAt = completions.indexOf(calls[0]!, prefix.length) + calls[0]!.lastIndexOf('"');
    const andAt = completions.indexOf(calls[1]!, prefix.length) + calls[1]!.lastIndexOf("'");
    const selectEntries = service.getCompletionsAtPosition(fixturePath, selectAt, {})?.entries.map((entry) => entry.name);
    const andEntries = service.getCompletionsAtPosition(fixturePath, andAt, {})?.entries.map((entry) => entry.name);

    expect(selectEntries).toContain('where (id = 1 or id = 2) select id');
    expect(andEntries).toContain('(id = 1 or id = 2) and id = 1');
  } finally {
    checked.dispose();
    service.dispose();
  }
});

it('suggests or continuations against the incoming row, not the previous branch', () => {
  const prefix = `import { createQuery } from '../src/index.js'; const query = createQuery({ collection: [] as { id: number; kind: 'web' | 'backend' }[] });\n`;
  const calls = ['query("where kind = \'web\' or " );', 'query.where("kind = \'web\' or " );', 'query.where("kind = \'web\'")("or " );'];
  const expected = ["where kind = 'web' or kind = 'backend'", "kind = 'web' or kind = 'backend'", "or kind = 'backend'"];
  const text = prefix + calls.join('\n');
  const service = createService(text);

  try {
    for (const [index, call] of calls.entries()) {
      const position = text.indexOf(call, prefix.length) + call.lastIndexOf('"');
      const entries = service.getCompletionsAtPosition(fixturePath, position, {})?.entries.map((entry) => entry.name);

      expect(entries, call).toContain(expected[index]);
    }
  } finally {
    service.dispose();
  }
});
