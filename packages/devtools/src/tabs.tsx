import { createDiagnosticsTab, createEventLogTab, type DevtoolsTab } from '@jfdevelops/devtools-kit-react';

import { createQuery } from 'typed-natural-query';

import { createQueryDevtools, type QueryDevtoolsSnapshot } from 'typed-natural-query/devtools';

import { Queries } from './queries.js';

// Inspector queries must not feed their own executions back into the inspected store.
const inspectorQueries = createQueryDevtools({ enabled: false });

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
      inspectorQueries
        .run(() => createQuery({ collection: snapshot.executions, grammar: 'natural' })('where status is error'))
        .map((entry) => ({ kind: 'query', at: entry.at, title: entry.expression, detail: entry.error ?? 'Value capture disabled' })),
  }),
];
