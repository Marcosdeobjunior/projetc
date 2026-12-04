/*
 * Texto ao longo de uma linha (nomes de rios, cordilheiras e reinos que
 * acompanham a forma, como nos atlas). Os pontos já estão em pixels de tela.
 */

type Pt = [number, number];

/** Comprimento acumulado de cada ponto da linha. */
function lengths(pts: Pt[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++)
    out.push(out[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return out;
}

/** Ponto e direção a uma distância `d` do começo da linha. */
function at(pts: Pt[], acc: number[], d: number): { x: number; y: number; a: number } {
  let i = 1;
  while (i < acc.length - 1 && acc[i]! < d) i++;
  const [ax, ay] = pts[i - 1]!;
  const [bx, by] = pts[i]!;
  const seg = acc[i]! - acc[i - 1]! || 1;
  const t = Math.max(0, Math.min(1, (d - acc[i - 1]!) / seg));
  return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, a: Math.atan2(by - ay, bx - ax) };
}

/** Suaviza a linha (média móvel) para o texto não dobrar em cada curvinha. */
function soften(pts: Pt[], r: number): Pt[] {
  if (pts.length < 3 || r < 1) return pts;
  return pts.map((_, i) => {
    let x = 0;
    let y = 0;
    let n = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(pts.length - 1, i + r); k++) {
      x += pts[k]![0];
      y += pts[k]![1];
      n++;
    }
    return [x / n, y / n] as Pt;
  });
}

/**
 * Escreve `text` ao longo de `pts`, centrado. Não escreve (e devolve false)
 * se a linha é curta, curva demais ou bate em outro nome (`free`). Lê sempre
 * da esquerda para a direita.
 */
export function textOnPath(
  ctx: CanvasRenderingContext2D,
  text: string,
  pts0: Pt[],
  opts: {
    font: string;
    fill: string;
    halo: string;
    haloWidth?: number;
    /** Espaço extra entre letras (px). */
    spacing?: number;
    /** Deslocamento para o lado da linha (px, + = abaixo). */
    offset?: number;
    /** Suavização da linha (pontos de cada lado na média). */
    smooth?: number;
    /** Maior virada entre duas letras (radianos). */
    maxTurn?: number;
    free(x: number, y: number, w: number, h: number): boolean;
    placed: [number, number, number, number][];
  },
): boolean {
  if (pts0.length < 2) return false;
  let pts = soften(soften(pts0, opts.smooth ?? 2), opts.smooth ?? 2);
  if (pts[pts.length - 1]![0] < pts[0]![0]) pts = [...pts].reverse();
  const acc = lengths(pts);
  const total = acc[acc.length - 1]!;
  ctx.save();
  ctx.font = opts.font;
  const sp = opts.spacing ?? 0;
  const widths = [...text].map((ch) => ctx.measureText(ch).width + sp);
  const W = widths.reduce((a, b) => a + b, 0) - sp;
  if (W > total * 0.92) {
    ctx.restore();
    return false;
  }
  const start = (total - W) / 2;
  const glyphs: { ch: string; x: number; y: number; a: number }[] = [];
  let d = start;
  let prevA: number | null = null;
  const off = opts.offset ?? 0;
  for (const [k, ch] of [...text].entries()) {
    const w = widths[k]!;
    const p = at(pts, acc, d + w / 2);
    // Curva fechada demais entre duas letras: fica feio, desiste.
    if (prevA !== null) {
      let da = Math.abs(p.a - prevA);
      if (da > Math.PI) da = 2 * Math.PI - da;
      if (da > (opts.maxTurn ?? 0.6)) {
        ctx.restore();
        return false;
      }
    }
    prevA = p.a;
    glyphs.push({
      ch,
      x: p.x - Math.sin(p.a) * off,
      y: p.y + Math.cos(p.a) * off,
      a: p.a,
    });
    d += w;
  }
  // Caixa que contém todas as letras (para não sobrepor outros nomes).
  const fs = parseFloat(/(\d+(?:\.\d+)?)px/.exec(opts.font)?.[1] ?? "11");
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const g of glyphs) {
    x0 = Math.min(x0, g.x - fs / 2);
    y0 = Math.min(y0, g.y - fs / 2);
    x1 = Math.max(x1, g.x + fs / 2);
    y1 = Math.max(y1, g.y + fs / 2);
  }
  if (!opts.free(x0, y0, x1 - x0, y1 - y0)) {
    ctx.restore();
    return false;
  }
  opts.placed.push([x0, y0, x1, y1]);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  for (const pass of [0, 1]) {
    for (const g of glyphs) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.a);
      if (pass === 0) {
        ctx.lineWidth = opts.haloWidth ?? 3;
        ctx.strokeStyle = opts.halo;
        ctx.strokeText(g.ch, 0, 0);
      } else {
        ctx.fillStyle = opts.fill;
        ctx.fillText(g.ch, 0, 0);
      }
      ctx.restore();
    }
  }
  ctx.restore();
  return true;
}
