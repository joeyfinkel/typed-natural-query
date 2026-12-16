import { identifier, syntax, tokenize, type Token } from './tokenize.js';

export type Value =
  | { readonly kind: 'aggregate'; readonly name: Aggregate; readonly field: string | undefined; readonly position: number }
  | { readonly kind: 'coalesce'; readonly values: readonly Value[]; readonly position: number }
  | { readonly kind: 'field'; readonly name: string; readonly position: number }
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null | undefined; readonly position: number }
  | { readonly kind: 'parameter'; readonly name: string; readonly optional: boolean; readonly position: number };
export type Condition =
  | { readonly kind: 'predicate'; readonly name: string; readonly negate: boolean }
  | {
      readonly kind: 'where';
      readonly field: string;
      readonly operator: '=' | '>' | 'in';
      readonly value: Extract<Value, { kind: 'literal' | 'parameter' }>;
      readonly position: number;
    };
export interface SortKey {
  readonly field: string;
  readonly direction: 'asc' | 'desc';
  readonly nulls: 'first' | 'last';
  readonly position: number;
}
export type Stage =
  | Condition
  | { readonly kind: 'select'; readonly fields: readonly { readonly name: string; readonly value: Value }[] }
  | { readonly kind: 'order'; readonly keys: readonly SortKey[] }
  | { readonly kind: 'group'; readonly keys: readonly string[] }
  | { readonly kind: 'conjunction'; readonly conditions: readonly Condition[] };
export type Operation = 'all' | 'first' | 'any' | 'none';
export type Aggregate = 'count' | 'sum' | 'avg' | 'min' | 'max';

/** Aggregates in a resolving select read member rows, whose vocabulary is the stage shape before group by. */
interface Grouping {
  readonly members: ReadonlySet<string> | undefined;
}

const aggregates: readonly Aggregate[] = ['count', 'sum', 'avg', 'min', 'max'];

function isAggregate(text: string): text is Aggregate {
  return aggregates.some((name) => name === text);
}

export interface ParsedPipeline {
  readonly terminal?: boolean;
  readonly continuation?: boolean;
  readonly stages: readonly Stage[];
  readonly fields: ReadonlySet<string> | undefined;
  readonly operation: Operation | undefined;
}

const stageKeywords = new Set(['select', 'where', 'order', 'group']);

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

function aggregateValue(name: Aggregate, tokens: Token[], expression: string, grouping: Grouping | undefined): Value {
  const position = tokens[0]?.position ?? 0;

  if (!grouping) {
    syntax(expression, `${name}() is only available in the select that follows group by.`, position);
  }

  const closing = tokens.at(-1);

  if (!closing || closing.quoted || closing.text !== ')') {
    syntax(expression, 'Expected a closing parenthesis.', closing?.position ?? expression.length);
  }

  if (name === 'count') {
    if (tokens.length !== 3) {
      syntax(expression, 'count() takes no arguments.', tokens[2]?.position ?? position);
    }

    return Object.freeze({ kind: 'aggregate', name, field: undefined, position });
  }

  if (tokens.length !== 4) {
    syntax(expression, `${name}() takes one field.`, tokens[2]?.position ?? position);
  }

  const field = identifier(tokens[2], expression);

  checkField(field, grouping.members, expression, tokens[2]?.position ?? position);

  return Object.freeze({ kind: 'aggregate', name, field, position });
}

function projectionValue(tokens: Token[], expression: string, fields: ReadonlySet<string> | undefined, grouping?: Grouping): Value {
  const head = tokens[0];

  if (head && !head.quoted && isAggregate(head.text) && tokens[1]?.text === '(' && !tokens[1].quoted) {
    return aggregateValue(head.text, tokens, expression, grouping);
  }

  if (tokens[0]?.text === 'coalesce' && !tokens[0].quoted && tokens[1]?.text === '(') {
    if (tokens.at(-1)?.text !== ')') {
      syntax(expression, 'Expected a closing parenthesis.', tokens.at(-1)?.position ?? expression.length);
    }

    const values = splitExpressions(tokens.slice(2, -1), expression).map((entry) => projectionValue(entry, expression, fields, grouping));

    if (values.length < 2) {
      syntax(expression, 'coalesce requires at least two arguments.', tokens[0].position);
    }

    return Object.freeze({ kind: 'coalesce', values: Object.freeze(values), position: tokens[0].position });
  }

  if (tokens.length !== 1) {
    syntax(expression, 'Expected a field, scalar, parameter, or coalesce expression.', tokens[0]?.position ?? expression.length);
  }

  const selected = value(tokens[0], expression);

  if (selected.kind === 'field') {
    checkField(selected.name, fields, expression, selected.position);
  } else if (selected.kind === 'parameter' && selected.optional) {
    syntax(expression, 'Projection parameters cannot be optional.', selected.position);
  }

  return selected;
}

function splitExpressions(tokens: Token[], expression: string) {
  const entries: Token[][] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index <= tokens.length; index++) {
    const token = tokens[index];

    if (token && !token.quoted) {
      if (token.text === '(') {
        depth++;
      } else if (token.text === ')') {
        depth--;
      }
    }

    if (depth < 0) {
      syntax(expression, 'Unexpected closing parenthesis.', token?.position);
    }

    if (index === tokens.length || (depth === 0 && token?.text === ',' && !token.quoted)) {
      if (depth !== 0) {
        syntax(expression, 'Expected a closing parenthesis.', tokens.at(-1)?.position);
      }

      entries.push(tokens.slice(start, index));
      start = index + 1;
    }
  }

  return entries;
}

function parseStage(
  kind: string,
  tokens: Token[],
  expression: string,
  fields: ReadonlySet<string> | undefined,
  extras: ReadonlyMap<string, (row: object) => boolean>,
  grouping?: Grouping,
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

    if (
      tokens.length !== 3 ||
      (operator !== '=' && operator !== '>' && operator !== 'in') ||
      (right.kind !== 'literal' && right.kind !== 'parameter')
    ) {
      syntax(expression, 'Expected a field, =, >, or in, and a compatible operand.', tokens[1]?.position ?? expression.length);
    }

    if (operator === 'in' && right.kind !== 'parameter') {
      syntax(expression, 'Membership requires a named list parameter.', right.position);
    }

    if (operator === '>' && right.kind === 'literal' && typeof right.value !== 'number') {
      syntax(expression, 'Numeric comparisons require a numeric literal.', right.position);
    }

    checkField(field, fields, expression, tokens[0]?.position ?? 0);

    return Object.freeze({ kind: 'where', field, operator, value: right, position: tokens[0]?.position ?? 0 });
  }

  const selections: { readonly name: string; readonly value: Value }[] = [];
  const names = new Set<string>();

  for (const entry of splitExpressions(tokens, expression)) {
    const hasAlias = entry.at(-2)?.text === 'as' && !entry.at(-2)?.quoted;
    const selected = projectionValue(hasAlias ? entry.slice(0, -2) : entry, expression, fields, grouping);
    const name = hasAlias
      ? identifier(entry.at(-1), expression)
      : selected.kind === 'field'
        ? selected.name
        : syntax(expression, 'Projection expressions require an alias.', entry[0]?.position);

    if (names.has(name)) {
      syntax(expression, `Duplicate output name "${name}".`, entry[2]?.position ?? entry[0]?.position ?? 0);
    }

    names.add(name);
    selections.push(Object.freeze({ name, value: selected }));
  }

  return Object.freeze({ kind: 'select', fields: Object.freeze(selections) });
}

function parseOrder(tokens: Token[], expression: string, fields: ReadonlySet<string> | undefined): Stage {
  const keys: SortKey[] = [];
  const conjunction = tokens.find((token) => token.text === 'and' && !token.quoted);

  if (conjunction) {
    syntax(expression, 'and must continue the immediately preceding where stage.', conjunction.position);
  }

  for (const entry of splitExpressions(tokens, expression)) {
    const field = identifier(entry[0], expression);
    const position = entry[0]?.position ?? expression.length;
    let index = 1;
    let direction: SortKey['direction'] = 'asc';
    let nulls: SortKey['nulls'] = 'last';
    const word = (offset: number) => (entry[offset] && !entry[offset].quoted ? entry[offset].text : undefined);

    if (word(index) === 'asc' || word(index) === 'desc') {
      direction = word(index++) === 'desc' ? 'desc' : 'asc';
    }

    if (word(index) === 'nulls') {
      const placement = word(index + 1);

      if (placement !== 'first' && placement !== 'last') {
        syntax(expression, 'Expected first or last after nulls.', entry[index + 1]?.position ?? expression.length);
      }

      nulls = placement;
      index += 2;
    }

    if (index !== entry.length) {
      syntax(expression, 'Expected a sort field with optional asc, desc, and nulls first or last.', entry[index]?.position ?? position);
    }

    checkField(field, fields, expression, position);
    keys.push(Object.freeze({ field, direction, nulls, position }));
  }

  return Object.freeze({ kind: 'order', keys: Object.freeze(keys) });
}

function parseGroup(tokens: Token[], expression: string, fields: ReadonlySet<string> | undefined): Stage {
  const keys = splitExpressions(tokens, expression).map((entry) => {
    const field = identifier(entry[0], expression);

    if (entry.length !== 1) {
      syntax(expression, 'Grouping keys are field names separated by commas.', entry[1]?.position ?? expression.length);
    }

    checkField(field, fields, expression, entry[0]?.position ?? 0);

    return field;
  });

  return Object.freeze({ kind: 'group', keys: Object.freeze(keys) });
}

/** Compile only against stage vocabulary; never read a collection or execution values. */
export function parsePipeline(
  expression: unknown,
  incoming?: ReadonlySet<string>,
  extras: ReadonlyMap<string, (row: object) => boolean> = new Map(),
  previous?: Stage,
): ParsedPipeline {
  if (typeof expression !== 'string') {
    syntax(expression, 'Expected a pipeline string.');
  }

  const tokens = tokenize(expression);
  const stages: Stage[] = [];
  let continuation = false;
  let fields = incoming;
  let members: ReadonlySet<string> | undefined;

  let index = 0;
  const first = tokens[0];
  const prefixOperation: Operation | undefined =
    first && !first.quoted && (first.text === 'all' || first.text === 'first' || first.text === 'any' || first.text === 'none')
      ? first.text
      : undefined;

  let operation: Operation | undefined = prefixOperation;
  let terminal = false;
  const last = tokens.at(-1);

  if (
    last &&
    !last.quoted &&
    (last.text === 'all' || last.text === 'first' || last.text === 'any' || last.text === 'none') &&
    (tokens.length > 1 || previous) &&
    !(tokens.at(-2)?.text === 'nulls' && !tokens.at(-2)?.quoted)
  ) {
    if (prefixOperation && tokens.length > 1) {
      syntax(expression, 'Choose a prefix result operation or a trailing terminal, not both.', last.position);
    }

    terminal = true;
    operation = last.text;
    tokens.pop();
  }

  if (prefixOperation && tokens.length > 0) {
    index++;
  }

  while (index < tokens.length) {
    const keyword = tokens[index++];

    if (
      !keyword ||
      keyword.quoted ||
      (keyword.text !== 'select' &&
        keyword.text !== 'where' &&
        keyword.text !== 'and' &&
        keyword.text !== 'order' &&
        keyword.text !== 'group')
    ) {
      syntax(expression, 'Expected a select, where, order by, or group by stage.', keyword?.position ?? expression.length);
    }

    if ((keyword.text === 'order' || keyword.text === 'group') && (tokens[index]?.quoted || tokens[index++]?.text !== 'by')) {
      syntax(expression, `Expected by after ${keyword.text}.`, tokens[index - 1]?.position ?? expression.length);
    }

    const grouping = stages.at(-1)?.kind === 'group' ? { members } : undefined;

    if (grouping && keyword.text !== 'select') {
      syntax(expression, 'group by must be resolved by the select that follows it.', keyword.position);
    }

    const start = index;

    while (index < tokens.length && (tokens[index]?.quoted || !stageKeywords.has(tokens[index]?.text ?? ''))) {
      index++;
    }

    const body = tokens.slice(start, index);
    let stage: Stage;

    if (keyword.text === 'select') {
      stage = parseStage('select', body, expression, fields, extras, grouping);
    } else if (keyword.text === 'order') {
      stage = parseOrder(body, expression, fields);
    } else if (keyword.text === 'group') {
      stage = parseGroup(body, expression, fields);
    } else {
      const conditions: Condition[] = [];

      if (keyword.text === 'and') {
        const preceding = stages.at(-1) ?? (prefixOperation ? undefined : previous);

        if (!preceding || preceding.kind === 'select' || preceding.kind === 'order' || preceding.kind === 'group') {
          syntax(expression, 'and must continue the immediately preceding where stage.', keyword.position);
        }

        conditions.push(...(preceding.kind === 'conjunction' ? preceding.conditions : [preceding]));

        if (stages.length > 0) {
          stages.pop();
        } else {
          continuation = true;
        }
      }

      let beginning = 0;

      for (let cursor = 0; cursor <= body.length; cursor++) {
        if (cursor !== body.length && (body[cursor]?.quoted || body[cursor]?.text !== 'and')) {
          continue;
        }

        const condition = parseStage('where', body.slice(beginning, cursor), expression, fields, extras);

        if (condition.kind !== 'where' && condition.kind !== 'predicate') {
          syntax(expression, 'Expected a filter condition.', keyword.position);
        }

        conditions.push(condition);
        beginning = cursor + 1;
      }

      stage = conditions.length === 1 ? conditions[0]! : Object.freeze({ kind: 'conjunction', conditions: Object.freeze(conditions) });
    }

    stages.push(stage);

    if (stage.kind === 'select') {
      fields = new Set(stage.fields.map((field) => field.name));
    } else if (stage.kind === 'group') {
      members = fields;
      fields = new Set(stage.keys);
    }
  }

  if (stages.at(-1)?.kind === 'group') {
    syntax(expression, 'group by must be resolved by the select that follows it.', expression.length);
  }

  if (stages.length === 0 && operation === undefined) {
    syntax(expression, 'Expected at least one pipeline stage.');
  }

  return Object.freeze({ stages: Object.freeze(stages), fields, operation, continuation, terminal });
}
