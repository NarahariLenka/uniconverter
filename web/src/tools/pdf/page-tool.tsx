"use client";
import { useEffect, useMemo, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { RotateCw, RotateCcw, Trash2, Undo2, Check, AlertCircle, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { toast } from "@/components/toaster";
import { pdfOp, toBlob } from "@/lib/pdf/client";
import { openPdf } from "@/lib/pdf/render";
import { parsePageRanges, rangesToIndices, indicesToLabel } from "@/lib/pages";
import { baseName, KIND_GROUPS } from "@/lib/files";
import { markUsed } from "@/lib/store";
import { cn, uid, formatBytes } from "@/lib/utils";
import { Dropzone } from "../framework/dropzone";
import { PdfPageThumb } from "../framework/preview";
import { Results } from "../framework/results";
import type { Output } from "../framework/types";

type Mode = "organize" | "extract" | "delete" | "rotate";
interface PageItem {
  id: string;
  index: number; // 0-based source page
  rotation: number;
  removed: boolean;
}

const COPY: Record<Mode, { cta: string; hint: string; suffix: string }> = {
  organize: { cta: "Save PDF", hint: "Drag pages to reorder. Use the buttons on each page to rotate or remove it.", suffix: "organized" },
  extract: { cta: "Extract pages", hint: "Click pages to select them, or type ranges. Selected pages become a new PDF, in document order.", suffix: "extracted" },
  delete: { cta: "Delete pages", hint: "Click the pages you want to remove, or type ranges.", suffix: "edited" },
  rotate: { cta: "Save rotation", hint: "Select pages (or none for all), then rotate. Changes preview instantly.", suffix: "rotated" },
};

export function PageTool({ slug, mode }: { slug: string; mode: Mode }) {
  const [file, setFile] = useState<File | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rangeText, setRangeText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Output | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let opened: PDFDocumentProxy | null = null;
    (async () => {
      try {
        opened = await openPdf(await file.arrayBuffer());
        if (cancelled) return opened.loadingTask.destroy();
        setDoc(opened);
        setPages(Array.from({ length: opened.numPages }, (_, i) => ({ id: uid(), index: i, rotation: 0, removed: false })));
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setFile(null);
        }
      }
    })();
    return () => {
      cancelled = true;
      opened?.loadingTask.destroy();
      setDoc(null);
    };
  }, [file]);

  const reset = () => {
    setFile(null);
    setPages([]);
    setSelected(new Set());
    setRangeText("");
    setOutput(null);
    setError(null);
  };

  const toggle = (id: string) => {
    setOutput(null);
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const applyRange = () => {
    setError(null);
    if (!pages.length) return;
    try {
      const idx = new Set(rangesToIndices(parsePageRanges(rangeText, pages.length)));
      setSelected(new Set(pages.filter((p) => idx.has(p.index)).map((p) => p.id)));
      setOutput(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const rotate = (delta: number, only?: string) => {
    setOutput(null);
    const targets = only ? new Set([only]) : selected.size ? selected : new Set(pages.map((p) => p.id));
    setPages((ps) => ps.map((p) => (targets.has(p.id) ? { ...p, rotation: (((p.rotation + delta) % 360) + 360) % 360 } : p)));
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setOutput(null);
    setPages((ps) => arrayMove(ps, ps.findIndex((p) => p.id === e.active.id), ps.findIndex((p) => p.id === e.over!.id)));
  };

  const selectedIdx = useMemo(() => pages.filter((p) => selected.has(p.id)).map((p) => p.index), [pages, selected]);

  const save = async () => {
    if (!file) return;
    setError(null);
    setBusy(true);
    markUsed(slug);
    try {
      const buf = await file.arrayBuffer();
      let bytes: Uint8Array;
      if (mode === "extract") {
        if (!selectedIdx.length) throw new Error("Select at least one page to extract.");
        bytes = await pdfOp("extractPages", buf, [...selectedIdx].sort((a, b) => a - b));
      } else if (mode === "delete") {
        if (!selectedIdx.length) throw new Error("Select at least one page to delete.");
        bytes = await pdfOp("deletePages", buf, selectedIdx);
      } else {
        const keep = pages.filter((p) => !p.removed);
        if (!keep.length) throw new Error("At least one page must remain.");
        bytes = await pdfOp("organize", buf, keep.map((p) => ({ index: p.index, rotation: p.rotation })));
      }
      setOutput({ name: `${baseName(file.name)}-${COPY[mode].suffix}.pdf`, blob: toBlob(bytes) });
      toast("success", "Done", "Your PDF is ready to download.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!file)
    return (
      <div className="space-y-4">
        {error && (
          <p role="alert" className="flex items-center gap-2 text-sm text-danger">
            <AlertCircle className="size-4" aria-hidden="true" /> {error}
          </p>
        )}
        <Dropzone accept={KIND_GROUPS.pdf} acceptAttr="application/pdf,.pdf" acceptLabel="One PDF file" multiple={false} maxSizeMB={300} maxFiles={1} existing={0} onFiles={(f) => { setError(null); setFile(f[0]); }} />
      </div>
    );

  const kept = pages.filter((p) => !p.removed).length;
  const sortable = mode === "organize";
  const selectable = mode !== "organize";

  return (
    <div className="space-y-5">
      <div className="sticky top-16 z-20 -mx-4 border-y border-line bg-bg/85 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{file.name}</p>
            <p className="text-[12px] text-muted">
              {formatBytes(file.size)} · {pages.length} pages
              {selectable && ` · ${selected.size} selected${selected.size ? ` (${indicesToLabel(selectedIdx)})` : ""}`}
              {mode === "organize" && kept !== pages.length && ` · ${pages.length - kept} removed`}
            </p>
          </div>
          {mode === "rotate" && (
            <div className="flex gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => rotate(-90)}>
                <RotateCcw className="size-4" aria-hidden="true" /> Left
              </Button>
              <Button variant="secondary" size="sm" onClick={() => rotate(90)}>
                <RotateCw className="size-4" aria-hidden="true" /> Right
              </Button>
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={reset} disabled={busy}>
            <RefreshCcw className="size-3.5" aria-hidden="true" /> Change file
          </Button>
          <Button variant="brand" onClick={save} loading={busy} disabled={!doc || (mode !== "organize" && mode !== "rotate" && !selected.size)}>
            {COPY[mode].cta}
          </Button>
        </div>
        {selectable && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label htmlFor="range" className="text-[12.5px] font-medium text-ink-2">
              Pages
            </label>
            <input
              id="range"
              value={rangeText}
              onChange={(e) => setRangeText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && applyRange()}
              placeholder="e.g. 1-3, 7, 10-"
              disabled={!doc}
              className="h-8 w-44 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-line-strong"
            />
            <Button variant="secondary" size="sm" onClick={applyRange} disabled={!doc}>
              Select
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(pages.map((p) => p.id)))} disabled={!doc}>
              All
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())} disabled={!doc}>
              None
            </Button>
          </div>
        )}
        <p className="mt-2 text-[12px] text-muted">{COPY[mode].hint}</p>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-2xl border border-danger/25 bg-danger/[0.06] p-3 text-sm text-ink-2">
          <AlertCircle className="size-4 text-danger" aria-hidden="true" /> {error}
        </div>
      )}

      {output && <Results outputs={[output]} inputs={[file]} zipName="pages.zip" />}

      {!doc ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="aspect-[3/4]" />
          ))}
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={pages.map((p) => p.id)} strategy={rectSortingStrategy}>
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6" aria-label="Pages">
              {pages.map((p, pos) => (
                <PageCard
                  key={p.id}
                  page={p}
                  position={pos}
                  doc={doc}
                  mode={mode}
                  sortable={sortable}
                  selected={selected.has(p.id)}
                  onToggle={() => toggle(p.id)}
                  onRotate={(d) => rotate(d, p.id)}
                  onRemove={() => {
                    setOutput(null);
                    setPages((ps) => ps.map((x) => (x.id === p.id ? { ...x, removed: !x.removed } : x)));
                  }}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}

function PageCard({
  page,
  position,
  doc,
  mode,
  sortable,
  selected,
  onToggle,
  onRotate,
  onRemove,
}: {
  page: PageItem;
  position: number;
  doc: PDFDocumentProxy;
  mode: Mode;
  sortable: boolean;
  selected: boolean;
  onToggle: () => void;
  onRotate: (d: number) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: page.id, disabled: !sortable });
  const marked = mode === "delete" ? selected : mode === "organize" ? page.removed : false;
  const highlight = (mode === "extract" || mode === "rotate") && selected;
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative", isDragging && "z-10")}>
      <div
        {...(sortable ? { ...attributes, ...listeners } : {})}
        role={sortable ? undefined : "checkbox"}
        aria-checked={sortable ? undefined : selected}
        aria-label={sortable ? `Page ${page.index + 1}, position ${position + 1}. Drag to reorder.` : `Page ${page.index + 1}`}
        tabIndex={0}
        onClick={sortable ? undefined : onToggle}
        onKeyDown={(e) => {
          if (!sortable && (e.key === " " || e.key === "Enter")) {
            e.preventDefault();
            onToggle();
          }
        }}
        className={cn(
          "group relative cursor-pointer select-none rounded-2xl border-2 bg-surface p-2 transition-[border-color,box-shadow,opacity]",
          sortable && "cursor-grab touch-none active:cursor-grabbing",
          isDragging ? "border-brand shadow-lift" : highlight ? "border-brand" : marked ? "border-danger/60" : "border-transparent hover:border-line-strong",
          marked && "opacity-50",
        )}
      >
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="transition-transform duration-300" style={{ transform: `rotate(${page.rotation}deg) scale(${page.rotation % 180 ? 0.75 : 1})` }}>
            <PdfPageThumb doc={doc} page={page.index + 1} width={180} />
          </div>
        </div>
        <span className="mt-2 block text-center text-[12px] font-medium text-ink-2 tabular-nums">{page.index + 1}</span>
        {(highlight || (mode === "delete" && selected)) && (
          <span className={cn("absolute right-3 top-3 flex size-6 items-center justify-center rounded-full text-white shadow", mode === "delete" ? "bg-danger" : "bg-brand")}>
            {mode === "delete" ? <Trash2 className="size-3.5" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
          </span>
        )}
      </div>
      {mode === "organize" && (
        <div className="absolute left-1/2 top-3 flex -translate-x-1/2 gap-1 rounded-xl border border-line bg-surface/95 p-1 shadow-soft">
          <button type="button" onClick={() => onRotate(-90)} className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2" aria-label={`Rotate page ${page.index + 1} left`}>
            <RotateCcw className="size-3.5" />
          </button>
          <button type="button" onClick={() => onRotate(90)} className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2" aria-label={`Rotate page ${page.index + 1} right`}>
            <RotateCw className="size-3.5" />
          </button>
          <button type="button" onClick={onRemove} className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2" aria-label={page.removed ? `Restore page ${page.index + 1}` : `Remove page ${page.index + 1}`}>
            {page.removed ? <Undo2 className="size-3.5" /> : <Trash2 className="size-3.5 text-danger" />}
          </button>
        </div>
      )}
    </li>
  );
}
