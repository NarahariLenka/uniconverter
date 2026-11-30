"use client";
import { useCallback, useEffect, useState } from "react";
import { Cloud, CloudOff, Loader2, RefreshCw } from "@/components/icons";
import Link from "next/link";
import { API_URL, getCapabilities, type Capabilities } from "@/lib/api";
import { cn } from "@/lib/utils";

export type ServerState = "checking" | "ready" | "offline" | "unconfigured";

export function useServerReady(enabled: boolean): ServerState {
  const [state, setState] = useState<ServerState>(!enabled ? "ready" : API_URL ? "checking" : "unconfigured");
  useEffect(() => {
    if (!enabled || !API_URL) return;
    let alive = true;
    getCapabilities().then((c) => alive && setState(c ? "ready" : "offline"));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return state;
}

/** The server's current upload limit in MB, once known (null until the health check answers). */
export function useServerUploadLimit(enabled: boolean): number | null {
  const [limit, setLimit] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled || !API_URL) return;
    let alive = true;
    getCapabilities().then((c) => alive && c && setLimit(c.limits.maxUploadMb));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return limit;
}

/** Shows whether the processing server is reachable and which engines it has. */
export function ServerStatus({ engine }: { engine?: string }) {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [state, setState] = useState<ServerState>(API_URL ? "checking" : "unconfigured");

  const check = useCallback((force = false) => {
    if (!API_URL) return;
    setState("checking");
    getCapabilities(force).then((c) => {
      setCaps(c);
      setState(c ? "ready" : "offline");
    });
  }, []);

  useEffect(() => {
    if (!API_URL) return;
    let alive = true;
    getCapabilities().then((c) => {
      if (!alive) return;
      setCaps(c);
      setState(c ? "ready" : "offline");
    });
    return () => {
      alive = false;
    };
  }, []);

  const engineMissing = state === "ready" && engine && caps && !caps.engines[engine];

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-4 py-3 text-[13px]",
        state === "ready" && !engineMissing ? "border-line bg-surface" : "border-warning/45 bg-surface",
      )}
      role="status"
    >
      {state === "checking" && (
        <>
          <Loader2 className="size-4 animate-spin text-muted" aria-hidden="true" />
          <span className="text-ink-2">Connecting to the processing server… free hosting can take up to a minute to wake up.</span>
        </>
      )}
      {state === "ready" && !engineMissing && (
        <>
          <Cloud className="size-4 text-success" aria-hidden="true" />
          <span className="text-ink-2">
            Processing server online. Files are processed in an isolated temporary folder and deleted immediately
            {caps ? ` · max ${caps.limits.maxUploadMb} MB` : ""}.
          </span>
        </>
      )}
      {engineMissing && (
        <>
          <CloudOff className="size-4 text-warning" aria-hidden="true" />
          <span className="text-ink-2">The server is online but the engine this tool needs ({engine}) is not installed on it.</span>
        </>
      )}
      {state === "offline" && (
        <>
          <CloudOff className="size-4 text-warning" aria-hidden="true" />
          <span className="text-ink-2">The processing server is not responding. It may be waking up or temporarily unavailable.</span>
          <button type="button" onClick={() => check(true)} className="inline-flex items-center gap-1 font-medium text-ink underline-offset-2 hover:underline">
            <RefreshCw className="size-3.5" aria-hidden="true" /> Retry
          </button>
        </>
      )}
      {state === "unconfigured" && (
        <>
          <CloudOff className="size-4 text-warning" aria-hidden="true" />
          <span className="text-ink-2">
            This tool needs the UniConvert processing server, which isn&apos;t connected to this deployment. All in-browser tools still work.{" "}
            <Link href="/about#self-host" className="font-medium text-ink underline underline-offset-2">
              How to enable it
            </Link>
          </span>
        </>
      )}
    </div>
  );
}
