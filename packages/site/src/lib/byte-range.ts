export interface ByteRange {
  start: number;
  end: number;
}

/** Resolves a single `Range` header. Returns `undefined` for headers to ignore and `null` for ranges outside the file. */
export function parseByteRange(header: string | null, size: number): ByteRange | null | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');

  if (!match || (!match[1] && !match[2])) {
    return undefined;
  }

  if (!match[1]) {
    const length = Number(match[2]);

    return length > 0 && size > 0 ? { start: Math.max(0, size - length), end: size - 1 } : null;
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;

  if (match[2] && requestedEnd < start) {
    return undefined;
  }

  return start < size ? { start, end: Math.min(requestedEnd, size - 1) } : null;
}
