"use client";
/**
 * Keeps the global search shortcut (Ctrl/⌘ K and "/") on every page while
 * loading the dialog's code only when it is first opened.
 */
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { isPaletteOpen, setPaletteOpen, subscribePalette } from "@/lib/palette-store";

const CommandPalette = dynamic(() => import("@/components/command-palette").then((m) => m.CommandPalette), { ssr: false });

export function CommandPaletteHost() {
  const open = useSyncExternalStore(subscribePalette, isPaletteOpen, () => false);
  const [loaded, setLoaded] = useState(false);
  // Latch: once opened, keep the dialog mounted so reopening is instant.
  if (open && !loaded) setLoaded(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen(!isPaletteOpen());
      } else if (e.key === "/" && !isPaletteOpen()) {
        const t = e.target as HTMLElement;
        if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return loaded ? <CommandPalette /> : null;
}
