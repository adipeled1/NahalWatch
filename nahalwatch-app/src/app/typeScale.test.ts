/**
 * Keeps the type scale (top of globals.css) from drifting: every component may use only
 * text-2xl / text-base / text-sm / text-xs, chart labels are 12px, and font-extrabold is for
 * page titles (text-2xl) and the brand.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** Every line in src matching `re`, as "file:line: text". */
function offenders(re: RegExp, allow?: (line: string) => boolean) {
  return sourceFiles(SRC).flatMap((file) =>
    readFileSync(file, 'utf8').split('\n').flatMap((line, i) =>
      re.test(line) && !allow?.(line) ? [`${path.relative(SRC, file)}:${i + 1}: ${line.trim()}`] : []));
}

describe('type scale', () => {
  it('uses only the four sizes', () => {
    // Arbitrary sizes (text-[11px]) and the Tailwind sizes outside the scale, with any variant prefix.
    expect(offenders(/(^|[\s"'`:])text-(\[\d[^\]]*\]|lg|xl|[3-9]xl)(?=[\s"'`]|$)/)).toEqual([]);
  });

  it('uses only the four weights', () => {
    expect(offenders(/\bfont-(thin|extralight|light|medium|black)\b/)).toEqual([]);
  });

  it('keeps font-extrabold for page titles and the brand', () => {
    expect(offenders(/\bfont-extrabold\b/, (l) => /\btext-2xl\b/.test(l) || l.includes('NahalWatch'))).toEqual([]);
  });

  it('sets chart text at 12px', () => {
    expect(offenders(/fontSize[=:]\s*\{?\s*\d+/, (l) => /fontSize[=:]\s*\{?\s*12\b/.test(l))).toEqual([]);
  });
});
