export type QueryKind = 'query' | 'definition' | 'registry';

/** Metadata only: query definitions and collection bindings never retain collection data here. */
export interface ObservedQuery {
  readonly id: string;
  readonly kind: QueryKind;
  readonly label: string;
  readonly createdAt: number;
  readonly executions: number;
}

/** Values are bounded textual previews, not references to application data. */
export interface QueryExecution {
  readonly id: string;
  readonly queryId: string;
  readonly bindingId: string | undefined;
  readonly expression: string;
  readonly at: number;
  readonly duration: number;
  readonly status: 'success' | 'error';
  readonly parameters: string | undefined;
  readonly result: string | undefined;
  readonly error: string | undefined;
  /** Ordered, bounded AST descriptions for an opt-in pipeline; never contains execution values. */
  readonly pipeline?: readonly string[];
}

export interface QueryDevtoolsSnapshot {
  readonly queries: readonly ObservedQuery[];
  readonly executions: readonly QueryExecution[];
}

export interface QueryDevtoolsOptions {
  /** Opt in to observation. Defaults to development mode. */
  enabled?: boolean;
  /** Retained root query identities. Defaults to 100. */
  maxQueries?: number;
  /** Retained execution records. Defaults to 200. */
  maxExecutions?: number;
  /** Capture bounded textual value previews. Defaults to true after explicitly enabling devtools. */
  captureValues?: boolean;
}

export interface ExecutionStart {
  readonly queryId: string;
  readonly bindingId: string | undefined;
  readonly expression: string;
  readonly at: number;
  readonly started: number;
  readonly pipeline?: readonly string[];
}

export type ExecutionOutcome = { status: 'success'; result: unknown } | { status: 'error'; error: unknown };
