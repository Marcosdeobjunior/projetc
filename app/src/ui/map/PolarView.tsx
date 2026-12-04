import { useEffect, useRef, useState } from "react";

/** Até que latitude cada disco mostra (do polo até 90 − RANGE). */
const RANGE = 60;

/**
 * Os dois polos vistos de cima (projeção azimutal equidistante): o mapa plano
 * estica as latitudes altas; aqui o polo fica no centro, sem deformar, com os
 * paralelos em círculos e os meridianos em raios. Clicar leva o mapa plano até
 * o ponto.
 */
export function PolarView({
  base,
  onPick,
}: {
  /** Imagem do planeta inteiro (equirretangular, 2:1). */
  base: HTMLCanvasElement;
  /** Latitude e longitude clicadas. */
  onPick(lat: number, lon: number): void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(360);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const s = w > h * 1.4 ? Math.min((w - 72) / 2, h - 90) : Math.min(w - 40, (h - 140) / 2);
      setSize(Math.max(160, Math.floor(s)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={wrap} className="polar-view">
      <PoleDisc base={base} north size={size} onPick={onPick} />
      <PoleDisc base={base} north={false} size={size} onPick={onPick} />
    </div>
  );
}

function PoleDisc({
  base,
  north,
  size,
  onPick,
}: {
  base: HTMLCanvasElement;
  north: boolean;
  size: number;
  onPick(lat: number, lon: number): void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState("");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const R = Math.round((size / 2) * dpr);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const n = R * 2;
    c.width = n;
    c.height = n;
    const ctx = c.getContext("2d")!;
    const src = base.getContext("2d")!.getImageData(0, 0, base.width, base.height);
    const W = base.width;
    const H = base.height;
    const img = ctx.createImageData(n, n);
    const out = img.data;
    for (let py = 0; py < n; py++)
      for (let px = 0; px < n; px++) {
        const dx = px + 0.5 - R;
        const dy = py + 0.5 - R;
        const r = Math.hypot(dx, dy) / R;
        if (r > 1) continue;
        const colat = r * RANGE;
        const lat = north ? 90 - colat : -90 + colat;
        // Norte: 0° embaixo, leste no sentido anti-horário (como num globo visto de cima).
        let lon = (Math.atan2(dx, north ? dy : -dy) * 180) / Math.PI;
        if (lon > 180) lon -= 360;
        const sx = Math.min(W - 1, Math.max(0, Math.floor(((lon + 180) / 360) * W)));
        const sy = Math.min(H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * H)));
        const si = (sy * W + sx) * 4;
        const k = (py * n + px) * 4;
        // Luz suave no centro, borda um pouco mais escura (sensação de esfera).
        const f = 1.04 - r * r * 0.14;
        out[k] = src.data[si]! * f;
        out[k + 1] = src.data[si + 1]! * f;
        out[k + 2] = src.data[si + 2]! * f;
        out[k + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    // Paralelos (a cada 10°) e meridianos (a cada 30°).
    ctx.lineWidth = dpr;
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    for (let c10 = 10; c10 <= RANGE; c10 += 10) {
      ctx.beginPath();
      ctx.arc(R, R, (c10 / RANGE) * R - (c10 === RANGE ? dpr : 0), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let m = 0; m < 360; m += 30) {
      const a = (m * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(R, R);
      ctx.lineTo(R + Math.sin(a) * R, R + (north ? 1 : -1) * Math.cos(a) * R);
      ctx.stroke();
    }
    // Círculo polar (66,5°) em destaque.
    ctx.setLineDash([6 * dpr, 5 * dpr]);
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.arc(R, R, (23.5 / RANGE) * R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `600 ${11 * dpr}px Georgia, serif`;
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.textAlign = "left";
    for (const c10 of [20, 40, 60]) {
      const lat = 90 - c10;
      ctx.fillText(`${lat}°`, R + 4 * dpr, R - (c10 / RANGE) * R + 12 * dpr);
    }
  }, [base, north, R, dpr]);

  const toLatLon = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    const r = Math.hypot(dx, dy) / (rect.width / 2);
    if (r > 1) return null;
    const colat = r * RANGE;
    const lat = north ? 90 - colat : -90 + colat;
    const lon = (Math.atan2(dx, north ? dy : -dy) * 180) / Math.PI;
    return { lat, lon };
  };
  const fmt = (lat: number, lon: number) =>
    `${Math.abs(lat).toFixed(0)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(0)}° ${lon >= 0 ? "L" : "O"}`;

  return (
    <figure className="polar-disc">
      <canvas
        ref={ref}
        style={{ width: size, height: size }}
        role="img"
        aria-label={north ? "Polo Norte visto de cima" : "Polo Sul visto de cima"}
        onPointerMove={(e) => {
          const p = toLatLon(e);
          setHover(p ? fmt(p.lat, p.lon) : "");
        }}
        onPointerLeave={() => setHover("")}
        onClick={(e) => {
          const p = toLatLon(e);
          if (p) onPick(p.lat, p.lon);
        }}
      />
      <figcaption>
        <b>{north ? "Polo Norte" : "Polo Sul"}</b>
        <span>{hover || `do polo até ${90 - RANGE}° · clique para ir ao mapa plano`}</span>
      </figcaption>
    </figure>
  );
}
