import { describe, it, expect } from "vitest";
import { parsePageRanges, rangesToIndices, indicesToLabel } from "@/lib/pages";

describe("parsePageRanges", () => {
  it("parses mixed input", () => {
    expect(parsePageRanges("1-3, 5, 8-", 10)).toEqual([
      { start: 1, end: 3 },
      { start: 5, end: 5 },
      { start: 8, end: 10 },
    ]);
  });
  it("supports 'last' and open starts", () => {
    expect(parsePageRanges("-2, last", 4)).toEqual([
      { start: 1, end: 2 },
      { start: 4, end: 4 },
    ]);
  });
  it.each(["", "abc", "0", "11", "5-3", "1-2-3", "1.5"])("rejects %s", (bad) => {
    expect(() => parsePageRanges(bad, 10)).toThrow();
  });
  it("converts to sorted unique indices and back to a label", () => {
    const idx = rangesToIndices(parsePageRanges("5,1-3,2", 10));
    expect(idx).toEqual([0, 1, 2, 4]);
    expect(indicesToLabel(idx)).toBe("1-3, 5");
  });
});
