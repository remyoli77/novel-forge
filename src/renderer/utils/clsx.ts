/**
 * Minimal clsx replacement — no dependency on npm `clsx` package.
 * Supports strings, numbers, false, null, undefined, and object maps.
 */
export type ClsxArg =
  | string
  | number
  | false
  | null
  | undefined
  | Record<string, unknown>
  | ClsxArg[];

export function clsx(...args: ClsxArg[]): string {
  const out: string[] = [];
  for (const a of args) {
    if (!a && a !== 0) continue;
    if (typeof a === 'string' || typeof a === 'number') {
      out.push(String(a));
    } else if (Array.isArray(a)) {
      const inner = clsx(...a);
      if (inner) out.push(inner);
    } else if (typeof a === 'object') {
      for (const k in a) {
        if (a[k]) out.push(k);
      }
    }
  }
  return out.join(' ');
}

export default clsx;
