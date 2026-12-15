/** Expand object shapes and array elements for editor display without changing property modifiers. */
export type Show<T> = { [K in keyof T]: T[K] } & {};
