import { QueryEvaluationError, QueryRegistrationError } from './errors.js';

export interface RegisteredSource {
  name: string;
  plural: string;
  read: () => readonly object[];
}

const reservedNames = new Set(['first', 'any', 'no', 'where', 'and', 'not', 'is']);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateName(name: unknown, subject: string): asserts name is string {
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || reservedNames.has(name)) {
    throw new QueryRegistrationError({ subject, reason: 'Names must be identifiers and must not be reserved query words.' });
  }
}

function readCollection(source: unknown, subject: string): readonly object[] {
  try {
    const items: unknown = typeof source === 'function' ? source() : source;

    if (!Array.isArray(items) || items.some((item: unknown) => !isObject(item))) {
      throw new TypeError('Expected an array of records.');
    }

    return items;
  } catch (cause) {
    throw new QueryEvaluationError({ subject }, { cause });
  }
}

export function registerSources(context: unknown): RegisteredSource[] {
  if (!isObject(context)) {
    throw new QueryRegistrationError({ subject: '', reason: 'Expected a source registry object.' });
  }

  const sources: RegisteredSource[] = [];
  const names = new Map<string, string>();

  for (const [name, input] of Object.entries(context)) {
    validateName(name, name);

    const definition = isObject(input) ? input : undefined;
    const collection = definition ? definition.collection : input;
    const plural = definition?.plural ?? `${name}s`;

    validateName(plural, name);

    if (!Array.isArray(collection) && typeof collection !== 'function') {
      throw new QueryRegistrationError({ subject: name, reason: 'Expected an array or a collection getter.' });
    }

    if (definition?.extras !== undefined) {
      if (!isObject(definition.extras) || Object.values(definition.extras).some((extra) => typeof extra !== 'function')) {
        throw new QueryRegistrationError({ subject: name, reason: 'Extras must be named predicate functions.' });
      }
    }

    for (const alias of new Set([name, plural])) {
      if (names.has(alias)) {
        throw new QueryRegistrationError({ subject: name, reason: `Name "${alias}" already belongs to "${names.get(alias)}".` });
      }

      names.set(alias, name);
    }

    sources.push({ name, plural, read: () => readCollection(collection, name) });
  }

  return sources;
}
