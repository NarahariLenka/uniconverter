"use client";
/**
 * Tiny persisted stores (favourites, recently used) backed by localStorage.
 * Only tool slugs are stored — never file names or contents.
 */
import { useSyncExternalStore } from "react";
import { TOOL_MAP } from "@/lib/tools/registry";

function createListStore(key: string, max: number) {
  const listeners = new Set<() => void>();
  let cache: string[] | null = null;
  const EMPTY: string[] = [];

  const read = (): string[] => {
    if (cache) return cache;
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
      cache = Array.isArray(raw) ? raw.filter((s): s is string => typeof s === "string" && TOOL_MAP.has(s)).slice(0, max) : [];
    } catch {
      cache = [];
    }
    return cache;
  };
  const write = (next: string[]) => {
    cache = next.slice(0, max);
    try {
      localStorage.setItem(key, JSON.stringify(cache));
    } catch {
      /* storage full or disabled — keep in memory */
    }
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        cache = null;
        l();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  };
  return {
    use: () => useSyncExternalStore(subscribe, read, () => EMPTY),
    get: read,
    set: write,
  };
}

const favourites = createListStore("uc:favourites", 60);
const recents = createListStore("uc:recents", 8);

export const useFavourites = favourites.use;
export const useRecents = recents.use;

export function toggleFavourite(slug: string) {
  const cur = favourites.get();
  favourites.set(cur.includes(slug) ? cur.filter((s) => s !== slug) : [slug, ...cur]);
}

export function markUsed(slug: string) {
  recents.set([slug, ...recents.get().filter((s) => s !== slug)]);
}

export function clearRecents() {
  recents.set([]);
}
