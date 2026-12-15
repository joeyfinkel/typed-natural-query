import { QuerySyntaxError } from '../errors.js';

import { parseQuery } from './parse.js';

import { tokenize } from './tokenize.js';

import type { RegisteredSource } from '../query/registry.js';

/**
 * Parse the public source-free grammar and retain caller-facing error positions.
 * @param expression - Complete expression including its result operation.
 * @param source - Selected source vocabulary; its collection is not read.
 */
export function parseBoundQuery(expression: string, source: RegisteredSource) {
  const first = tokenize(expression)[0];

  if (!first || first.quoted) {
    throw new QuerySyntaxError({ expression, reason: 'Expected where, all, first, any, or none.' });
  }

  const tail = expression.slice(first.position + first.text.length);
  let header = `${source.plural} `;
  let remaining = expression;

  if (first.text === 'all') {
    header = source.plural;
    remaining = tail;
  } else if (first.text === 'first') {
    header = `first ${source.name}`;
    remaining = tail;
  } else if (first.text === 'any' || first.text === 'none') {
    header = `${first.text === 'none' ? 'no' : 'any'} ${source.plural}`;
    remaining = tail;
  } else if (first.text !== 'where') {
    throw new QuerySyntaxError({
      expression,
      reason: 'Select the source outside the query string; start with where or a result operation.',
    });
  }

  const translated = `${header}${remaining}`;

  try {
    return parseQuery(translated, [source]);
  } catch (error) {
    if (error instanceof QuerySyntaxError) {
      const position = error.context.position;
      const offset = header.length + remaining.length - expression.length;

      throw new QuerySyntaxError(
        {
          expression,
          reason: error.context.reason,
          ...(position === undefined ? {} : { position: Math.max(0, position - offset) }),
        },
        { cause: error },
      );
    }

    throw error;
  }
}
