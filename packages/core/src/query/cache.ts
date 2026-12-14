/** Retains a bounded number of parsed expressions, evicting the least recently used entry. */
export class ParseCache<Value extends object> {
  static readonly capacity = 256;
  readonly #entries = new Map<string, Value>();

  /** @param expression - Query text whose cached parse should be read and marked recently used. */
  get(expression: string) {
    const value = this.#entries.get(expression);

    if (value !== undefined) {
      this.#entries.delete(expression);
      this.#entries.set(expression, value);
    }

    return value;
  }

  /**
   * @param expression - Query text used as the cache key.
   * @param value - Parsed expression to retain until it is evicted.
   */
  set(expression: string, value: Value) {
    this.#entries.delete(expression);

    if (this.#entries.size >= ParseCache.capacity) {
      const oldest = this.#entries.keys().next().value;

      if (oldest !== undefined) {
        this.#entries.delete(oldest);
      }
    }

    this.#entries.set(expression, value);
  }
}
