import ts from 'typescript';

import { describe, expect, it } from 'vite-plus/test';

import { createService, fixturePath } from '../helpers/language-service.js';

const prelude = `
import { createQuery } from '../src/index.js';
const parts: { id: number; kind: 'web' | 'backend'; archived: boolean }[] = [];
const extras = { open: (part: typeof parts[number]) => !part.archived };
const query = createQuery(parts, { extras });
const queries = createQuery({ part: { collection: parts, extras }, user: [{role: 'admin' as const}] });
`;

function completions(input: string, receiver = 'query') {
  const text = `${prelude}${receiver}('${input}');`;
  const service = createService(text);

  try {
    return (
      service
        .getCompletionsAtPosition(fixturePath, text.lastIndexOf("');"), {})
        ?.entries.filter((entry) => entry.kind === ts.ScriptElementKind.string)
        .map((entry) => entry.name)
        .sort() ?? []
    );
  } finally {
    service.dispose();
  }
}

describe('bound query IntelliSense', () => {
  it('starts with operations and where rather than collection names in both public forms', () => {
    expect(completions('')).toEqual(['all', 'any', 'first', 'none', 'where']);
    expect(completions('', 'queries.parts')).toEqual(['all', 'any', 'first', 'none', 'where']);
    expect(completions('', 'queries')).toEqual(['any', 'first', 'no', 'parts', 'users']);
  });

  it('uses only the selected fields and extras and completes their operators', () => {
    expect(completions('where ')).toEqual(['where archived', 'where id', 'where kind', 'where not', 'where open']);
    expect(completions('where ', 'queries.users')).toEqual(['where role']);
    expect(completions('where kind is ')).toEqual(['where kind is $', 'where kind is backend', 'where kind is not', 'where kind is web']);
    expect(completions('first where id is greater ')).toEqual(['first where id is greater than']);
    expect(completions('all where kind is ')).toContain('all where kind is web');
    expect(completions('where missing and ')).toEqual([]);
  }, 15000);
});
