import type { QueryDevtoolsSnapshot } from 'typed-natural-query/devtools';

/** @param props - Bounded metadata and execution previews supplied by the inspection store. */
export function Queries({ snapshot }: { snapshot: QueryDevtoolsSnapshot }) {
  if (snapshot.queries.length === 0) {
    return <p className="dtk__empty">No queries observed yet. Run a query to inspect it.</p>;
  }

  return (
    <div className="tnq-queries">
      {snapshot.queries.map((query) => (
        <section className="tnq-query" key={query.id} aria-label={`${query.kind} ${query.id}`}>
          <h3>
            {query.label}{' '}
            <small>
              {query.kind} · {query.id}
            </small>
          </h3>
          <p>{query.executions} executions</p>
          {snapshot.executions
            .filter((entry) => entry.queryId === query.id)
            .slice()
            .reverse()
            .map((entry) => (
              <details key={entry.id}>
                <summary>
                  <code>{entry.expression}</code> · {entry.status} · {entry.duration.toFixed(2)} ms
                </summary>
                <dl>
                  <dt>Execution</dt>
                  <dd>{entry.id}</dd>
                  <dt>Binding</dt>
                  <dd>{entry.bindingId ?? 'Direct query'}</dd>
                  <dt>Parameters</dt>
                  <dd>
                    <pre>{entry.parameters ?? 'Value capture disabled'}</pre>
                  </dd>
                  <dt>{entry.status === 'error' ? 'Error' : 'Result'}</dt>
                  <dd>
                    <pre>{entry.error ?? entry.result ?? 'Value capture disabled'}</pre>
                  </dd>
                </dl>
              </details>
            ))}
        </section>
      ))}
    </div>
  );
}
