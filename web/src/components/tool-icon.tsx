import {
  Combine, Scissors, FileOutput, Trash2, LayoutGrid, RotateCw, Minimize2, Hash, Stamp, Lock, LockOpen, Tags, Images, ImageDown,
  FileText, FileType2, Sheet, Presentation, FileCode2, ScanText, Image as ImageIcon, Crop, Scaling, Music, Video, Clapperboard,
  Download, AudioWaveform, Film, type LucideProps,
} from "lucide-react";
import type { IconName, CategoryId } from "@/lib/tools/registry";
import { cn } from "@/lib/utils";

const ICONS: Record<IconName, React.ComponentType<LucideProps>> = {
  merge: Combine, split: Scissors, extract: FileOutput, trash: Trash2, reorder: LayoutGrid, rotate: RotateCw, compress: Minimize2,
  hash: Hash, stamp: Stamp, lock: Lock, unlock: LockOpen, tags: Tags, images: Images, imageDown: ImageDown, fileText: FileText,
  fileType: FileType2, sheet: Sheet, presentation: Presentation, fileCode: FileCode2, scan: ScanText, image: ImageIcon, crop: Crop,
  resize: Scaling, audio: Music, video: Video, scissors: Scissors, gif: Clapperboard, download: Download, wave: AudioWaveform, film: Film,
};

const TONES: Record<CategoryId, string> = {
  pdf: "bg-rose-500/10 text-rose-600 dark:text-rose-400 ring-rose-500/15",
  convert: "bg-sky-500/10 text-sky-600 dark:text-sky-400 ring-sky-500/15",
  image: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 ring-emerald-500/15",
  media: "bg-amber-500/10 text-amber-600 dark:text-amber-400 ring-amber-500/15",
  download: "bg-violet-500/10 text-violet-600 dark:text-violet-400 ring-violet-500/15",
};

export function ToolIcon({ name, category, size = "md", className }: { name: IconName; category: CategoryId; size?: "sm" | "md" | "lg"; className?: string }) {
  const Icon = ICONS[name];
  const box = size === "sm" ? "size-8 rounded-lg" : size === "lg" ? "size-14 rounded-2xl" : "size-10 rounded-xl";
  const icon = size === "sm" ? "size-4" : size === "lg" ? "size-7" : "size-5";
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center ring-1 ring-inset", TONES[category], box, className)} aria-hidden="true">
      <Icon className={icon} strokeWidth={1.8} />
    </span>
  );
}
