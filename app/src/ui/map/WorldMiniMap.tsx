/*
 * Minimapa do mapa plano: o planeta inteiro em miniatura, com o retângulo da
 * área vista. Clicar ou arrastar nele leva a vista até o ponto.
 */
import { useEffect, useRef } from "react";
import { COLS, ROWS } from "../../world/worldgen";

const W = 176;
const H = W / 2;

export function WorldMiniMap(p: {
  base: CanvasImageSource;
  view: { s: number; x: number; y: number };
  size: { w: number; h: number };
  /** Centraliza a vista no ponto (em células do mapa). */
  onJump(x: number, y: number, animate: boolean): void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(p.base, 0, 0, W, H);
    const k = W / COLS;
    const x = (-p.view.x / p.view.s) * k;
    const y = (-p.view.y / p.view.s) * k;
    const w = (p.size.w / p.view.s) * k;
    const h = (p.size.h / p.view.s) * k;
    // Escurece o que está fora da vista.
    ctx.fillStyle = "rgba(6, 10, 18, 0.45)";
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(x, y, w, h);
    ctx.fill("evenodd");
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, Math.max(w, 2), Math.max(h, 2));
  }, [p.base, p.view, p.size]);
  const jump = (e: React.PointerEvent, animate: boolean) => {
    const r = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * COLS;
    const y = ((e.clientY - r.top) / r.height) * ROWS;
    p.onJump(Math.max(0, Math.min(COLS, x)), Math.max(0, Math.min(ROWS, y)), animate);
  };
  return (
    <canvas
      ref={ref}
      className="wm-minimap"
      style={{ width: W, height: H }}
      aria-label="Minimapa: clique ou arraste para ir até outro ponto do planeta"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
        jump(e, true);
      }}
      onPointerMove={(e) => {
        if (dragging.current && e.buttons) jump(e, false);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
    />
  );
}
