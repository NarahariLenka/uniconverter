"use client";

import { useEffect, useRef, useState } from "react";
import { inspectMedia } from "@/lib/api";
import { mediaInspectionTarget } from "@/lib/platforms";

export function useMediaInspection<T>(input: string, enabled: boolean) {
  const target = mediaInspectionTarget(input);
  const url = enabled ? target.url : undefined;
  const [source, setSource] = useState({ url, attempt: 0 });
  if (source.url !== url) setSource({ url, attempt: source.attempt + 1 });
  const key = url ? JSON.stringify([url, source.attempt]) : undefined;
  const [result, setResult] = useState<{ key: string; data?: T; error?: string; cancelled?: boolean }>();
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!url || !key) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(async () => {
      if (controller.signal.aborted) return;
      try {
        const data = await inspectMedia<T>(url, controller.signal);
        if (!controller.signal.aborted) setResult({ key, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ key, error: error instanceof Error ? error.message : "Media could not be checked." });
        }
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (request.current === controller) request.current = null;
    };
  }, [key, url]);

  const current = result?.key === key ? result : undefined;
  return {
    url,
    data: current?.data,
    error: current?.error || (enabled ? target.error : undefined),
    loading: !!key && !current,
    canRetry: !!(current?.error || current?.cancelled),
    retry: () => setSource((value) => ({ ...value, attempt: value.attempt + 1 })),
    cancel: () => {
      request.current?.abort();
      if (key) setResult({ key, cancelled: true });
    },
  };
}
