import { useEffect, useRef } from "react";
import styles from "./SurfaceBackdrop.module.css";

interface SurfaceBackdropProps {
  /**
   * "signal": richer structural grid with pointer-reactive signal dots (Landing, SignIn, 404).
   * "workspace": calm static drafting grid suited for long reading/triage sessions (Dashboard).
   */
  variant?: "signal" | "workspace";
}

const DOT_SPACING = 32;
const RADIUS = 150;
const BASE_COLOR = "215, 229, 216"; // --mint-300
const SIGNAL_COLOR = "216, 242, 99"; // --signal

/**
 * Architectural forest-green surface backdrop inspired by React Bits' DotGrid:
 * single-hue tonal depth, crisp drafting lines, subtle grain, and optional
 * pointer-reactive signal nodes respecting prefers-reduced-motion.
 */
export function SurfaceBackdrop({ variant = "workspace" }: SurfaceBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const interactive = variant === "signal";

  useEffect(() => {
    if (!interactive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarseQuery = window.matchMedia("(pointer: coarse)");
    if (motionQuery.matches || coarseQuery.matches) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let active = false;
    const target = { x: -1000, y: -1000 };
    const pointer = { x: -1000, y: -1000 };

    const resize = () => {
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      pointer.x += (target.x - pointer.x) * 0.16;
      pointer.y += (target.y - pointer.y) * 0.16;
      ctx.clearRect(0, 0, width, height);

      if (active) {
        const startX = Math.max(DOT_SPACING, Math.floor((pointer.x - RADIUS) / DOT_SPACING) * DOT_SPACING);
        const endX = Math.min(width, pointer.x + RADIUS);
        const startY = Math.max(DOT_SPACING, Math.floor((pointer.y - RADIUS) / DOT_SPACING) * DOT_SPACING);
        const endY = Math.min(height, pointer.y + RADIUS);

        for (let x = startX; x <= endX; x += DOT_SPACING) {
          for (let y = startY; y <= endY; y += DOT_SPACING) {
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist >= RADIUS) continue;

            const t = 1 - dist / RADIUS;
            const ease = t * t;
            const isMajor = x % (DOT_SPACING * 5) === 0 && y % (DOT_SPACING * 5) === 0;
            const r = (isMajor ? 2.4 : 1.5) + ease * 1.4;
            const rgb = ease > 0.42 ? SIGNAL_COLOR : BASE_COLOR;
            const alpha = isMajor ? 0.16 + ease * 0.52 : 0.08 + ease * 0.42;

            ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      const moved = Math.abs(target.x - pointer.x) > 0.5 || Math.abs(target.y - pointer.y) > 0.5;
      if (moved || active) {
        rafId = window.requestAnimationFrame(draw);
      } else {
        rafId = 0;
      }
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(draw);
    };

    const onMove = (e: PointerEvent) => {
      const rect = parent.getBoundingClientRect();
      target.x = e.clientX - rect.left;
      target.y = e.clientY - rect.top;
      active =
        target.x >= -RADIUS &&
        target.x <= rect.width + RADIUS &&
        target.y >= -RADIUS &&
        target.y <= rect.height + RADIUS;
      schedule();
    };

    const onLeave = () => {
      active = false;
      target.x = -1000;
      target.y = -1000;
      schedule();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(parent);
    resize();

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    return () => {
      observer.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [interactive]);

  return (
    <div
      aria-hidden="true"
      className={interactive ? `${styles.backdrop} ${styles.signal}` : `${styles.backdrop} ${styles.workspace}`}
    >
      <div className={styles.depth} />
      <div className={styles.gridMinor} />
      <div className={styles.gridMajor} />
      <div className={styles.dots} />
      {interactive && <canvas ref={canvasRef} className={styles.canvas} />}
      <div className={styles.grain} />
    </div>
  );
}
