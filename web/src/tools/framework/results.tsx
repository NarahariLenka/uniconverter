"use client";
import { useState } from "react";
import { Download, Eye, FileArchive, CheckCircle2, SplitSquareHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob, zipBlobs, dedupeNames } from "@/lib/files";
import { formatBytes } from "@/lib/utils";
import { toast } from "@/components/toaster";
import { BlobPreview, CompareSlider, Modal } from "./preview";
import type { Output } from "./types";

export function Results({ outputs, inputs, compare, zipName }: { outputs: Output[]; inputs: File[]; compare?: boolean; zipName: string }) {
  const [preview, setPreview] = useState<Output | null>(null);
  const [cmp, setCmp] = useState<Output | null>(null);
  const [zipping, setZipping] = useState(false);
  const names = dedupeNames(outputs.map((o) => o.name));
  const totalIn = inputs.reduce((s, f) => s + f.size, 0);
  const totalOut = outputs.reduce((s, o) => s + o.blob.size, 0);

  const downloadAll = async () => {
    setZipping(true);
    try {
      const zip = await zipBlobs(outputs.map((o, i) => ({ name: names[i], blob: o.blob })));
      downloadBlob(zip, zipName);
    } catch {
      toast("error", "Could not create the ZIP archive", "Try downloading the files individually.");
    } finally {
      setZipping(false);
    }
  };

  return (
    <section aria-labelledby="results-heading" className="animate-fade-up rounded-3xl border border-success/25 bg-surface p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-success/10 text-success">
            <CheckCircle2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="results-heading" className="font-semibold text-ink">
              {outputs.length === 1 ? "Your file is ready" : `${outputs.length} files are ready`}
            </h2>
            <p className="text-[13px] text-muted">
              {formatBytes(totalOut)} total
              {totalIn > 0 && outputs.length > 0 && Math.abs(totalOut - totalIn) / totalIn > 0.01 && (
                <>
                  {" "}
                  · {totalOut < totalIn ? `${Math.round((1 - totalOut / totalIn) * 100)}% smaller` : `${Math.round((totalOut / totalIn - 1) * 100)}% larger`} than the input
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {outputs.length > 1 && (
            <Button variant="primary" onClick={downloadAll} loading={zipping}>
              <FileArchive className="size-4" aria-hidden="true" /> Download all (.zip)
            </Button>
          )}
          {outputs.length === 1 && (
            <Button variant="brand" onClick={() => downloadBlob(outputs[0].blob, names[0])}>
              <Download className="size-4" aria-hidden="true" /> Download
            </Button>
          )}
        </div>
      </div>

      <ul className="mt-5 divide-y divide-line overflow-hidden rounded-2xl border border-line">
        {outputs.map((o, i) => {
          const src = o.sourceIndex !== undefined ? inputs[o.sourceIndex] : undefined;
          return (
            <li key={i} className="flex flex-wrap items-center gap-3 bg-surface px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{names[i]}</p>
                <p className="text-[12px] text-muted">
                  {src ? `${formatBytes(src.size)} → ` : ""}
                  {formatBytes(o.blob.size)}
                  {o.note && <span className="ml-2 text-ink-2">· {o.note}</span>}
                </p>
              </div>
              <div className="flex gap-1.5">
                {compare && src && (
                  <Button variant="ghost" size="sm" onClick={() => setCmp(o)} aria-label={`Compare ${names[i]} with the original`}>
                    <SplitSquareHorizontal className="size-4" aria-hidden="true" /> Compare
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setPreview(o)} aria-label={`Preview ${names[i]}`}>
                  <Eye className="size-4" aria-hidden="true" /> Preview
                </Button>
                <Button variant="secondary" size="sm" onClick={() => downloadBlob(o.blob, names[i])} aria-label={`Download ${names[i]}`}>
                  <Download className="size-4" aria-hidden="true" /> Download
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[12px] text-muted">Results exist only in this tab and disappear when you close it or start over.</p>

      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview ? `Preview · ${names[outputs.indexOf(preview)]}` : ""} wide>
        {preview && <BlobPreview blob={preview.blob} name={preview.name} />}
      </Modal>
      <Modal open={!!cmp} onClose={() => setCmp(null)} title="Before and after" wide>
        {cmp && cmp.sourceIndex !== undefined && <CompareSlider before={inputs[cmp.sourceIndex]} after={cmp.blob} />}
      </Modal>
    </section>
  );
}
