import type { ReactNode } from "react";
import type { FileKind } from "@/lib/files";

export type Opts = Record<string, string | number | boolean>;

interface BaseField {
  key: string;
  label: string;
  help?: string;
  showIf?: (o: Opts) => boolean;
  /** Half-width layout on larger screens. */
  half?: boolean;
}

export type FieldDef =
  | (BaseField & { type: "select" | "segmented"; options: { value: string; label: string }[]; default: string })
  | (BaseField & { type: "number"; min: number; max: number; step?: number; default: number; unit?: string })
  | (BaseField & { type: "range"; min: number; max: number; step?: number; default: number; format?: (v: number) => string })
  | (BaseField & { type: "text" | "password"; default: string; placeholder?: string; maxLength?: number; autoComplete?: string })
  | (BaseField & { type: "textarea"; default: string; placeholder?: string; maxLength?: number })
  | (BaseField & { type: "checkbox"; default: boolean })
  | (BaseField & { type: "color"; default: string });

export interface Output {
  name: string;
  blob: Blob;
  /** Shown under the result, e.g. "Original kept — already optimal". */
  note?: string;
  /** Index of the input this output came from (for before/after). */
  sourceIndex?: number;
}

export interface Ctx {
  signal: AbortSignal;
  /** ratio 0..1, or null for indeterminate. */
  progress: (ratio: number | null, label?: string) => void;
}

export type PreviewKind = "pdf" | "image" | "media" | "doc";

export interface BatchConfig {
  accept: FileKind[];
  acceptAttr: string;
  acceptLabel?: string;
  multiple: boolean;
  minFiles?: number;
  maxFiles?: number;
  maxSizeMB: number;
  fields?: FieldDef[];
  cta: string;
  preview: PreviewKind;
  sortable?: boolean;
  /** Compare input vs output images with a slider. */
  compare?: boolean;
  /** Extra validation of options before running. Return an error message. */
  validate?: (o: Opts, files: File[]) => string | null;
  /** Content shown above the options (e.g. server status). */
  notice?: ReactNode;
  /** Processes each file independently. */
  each?: (file: File, o: Opts, ctx: Ctx) => Promise<Output[]>;
  /** Processes all files together (merge, images to PDF…). */
  combine?: (files: File[], o: Opts, ctx: Ctx) => Promise<Output[]>;
  /** Called when the user cancels, to stop engines that ignore AbortSignal. */
  onCancel?: () => void;
  /** Requires the processing server. */
  server?: boolean;
  /** Optional per-file text extensions accepted for "text" kind (e.g. csv). */
  textExtensions?: string[];
  /** For office files (zip/ole containers) restrict by extension. */
  extensions?: string[];
}
