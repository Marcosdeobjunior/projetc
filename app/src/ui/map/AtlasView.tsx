/*
 * Vista "Atlas": o planeta inteiro numa projeção de atlas (Robinson, Equal
 * Earth ou Mollweide), sem os polos esticados do mapa plano. A imagem plana
 * (com nomes e camadas) é reprojetada uma vez; aproximar e mover só reposicionam
 * essa imagem, e a grade de coordenadas é redesenhada em vetor por cima.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import {
  extent,
  makeInverse,
  PROJECTIONS,
  project,
  type Projection,
} from "../../world/projections";
import { COLS, ROWS } from "../../world/worldgen";

const RAD = Math.PI / 180;

/** Largura (px) da imagem reprojetada. */
const OUT_W = 2400;

function warp(source: HTMLCanvasElement, p: Projection) {
  const e = extent(p);
  const scale = OUT_W / 2 / e.w;
  const W = OUT_W;
  const H = Math.ceil(2 * e.h * scale);
  const SW = source.width;
  const SH = source.height;
  const src = source.getContext("2d")!.getImageData(0, 0, SW, SH).data;
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const octx = out.getContext("2d")!;
  const img = octx.createImageData(W, H);
  const d = img.data;
  const inv = makeInverseCached(p);
  for (let j = 0; j < H; j++) {
    const r = inv((H / 2 - j - 0.5) / scale);
    if (!r) continue;
    const sy = Math.min(SH - 1, Math.max(0, Math.floor(((90 - r.lat) / 180) * SH)));
    const row = sy * SW;
    for (let i = 0; i < W; i++) {
      const lon = (i + 0.5 - W / 2) / scale / r.k;
      if (lon < -Math.PI || lon > Math.PI) continue;
      const sx = Math.min(SW - 1, Math.floor((lon / Math.PI + 1) * 0.5 * SW));
      const s = (row + sx) * 4;
      const o = (j * W + i) * 4;
      d[o] = src[s]!;
      d[o + 1] = src[s + 1]!;
      d[o + 2] = src[s + 2]!;
      d[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return { canvas: out, scale, W, H };
}

export function AtlasView(p: {
  /** O planeta inteiro já desenhado em equirretangular (2:1), com nomes e camadas. */
  source: HTMLCanvasElement;
  /** Clique num ponto: latitude e longitude (graus). */
  onPick(lat: number, lon: number): void;
  /** Desenha um trecho (em células) com `res` pixels por célula, para o zoom de perto. */
  renderDetail?(
    res: number,
    region: { x: number; y: number; w: number; h: number },
  ): HTMLCanvasElement;
}) {
  const [proj, setProj] = useState<Projection>(() => {
    try {
      const v = localStorage.getItem("talia.mapa.projecao");
      return PROJECTIONS.some((q) => q.value === v) ? (v as Projection) : "robinson";
    } catch {
      return "robinson";
    }
  });
  const wrap = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Vista: zoom (1 = mapa inteiro) e deslocamento do centro (px de tela).
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [hover, setHover] = useState("");
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(
    null,
  );
  const img = useMemo(() => warp(p.source, proj), [p.source, proj]);
  const [sharp, setSharp] = useState<{
    canvas: HTMLCanvasElement;
    view: typeof view;
    size: typeof size;
    proj: Projection;
  } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Pixels de tela por unidade da projeção, e o centro da tela. */
  const fit = Math.min((size.w - 48) / img.W, (size.h - 120) / img.H) * img.scale;
  const unit = Math.max(0.01, fit) * view.z;
  const cx = size.w / 2 + view.x;
  const cy = size.h / 2 + 20 + view.y;
  const toScreen = (lat: number, lon: number): [number, number] => {
    const [x, y] = project(proj, lat, lon);
    return [cx + x * unit, cy - y * unit];
  };

  useEffect(() => {
    const c = ref.current;
    if (!c || size.w < 1) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    // Contorno do mapa (meridianos de ±180°).
    const outline = new Path2D();
    for (let lat = -90; lat <= 90; lat += 1) {
      const [x, y] = toScreen(lat, -180);
      if (lat === -90) outline.moveTo(x, y);
      else outline.lineTo(x, y);
    }
    for (let lat = 90; lat >= -90; lat -= 1) {
      const [x, y] = toScreen(lat, 180);
      outline.lineTo(x, y);
    }
    outline.closePath();
    ctx.save();
    ctx.shadowColor = "rgba(120, 180, 255, 0.35)";
    ctx.shadowBlur = 28;
    ctx.fillStyle = "#123150";
    ctx.fill(outline);
    ctx.restore();
    ctx.save();
    ctx.clip(outline);
    ctx.imageSmoothingQuality = "high";
    const k = unit / img.scale;
    ctx.drawImage(img.canvas, cx - (img.W / 2) * k, cy - (img.H / 2) * k, img.W * k, img.H * k);
    // Por cima, o trecho nítido (se foi feito para esta mesma vista).
    if (sharp && sharp.view === view && sharp.size === size && sharp.proj === proj)
      ctx.drawImage(sharp.canvas, 0, 0, size.w, size.h);
    // Grade de coordenadas.
    const step = view.z > 2.5 ? 10 : view.z > 1.4 ? 15 : 30;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let lat = -90 + step; lat < 90; lat += step) {
      const [x0, y0] = toScreen(lat, -180);
      const [x1] = toScreen(lat, 180);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y0);
    }
    for (let lon = -180 + step; lon < 180; lon += step) {
      for (let lat = -90; lat <= 90; lat += 2) {
        const [x, y] = toScreen(lat, lon);
        if (lat === -90) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.stroke(outline);
    // Latitudes na borda esquerda.
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.fillStyle = "rgba(238, 242, 247, 0.75)";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let lat = -60; lat <= 60; lat += 30) {
      const [x, y] = toScreen(lat, -180);
      ctx.fillText(lat === 0 ? "0°" : `${Math.abs(lat)}°${lat > 0 ? "N" : "S"}`, x - 6, y);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, size, view, proj, sharp]);

  /*
   * Zoom de perto: a imagem reprojetada perde nitidez. Quando a vista para,
   * desenha o trecho visível em alta resolução e reprojeta só a tela, pixel a
   * pixel; vale enquanto a vista não mudar.
   */
  useEffect(() => {
    if (!p.renderDetail || view.z < 1.25 || size.w < 1) return;
    const t = window.setTimeout(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const inv = makeInverseCached(proj);
      const W = Math.round(size.w * dpr);
      const H = Math.round(size.h * dpr);
      // Linha a linha: latitude e fator k; e o retângulo (em células) visível.
      const rows: ({ lat: number; k: number } | null)[] = [];
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (let j = 0; j < H; j++) {
        const r = inv(-((j + 0.5) / dpr - cy) / unit);
        rows.push(r);
        if (!r) continue;
        const cyCell = ((90 - r.lat) / 180) * ROWS;
        for (const i of [0, W - 1]) {
          let lon = ((i + 0.5) / dpr - cx) / unit / r.k / RAD;
          lon = Math.max(-180, Math.min(180, lon));
          const cxCell = ((lon + 180) / 360) * COLS;
          x0 = Math.min(x0, cxCell);
          x1 = Math.max(x1, cxCell);
        }
        y0 = Math.min(y0, cyCell);
        y1 = Math.max(y1, cyCell);
      }
      if (!Number.isFinite(x0)) return;
      const region = {
        x: Math.max(0, x0 - 1),
        y: Math.max(0, y0 - 1),
        w: Math.min(COLS, x1 + 1) - Math.max(0, x0 - 1),
        h: Math.min(ROWS, y1 + 1) - Math.max(0, y0 - 1),
      };
      // Pixels de tela por célula no equador da vista.
      let res = Math.min(64, Math.ceil(unit * dpr * RAD * 1.1));
      while (res > 6 && region.w * region.h * res * res > 8e6) res--;
      if (res <= 6) return;
      const src = p.renderDetail!(res, region);
      const SW = src.width;
      const SH = src.height;
      const data = src.getContext("2d")!.getImageData(0, 0, SW, SH).data;
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const octx = out.getContext("2d")!;
      const img2 = octx.createImageData(W, H);
      const d = img2.data;
      for (let j = 0; j < H; j++) {
        const r = rows[j];
        if (!r) continue;
        const sy = Math.floor((((90 - r.lat) / 180) * ROWS - region.y) * res);
        if (sy < 0 || sy >= SH) continue;
        for (let i = 0; i < W; i++) {
          const lon = ((i + 0.5) / dpr - cx) / unit / r.k / RAD;
          if (lon < -180 || lon > 180) continue;
          const sx = Math.floor((((lon + 180) / 360) * COLS - region.x) * res);
          if (sx < 0 || sx >= SW) continue;
          const s = (sy * SW + sx) * 4;
          const o = (j * W + i) * 4;
          d[o] = data[s]!;
          d[o + 1] = data[s + 1]!;
          d[o + 2] = data[s + 2]!;
          d[o + 3] = 255;
        }
      }
      octx.putImageData(img2, 0, 0);
      setSharp({ canvas: out, view, size, proj });
    }, 260);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, size, proj, img, p.renderDetail]);

  /** Latitude e longitude sob o ponteiro (ou null fora do mapa). */
  const pick = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (e.clientX - r.left - cx) / unit;
    const y = -(e.clientY - r.top - cy) / unit;
    const row = makeInverseCached(proj)(y);
    if (!row) return null;
    const lon = x / row.k / (Math.PI / 180);
    if (lon < -180 || lon > 180) return null;
    return { lat: row.lat, lon };
  };
  const clampView = (v: { z: number; x: number; y: number }) => {
    const z = Math.max(1, Math.min(8, v.z));
    const mx = ((img.W * unit) / img.scale / view.z) * z * 0.5;
    const my = ((img.H * unit) / img.scale / view.z) * z * 0.5;
    return {
      z,
      x: Math.max(-mx, Math.min(mx, z === 1 ? 0 : v.x)),
      y: Math.max(-my, Math.min(my, z === 1 ? 0 : v.y)),
    };
  };
  const onWheel = (e: WheelEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const f = Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.0024);
    const z = Math.max(1, Math.min(8, view.z * f));
    const g = z / view.z;
    // Mantém o ponto sob o mouse no lugar.
    const mx = e.clientX - r.left - size.w / 2;
    const my = e.clientY - r.top - size.h / 2 - 20;
    setView(clampView({ z, x: mx - (mx - view.x) * g, y: my - (my - view.y) * g }));
  };
  const onDown = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onMove = (e: PointerEvent) => {
    const g = pick(e);
    setHover(
      g
        ? `${Math.abs(g.lat).toFixed(0)}°${g.lat >= 0 ? "N" : "S"} ${Math.abs(g.lon).toFixed(0)}°${g.lon >= 0 ? "L" : "O"} · clique para abrir no mapa plano`
        : "",
    );
    const d = drag.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true;
    if (d.moved)
      setView(clampView({ ...view, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) {
      const g = pick(e);
      if (g) p.onPick(g.lat, g.lon);
    }
  };

  return (
    <div ref={wrap} className="atlas-view">
      <canvas
        ref={ref}
        style={{ width: size.w, height: size.h }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => setHover("")}
        onWheel={onWheel}
        aria-label="Mapa do planeta em projeção de atlas. Roda do mouse aproxima; clique abre o ponto no mapa plano."
      />
      <div className="atlas-proj" role="radiogroup" aria-label="Projeção">
        {PROJECTIONS.map((q) => (
          <button
            key={q.value}
            type="button"
            role="radio"
            aria-checked={proj === q.value}
            title={q.hint}
            onClick={() => {
              setProj(q.value);
              setView({ z: 1, x: 0, y: 0 });
              try {
                localStorage.setItem("talia.mapa.projecao", q.value);
              } catch {
                // sem armazenamento: vale só agora
              }
            }}
          >
            {q.label}
          </button>
        ))}
      </div>
      {hover && <div className="wm-status">{hover}</div>}
    </div>
  );
}

const inverseCache = new Map<Projection, ReturnType<typeof makeInverse>>();
function makeInverseCached(p: Projection) {
  let f = inverseCache.get(p);
  if (!f) {
    f = makeInverse(p);
    inverseCache.set(p, f);
  }
  return f;
}
