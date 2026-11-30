"use client";
import { useState } from "react";
import { AlertCircle, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/toaster";
import { pdfOp, toBlob } from "@/lib/pdf/client";
import type { PdfMetadata } from "@/lib/pdf/ops";
import { baseName, KIND_GROUPS } from "@/lib/files";
import { markUsed } from "@/lib/store";
import { formatBytes } from "@/lib/utils";
import { Dropzone } from "../framework/dropzone";
import { FileThumb } from "../framework/preview";
import { Results } from "../framework/results";
import type { Output } from "../framework/types";

const FIELDS: { key: keyof PdfMetadata; label: string; hint?: string }[] = [
  { key: "title", label: "Title" },
  { key: "author", label: "Author" },
  { key: "subject", label: "Subject" },
  { key: "keywords", label: "Keywords", hint: "Comma-separated" },
  { key: "creator", label: "Creator (application)" },
  { key: "producer", label: "Producer" },
];

export function MetadataTool({ slug }: { slug: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<PdfMetadata | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Output | null>(null);

  const load = async (f: File) => {
    setError(null);
    setOutput(null);
    setBusy(true);
    try {
      const m = await pdfOp("readMetadata", await f.arrayBuffer());
      const { pageCount: pc, ...rest } = m;
      setFile(f);
      setMeta(rest);
      setPageCount(pc);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!file || !meta) return;
    setBusy(true);
    setError(null);
    markUsed(slug);
    try {
      const bytes = await pdfOp("writeMetadata", await file.arrayBuffer(), meta);
      setOutput({ name: `${baseName(file.name)}.pdf`, blob: toBlob(bytes) });
      toast("success", "Metadata saved", "Download your updated PDF below.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!file || !meta)
    return (
      <div className="space-y-4">
        {error && (
          <p role="alert" className="flex items-center gap-2 text-sm text-danger">
            <AlertCircle className="size-4" aria-hidden="true" /> {error}
          </p>
        )}
        <Dropzone accept={KIND_GROUPS.pdf} acceptAttr="application/pdf,.pdf" acceptLabel="One PDF file" multiple={false} maxSizeMB={300} maxFiles={1} existing={0} onFiles={(f) => load(f[0])} disabled={busy} />
      </div>
    );

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="h-fit space-y-3 rounded-3xl border border-line bg-surface p-5 shadow-soft">
          <FileThumb file={file} className="size-24" />
          <p className="break-all text-sm font-medium text-ink">{file.name}</p>
          <p className="text-[12.5px] text-muted">
            {formatBytes(file.size)} · {pageCount} page{pageCount === 1 ? "" : "s"}
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFile(null);
              setMeta(null);
              setOutput(null);
            }}
          >
            <RefreshCcw className="size-3.5" aria-hidden="true" /> Change file
          </Button>
        </div>
        <form
          className="space-y-4 rounded-3xl border border-line bg-surface p-5 shadow-soft"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-ink-2">
                  {f.label} {f.hint && <span className="font-normal text-muted">· {f.hint}</span>}
                </span>
                <input
                  value={meta[f.key]}
                  maxLength={1000}
                  onChange={(e) => {
                    setMeta({ ...meta, [f.key]: e.target.value });
                    setOutput(null);
                  }}
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-line-strong"
                />
              </label>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="brand" loading={busy}>
              Save metadata
            </Button>
            <Button type="button" variant="secondary" onClick={() => setMeta({ title: "", author: "", subject: "", keywords: "", creator: "", producer: "" })}>
              Clear all fields
            </Button>
          </div>
        </form>
      </div>
      {output && <Results outputs={[output]} inputs={[file]} zipName="metadata.zip" />}
    </div>
  );
}
