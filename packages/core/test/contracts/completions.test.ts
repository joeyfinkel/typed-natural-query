import ts from 'typescript';

import { describe, expect, it } from 'vite-plus/test';

import { createService, fixturePath } from '../helpers/language-service.js';

function completions(input: string) {
  const text = `import {createQuery} from '../src/index.js';
const items: {value: 1e-7; large: 1e21; tags: readonly []}[] = [];
const query = createQuery(items);
query('${input}');`;
  const service = createService(text);

  try {
    return (
      service
        .getCompletionsAtPosition(fixturePath, text.lastIndexOf("');"), {})
        ?.entries.filter((entry) => entry.kind === ts.ScriptElementKind.string)
        .map((entry) => entry.name) ?? []
    );
  } finally {
    service.dispose();
  }
}

describe('operand completion regressions', () => {
  it('suggests decimal spellings for literals TypeScript renders in scientific notation', () => {
    expect(completions('where value is ')).toContain('where value is 0.0000001');
    expect(completions('where value is ')).not.toContain('where value is 1e-7');
    expect(completions('where large is ')).toContain('where large is 1000000000000000000000');
  }, 15000);

  it('does not suggest impossible membership operators or parameters for empty tuples', () => {
    expect(completions('where tags ')).toEqual(['where tags is']);
    expect(completions('where tags contains ')).toEqual([]);
  });
});
