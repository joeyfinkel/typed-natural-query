import ts from 'typescript';

import { expect, it } from 'vite-plus/test';

import { createService, fixturePath } from '../helpers/language-service.js';

const prelude = `
import { defineQuery } from '../src/index.js';
import { z } from 'zod';
const parts = defineQuery({ input: z.object({ id: z.number(), kind: z.enum(['web', 'backend']), archived: z.boolean() }), extras: { open: part => !part.archived } });
const web = parts.build('first where open and kind is web');
const unfiltered = parts.build('first');
const spaced = parts.build('  first where open  ');
const refined = unfiltered('where open')('and id is $id');
`;

function completions(call: string) {
  const text = `${prelude}${call}`;
  const service = createService(text);

  try {
    return (
      service
        .getCompletionsAtPosition(fixturePath, text.lastIndexOf("'"), {})
        ?.entries.filter((entry) => entry.kind === ts.ScriptElementKind.string)
        .map((entry) => entry.name)
        .sort() ?? []
    );
  } finally {
    service.dispose();
  }
}

it('offers complete query grammar while preparing a result operation', () => {
  expect(completions("parts.build('');")).toEqual(['all', 'any', 'first', 'none', 'where']);
  expect(completions("parts.build('first where kind is ');")).toContain('first where kind is web');
});

it('completes refinements using the vocabulary and accumulated prefix', () => {
  expect(completions("web('');")).toEqual(['and']);
  expect(completions("web('and ');")).toContain('and open');
  expect(completions("web('and id is greater ');")).toContain('and id is greater than');
  expect(completions("unfiltered('');")).toEqual(['where']);
  expect(completions("spaced('and ');")).toContain('and id');
});

it('keeps later higher-order calls aware of the accumulated grammar and field types', () => {
  expect(completions("refined('');")).toEqual(['and']);
  expect(completions("refined('and kind is ');")).toEqual(['and kind is $', 'and kind is backend', 'and kind is not', 'and kind is web']);
  expect(completions("refined('and id is greater ');")).toEqual(['and id is greater than']);
});
