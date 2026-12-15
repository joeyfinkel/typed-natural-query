import { identifier, syntax, tokenize, type Token } from './tokenize.js';

export type Value =
  | { readonly kind: 'field'; readonly name: string; readonly position: number }
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null | undefined; readonly position: number }
  | { readonly kind: 'parameter'; readonly name: string; readonly optional: boolean; readonly position: number };
export type Stage =
  | { readonly kind: 'predicate'; readonly name: string; readonly negate: boolean }
  | { readonly kind: 'select'; readonly fields: readonly { readonly name: string; readonly value: Value }[] }
  | {
      readonly kind: 'where';
      readonly field: string;
      readonly operator: '=' | '>';
      readonly value: Exclude<Value, { kind: 'field' }>;
      readonly position: number;
    };
export type Operation = 'all' | 'first' | 'any' | 'none';

export interface ParsedPipeline {
  readonly stages: readonly Stage[];
  readonly fields: ReadonlySet<string> | undefined;
  readonly operation: Operation | undefined;
}

function value(token: Token | undefined, expression: string): Value {
  if (token && (token.text.startsWith("'") || (!token.quoted && /^(true|false|null|undefined|-?(0|[1-9]\d*)(\.\d+)?)$/.test(token.text)))) {
    const literal = token.text.startsWith("'")
      ? token.value
      : token.text === 'null'
        ? null
        : token.text === 'undefined'
          ? undefined
          : token.text === 'true'
            ? true
            : token.text === 'false'
              ? false
              : Number(token.text);

    if (typeof literal === 'number' && !Number.isFinite(literal)) {
      syntax(expression, 'Numeric literals must be finite.', token.position);
    }

    return Object.freeze({ kind: 'literal', value: literal, position: token.position });
  }

  if (token && !token.quoted && token.text.startsWith('$')) {
    const match = /^\$([A-Za-z_][A-Za-z0-9_]*)(\?)?$/.exec(token.text);

    if (!match?.[1]) {
      syntax(expression, 'Expected a named parameter.', token.position);
    }

    return Object.freeze({ kind: 'parameter', name: match[1], optional: match[2] === '?', position: token.position });
  }

  return Object.freeze({ kind: 'field', name: identifier(token, expression), position: token?.position ?? expression.length });
}

function checkField(name: string, fields: ReadonlySet<string> | undefined, expression: string, position: number) {
  if (fields && !fields.has(name)) {
    syntax(expression, `Field "${name}" is unavailable after projection.`, position);
  }
}

function parseStage(
  kind: string,
  tokens: Token[],
  expression: string,
  fields: ReadonlySet<string> | undefined,
  extras: ReadonlyMap<string, (row: object) => boolean>,
): Stage {
  if (kind === 'where') {
    const negate = tokens[0]?.text === 'not' && !tokens[0]?.quoted;
    const predicate = tokens[negate ? 1 : 0];

    if (fields === undefined && tokens.length === (negate ? 2 : 1) && predicate && !predicate.quoted && extras.has(predicate.text)) {
      return Object.freeze({ kind: 'predicate', name: predicate.text, negate });
    }

    const field = identifier(tokens[0], expression);
    const operator = tokens[1]?.text;
    const right = value(tokens[2], expression);

    if (tokens.length !== 3 || (operator !== '=' && operator !== '>') || right.kind === 'field') {
      syntax(expression, 'Expected a field, = or >, and a parameter or scalar literal.', tokens[1]?.position ?? expression.length);
    }

    if (operator === '>' && right.kind === 'literal' && typeof right.value !== 'number') {
      syntax(expression, 'Numeric comparisons require a numeric literal.', right.position);
    }

    checkField(field, fields, expression, tokens[0]?.position ?? 0);

    return Object.freeze({ kind: 'where', field, operator, value: right, position: tokens[0]?.position ?? 0 });
  }

  const selections: { readonly name: string; readonly value: Value }[] = [];
  const names = new Set<string>();
  let start = 0;

  for (let index = 0; index <= tokens.length; index++) {
    if (index !== tokens.length && (tokens[index]?.quoted || tokens[index]?.text !== ',')) {
      continue;
    }

    const entry = tokens.slice(start, index);
    const selected = value(entry[0], expression);
    const alias = entry[1];
    const name = entry.length === 1 && selected.kind === 'field' ? selected.name : identifier(entry[2], expression);

    if ((entry.length !== 1 && entry.length !== 3) || (entry.length === 3 && (alias?.quoted || alias?.text !== 'as'))) {
      syntax(expression, 'Expected a selected field or expression with an as alias.', entry[0]?.position ?? expression.length);
    }

    if (selected.kind === 'parameter' && (selected.optional || entry.length !== 3)) {
      syntax(expression, 'Projection parameters require an alias and cannot be optional.', selected.position);
    }

    if (selected.kind === 'field') {
      checkField(selected.name, fields, expression, selected.position);
    }

    if (names.has(name)) {
      syntax(expression, `Duplicate output name "${name}".`, entry[2]?.position ?? entry[0]?.position ?? 0);
    }

    names.add(name);
    selections.push(Object.freeze({ name, value: selected }));
    start = index + 1;
  }

  return Object.freeze({ kind: 'select', fields: Object.freeze(selections) });
}

/** Compile only against stage vocabulary; never read a collection or execution values. */
export function parsePipeline(
  expression: unknown,
  incoming?: ReadonlySet<string>,
  extras: ReadonlyMap<string, (row: object) => boolean> = new Map(),
): ParsedPipeline {
  if (typeof expression !== 'string') {
    syntax(expression, 'Expected a pipeline string.');
  }

  const tokens = tokenize(expression);
  const stages: Stage[] = [];
  let fields = incoming;
  let index = 0;
  const first = tokens[0];
  const operation =
    first && !first.quoted && (first.text === 'all' || first.text === 'first' || first.text === 'any' || first.text === 'none')
      ? first.text
      : undefined;

  if (operation) {
    index++;
  }

  while (index < tokens.length) {
    const keyword = tokens[index++];

    if (!keyword || keyword.quoted || (keyword.text !== 'select' && keyword.text !== 'where')) {
      syntax(expression, 'Expected a select or where stage.', keyword?.position ?? expression.length);
    }

    const start = index;

    while (index < tokens.length && (tokens[index]?.quoted || (tokens[index]?.text !== 'select' && tokens[index]?.text !== 'where'))) {
      index++;
    }

    const stage = parseStage(keyword.text, tokens.slice(start, index), expression, fields, extras);
    stages.push(stage);

    if (stage.kind === 'select') {
      fields = new Set(stage.fields.map((field) => field.name));
    }
  }

  if (stages.length === 0 && operation === undefined) {
    syntax(expression, 'Expected at least one pipeline stage.');
  }

  return Object.freeze({ stages: Object.freeze(stages), fields, operation });
}
