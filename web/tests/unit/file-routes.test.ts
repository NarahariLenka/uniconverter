import { describe, it, expect } from "vitest";
import { toolsForFile } from "@/lib/file-routes";
import { TOOL_MAP } from "@/lib/tools/registry";
import { sniffBytes } from "@/lib/files";

describe("toolsForFile", () => {
  it("routes by real content type, not extension", () => {
    const pdf = sniffBytes(Uint8Array.from("%PDF-1.7", (c) => c.charCodeAt(0)));
    expect(toolsForFile(pdf, "renamed.jpg")?.label).toBe("PDF document");
  });
  it("uses the extension to tell Office containers apart", () => {
    expect(toolsForFile("zip", "report.docx")?.tools).toContain("word-to-pdf");
    expect(toolsForFile("zip", "book.xlsx")?.tools).toEqual(["excel-to-pdf", "excel-to-csv"]);
    expect(toolsForFile("ole", "deck.ppt")?.tools).toEqual(["powerpoint-to-pdf"]);
  });
  it("routes text files by extension, with RTF going to Word to PDF", () => {
    expect(toolsForFile("text", "data.csv")?.tools[0]).toBe("csv-to-excel");
    expect(toolsForFile("text", "page.html")?.tools).toEqual(["html-to-pdf"]);
    expect(toolsForFile("text", "letter.rtf")?.tools).toEqual(["word-to-pdf"]);
    expect(toolsForFile("text", "notes.txt")?.tools).toEqual(["txt-to-pdf"]);
  });
  it("returns null for unsupported files", () => {
    expect(toolsForFile("unknown", "program.exe")).toBeNull();
    expect(toolsForFile("zip", "archive.zip")).toBeNull();
  });
  it("only ever links to tools that exist", () => {
    const kinds = ["pdf", "jpeg", "png", "webp", "heic", "gif", "bmp", "mp4", "webm", "avi", "mp3", "wav", "aac", "ogg", "flac"] as const;
    for (const k of kinds) for (const slug of toolsForFile(k, "x")!.tools) expect(TOOL_MAP.has(slug), `${k} -> ${slug}`).toBe(true);
    for (const n of ["a.docx", "a.xlsx", "a.pptx"]) for (const slug of toolsForFile("zip", n)!.tools) expect(TOOL_MAP.has(slug)).toBe(true);
  });
});
