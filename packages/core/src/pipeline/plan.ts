import type { Operation, Stage } from './parse.js';

/** Registered so an optional entry point can read plans from another copy of the package. */
export const planKey: unique symbol = Symbol.for('typed-natural-query.plan.v1');

/** Carried by phantom members only, so optional entry points can infer rows and parameters. */
declare const inferred: unique symbol;

/** Parsed stages exposed to other compilers without making the in-memory runtime depend on them. */
export interface PlanReference<Input, State, ResultOperation> {
  readonly stages: readonly Stage[];
  readonly operation: ResultOperation;
  readonly [inferred]?: { readonly input: Input; readonly state: State };
}

export interface Planned<Input, State, ResultOperation> {
  readonly [planKey]: PlanReference<Input, State, ResultOperation>;
}

/** @param query - Prepared pipeline or terminal whose stages another compiler should translate. */
export function readPlan(query: unknown): PlanReference<unknown, unknown, Operation> | undefined {
  return typeof query === 'function' && planKey in query ? (query as Partial<Planned<unknown, unknown, Operation>>)[planKey] : undefined;
}
