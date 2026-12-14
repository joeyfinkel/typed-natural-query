import ts from 'typescript';

import { expect, it } from 'vite-plus/test';

import { createService, fixturePath } from '../helpers/language-service.js';

it('suggests definition fields and extras inside a generic function', () => {
  const text = `
import { defineQuery } from '../src/index.js';
interface Part { id: number; archived: boolean }
const parts = defineQuery<Part>()({ extras: { open: part => !part.archived } });
function select<T extends Part>(items: T[]) {
  return parts.on(items)('where ');
}
`;
  const service = createService(text);

  try {
    const entries = service
      .getCompletionsAtPosition(fixturePath, text.lastIndexOf("');"), {})
      ?.entries.filter((entry) => entry.kind === ts.ScriptElementKind.string)
      .map((entry) => entry.name)
      .sort();

    expect(entries).toEqual(['where archived', 'where id', 'where not', 'where open']);
  } finally {
    service.dispose();
  }
});

it('offers an optional suffix for a named operand', () => {
  const text = `
import { defineQuery } from '../src/index.js';
const query = defineQuery<{ id: number }>()().on([]);
query('where id is $id');
`;
  const service = createService(text);

  try {
    const entries = service
      .getCompletionsAtPosition(fixturePath, text.lastIndexOf("');"), {})
      ?.entries.filter((entry) => entry.kind === ts.ScriptElementKind.string)
      .map((entry) => entry.name);

    expect(entries).toContain('where id is $id?');
  } finally {
    service.dispose();
  }
});
