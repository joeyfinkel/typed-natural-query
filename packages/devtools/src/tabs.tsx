import { createDiagnosticsTab, createEventLogTab, type DevtoolsTab } from '@jfdevelops/devtools-kit-react';

import { defineQuery } from 'typed-natural-query';

import { createQueryDevtools, type QueryDevtoolsSnapshot, type QueryExecution } from 'typed-natural-query/devtools';

import { Queries } from './queries.js';

// Inspector queries must not feed their own executions back into the inspected store.
const inspectorQueries = createQueryDevtools({ enabled: false });
const diagnostics = inspectorQueries.run(() =>
  defineQuery<QueryExecution>()()
    .where("status = 'error'")
    .select('$kind as kind, at, expression as title, coalesce(error, $fallback) as detail'),
);

export const queryTabs: readonly DevtoolsTab<QueryDevtoolsSnapshot>[] = [
  { id: 'queries', label: 'Queries', count: (snapshot) => snapshot.queries.length, render: (snapshot) => <Queries snapshot={snapshot} /> },
  createEventLogTab({
    select: (snapshot: QueryDevtoolsSnapshot) =>
      snapshot.executions.map((entry) => ({
        type: entry.status,
        at: entry.at,
        detail: `${entry.expression} · ${entry.duration.toFixed(2)} ms`,
      })),
  }),
  createDiagnosticsTab({
    select: (snapshot: QueryDevtoolsSnapshot) =>
      inspectorQueries.run(() => diagnostics.run(snapshot.executions, { select: { kind: 'query', fallback: 'Value capture disabled' } })),
  }),
];
