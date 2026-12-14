import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { describe, expect, it } from 'vite-plus/test';

const fixturePath = fileURLToPath(new URL('./completion-fixture.ts', import.meta.url)).replaceAll('\\', '/');
const prelude = `
import { createQuery } from '../src/index.js';
const parts: { id: number; archived: boolean; kind: 'web' | 'backend'; name: string; priority: 1 | 2 | 3; tags: readonly ('featured' | 'internal')[]; owner?: string | null; mixed: string | number; raw: unknown }[] = [];
const query = createQuery({
  part: { collection: parts, extras: { open: part => !part.archived } },
  person: { collection: parts, plural: 'people' },
  fish: { collection: parts, plural: 'fish' },
});
`;

function createService(text: string) {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2024,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
  };
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [fixturePath],
    getScriptVersion: () => '0',
    getScriptSnapshot: (path) => {
      const content = path === fixturePath ? text : ts.sys.readFile(path);

      return content === undefined ? undefined : ts.ScriptSnapshot.fromString(content);
    },
    getCurrentDirectory: () => ts.sys.getCurrentDirectory(),
    getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
    fileExists: (path) => path === fixturePath || ts.sys.fileExists(path),
    readFile: (path) => (path === fixturePath ? text : ts.sys.readFile(path)),
    readDirectory: ts.sys.readDirectory,
  };

  return ts.createLanguageService(host);
}

function completions(input: string, context = prelude) {
  const text = `${context}query('${input}');`;
  const position = text.lastIndexOf("');");
  const service = createService(text);

  try {
    const result = service.getCompletionsAtPosition(fixturePath, position, {});

    return (
      result?.entries
        .filter((entry) => entry.kind === ts.ScriptElementKind.string)
        .map((entry) => ({
          name: entry.name,
          replacement: entry.replacementSpan ? text.slice(entry.replacementSpan.start, ts.textSpanEnd(entry.replacementSpan)) : undefined,
        })) ?? []
    );
  } finally {
    service.dispose();
  }
}

describe('native TypeScript completions', () => {
  it('offers only plural subjects and operation prefixes at empty input', () => {
    expect(
      completions('')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['any', 'first', 'fish', 'no', 'parts', 'people']);
  });

  it('offers singular names after first and plural names after any or no', () => {
    expect(
      completions('first ')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['first fish', 'first part', 'first person']);
    expect(
      completions('any ')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['any fish', 'any parts', 'any people']);
    expect(
      completions('no ')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['no fish', 'no parts', 'no people']);
  });

  it('preserves the prefix when replacing a partially typed subject', () => {
    const entries = completions('first pa');

    expect(entries).toContainEqual({ name: 'first part', replacement: 'first pa' });
  });

  it('does not recover suggestions after an invalid earlier token', () => {
    expect(completions('unknown ')).toEqual([]);
    expect(completions('first unknown ')).toEqual([]);
  });

  it('walks fields, multiword operators, values, and conjunctions incrementally', () => {
    expect(completions('parts where ').map((entry) => entry.name)).toContain('parts where open');
    expect(completions('parts where not ').map((entry) => entry.name)).toEqual(['parts where not open']);
    expect(
      completions('parts where kind ')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['parts where kind contains', 'parts where kind ends', 'parts where kind is', 'parts where kind starts']);
    expect(
      completions('parts where kind is ')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['parts where kind is $', 'parts where kind is backend', 'parts where kind is not', 'parts where kind is web']);
    expect(completions('parts where priority is greater ').map((entry) => entry.name)).toEqual(['parts where priority is greater than']);
    expect(
      completions('parts where priority is at ')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['parts where priority is at least', 'parts where priority is at most']);
    expect(completions('parts where tags does not ').map((entry) => entry.name)).toEqual(['parts where tags does not contain']);
    expect(completions('parts where kind is web and ').map((entry) => entry.name)).toContain('parts where kind is web and priority');
    expect(completions('parts where kind is weeb and ')).toEqual([]);
  }, 15000);

  it('provides finite entry points for broad string values without widening validation', () => {
    expect(
      completions('parts where name contains ')
        .map((entry) => entry.name)
        .sort(),
    ).toEqual(['parts where name contains ""', 'parts where name contains $', "parts where name contains \\'\\'"]);
  });

  it('offers both comparisons and conjunctions when an extra shares a field name', () => {
    const context = prelude.replace('open: part => !part.archived', 'open: part => !part.archived, id: part => part.id > 0');
    const names = completions('parts where id ', context).map((entry) => entry.name);

    expect(names).toContain('parts where id is');
    expect(names).toContain('parts where id and');
  });

  it('does not emit literal suggestions for an unresolved interpolated suffix', () => {
    const text = prelude + '\ndeclare const suffix: string;\nquery(`parts${suffix}`);';
    const service = createService(text);

    try {
      const entries = service.getCompletionsAtPosition(fixturePath, text.lastIndexOf('`'), {})?.entries ?? [];

      expect(entries.filter((entry) => entry.kind === ts.ScriptElementKind.string)).toEqual([]);
      expect(service.getSemanticDiagnostics(fixturePath)).toHaveLength(1);
    } finally {
      service.dispose();
    }
  });

  it('rejects incomplete, mismatched, dynamic, and surplus-argument calls', () => {
    const text = `${prelude}
query('parts');
query('first part');
query('people');
// @ts-expect-error incomplete query
query('first ');
// @ts-expect-error wrong grammatical number
query('first parts');
// @ts-expect-error wrong grammatical number
query('any part');
// @ts-expect-error override replaces the default plural
query('persons');
// @ts-expect-error no parameter references means no second argument
query('parts', {});
declare const dynamic: string;
// @ts-expect-error dynamically widened expressions are not statically validated
query(dynamic);
declare const plural: string;
// @ts-expect-error widened names would disable whole-query validation
createQuery({ person: { collection: parts, plural } });
declare const registry: Record<string, typeof parts>;
const widened = createQuery(registry);
// @ts-expect-error widened registry names cannot supply a statically validated grammar
widened('ghosts');
// @ts-expect-error operation prefixes must not accept arbitrary or empty subjects
widened('first ');
query('parts where open and kind is web');
query('first part where priority is at least $minimum', { minimum: 4 });
query('parts where kind is $kind', { kind: 'web' });
query('parts where name contains "$literal"');
query('parts where name is "a and b"');
query('parts where owner is null');
// @ts-expect-error unknown field
query('parts where role is admin');
// @ts-expect-error extras belong to their subject
query('people where open');
// @ts-expect-error wrong literal value
query('parts where kind is weeb');
// @ts-expect-error boolean ordering is unsupported
query('parts where archived is greater than 3');
// @ts-expect-error mixed unions do not expose numeric ordering
query('parts where mixed is at least 3');
// @ts-expect-error unknown fields do not expose operators
query('parts where raw is anything');
// @ts-expect-error null tests only exist for declared nullable members
query('parts where id is null');
// @ts-expect-error required parameter argument
query('parts where id is $id');
// @ts-expect-error parameter type comes from its operand
query('parts where id is $id', { id: 'wrong' });
// @ts-expect-error equality respects literal unions
query('parts where kind is $kind', { kind: 'weeb' });
// @ts-expect-error array membership respects element types
query('parts where tags contains $tag', { tag: 'other' });
// @ts-expect-error incompatible repeated parameter uses
query('parts where kind is $same and priority is $same', { same: 'web' });
const surplus = { id: 1, unused: true };
// @ts-expect-error exact parameter keys, even from variables
query('parts where id is $id', surplus);
// @ts-expect-error a quoted dollar-prefixed literal does not introduce an argument
query('parts where name is "$literal"', { literal: 'wrong' });
// @ts-expect-error malformed numeric-looking text must be quoted
query('parts where name is 01');
// @ts-expect-error incomplete conjunction
query('parts where open and');
declare const maybeInvalid: 'parts' | 'ghosts';
// @ts-expect-error every member of an expression union must be valid
query(maybeInvalid);
declare const dynamicExtras: Record<string, (part: typeof parts[number]) => boolean>;
const dynamicVocabulary = createQuery({ part: { collection: parts, extras: dynamicExtras } });
// @ts-expect-error widened extras must not allow arbitrary words as predicates
dynamicVocabulary('parts where invented');
declare const needsNarrowing: 'parts' | 'parts where id is $id';
// @ts-expect-error narrow expression unions before calling to preserve parameter-dependent arity
query(needsNarrowing);
// @ts-expect-error present-value comparison does not accept undefined parameters
query('parts where owner is $owner', { owner: undefined });
// @ts-expect-error wrong parameter name
query('parts where id is $id', { other: 1 });
// @ts-expect-error invalid parameter identifier
query('parts where id is $1id', { '1id': 1 });
`;
    const service = createService(text);

    try {
      expect(service.getSyntacticDiagnostics(fixturePath)).toEqual([]);
      expect(
        service.getSemanticDiagnostics(fixturePath).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')),
      ).toEqual([]);
    } finally {
      service.dispose();
    }
  });
});
