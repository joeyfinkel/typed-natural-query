/** Expand property shapes for editor display while preserving modifiers and callable signatures. */
export type Show<T> = { [K in keyof T]: T[K] } & (T extends (...args: never[]) => unknown ? T : {});
