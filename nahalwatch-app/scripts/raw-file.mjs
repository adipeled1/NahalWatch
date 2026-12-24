import { readdirSync } from 'node:fs';
import path from 'node:path';

/** The one spreadsheet in `dir` whose name starts with `prefix`. Stops when there are none or several. */
export function rawFile(dir, prefix) {
  const found = readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.xlsx'));
  if (found.length === 1) return path.join(dir, found[0]);
  throw new Error(found.length
    ? `More than one ${prefix}*.xlsx in ${dir}: ${found.join(', ')}. Keep only the new one.`
    : `No ${prefix}*.xlsx in ${dir}`);
}
