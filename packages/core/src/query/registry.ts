import { QueryEvaluationError, QueryRegistrationError } from '../errors.js';

export interface RegisteredSource {
  name: string;
  plural: string;
  read: () => readonly object[];
  extras: ReadonlyMap<string, (item: object) => boolean>;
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

/**
 * Read and validate a dense collection of objects.
 * @param source - Array or getter to read for this execution.
 * @param subject - Registered name used in evaluation errors.
 */
export function readCollection(source: unknown, subject: string): readonly object[] {
  try {
    const items: unknown = typeof source === 'function' ? source() : source;

    if (!Array.isArray(items)) {
      throw new TypeError('Expected an array of objects.');
    }

    for (let index = 0; index < items.length; index++) {
      const item: unknown = items[index];

      if (!Object.hasOwn(items, index) || !((typeof item === 'object' && item !== null) || typeof item === 'function')) {
        throw new TypeError('Expected a dense array of objects.');
      }
    }

    return items;
  } catch (cause) {
    throw new QueryEvaluationError({ subject }, { cause });
  }
}

/**
 * Validate source names, collection providers, and extra predicates.
 * @param context - Registry keyed by singular source names.
 */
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

    const extras = new Map<string, (item: object) => boolean>();

    if (definition?.extras !== undefined) {
      if (
        !isObject(definition.extras) ||
        Object.values(definition.extras).some((extra) => extra !== undefined && typeof extra !== 'function')
      ) {
        throw new QueryRegistrationError({ subject: name, reason: 'Extras must be named predicate functions.' });
      }

      for (const [key, predicate] of Object.entries(definition.extras)) {
        if (predicate === undefined) {
          continue;
        }

        validateName(key, name);

        if (typeof predicate !== 'function') {
          throw new QueryRegistrationError({ subject: name, reason: 'Extras must be named predicate functions.' });
        }

        extras.set(key, (item) => {
          const result: unknown = Reflect.apply(predicate, undefined, [item]);

          if (typeof result !== 'boolean') {
            throw new TypeError(`Extra "${key}" must return a boolean.`);
          }

          return result;
        });
      }
    }

    for (const alias of new Set([name, plural])) {
      if (names.has(alias)) {
        throw new QueryRegistrationError({ subject: name, reason: `Name "${alias}" already belongs to "${names.get(alias)}".` });
      }

      names.set(alias, name);
    }

    sources.push({ name, plural, read: () => readCollection(collection, name), extras });
  }

  return sources;
}
