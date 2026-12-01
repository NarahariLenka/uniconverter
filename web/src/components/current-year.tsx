"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * The current year, read in the visitor's browser. The site is statically
 * built, so a build-time year would freeze until the next deploy.
 */
export function CurrentYear({ fallback }: { fallback: number }) {
  const year = useSyncExternalStore(noop, () => new Date().getFullYear(), () => fallback);
  return <>{year}</>;
}
