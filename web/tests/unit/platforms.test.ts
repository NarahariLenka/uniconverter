import { describe, expect, it } from "vitest";
import { mediaInspectionTarget } from "../../src/lib/platforms";

describe("media inspection URL normalization", () => {
  it.each([
    "https://www.youtube.com/watch?v=abcdefghijk",
    "https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk&si=tracking",
    "https://youtu.be/abcdefghijk?si=tracking",
    "https://www.youtube.com/shorts/abcdefghijk",
    "https://music.youtube.com/watch?v=abcdefghijk&list=playlist",
  ])("selects the explicit video in %s", (link) => {
    expect(mediaInspectionTarget(link)).toEqual({ url: "https://www.youtube.com/watch?v=abcdefghijk" });
  });

  it.each([
    "https://www.youtube.com/playlist?list=RDabcdefghijk",
    "https://www.youtube.com/watch?list=RDabcdefghijk",
    "https://www.youtube.com/watch?v=invalid&list=RDabcdefghijk",
  ])("never derives a video from a playlist ID in %s", (link) => {
    expect(mediaInspectionTarget(link)).toEqual({ error: "Open a video in the playlist and paste its video link." });
  });

  it("keeps signed direct URLs and other platform parameters intact", () => {
    for (const link of ["https://example.org/file.mp4?signature=abc%2F123", "https://www.facebook.com/watch/?v=123"]) {
      expect(mediaInspectionTarget(link)).toEqual({ url: link });
    }
  });

  it("does not treat a lookalike hostname as YouTube", () => {
    expect(mediaInspectionTarget("https://youtube.com.example.org/watch?v=abcdefghijk").url).toBeUndefined();
  });
});
