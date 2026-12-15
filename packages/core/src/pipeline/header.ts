import { syntax, tokenize } from './tokenize.js';

export interface PipelineSubject {
  readonly name: string;
  readonly plural: string;
}

export const operations = new Set<string>(['all', 'first', 'any', 'none']);

/** Registry routing and selected-source bindings interpret the same operation/subject header. */
export function pipelineHeader(expression: unknown, subjects: readonly PipelineSubject[], selected?: PipelineSubject) {
  if (typeof expression !== 'string') {
    syntax(expression, 'Expected a query string.');
  }

  const tokens = tokenize(expression);
  const leading = tokens[0];
  const hasOperation = leading !== undefined && !leading.quoted && operations.has(leading.text);
  const candidate = tokens[hasOperation ? 1 : 0];
  const subject = candidate?.quoted
    ? undefined
    : subjects.find((source) => candidate?.text === (hasOperation && leading?.text === 'first' ? source.name : source.plural));

  if (!selected && !subject) {
    syntax(expression, 'Expected a registered source before the query stages.', candidate?.position ?? expression.length);
  }

  if (selected && subject && selected !== subject) {
    syntax(expression, 'The query names a different source than this accessor.', candidate?.position ?? 0);
  }

  if (!subject || !candidate) {
    return { subject: selected, expression };
  }

  const tail = expression.slice(candidate.position + candidate.text.length).trim();
  const body = [hasOperation ? leading?.text : undefined, tail].filter(Boolean).join(' ') || 'all';

  return { subject, expression: body };
}
