"use client";
/**
 * A fine ink ribbon that follows the pointer and fades within ~0.5s.
 * - Never intercepts clicks (pointer-events: none).
 * - Disabled on touch devices and for prefers-reduced-motion.
 * - Animation loop runs only while there is ink to draw, then stops.
 */
import { useEffect, useRef } from "react";

interface Pt {
  x: number;
  y: number;
  t: number;
}

const LIFE = 520; // ms a point stays visible
const MAX_WIDTH = 5;

export function CursorTrail() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = ref.current;
    if (!fine || reduced || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pts: Pt[] = [];
    let raf = 0;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const colour = () => getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#a33f1d";

    const draw = () => {
      const now = performance.now();
      while (pts.length && now - pts[0].t > LIFE) pts.shift();
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (pts.length > 1) {
        ctx.strokeStyle = colour();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          const life = 1 - (now - b.t) / LIFE; // 1 = fresh, 0 = gone
          // Smooth the path through midpoints for a brush-like curve.
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          ctx.globalAlpha = Math.max(0, life) * 0.85;
          ctx.lineWidth = Math.max(0.5, MAX_WIDTH * life * life);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(a.x, a.y, mx, my);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      raf = pts.length ? requestAnimationFrame(draw) : 0;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (pts.length > 64) pts.shift();
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const onLeave = () => (pts.length = 0);

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("resize", resize);
    document.addEventListener("mouseleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", resize);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[80] h-full w-full" />;
}
