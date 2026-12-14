import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { describe, expect, it } from 'vite-plus/test';

const fixturePath = fileURLToPath(new URL('./completion-fixture.ts', import.meta.url)).replaceAll('\\', '/');
const prelude = `
import { createQuery } from '../src/index.js';
const parts: { id: number; archived: boolean }[] = [];
const query = createQuery({
  part: parts,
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

function completions(input: string) {
  const text = `${prelude}query('${input}');`;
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
