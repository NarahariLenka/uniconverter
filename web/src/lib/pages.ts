/**
 * Page-range parsing shared by PDF tools.
 * Accepts expressions such as "1-3, 5, 8-" or "last" (1-based, inclusive).
 */

export class PageRangeError extends Error {}

export interface PageRange {
  start: number; // 1-based inclusive
  end: number; // 1-based inclusive
}

export function parsePageRanges(input: string, pageCount: number): PageRange[] {
  if (pageCount < 1) throw new PageRangeError("The document has no pages.");
  const text = input.trim().toLowerCase();
  if (!text) throw new PageRangeError("Enter at least one page or range, for example 1-3, 5.");
  const ranges: PageRange[] = [];
  for (const rawPart of text.split(/[,;]+/)) {
    const part = rawPart.trim().replace(/\s+/g, "");
    if (!part) continue;
    const resolve = (token: string, fallback: number): number => {
      if (token === "") return fallback;
      if (token === "last" || token === "end") return pageCount;
      if (!/^\d+$/.test(token)) throw new PageRangeError(`"${rawPart.trim()}" is not a valid page or range.`);
      return parseInt(token, 10);
    };
    let start: number;
    let end: number;
    if (part.includes("-")) {
      const [a, b, ...rest] = part.split("-");
      if (rest.length) throw new PageRangeError(`"${rawPart.trim()}" is not a valid range.`);
      start = resolve(a, 1);
      end = resolve(b, pageCount);
    } else {
      start = end = resolve(part, NaN);
    }
    if (start < 1 || end < 1 || start > pageCount || end > pageCount) {
      throw new PageRangeError(`Page ${Math.max(start, end)} is out of range — this document has ${pageCount} page${pageCount === 1 ? "" : "s"}.`);
    }
    if (start > end) throw new PageRangeError(`Range "${rawPart.trim()}" goes backwards.`);
    ranges.push({ start, end });
  }
  if (!ranges.length) throw new PageRangeError("Enter at least one page or range.");
  return ranges;
}

/** Returns sorted, de-duplicated 0-based page indices. */
export function rangesToIndices(ranges: PageRange[]): number[] {
  const set = new Set<number>();
  for (const r of ranges) for (let p = r.start; p <= r.end; p++) set.add(p - 1);
  return [...set].sort((a, b) => a - b);
}

/** Compact human-readable form of 0-based indices: [0,1,2,4] -> "1-3, 5". */
export function indicesToLabel(indices: number[]): string {
  const sorted = [...new Set(indices)].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? `${sorted[i] + 1}` : `${sorted[i] + 1}-${sorted[j] + 1}`);
    i = j + 1;
  }
  return parts.join(", ");
}
