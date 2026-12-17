import { QuerySyntaxError } from '../errors.js';

export interface Token {
  readonly text: string;
  readonly value: string;
  readonly quoted: boolean;
  readonly position: number;
}

export const reserved = new Set([
  'select',
  'where',
  'order',
  'by',
  'group',
  'as',
  'and',
  'or',
  'nulls',
  'first',
  'any',
  'none',
  'all',
  'true',
  'false',
  'null',
  'undefined',
]);

export function syntax(expression: unknown, reason: string, position = 0): never {
  throw new QuerySyntaxError({ expression, reason, position });
}

export function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < expression.length) {
    if (/\s/.test(expression[index] ?? '')) {
      index++;
      continue;
    }

    const position = index;
    const head = expression[index++];

    if (head === '"' || head === "'") {
      let value = '';
      let closed = false;

      while (index < expression.length) {
        const character = expression[index++];

        if (character === head) {
          closed = true;
          break;
        }

        if (character === '\\') {
          const escaped = expression[index++];
          const escapes = new Map([
            ['n', '\n'],
            ['r', '\r'],
            ['t', '\t'],
            ['\\', '\\'],
            ['"', '"'],
            ["'", "'"],
          ]);

          if (escaped === undefined || !escapes.has(escaped)) {
            syntax(expression, 'Invalid identifier escape.', index - 2);
          }

          value += escapes.get(escaped);
        } else {
          value += character;
        }
      }

      if (!closed) {
        syntax(expression, 'Unclosed quoted identifier.', position);
      }

      tokens.push(Object.freeze({ text: expression.slice(position, index), value, quoted: true, position }));
      continue;
    }

    if (head === ',' || head === '=' || head === '>' || head === '(' || head === ')') {
      tokens.push(Object.freeze({ text: head, value: head, quoted: false, position }));
      continue;
    }

    while (index < expression.length && !/[\s,=>()"']/.test(expression[index] ?? '')) {
      index++;
    }

    const text = expression.slice(position, index);
    tokens.push(Object.freeze({ text, value: text, quoted: false, position }));
  }

  return tokens;
}

export function identifier(token: Token | undefined, expression: string) {
  if (
    !token ||
    token.text.startsWith("'") ||
    (!token.quoted && (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(token.value) || reserved.has(token.value)))
  ) {
    syntax(expression, 'Expected a field or alias identifier.', token?.position ?? expression.length);
  }

  return token.value;
}
