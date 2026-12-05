"use client";
import { useMemo, useRef, useState, type ComponentType } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, X, Eye, AlertCircle, RotateCcw, Play, Square, CheckCircle2, ArrowUpDown } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/misc";
import { toast } from "@/components/toaster";
import { formatBytes, uid, cn } from "@/lib/utils";
import { markUsed } from "@/lib/store";
import { Dropzone, type DropzoneProps } from "./dropzone";
import { Fields, defaultsOf } from "./fields";
import { FileThumb, Modal, BlobPreview } from "./preview";
import { Results } from "./results";
import { ServerStatus, useServerReady, useServerUploadLimit } from "./server-status";
import type { BatchConfig, Opts, Output } from "./types";

interface Item {
  id: string;
  file: File;
}
type ItemState = { state: "queued" | "running" | "done" | "error"; progress: number | null; label?: string; error?: string };

export function BatchTool({ slug, config: c, Input = Dropzone }: { slug: string; config: BatchConfig; Input?: ComponentType<DropzoneProps> }) {
  const [items, setItems] = useState<Item[]>([]);
  const [opts, setOpts] = useState<Opts>(() => defaultsOf(c.fields));
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [states, setStates] = useState<Record<string, ItemState>>({});
  const [overall, setOverall] = useState<{ ratio: number | null; label: string }>({ ratio: 0, label: "" });
  const [outputs, setOutputs] = useState<Output[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Item | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const serverReady = useServerReady(!!c.server);
  // Server tools follow the server's real limit (free hosting is smaller than the tool's own cap).
  const serverLimit = useServerUploadLimit(!!c.server);
  const maxSizeMB = serverLimit ? Math.min(c.maxSizeMB, serverLimit) : c.maxSizeMB;

  const maxFiles = c.multiple ? (c.maxFiles ?? 50) : 1;
  const minFiles = c.minFiles ?? 1;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const files = useMemo(() => items.map((i) => i.file), [items]);
  const running = phase === "running";

  const addFiles = (fs: File[]) => {
    const next = fs.map((file) => ({ id: uid(), file }));
    setItems((cur) => (c.multiple ? [...cur, ...next] : next.slice(0, 1)));
    if (phase === "done") resetResults();
    setError(null);
  };
  const resetResults = () => {
    setOutputs([]);
    setStates({});
    setPhase("idle");
    setOverall({ ratio: 0, label: "" });
  };
  const startOver = () => {
    setItems([]);
    resetResults();
    setError(null);
  };
  const remove = (id: string) => {
    setItems((cur) => cur.filter((i) => i.id !== id));
    if (phase === "done") resetResults();
  };
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setItems((cur) => arrayMove(cur, cur.findIndex((i) => i.id === e.active.id), cur.findIndex((i) => i.id === e.over!.id)));
  };

  const run = async () => {
    setError(null);
    if (items.length < minFiles) {
      setError(minFiles > 1 ? `Add at least ${minFiles} files.` : "Add a file first.");
      return;
    }
    const invalid = c.validate?.(opts, files);
    if (invalid) {
      setError(invalid);
      return;
    }
    markUsed(slug);
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase("running");
    setOutputs([]);
    const collected: Output[] = [];
    const failures: string[] = [];
    try {
      if (c.combine) {
        setOverall({ ratio: null, label: "Starting…" });
        const out = await c.combine(files, opts, {
          signal: ac.signal,
          progress: (ratio, label) => setOverall((o) => ({ ratio, label: label ?? o.label })),
        });
        collected.push(...out);
      } else if (c.each) {
        setStates(Object.fromEntries(items.map((i) => [i.id, { state: "queued", progress: 0 } as ItemState])));
        for (let n = 0; n < items.length; n++) {
          if (ac.signal.aborted) break;
          const it = items[n];
          const update = (s: Partial<ItemState>) => setStates((cur) => ({ ...cur, [it.id]: { ...cur[it.id], ...s } as ItemState }));
          update({ state: "running", progress: null });
          setOverall({ ratio: n / items.length, label: `Processing ${n + 1} of ${items.length}` });
          try {
            const out = await c.each(it.file, opts, {
              signal: ac.signal,
              progress: (ratio, label) => {
                update({ progress: ratio, label });
                if (ratio !== null) setOverall({ ratio: (n + ratio) / items.length, label: label ?? `Processing ${n + 1} of ${items.length}` });
              },
            });
            collected.push(...out.map((o) => ({ ...o, sourceIndex: n })));
            update({ state: "done", progress: 1 });
          } catch (e) {
            if (ac.signal.aborted) break;
            const msg = (e as Error).message || "Processing failed.";
            failures.push(`${it.file.name}: ${msg}`);
            update({ state: "error", error: msg });
          }
        }
      }
      if (ac.signal.aborted) {
        setPhase("idle");
        toast("info", "Cancelled", "Nothing was saved.");
        return;
      }
      setOutputs(collected);
      setPhase("done");
      setOverall({ ratio: 1, label: "Done" });
      if (collected.length && !failures.length) toast("success", "Done", collected.length === 1 ? "Your file is ready to download." : `${collected.length} files are ready.`);
      else if (collected.length) toast("error", `${failures.length} file${failures.length > 1 ? "s" : ""} failed`, "The others completed. See the details below.");
      else {
        setPhase("idle");
        setError(failures.length === 1 ? failures[0].split(": ").slice(1).join(": ") : failures.join(" · ") || "Nothing was produced.");
      }
    } catch (e) {
      if (ac.signal.aborted) {
        setPhase("idle");
        toast("info", "Cancelled", "Nothing was saved.");
      } else {
        setPhase("idle");
        setError((e as Error).message || "Processing failed.");
      }
    } finally {
      abortRef.current = null;
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
    c.onCancel?.();
  };

  const blockedByServer = c.server && serverReady === "unconfigured";

  return (
    <div className="space-y-5">
      {c.server && <ServerStatus />}
      {c.notice}

      {items.length === 0 ? (
        <Input
          accept={c.accept}
          acceptAttr={c.acceptAttr}
          acceptLabel={c.acceptLabel ?? ""}
          multiple={c.multiple}
          maxSizeMB={maxSizeMB}
          maxFiles={maxFiles}
          existing={0}
          onFiles={addFiles}
          server={c.server}
          extensions={c.extensions}
          disabled={blockedByServer}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Queue */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-ink-2">
                {items.length} file{items.length > 1 ? "s" : ""} · {formatBytes(files.reduce((s, f) => s + f.size, 0))}
                {c.sortable && items.length > 1 && (
                  <span className="ml-2 inline-flex items-center gap-1 text-muted">
                    <ArrowUpDown className="size-3.5" aria-hidden="true" /> drag to reorder
                  </span>
                )}
              </p>
              <Button variant="ghost" size="sm" onClick={startOver} disabled={running}>
                <RotateCcw className="size-3.5" aria-hidden="true" /> Start over
              </Button>
            </div>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                <ul className="space-y-2" aria-label="Selected files">
                  {items.map((it, idx) => (
                    <QueueRow
                      key={it.id}
                      item={it}
                      index={idx}
                      sortable={!!c.sortable && items.length > 1 && !running}
                      state={states[it.id]}
                      onRemove={() => remove(it.id)}
                      onPreview={() => setPreview(it)}
                      disabled={running}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
            {c.multiple && items.length < maxFiles && !running && (
              <Input
                compact
                accept={c.accept}
                acceptAttr={c.acceptAttr}
                acceptLabel={c.acceptLabel ?? ""}
                multiple
                maxSizeMB={maxSizeMB}
                maxFiles={maxFiles}
                existing={items.length}
                onFiles={addFiles}
                extensions={c.extensions}
              />
            )}
          </div>

          {/* Options + action */}
          <aside className="h-fit space-y-5 rounded-lg border border-line bg-surface p-5 lg:sticky lg:top-20">
            {c.fields && c.fields.length > 0 && (
              <div>
                <h2 className="mb-4 text-[13px] font-semibold uppercase tracking-wider text-muted">Options</h2>
                <Fields fields={c.fields} value={opts} onChange={(o) => { setOpts(o); if (phase === "done") resetResults(); }} disabled={running} />
              </div>
            )}
            {error && (
              <div role="alert" className="flex gap-2.5 rounded-md border border-danger/45 bg-surface p-3.5 text-[13px] text-ink-2">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {running ? (
              <div className="space-y-3" aria-live="polite">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-ink">{overall.label || "Working…"}</span>
                  {overall.ratio !== null && <span className="font-mono text-muted tabular-nums">{Math.round(overall.ratio * 100)}%</span>}
                </div>
                <Progress value={overall.ratio} label={overall.label || "Processing"} />
                <Button variant="danger" className="w-full" onClick={cancel}>
                  <Square className="size-3.5 fill-current" aria-hidden="true" /> Cancel
                </Button>
              </div>
            ) : (
              <Button variant="brand" size="lg" className="w-full" onClick={run} disabled={items.length < minFiles || blockedByServer}>
                {phase === "done" ? <RotateCcw className="size-4" aria-hidden="true" /> : <Play className="size-4 fill-current" aria-hidden="true" />}
                {phase === "done" ? "Run again" : c.cta}
              </Button>
            )}
            {items.length < minFiles && !running && <p className="text-center text-[12.5px] text-muted">Add at least {minFiles} files to continue.</p>}
          </aside>
        </div>
      )}

      {phase === "done" && outputs.length > 0 && <Results outputs={outputs} inputs={files} compare={c.compare} zipName={`uniconvert-${slug}.zip`} />}

      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview ? `Preview · ${preview.file.name}` : ""} wide>
        {preview && <BlobPreview blob={preview.file} name={preview.file.name} />}
      </Modal>
    </div>
  );
}

function QueueRow({
  item,
  index,
  sortable,
  state,
  onRemove,
  onPreview,
  disabled,
}: {
  item: Item;
  index: number;
  sortable: boolean;
  state?: ItemState;
  onRemove: () => void;
  onPreview: () => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !sortable });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-center gap-3 rounded-md border bg-surface p-2.5 pr-3",
        isDragging ? "z-10 border-brand/50" : "border-line",
        state?.state === "error" && "border-danger/40",
      )}
    >
      {sortable && (
        <button type="button" className="cursor-grab touch-none rounded-md p-1 text-muted hover:text-ink active:cursor-grabbing" aria-label={`Reorder ${item.file.name}, position ${index + 1}`} {...attributes} {...listeners}>
          <GripVertical className="size-4" />
        </button>
      )}
      <FileThumb file={item.file} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink" title={item.file.name}>
          {item.file.name}
        </p>
        {state?.state === "running" ? (
          <div className="mt-1.5 space-y-1">
            <Progress value={state.progress} className="h-1" label={`Processing ${item.file.name}`} />
            {state.label && <p className="truncate text-[11.5px] text-muted">{state.label}</p>}
          </div>
        ) : state?.state === "error" ? (
          <p className="mt-0.5 text-[12px] text-danger">{state.error}</p>
        ) : (
          <p className="text-[12px] text-muted">
            {formatBytes(item.file.size)}
            {state?.state === "queued" && " · waiting"}
          </p>
        )}
      </div>
      {state?.state === "done" && <CheckCircle2 className="size-5 text-success" aria-label="Done" />}
      <Button variant="ghost" size="icon" onClick={onPreview} aria-label={`Preview ${item.file.name}`}>
        <Eye className="size-4" />
      </Button>
      <Button variant="ghost" size="icon" onClick={onRemove} disabled={disabled} aria-label={`Remove ${item.file.name}`}>
        <X className="size-4" />
      </Button>
    </li>
  );
}
