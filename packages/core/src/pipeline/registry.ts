import { QueryObserver } from '../devtools/observer.js';

import { QueryRegistrationError } from '../errors.js';

import type { QueryExecutionListener } from '../query/execution.js';

import { registerSources } from '../query/registry.js';

import { createPipeline } from './query.js';

import { syntax } from './tokenize.js';

import { pipelineHeader } from './header.js';

/** Registry headers select a plural source before the shared pipeline grammar begins. */
export function createPipelineRegistry(context: unknown, onExecution?: QueryExecutionListener) {
  if (typeof context === 'object' && context !== null) {
    for (const [name, definition] of Object.entries(context)) {
      if (
        typeof definition === 'object' &&
        definition !== null &&
        !Array.isArray(definition) &&
        Reflect.ownKeys(definition).some((key) => key !== 'collection' && key !== 'plural' && key !== 'extras')
      ) {
        throw new QueryRegistrationError({ subject: name, reason: 'Unknown named-source configuration property.' });
      }
    }
  }

  const sources = registerSources(context);
  const observer = new QueryObserver('registry', sources.map((source) => source.plural).join(', '), undefined, onExecution);
  const bindings = new Map<string, ReturnType<typeof createPipeline>>();

  for (const source of sources) {
    bindings.set(
      source.plural,
      createPipeline({
        collection: source.read,
        bound: true,
        observer: new QueryObserver('binding', source.name, observer),
        subject: source.name,
        subjects: sources,
        selected: source,
        extras: Object.fromEntries(source.extras),
      }),
    );
  }

  const query = (expression: unknown, ...args: unknown[]) => {
    let name: string | undefined;

    try {
      name = pipelineHeader(expression, sources).subject?.plural;
    } catch (error) {
      return observer.execute(expression, args, () => {
        throw error;
      });
    }

    const binding = name === undefined ? undefined : bindings.get(name);

    if (!binding) {
      return syntax(expression, 'Expected a registered source.');
    }

    return binding(expression, ...args);
  };

  for (const [name, binding] of bindings) {
    Object.defineProperty(query, name, { value: binding, enumerable: true });
  }

  return Object.freeze(query);
}
