import { QuerySyntaxError } from '../errors.js';

export interface Token {
  text: string;
  quoted: boolean;
  position: number;
}

/**
 * Split query text while preserving quoted operands and source positions.
 * @param expression - Query text to tokenize.
 */
export function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < expression.length) {
    if (/[ \t\r\n]/.test(expression[index] ?? '')) {
      index++;
      continue;
    }

    const position = index;
    const quote = expression[index];
    let text = '';

    if (quote === '"' || quote === "'") {
      index++;

      while (index < expression.length && expression[index] !== quote) {
        const character = expression[index++];

        if (character === '\\') {
          const escaped = expression[index++];
          const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'" };

          if (escaped === undefined || !Object.hasOwn(escapes, escaped)) {
            throw new QuerySyntaxError({ expression, position: index - 1, reason: 'Invalid quoted escape.' });
          }

          text += escapes[escaped];
        } else {
          text += character;
        }
      }

      if (expression[index] !== quote) {
        throw new QuerySyntaxError({ expression, position, reason: 'Unclosed quoted string.' });
      }

      index++;

      if (index < expression.length && !/[ \t\r\n]/.test(expression[index] ?? '')) {
        throw new QuerySyntaxError({ expression, position: index, reason: 'Expected whitespace after quoted value.' });
      }

      tokens.push({ text, quoted: true, position });
    } else {
      while (index < expression.length && !/[ \t\r\n]/.test(expression[index] ?? '')) {
        const character = expression[index++];

        if (character === '"' || character === "'") {
          throw new QuerySyntaxError({ expression, position, reason: 'Quotes must start a value token.' });
        }

        text += character;
      }

      tokens.push({ text, quoted: false, position });
    }
  }

  return tokens;
}
