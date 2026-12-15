type Preview = string | number | boolean | null | Preview[] | { [key: string]: Preview };

/**
 * Capture data properties without calling accessors, toJSON, or application formatting methods.
 * @param value - Value to inspect without retaining references to its objects.
 */
export function previewValue(value: unknown) {
  const seen = new WeakSet<object>();

  function visit(input: unknown, depth: number): Preview {
    if (input === null || typeof input === 'boolean') {
      return input;
    }

    if (typeof input === 'string') {
      return input.length > 500 ? `${input.slice(0, 500)}…` : input;
    }

    if (typeof input === 'number') {
      return Number.isFinite(input) ? input : String(input);
    }

    if (typeof input !== 'object') {
      return typeof input === 'bigint' ? `${input}n` : `[${typeof input}]`;
    }

    if (seen.has(input)) {
      return '[Circular]';
    }

    if (depth >= 3) {
      return Array.isArray(input) ? '[Array]' : '[Object]';
    }

    seen.add(input);

    try {
      const names = Reflect.ownKeys(input)
        .filter((name) => name !== 'length' && name !== 'stack')
        .slice(0, 20);
      const fields = names.map((name) => {
        const descriptor = Object.getOwnPropertyDescriptor(input, name);

        return [String(name), descriptor && 'value' in descriptor ? visit(descriptor.value, depth + 1) : '[Accessor]'] as const;
      });

      if (Array.isArray(input)) {
        return fields.map(([, item]) => item);
      }

      return Object.fromEntries(fields);
    } catch {
      return '[Uninspectable]';
    }
  }

  try {
    const result = JSON.stringify(visit(value, 0));

    return result.length > 4000 ? `${result.slice(0, 4000)}…` : result;
  } catch {
    return '[Uninspectable]';
  }
}
