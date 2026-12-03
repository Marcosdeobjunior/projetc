import { cellOf, COLS, ROWS, SEA, wrapCol, type WorldMap } from "./worldgen";

/*
 * Pincéis do modo "Editar terreno". Mexem só nas alturas; rios, lagos, biomas,
 * neve, fronteiras e estradas se refazem sozinhos a partir delas (deriveWorld).
 */

export const BRUSHES = [
  { value: "terra", icon: "🟫", label: "Terra", hint: "Cria terra no mar (planícies baixas)" },
  {
    value: "mar",
    icon: "🌊",
    label: "Mar",
    hint: "Afunda a terra: abre baías, estreitos e separa continentes",
  },
  { value: "montanha", icon: "⛰️", label: "Montanha", hint: "Ergue serras com picos irregulares" },
  {
    value: "neve",
    icon: "🏔️",
    label: "Neve",
    hint: "Ergue picos acima da linha da neve (com gelo no topo)",
  },
  {
    value: "lago",
    icon: "💧",
    label: "Lago",
    hint: "Cava uma bacia fechada: a água enche até transbordar",
  },
  { value: "elevar", icon: "⬆️", label: "Elevar", hint: "Sobe o terreno aos poucos" },
  { value: "rebaixar", icon: "⬇️", label: "Rebaixar", hint: "Desce o terreno aos poucos" },
  { value: "suavizar", icon: "〰️", label: "Suavizar", hint: "Arredonda o relevo e a costa" },
  {
    value: "aplainar",
    icon: "▭",
    label: "Aplainar",
    hint: "Nivela pela altura onde começou a pintar",
  },
  {
    value: "vulcao",
    icon: "🌋",
    label: "Vulcão",
    hint: "Ergue um cone com cratera no topo (no mar, vira ilha vulcânica)",
  },
  {
    value: "ilha",
    icon: "🏝️",
    label: "Ilha",
    hint: "Faz surgir uma ilha de contorno irregular, com morro no meio",
  },
  {
    value: "rugosidade",
    icon: "≈",
    label: "Rugosidade",
    hint: "Acrescenta morros e vales miúdos (textura do relevo)",
  },
  {
    value: "erosao",
    icon: "↘",
    label: "Erosão",
    hint: "Desgasta as encostas e cava vales por onde a água escorre",
  },
] as const;
export type BrushKind = (typeof BRUSHES)[number]["value"];

/** Altura da linha da neve (perto do topo da escala de relevo). */
const SNOW = SEA + Math.round(127 * 0.86);

/** Ruído fixo por célula (para serras e bordas irregulares). */
const grain = (x: number, y: number) =>
  0.5 +
  0.25 * Math.sin(x * 1.7 + y * 2.3) * Math.cos(x * 0.9 - y * 1.3) +
  0.25 * Math.sin(x * 4.1 - y * 3.7);

/**
 * Área de uma pincelada: as células a examinar (colunas podem dar a volta) e a
 * distância de cada uma ao centro, em raios (0 no centro, 1 na borda).
 * - Plano: círculo na grade (o que se vê no mapa plano).
 * - Esfera (editar no globo): círculo de verdade na superfície, com `r` em graus
 *   de arco. Perto dos polos ele abrange muitas colunas e pode passar por cima do
 *   polo, como o círculo do pincel desenhado no globo.
 */
export function brushFootprint(x: number, y: number, r: number, sphere: boolean) {
  if (!sphere)
    return {
      x0: Math.floor(x - r),
      x1: Math.ceil(x + r),
      y0: Math.max(0, Math.floor(y - r)),
      y1: Math.min(ROWS - 1, Math.ceil(y + r)),
      dist: (cx: number, cy: number) => Math.hypot(cx + 0.5 - x, cy + 0.5 - y) / r,
    };
  const rad = Math.PI / 180;
  // Célula (x, y) → latitude/longitude em graus (grade de 1° por célula).
  const lat0 = (90 - (y * 180) / ROWS) * rad;
  const lon0 = ((x * 360) / COLS) * rad;
  const rr = ((r * 180) / ROWS) * rad;
  const top = y - r; // linhas além do polo: o círculo passa por cima dele
  const bottom = y + r;
  const overPole = top <= 0 || bottom >= ROWS;
  // Meia largura em colunas: maior na latitude mais perto do polo dentro do círculo.
  const edgeLat = Math.min(Math.PI / 2, Math.abs(lat0) + rr);
  const half = overPole
    ? COLS / 2
    : Math.min(COLS / 2, Math.ceil(r / Math.max(1e-3, Math.cos(edgeLat))) + 1);
  return {
    x0: Math.floor(x - half),
    x1: overPole ? Math.floor(x - half) + COLS - 1 : Math.ceil(x + half),
    y0: Math.max(0, Math.floor(top)),
    y1: Math.min(ROWS - 1, Math.ceil(bottom)),
    dist: (cx: number, cy: number) => {
      const lat = (90 - ((cy + 0.5) * 180) / ROWS) * rad;
      const dl = (((cx + 0.5) * 360) / COLS) * rad - lon0;
      const s1 = Math.sin((lat - lat0) / 2);
      const s2 = Math.sin(dl / 2);
      const a = s1 * s1 + Math.cos(lat) * Math.cos(lat0) * s2 * s2;
      return (2 * Math.asin(Math.min(1, Math.sqrt(a)))) / rr;
    },
  };
}

/**
 * Uma pincelada em (x, y) com raio `r` (células) e força 1–3. `level` é a altura
 * de referência do "Aplainar" (onde o traço começou). `sphere`: pincel medido na
 * superfície do planeta (ao editar no globo; veja `brushFootprint`).
 */
/** Parte do raio com força cheia quando a borda do pincel é a mais dura. */
export const BRUSH_CORE = 0.85;

export function paintTerrain(
  h: Uint8Array,
  x: number,
  y: number,
  r: number,
  kind: BrushKind,
  strength = 2,
  level = SEA + 8,
  sphere = false,
  /**
   * Borda do pincel: 0 = suave (a força cai desde o centro), até 1 = dura (força
   * cheia num miolo de `BRUSH_CORE × hard` do raio, caindo só na borda).
   */
  hard = 0,
): Uint8Array {
  const out = new Uint8Array(h);
  const k = strength / 2;
  const foot = brushFootprint(x, y, r, sphere);
  const core = BRUSH_CORE * Math.max(0, Math.min(1, hard));
  for (let cy = foot.y0; cy <= foot.y1; cy++)
    for (let cx = foot.x0; cx <= foot.x1; cx++) {
      const d = foot.dist(cx, cy);
      if (d >= 1) continue;
      const t = d <= core ? 0 : (d - core) / (1 - core);
      const f = (1 - t * t) * (1 - t * t);
      const i = cy * COLS + wrapCol(cx);
      const v = h[i]!;
      const g = grain(cx, cy);
      let n = v;
      switch (kind) {
        case "terra":
          // Sobe até virar planície baixa (borda recortada pelo ruído).
          if (v < SEA + 6) n = v + (SEA + 6 - v) * Math.min(1, 0.45 * f * k * (0.6 + g));
          break;
        case "mar":
          if (v > SEA - 26) n = v - (v - (SEA - 26)) * Math.min(1, 0.45 * f * k * (0.6 + g));
          break;
        case "montanha": {
          const base = v < SEA ? SEA + 4 : v;
          n = Math.min(SNOW - 6 + 20 * g, base + 9 * f * k * (0.4 + g));
          break;
        }
        case "neve":
          if (v >= SEA) n = v + (Math.min(254, SNOW + 14) - v) * Math.min(1, 0.3 * f * k);
          break;
        case "lago":
          // Fundo da bacia baixo (mas ainda terra); a borda é tratada depois.
          if (v >= SEA && d < 0.72) n = Math.max(SEA, v - 10 * f * k);
          break;
        case "elevar":
          n = v + 6 * f * k + (v < SEA ? 4 * f * k : 0);
          break;
        case "rebaixar":
          n = v - 6 * f * k - (v >= SEA ? 4 * f * k : 0);
          break;
        case "aplainar":
          n = v + (level - v) * Math.min(1, 0.4 * f * k);
          break;
        case "vulcao": {
          // Cone: sobe para o centro e afunda numa cratera bem no meio.
          const cone = (1 - d) * 46 * k;
          const crater = d < 0.28 ? (1 - d / 0.28) ** 0.6 * 26 * k : 0;
          const base = Math.max(v, v < SEA ? SEA - 2 : v);
          n = Math.max(v, Math.min(250, base + cone * (0.85 + 0.3 * g))) - crater;
          break;
        }
        case "ilha": {
          // Contorno irregular pelo ruído; morro baixo no centro.
          const edge = 0.75 + (g - 0.5) * 0.5;
          if (d < edge) {
            const t = 1 - d / edge;
            const target = SEA + 3 + t * t * 22 * k;
            if (v < target) n = v + (target - v) * Math.min(1, 0.6 * k);
          }
          break;
        }
        case "rugosidade": {
          // Ruído em duas escalas (fixo por célula: repintar não "ferve").
          const r1 = Math.sin(cx * 1.31 + cy * 0.77) * Math.cos(cy * 1.13 - cx * 0.59);
          const r2 = Math.sin(cx * 3.7 - cy * 2.9) * 0.5;
          if (v >= SEA) n = Math.max(SEA, v + (r1 + r2) * 7 * f * k);
          break;
        }
        case "erosao":
          // Tratada abaixo (precisa dos vizinhos já atualizados).
          break;
        case "suavizar": {
          let sum = 0;
          let c = 0;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const ny = cy + dy;
              if (ny < 0 || ny >= ROWS) continue;
              sum += h[ny * COLS + wrapCol(cx + dx)]!;
              c++;
            }
          n = v + (sum / c - v) * 0.5 * f * k;
          break;
        }
      }
      out[i] = Math.max(0, Math.min(255, Math.round(n)));
    }
  if (kind === "erosao") {
    const { dist, ...box } = foot;
    erode(out, 3 + strength * 2, box, (cx, cy) => {
      const d = dist(cx, cy);
      return d >= 1 ? 0 : (1 - d * d) * (1 - d * d);
    });
  }
  if (kind === "lago") {
    // Borda da bacia: um pouco acima do fundo mais alto, para a água ficar presa
    // (o lago enche até transbordar pela borda).
    let floor = 0;
    const ring: number[] = [];
    for (let cy = foot.y0; cy <= foot.y1; cy++)
      for (let cx = foot.x0; cx <= foot.x1; cx++) {
        const d = foot.dist(cx, cy);
        if (d >= 1) continue;
        const i = cy * COLS + wrapCol(cx);
        if (out[i]! < SEA) continue;
        if (d < 0.72) floor = Math.max(floor, out[i]!);
        else ring.push(i);
      }
    for (const i of ring) out[i] = Math.min(255, Math.max(out[i]!, floor + 2));
  }
  return out;
}

/**
 * Depois de mexer no relevo: cidades e centros de povos que ficaram no mar vão
 * para a terra mais perto (até 12 células); sem terra por perto, a cidade sai.
 */
export function settleOnLand(map: WorldMap, heights: Uint8Array): WorldMap {
  const nearestLand = (x: number, y: number): [number, number] | null => {
    const c = cellOf(x, y);
    if (heights[c]! >= SEA) return [x, y];
    const cx = c % COLS;
    const cy = Math.floor(c / COLS);
    for (let r = 1; r <= 12; r++) {
      let best: [number, number] | null = null;
      let bd = Infinity;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const ny = cy + dy;
          if (ny < 1 || ny >= ROWS - 1) continue;
          const j = ny * COLS + wrapCol(cx + dx);
          if (heights[j]! < SEA) continue;
          const dist = dx * dx + dy * dy;
          if (dist < bd) {
            bd = dist;
            best = [wrapCol(cx + dx) + 0.5, ny + 0.5];
          }
        }
      if (best) return best;
    }
    return null;
  };
  const burgs = map.burgs.flatMap((b) => {
    const p = nearestLand(b.x, b.y);
    return p ? [{ ...b, x: p[0], y: p[1] }] : [];
  });
  const kept = new Set(burgs.map((b) => b.id));
  return {
    ...map,
    heights,
    burgs,
    // Estado cuja capital sumiu (afundou longe da terra) sai junto.
    states: map.states.filter((s) => kept.has(s.capital)),
    cultures: map.cultures?.map((c) => {
      const p = nearestLand(c.x, c.y);
      return p ? { ...c, x: p[0], y: p[1] } : c;
    }),
  };
}

/**
 * Erosão: algumas passadas de deslizamento (o material das encostas íngremes
 * escorrega para o vizinho mais baixo) e de escoamento (a água junta rio
 * abaixo e cava mais onde passa mais água). Mexe só dentro de `box`, com o
 * peso de `weight` (1 = cheio).
 */
export function erode(
  h: Uint8Array,
  passes: number,
  box = { x0: 0, x1: COLS - 1, y0: 0, y1: ROWS - 1 },
  weight: (x: number, y: number) => number = () => 1,
): void {
  const f = Float32Array.from(h);
  const cells: number[] = [];
  for (let cy = box.y0; cy <= box.y1; cy++)
    for (let cx = box.x0; cx <= box.x1; cx++) cells.push(cy * COLS + wrapCol(cx));
  // Peso de cada célula pela posição original na caixa (a coluna pode dar a volta).
  const W = new Float32Array(h.length);
  {
    let k = 0;
    for (let cy = box.y0; cy <= box.y1; cy++)
      for (let cx = box.x0; cx <= box.x1; cx++) W[cells[k++]!] = weight(cx, cy);
  }
  const lowest = (i: number) => {
    const x = i % COLS;
    const y = Math.floor(i / COLS);
    let best = -1;
    let bv = f[i]!;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const ny = y + dy;
        if (ny < 0 || ny >= ROWS) continue;
        const j = ny * COLS + wrapCol(x + dx);
        if (f[j]! < bv) {
          bv = f[j]!;
          best = j;
        }
      }
    return best;
  };
  for (let p = 0; p < passes; p++) {
    // Deslizamento: encosta mais íngreme que ~3 unidades cede parte da diferença.
    for (const i of cells) {
      if (f[i]! < SEA || !W[i]) continue;
      const j = lowest(i);
      if (j < 0) continue;
      const drop = f[i]! - f[j]!;
      if (drop > 3) {
        const m = (drop - 3) * 0.25 * W[i]!;
        f[i]! -= m;
        f[j]! += m * 0.8;
      }
    }
    // Escoamento: a água desce do mais alto para o mais baixo, somando.
    const order = [...cells].sort((a, b) => f[b]! - f[a]!);
    const flow = new Float32Array(h.length);
    for (const i of order) {
      flow[i]! += 1;
      const j = lowest(i);
      if (j >= 0) flow[j]! += flow[i]!;
    }
    for (const i of cells) {
      if (f[i]! <= SEA + 1 || !W[i]) continue;
      // Cava mais onde passa mais água, sem afundar abaixo do mar.
      const cut = Math.min(2.2, Math.sqrt(flow[i]!) * 0.18) * W[i]!;
      f[i] = Math.max(SEA + 1, f[i]! - cut);
    }
  }
  for (const i of cells) h[i] = Math.max(0, Math.min(255, Math.round(f[i]!)));
}

/** Operações no planeta inteiro. */
export const GLOBAL_TOOLS = [
  { value: "mar-sobe", label: "Mar sobe", hint: "Inunda as costas baixas (o nível do mar sobe)" },
  { value: "mar-desce", label: "Mar desce", hint: "Aparecem novas terras nas plataformas rasas" },
  { value: "erosao", label: "Erosão", hint: "Envelhece o relevo: serras mais gastas e vales" },
  {
    value: "rugosidade",
    label: "Mais detalhe",
    hint: "Acrescenta morros e vales miúdos em toda a terra",
  },
  { value: "suavizar", label: "Suavizar", hint: "Arredonda o relevo e a costa do planeta todo" },
] as const;
export type GlobalTool = (typeof GLOBAL_TOOLS)[number]["value"];

/** Aplica uma operação no planeta inteiro e devolve as novas alturas. */
export function applyGlobal(h: Uint8Array, tool: GlobalTool): Uint8Array {
  const out = new Uint8Array(h);
  if (tool === "mar-sobe" || tool === "mar-desce") {
    // Desloca as alturas perto do nível do mar: as costas andam alguns passos.
    const s = tool === "mar-sobe" ? -3 : 3;
    for (let i = 0; i < out.length; i++) {
      const v = h[i]!;
      const near = Math.max(0, 1 - Math.abs(v - SEA) / 40);
      out[i] = Math.max(0, Math.min(255, Math.round(v + s * (0.4 + near))));
    }
    return out;
  }
  if (tool === "erosao") {
    erode(out, 4);
    return out;
  }
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x;
      const v = h[i]!;
      if (tool === "rugosidade") {
        if (v < SEA) continue;
        const r1 = Math.sin(x * 1.31 + y * 0.77) * Math.cos(y * 1.13 - x * 0.59);
        const r2 = Math.sin(x * 3.7 - y * 2.9) * 0.5;
        out[i] = Math.max(SEA, Math.min(255, Math.round(v + (r1 + r2) * 5)));
      } else {
        let sum = 0;
        let c = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const ny = y + dy;
            if (ny < 0 || ny >= ROWS) continue;
            sum += h[ny * COLS + wrapCol(x + dx)]!;
            c++;
          }
        out[i] = Math.round(v + (sum / c - v) * 0.5);
      }
    }
  return out;
}
