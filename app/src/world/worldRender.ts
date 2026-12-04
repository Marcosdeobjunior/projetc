import type { Society } from "./society";
import {
  BIOMES,
  COLS,
  dCol,
  ROWS,
  SEA,
  type Derived,
  type RouteType,
  type WorldMap,
} from "./worldgen";

/*
 * Desenho do mapa-múndi: uma imagem de fundo (biomas ou relevo, com
 * sombreamento) feita uma vez por mudança, e contornos vetoriais (costa e
 * fronteiras, por marching squares) desenhados por cima a cada quadro.
 */

export type MapMode =
  | "satelite"
  | "biomas"
  | "relevo"
  | "altitude"
  | "temperatura"
  | "chuva"
  | "politico"
  | "culturas"
  | "religioes"
  | "economia"
  | "riqueza";

export const MAP_MODES: MapMode[] = [
  "satelite",
  "biomas",
  "relevo",
  "altitude",
  "temperatura",
  "chuva",
  "politico",
  "culturas",
  "religioes",
  "economia",
  "riqueza",
];

/** Estilos de dados físicos: sem a cor dos estados por cima (só as fronteiras). */
const DATA_MODES: MapMode[] = ["satelite", "altitude", "temperatura", "chuva"];

/** Estilos da natureza (o resto é humano: político, culturas…). */
export const NATURE_MODES: MapMode[] = [
  "satelite",
  "biomas",
  "relevo",
  "altitude",
  "temperatura",
  "chuva",
];

/**
 * Ajustes do desenho do fundo: `texture` é a força do grão do terreno (0 = liso,
 * 1 = normal, 2 = bem marcado), escolhida na tela do mapa.
 */
const bakeSettings = { texture: 1 };
export const setBakeTexture = (v: number) => {
  bakeSettings.texture = Math.max(0, Math.min(2, v));
};

/** Pixels por célula na imagem de fundo. */
export const PX = 4;
/** Pixels por célula do planeta inteiro em alta resolução (o fundo nítido). */
export const PX_HI = 16;

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const BIOME_RGB = BIOMES.map((b) => hex(b.color));
const DEEP = hex("#26486b");
const SHALLOW = hex("#5d8fb9");
const COAST_SEA = hex("#86b2d3");
const SAND = hex("#e6d6a6");
const SALT_LAKE = hex("#b9d8cf");
const ROCK = hex("#8c8376");
const SNOW = hex("#f5f7f8");
const POLITICAL_LAND = hex("#efe6d0");
const MODERN_DEEP = hex("#5f9ccb");
const MODERN_SHALLOW = hex("#b9dcf2");

/** Escala de cores por faixas: interpola entre os pontos. */
function ramp(stops: [number, [number, number, number]][], v: number): [number, number, number] {
  if (v <= stops[0]![0]) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i]!;
    const [t0, c0] = stops[i - 1]!;
    if (v <= t1) return lerp3(c0, c1, (v - t0) / (t1 - t0));
  }
  return stops[stops.length - 1]![1];
}

/** Temperatura (°C): roxo gelado → azul → verde → amarelo → vermelho. */
export const TEMP_STOPS: [number, [number, number, number]][] = [
  [-40, hex("#3b1c6e")],
  [-25, hex("#3c4fb5")],
  [-10, hex("#4aa3df")],
  [0, hex("#bfe6f2")],
  [10, hex("#8fcf7a")],
  [20, hex("#f2d55c")],
  [28, hex("#f08a3c")],
  [36, hex("#c8302a")],
];
/** Chuva (umidade 0 a 1): seco → úmido. */
export const RAIN_STOPS: [number, [number, number, number]][] = [
  [0, hex("#a5683a")],
  [0.2, hex("#e3c27a")],
  [0.4, hex("#d9e08a")],
  [0.6, hex("#7fc06a")],
  [0.8, hex("#2f9a8a")],
  [1, hex("#1f5fa8")],
];
/** Altitude: verdes baixos → marrons → branco; mar em azuis pela profundidade. */
export const ALT_STOPS: [number, [number, number, number]][] = [
  [0, hex("#4f9a5a")],
  [0.08, hex("#8fbf6a")],
  [0.2, hex("#dccf84")],
  [0.38, hex("#c99a5b")],
  [0.58, hex("#9a6a4a")],
  [0.78, hex("#b9aaa0")],
  [1, hex("#ffffff")],
];
const BATHY: [number, [number, number, number]][] = [
  [0, hex("#0b2552")],
  [0.5, hex("#1d4f8f")],
  [0.85, hex("#3f86c4")],
  [1, hex("#9ccbe8")],
];
/** Cores "de satélite" por bioma (tons naturais, menos saturados). */
const SAT_RGB = [
  "#1c3a5e", // mar
  "#cdb28a", // deserto quente
  "#a99f86", // deserto frio
  "#b4a464", // savana
  "#8d9c5a", // campos
  "#5f7d3a", // floresta tropical sazonal
  "#3e6232", // floresta temperada
  "#24502a", // floresta tropical
  "#2c5436", // floresta úmida temperada
  "#34503a", // taiga
  "#8a8670", // tundra
  "#eef2f4", // geleira
  "#41603c", // pântano
  "#7d7368", // montanha
  "#8d8a84", // área urbana
  "#b5aa6a", // lavouras
].map(hex);
const SEA_ICE = hex("#e6eef3");
const SAT_DEEP = hex("#0e2340");
const SAT_SHALLOW = hex("#1f5a7a");

/** Relevo: verde baixo → amarelo → marrom → branco no alto. */
const RELIEF: [number, [number, number, number]][] = [
  [0, hex("#6aa25a")],
  [0.25, hex("#b9c56e")],
  [0.5, hex("#d9b56e")],
  [0.72, hex("#a7744a")],
  [0.9, hex("#e9e3dc")],
  [1, hex("#ffffff")],
];

function lerp3(a: number[], b: number[], t: number): [number, number, number] {
  return [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, a[2]! + (b[2]! - a[2]!) * t];
}

function relief(e: number) {
  for (let i = 1; i < RELIEF.length; i++) {
    const [t1, c1] = RELIEF[i]!;
    const [t0, c0] = RELIEF[i - 1]!;
    if (e <= t1) return lerp3(c0, c1, (e - t0) / (t1 - t0));
  }
  return RELIEF[RELIEF.length - 1]![1];
}

/** Altura interpolada (bilinear) num ponto em coordenadas de célula (centros em +0,5). */
export function heightAt(h: ArrayLike<number>, x: number, y: number): number {
  // A longitude dá a volta: a coluna depois da última é a primeira.
  const fx = (((x - 0.5) % COLS) + COLS) % COLS;
  const fy = Math.max(0, Math.min(ROWS - 1.001, y - 0.5));
  const x0 = fx | 0;
  const x1 = (x0 + 1) % COLS;
  const y0 = fy | 0;
  const tx = fx - x0;
  const ty = fy - y0;
  const r0 = y0 * COLS;
  const r1 = r0 + COLS;
  const a = h[r0 + x0]!;
  const b = h[r0 + x1]!;
  const c = h[r1 + x0]!;
  const d = h[r1 + x1]!;
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/**
 * Alturas só para desenhar: o fundo de cada lago "espelha" a margem, para o
 * contorno do lago cair no meio do caminho entre a água e a terra (e não
 * colado no centro das células, o que deixava os lagos retangulares). A
 * imagem e a linha usam as mesmas alturas, então continuam coincidindo.
 */
const drawHeightsCache = new WeakMap<Derived, Float32Array>();
export function drawHeights(d: Derived): Float32Array {
  const hit = drawHeightsCache.get(d);
  if (hit) return hit;
  const e = d.eff;
  const out = Float32Array.from(e);
  const level = SEA - 0.5;
  for (let i = 0; i < e.length; i++) {
    if (d.lake[i]! < 0) continue;
    const x = i % COLS;
    const y = (i / COLS) | 0;
    let sum = 0;
    let n = 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const yy = y + dy;
      if (yy < 0 || yy >= ROWS) continue;
      const j = yy * COLS + ((x + dx + COLS) % COLS);
      if (e[j]! >= level) {
        sum += e[j]!;
        n++;
      }
    }
    if (n) out[i] = Math.min(e[i]!, 2 * level - sum / n);
  }
  polarSmooth(out);
  drawHeightsCache.set(d, out);
  return out;
}

/**
 * Perto dos polos as células da grade são estreitíssimas no chão (a 85° uma
 * célula tem 1/11 da largura da altura), e o relevo desenhado virava cunhas
 * saindo do polo. Média leste-oeste em cada linha, na largura que dá a mesma
 * escala nas duas direções (nada muda abaixo de ~60°).
 */
function polarSmooth(a: Float32Array) {
  const row = new Float32Array(COLS);
  for (let y = 0; y < ROWS; y++) {
    const lat = (0.5 - (y + 0.5) / ROWS) * Math.PI;
    const hw = Math.min(COLS / 2 - 1, Math.round((1 / Math.cos(lat) - 1) / 2));
    if (hw < 1) continue;
    const r = y * COLS;
    // Soma corrida (a linha dá a volta).
    let sum = 0;
    for (let k = -hw; k <= hw; k++) sum += a[r + ((k + COLS) % COLS)]!;
    for (let x = 0; x < COLS; x++) {
      row[x] = sum / (2 * hw + 1);
      sum += a[r + ((x + hw + 1) % COLS)]! - a[r + ((x - hw + COLS) % COLS)]!;
    }
    a.set(row, r);
  }
}

/** Alturas para o sombreamento: cada lago vira terra plana no nível da margem. */
const shadeHeightsCache = new WeakMap<Derived, Float32Array>();
function shadeHeights(d: Derived): Float32Array {
  const hit = shadeHeightsCache.get(d);
  if (hit) return hit;
  const e = d.eff;
  const out = Float32Array.from(e);
  const level = SEA - 0.5;
  // Algumas passadas: o nível da margem entra até o meio dos lagos grandes.
  for (let pass = 0; pass < 6; pass++)
    for (let i = 0; i < e.length; i++) {
      if (d.lake[i]! < 0) continue;
      const x = i % COLS;
      const y = (i / COLS) | 0;
      let sum = 0;
      let n = 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const yy = y + dy;
        if (yy < 0 || yy >= ROWS) continue;
        const j = yy * COLS + ((x + dx + COLS) % COLS);
        if (out[j]! >= level) {
          sum += out[j]!;
          n++;
        }
      }
      if (n) out[i] = sum / n;
    }
  polarSmooth(out);
  shadeHeightsCache.set(d, out);
  return out;
}

/** Valor de um campo por célula interpolado (bilinear) num ponto, como `heightAt`. */
function fieldAt(f: ArrayLike<number>, x: number, y: number): number {
  const fx = (((x - 0.5) % COLS) + COLS) % COLS;
  const fy = Math.max(0, Math.min(ROWS - 1.001, y - 0.5));
  const x0 = fx | 0;
  const x1 = (x0 + 1) % COLS;
  const y0 = fy | 0;
  const tx = fx - x0;
  const ty = fy - y0;
  const r0 = y0 * COLS;
  const r1 = r0 + COLS;
  const a = f[r0 + x0]!;
  const b = f[r0 + x1]!;
  const c = f[r1 + x0]!;
  const dd = f[r1 + x1]!;
  return (a + (b - a) * tx) * (1 - ty) + (c + (dd - c) * tx) * ty;
}

/**
 * Fração (0 a 1) das quatro células em volta do ponto que cumprem `pred`,
 * pesada pela distância: vira uma transição suave em vez de um degrau.
 */
function shareAt(x: number, y: number, pred: (cell: number) => boolean): number {
  const fx = (((x - 0.5) % COLS) + COLS) % COLS;
  const fy = Math.max(0, Math.min(ROWS - 1.001, y - 0.5));
  const x0 = fx | 0;
  const x1 = (x0 + 1) % COLS;
  const y0 = fy | 0;
  const tx = fx - x0;
  const ty = fy - y0;
  const r0 = y0 * COLS;
  const r1 = r0 + COLS;
  const v = (c: number) => (pred(c) ? 1 : 0);
  return (
    (v(r0 + x0) * (1 - tx) + v(r0 + x1) * tx) * (1 - ty) +
    (v(r1 + x0) * (1 - tx) + v(r1 + x1) * tx) * ty
  );
}

/** Cor misturada das quatro células em volta (e quanto delas tem cor). */
function tintAt(
  x: number,
  y: number,
  colorOf: (cell: number) => [number, number, number] | undefined,
): { rgb: [number, number, number]; cover: number } | null {
  const fx = (((x - 0.5) % COLS) + COLS) % COLS;
  const fy = Math.max(0, Math.min(ROWS - 1.001, y - 0.5));
  const x0 = fx | 0;
  const x1 = (x0 + 1) % COLS;
  const y0 = fy | 0;
  const tx = fx - x0;
  const ty = fy - y0;
  const r0 = y0 * COLS;
  const cells = [r0 + x0, r0 + x1, r0 + COLS + x0, r0 + COLS + x1];
  const w = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
  let r = 0;
  let g = 0;
  let b = 0;
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const col = colorOf(cells[k]!);
    if (!col) continue;
    r += col[0] * w[k]!;
    g += col[1] * w[k]!;
    b += col[2] * w[k]!;
    sum += w[k]!;
  }
  return sum ? { rgb: [r / sum, g / sum, b / sum], cover: sum } : null;
}

/** Cor do bioma misturando as quatro células em volta (sem degraus entre células). */
function biomeAt(d: Derived, x: number, y: number): [number, number, number] {
  const fx = (((x - 0.5) % COLS) + COLS) % COLS;
  const fy = Math.max(0, Math.min(ROWS - 1.001, y - 0.5));
  const x0 = fx | 0;
  const x1 = (x0 + 1) % COLS;
  const y0 = fy | 0;
  const tx = fx - x0;
  const ty = fy - y0;
  const r0 = y0 * COLS;
  const cells = [r0 + x0, r0 + x1, r0 + COLS + x0, r0 + COLS + x1];
  const w = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
  let r = 0;
  let g = 0;
  let b = 0;
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const c = cells[k]!;
    if (!d.land[c]) continue;
    const col = BIOME_RGB[d.biome[c]!]!;
    r += col[0] * w[k]!;
    g += col[1] * w[k]!;
    b += col[2] * w[k]!;
    sum += w[k]!;
  }
  if (!sum) return BIOME_RGB[4]! as [number, number, number];
  return [r / sum, g / sum, b / sum];
}

/** Ruído suave (valor em grade, interpolado) em [0, 1]: textura fina do terreno de perto. */
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = x - xi;
  const ty = y - yi;
  const h = (a: number, b: number) => {
    let n = (a * 374761393 + b * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

/** Ruído de valor 3D, suave, em [0, 1]. */
function vnoise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const tx = x - xi;
  const ty = y - yi;
  const tz = z - zi;
  const h = (a: number, b: number, c: number) => {
    let n = (a * 374761393 + b * 668265263 + c * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const sz = tz * tz * (3 - 2 * tz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), sx), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), sx), sy),
    l(
      l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), sx),
      l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), sx),
      sy,
    ),
    sz,
  );
}

/*
 * Ruído medido na superfície do planeta (e não na grade plana): perto dos polos
 * a grade espreme as colunas, e o ruído plano virava listras saindo do polo.
 * `spherePoint` guarda o ponto atual (uma conta de seno e cosseno por pixel);
 * `sn(f, seed)` dá o ruído com `f` ondas por célula (medidas no equador).
 */
const R_CELLS = COLS / (2 * Math.PI);
let SPX = 0;
let SPY = 0;
let SPZ = 0;
/** Cosseno da latitude do ponto atual (para medir distâncias leste-oeste). */
let SPCOS = 1;
function spherePoint(x: number, y: number) {
  const lon = (x / COLS) * 2 * Math.PI;
  const lat = (0.5 - y / ROWS) * Math.PI;
  SPCOS = Math.cos(lat);
  SPX = SPCOS * Math.cos(lon) * R_CELLS;
  SPY = SPCOS * Math.sin(lon) * R_CELLS;
  SPZ = Math.sin(lat) * R_CELLS;
}
function sn(f: number, seed = 0): number {
  return vnoise3(SPX * f + seed * 7.31, SPY * f + seed * 3.17, SPZ * f + seed * 5.53);
}

/** Altura interpolada (Catmull-Rom): sem os "losangos" da bilinear de muito perto. */
function heightAtCubic(h: ArrayLike<number>, x: number, y: number): number {
  const fx = (((x - 0.5) % COLS) + COLS) % COLS;
  const fy = Math.max(0, Math.min(ROWS - 1.001, y - 0.5));
  const x1 = fx | 0;
  const y1 = fy | 0;
  const tx = fx - x1;
  const ty = fy - y1;
  const cr = (a: number, b: number, c: number, d: number, t: number) =>
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const row = (yy: number) => {
    const r = Math.max(0, Math.min(ROWS - 1, yy)) * COLS;
    return cr(
      h[r + ((x1 - 1 + COLS) % COLS)]!,
      h[r + x1]!,
      h[r + ((x1 + 1) % COLS)]!,
      h[r + ((x1 + 2) % COLS)]!,
      tx,
    );
  };
  return cr(row(y1 - 1), row(y1), row(y1 + 1), row(y1 + 2), ty);
}

/**
 * Disco de raio angular `rad` (radianos) em volta de um polo (`pole` 1 = norte,
 * −1 = sul), numa imagem `n × n` (projeção azimutal equidistante: a distância
 * ao centro é a distância ao polo; o ângulo é a longitude). `row0`/`rows`: a
 * faixa de linhas a assar (os workers dividem a imagem em faixas).
 */
export interface PolarSpec {
  pole: 1 | -1;
  rad: number;
  n: number;
  row0: number;
  rows: number;
}

/** Pixel (i, j) da imagem polar → célula (x, y) do mapa. */
export function polarCell(p: { pole: 1 | -1; rad: number; n: number }) {
  return (i: number, j: number): [number, number] => {
    const u = ((i + 0.5) / p.n) * 2 - 1;
    const v = ((j + 0.5) / p.n) * 2 - 1;
    const c = Math.min(Math.PI * 0.99, Math.hypot(u, v) * p.rad);
    const lon = Math.atan2(v, u);
    const lat = p.pole * (Math.PI / 2 - c);
    return [((lon + Math.PI) / (2 * Math.PI)) * COLS, ((Math.PI / 2 - lat) / Math.PI) * ROWS];
  };
}

/** Trecho do mapa (em células) para assar em alta resolução; `x` pode passar da borda. */
export interface BaseRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function bakeBase(
  map: Pick<WorldMap, "states" | "cultures">,
  d: Derived,
  mode: MapMode,
  states: boolean,
  /** Pixels por célula (menos = mais rápido, usado ao pintar o relevo). */
  res = PX,
  /** Religião de cada célula e as cores (modo "religioes"). */
  faith?: { cells: Int16Array; colors: string[] },
  /**
   * Só um trecho, em alta resolução (o zoom de perto): ganha também textura
   * fina (grão do terreno, copas, ondas) que a imagem do planeta inteiro não tem.
   */
  region?: BaseRegion,
): HTMLCanvasElement {
  const { data, W, H } = bakePixels(map, d, mode, states, res, faith, region);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Os pixels de `bakeBase`, sem canvas (roda também num Web Worker). `region`
 * com resolução alta liga a textura fina, mesmo que seja o planeta inteiro.
 */
export function bakePixels(
  map: Pick<WorldMap, "states" | "cultures">,
  d: Derived,
  mode: MapMode,
  states: boolean,
  res = PX,
  faith?: { cells: Int16Array; colors: string[] },
  region?: BaseRegion,
  /** Disco em volta de um polo (projeção azimutal), em vez do retângulo. */
  polar?: PolarSpec,
): { data: Uint8ClampedArray<ArrayBuffer>; W: number; H: number } {
  // (a folga evita um pixel a mais quando h * res dá 7,0000001)
  const W = polar ? polar.n : region ? Math.max(1, Math.ceil(region.w * res - 1e-6)) : COLS * res;
  const H = polar
    ? polar.rows
    : region
      ? Math.max(1, Math.ceil(region.h * res - 1e-6))
      : ROWS * res;
  const ox = region?.x ?? 0;
  const oy = region?.y ?? 0;
  const fine = (!!region || !!polar) && res > PX * 1.5;
  const pc = polar ? polarCell(polar) : null;
  const px = new Uint8ClampedArray(W * H * 4);
  // Alturas efetivas: os lagos aparecem como água (com a margem a meio caminho).
  const h = drawHeights(d);
  const sh = shadeHeights(d);
  const stateRgb = map.states.map((s) => hex(s.color));
  const cultureRgb = (map.cultures ?? []).map((c) => hex(c.color));
  const faithRgb = (faith?.colors ?? []).map(hex);
  for (let py = 0; py < H; py++) {
    for (let pxx = 0; pxx < W; pxx++) {
      let x = ox + (pxx + 0.5) / res;
      let y = oy + (py + 0.5) / res;
      if (pc) [x, y] = pc(pxx, polar!.row0 + py);
      spherePoint(x, y);
      // De perto: interpolação suave e um recorte fino na costa (que a grade de
      // 1° por célula não tem), medido na esfera.
      let v = fine ? heightAtCubic(h, x, y) : heightAt(h, x, y);
      if (fine) {
        const k = Math.max(0, 1 - Math.abs(v - SEA) / 9);
        if (k > 0)
          v += k * ((sn(4, 21) - 0.5) * 3.2 + (sn(11, 22) - 0.5) * 1.6 + (sn(30, 23) - 0.5) * 0.8);
      }
      const cell =
        Math.max(0, Math.min(ROWS - 1, Math.floor(y))) * COLS +
        (((Math.floor(x) % COLS) + COLS) % COLS);
      // De perto, as células não podem aparecer como quadrados: bioma, dono e
      // cultura são lidos num ponto levemente deslocado (bordas orgânicas) e a
      // temperatura é interpolada.
      let cl = cell;
      if (fine) {
        const jx = ((sn(1.3, 1) - 0.5) * 0.9 + (sn(4.1, 2) - 0.5) * 0.35) / Math.max(0.15, SPCOS);
        const jy = (sn(1.3, 3) - 0.5) * 0.9 + (sn(4.1, 4) - 0.5) * 0.35;
        const yy = Math.max(0, Math.min(ROWS - 1, Math.floor(y + jy)));
        cl = yy * COLS + (((Math.floor(x + jx) % COLS) + COLS) % COLS);
        if (!d.land[cl] && d.land[cell]) cl = cell;
      }
      let rgb: [number, number, number];
      if (v < SEA - 0.5) {
        // (lagos: a cor pela profundidade de verdade, não pela altura de desenho)
        // Quanto do ponto é lago (de perto, misturado entre as células, sem quadrados).
        const lakeK = fine ? shareAt(x, y, (c) => d.lake[c]! >= 0) : d.lake[cell]! >= 0 ? 1 : 0;
        const vd = v + (Math.max(v, heightAt(d.eff, x, y)) - v) * lakeK;
        const depth = Math.max(0, Math.min(1, vd / (SEA - 1)));
        rgb = lerp3(DEEP, SHALLOW, Math.pow(depth, 1.6));
        // Água rasa perto da costa, suave (pela altura interpolada, não pela célula).
        if (v > SEA - 16) rgb = lerp3(rgb, COAST_SEA, ((v - (SEA - 16)) / 16) * 0.4);
        // Lago salgado: água mais clara e esverdeada.
        const saltK = fine
          ? shareAt(x, y, (c) => d.lake[c]! >= 0 && !!d.lakes[d.lake[c]!]?.salty)
          : d.lake[cell]! >= 0 && d.lakes[d.lake[cell]!]?.salty
            ? 1
            : 0;
        if (saltK > 0) rgb = lerp3(rgb, SALT_LAKE, 0.55 * saltK);
        // De perto: leve ondulação na água e espuma junto à costa.
        if (fine) {
          const f = 1 + (sn(9, 5) - 0.5) * 0.05;
          rgb = [rgb[0] * f, rgb[1] * f, rgb[2] * f];
          if (v > SEA - 4 && d.lake[cell]! < 0) {
            const near = (v - (SEA - 4)) / 4;
            const foam = Math.max(0, sn(16, 6) - 0.45) * 2;
            rgb = lerp3(rgb, [235, 244, 248], Math.min(0.55, near * foam * 0.7));
          }
        }
        const depthK = Math.max(0, Math.min(1, v / (SEA - 1)));
        if (mode === "satelite") rgb = lerp3(SAT_DEEP, SAT_SHALLOW, Math.pow(depthK, 2.2));
        else if (mode === "altitude") rgb = ramp(BATHY, depthK);
        else if (mode === "temperatura")
          rgb = lerp3(ramp(TEMP_STOPS, fieldAt(d.tempC, x, y)), rgb, 0.25);
        else if (mode === "chuva") rgb = lerp3(rgb, [150, 168, 186], 0.55);
        // Gelo marinho: o mar que congela perto dos polos (abaixo de −2 °C).
        if (mode === "satelite" || mode === "biomas" || mode === "relevo") {
          const tc = fieldAt(d.tempC, x, y);
          const ice = Math.max(0, Math.min(1, (-2 - tc) / 6));
          if (ice > 0) {
            const grain = fine ? 0.94 + sn(6, 7) * 0.08 : 1;
            rgb = lerp3(
              rgb,
              [SEA_ICE[0] * grain, SEA_ICE[1] * grain, SEA_ICE[2] * grain],
              ice * 0.92,
            );
          }
        }
      } else {
        const e = Math.max(0, (v - SEA) / 127);
        if (mode === "relevo") rgb = relief(e);
        else if (mode === "altitude") rgb = ramp(ALT_STOPS, e);
        else if (mode === "temperatura") rgb = ramp(TEMP_STOPS, fieldAt(d.tempC, x, y));
        else if (mode === "chuva") rgb = ramp(RAIN_STOPS, fieldAt(d.moist, x, y));
        else if (mode === "satelite") {
          const jx = ((sn(0.6, 8) - 0.5) * 0.9 + (sn(1.8, 9) - 0.5) * 0.6) / Math.max(0.15, SPCOS);
          const jy = (sn(0.6, 10) - 0.5) * 0.9 + (sn(1.8, 11) - 0.5) * 0.6;
          const t = tintAt(x + jx, y + jy, (c) => (d.land[c] ? SAT_RGB[d.biome[c]!] : undefined));
          rgb = t ? t.rgb : SAT_RGB[4]!;
          // Rocha nas encostas, neve no alto e nos lugares gelados.
          const temp = fieldAt(d.tempC, x, y);
          const rock = Math.max(0, Math.min(1, (e - 0.45) / 0.25));
          if (rock > 0) rgb = lerp3(rgb, [112, 104, 96], rock * 0.6);
          const snow = Math.max(0, Math.min(1, (e - (0.7 + Math.max(0, temp) * 0.012)) / 0.08));
          const cold = Math.max(0, Math.min(1, (-8 - temp) / 8));
          const white = Math.max(snow, cold);
          if (white > 0) rgb = lerp3(rgb, [238, 242, 245], white * 0.9);
          // Variação natural (manchas de vegetação, solo exposto).
          const n = sn(2.2, 12) * 0.6 + sn(7, 13) * 0.4;
          const f = 0.9 + n * 0.2;
          rgb = [rgb[0] * f, rgb[1] * f, rgb[2] * f];
        } else if (
          mode === "politico" ||
          mode === "culturas" ||
          mode === "religioes" ||
          mode === "economia" ||
          mode === "riqueza"
        )
          rgb = POLITICAL_LAND;
        else {
          // Bordas orgânicas entre biomas: desloca um pouco o ponto de amostra.
          const jx = ((sn(0.6, 8) - 0.5) * 0.9 + (sn(1.8, 9) - 0.5) * 0.6) / Math.max(0.15, SPCOS);
          const jy = (sn(0.6, 10) - 0.5) * 0.9 + (sn(1.8, 11) - 0.5) * 0.6;
          rgb = biomeAt(d, x + jx, y + jy);
        }
        if (mode === "biomas") {
          const b = d.land[cl] ? d.biome[cl]! : 4;
          // Praia: faixa de areia bem junto ao mar (não em gelo nem em pântano).
          if (v < SEA + 3 && b !== 11 && b !== 12 && b !== 10)
            rgb = lerp3(rgb, SAND, ((SEA + 3 - v) / 3) * 0.75);
          // Altitude: rocha nas encostas altas e neve nos picos (mais baixa onde é frio).
          const temp = fine ? fieldAt(d.temp, x, y) : d.temp[cell]!;
          const rock = Math.max(0, Math.min(1, (e - 0.5) / 0.25));
          if (rock > 0) rgb = lerp3(rgb, ROCK, rock * 0.65);
          const snowLine = 0.72 + temp * 0.18;
          const snow = Math.max(0, Math.min(1, (e - snowLine) / 0.08));
          if (snow > 0) rgb = lerp3(rgb, SNOW, snow * 0.9);
          // Textura: florestas com copas (pontilhado), campos e desertos lisos.
          // De perto, as copas aparecem aos poucos na borda da mata (sem degrau).
          const forest = fine
            ? shareAt(x + ((sn(3, 14) - 0.5) * 0.6) / Math.max(0.15, SPCOS), y, (c) => {
                const bb = d.land[c] ? d.biome[c]! : 0;
                return bb >= 5 && bb <= 9;
              })
            : 0;
          if (fine && forest > 0) {
            const c = sn(24, 25);
            const k = 1 - forest * (0.16 - 0.24 * c * c);
            rgb = [rgb[0] * k, rgb[1] * k, rgb[2] * k];
          } else if (!fine && b >= 5 && b <= 9) {
            // (em coordenadas do mapa, para o desenho não mudar com a resolução)
            const ax = x * PX;
            const ay = y * PX;
            const g = Math.sin(ax * 2.3 + ay * 1.1) * Math.sin(ay * 2.9 - ax * 0.7);
            const f = 0.93 + 0.1 * g;
            rgb = [rgb[0] * f, rgb[1] * f, rgb[2] * f];
          }
        }
        // De perto, detalhes de cada paisagem (no satélite e no padrão): dunas nos
        // desertos, fendas nas geleiras e copas nas matas do satélite.
        if (fine && (mode === "satelite" || mode === "biomas")) {
          const b = d.land[cl] ? d.biome[cl]! : 0;
          if (b === 1 || b === 2) {
            const dune = Math.sin((x * 0.8 + y * 0.35) * 18 + sn(2, 15) * 7);
            const f = 1 + dune * 0.06 * bakeSettings.texture;
            rgb = [rgb[0] * f, rgb[1] * f, rgb[2] * f];
          } else if (b === 11) {
            const ridge = 1 - Math.abs(sn(6, 16) * 2 - 1);
            if (ridge > 0.92) {
              const f = 1 - (ridge - 0.92) * 2.2;
              rgb = [rgb[0] * f, rgb[1] * f, rgb[2] * f * 1.02];
            }
          } else if (mode === "satelite" && b >= 5 && b <= 9) {
            const c = sn(24, 25);
            const k = 1 - (0.14 - 0.22 * c * c) * bakeSettings.texture;
            rgb = [rgb[0] * k, rgb[1] * k, rgb[2] * k];
          }
        }
        // Sombreamento: luz principal do noroeste e luz ambiente; mais forte nas serras.
        // (leste-oeste medido no chão: perto dos polos as colunas são estreitas)
        const ex = Math.min(8, 0.6 / Math.max(0.075, SPCOS));
        const gx = ((heightAt(sh, x + ex, y) - heightAt(sh, x - ex, y)) * 0.6) / ex;
        const gy = heightAt(sh, x, y + 0.6) - heightAt(sh, x, y - 0.6);
        const flat =
          mode === "politico" ||
          mode === "culturas" ||
          mode === "religioes" ||
          mode === "economia" ||
          mode === "riqueza";
        const strength = flat
          ? 0.012
          : mode === "temperatura" || mode === "chuva"
            ? 0.014
            : mode === "satelite"
              ? 0.034 + e * 0.04
              : 0.026 + e * 0.03;
        // De perto: grão do terreno em três escalas (mais áspero nas serras).
        if (
          !flat &&
          bakeSettings.texture > 0 &&
          (fine || mode === "satelite" || mode === "biomas")
        ) {
          // (no planeta inteiro, só o grão mais largo, mais fraco)
          const n = fine
            ? sn(5, 17) * 0.5 + sn(13, 18) * 0.3 + sn(37, 19) * 0.2
            : sn(3, 20) * 0.6 + sn(7, 24) * 0.4;
          const amp = (0.08 + e * 0.12) * bakeSettings.texture * (fine ? 1 : 0.5);
          const f = 1 + (n - 0.5) * amp * 2;
          rgb = [rgb[0] * f, rgb[1] * f, rgb[2] * f];
        }
        // Junto da água (mar e lagos) a encosta some aos poucos: o degrau entre o
        // nível do lago e a terra não pode virar uma faixa de sombra ou de brilho.
        const nearWater = Math.max(0, Math.min(1, (v - SEA) / 10));
        let lit: number;
        if (mode === "satelite" || mode === "relevo" || mode === "altitude" || mode === "biomas") {
          // Luz de verdade sobre a superfície (Lambert): sol baixo no noroeste e um
          // pouco de luz do céu; as encostas viradas para longe escurecem e os
          // vales fundos ganham sombra de ambiente. Mais relevo que o degrau antigo.
          const k = mode === "satelite" ? 0.075 + e * 0.05 : 0.06 + e * 0.04;
          const nx = -gx * k;
          const ny = -gy * k;
          const len = Math.hypot(nx, ny, 1);
          const dot = (nx * -0.55 + ny * -0.55 + 0.63) / len; // luz ≈ (−0,55, −0,55, 0,63)
          const sky = 1 / len; // quanto do céu a encosta vê
          const raw = 0.32 + (dot / 0.63) * 0.58 + sky * 0.12;
          lit = Math.max(0.42, Math.min(1.32, raw));
        } else lit = Math.max(0.5, Math.min(1.28, 1.02 - (gx + gy) * strength));
        const shade = 1 + (lit - 1) * nearWater;
        rgb = [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
        const o = d.owner[cl]!;
        const cu = d.culture[cl]!;
        if (mode === "culturas") {
          if (cu >= 0 && cultureRgb[cu]) rgb = lerp3(rgb, cultureRgb[cu]!, 0.6);
        } else if (mode === "religioes" || mode === "economia" || mode === "riqueza") {
          const r = faith?.cells[cl] ?? -1;
          if (r >= 0 && faithRgb[r]) rgb = lerp3(rgb, faithRgb[r]!, 0.6);
        } else if (
          ((states && !DATA_MODES.includes(mode)) || mode === "politico") &&
          o >= 0 &&
          stateRgb[o]
        ) {
          // De perto: a cor do estado se mistura com a do vizinho na fronteira.
          const a = mode === "politico" ? 0.55 : 0.32;
          if (fine) {
            // A cor de cada estado vizinho entra na proporção da sua parte do ponto.
            const t = tintAt(x, y, (c) =>
              d.land[c] && d.owner[c]! >= 0 ? stateRgb[d.owner[c]!] : undefined,
            );
            if (t) rgb = lerp3(rgb, t.rgb, a * t.cover);
          } else rgb = lerp3(rgb, stateRgb[o]!, a);
        }
      }
      // Mundo real: estilo de atlas moderno (mar claro, cores limpas).
      if (
        d.era === "atual" &&
        (mode === "biomas" || mode === "relevo" || !NATURE_MODES.includes(mode))
      ) {
        if (v < SEA - 0.5) {
          const depth = Math.max(0, Math.min(1, v / (SEA - 1)));
          rgb = lerp3(MODERN_DEEP, MODERN_SHALLOW, Math.pow(depth, 2));
        } else {
          const g = (rgb[0] + rgb[1] + rgb[2]) / 3;
          rgb = [
            Math.min(255, g + (rgb[0] - g) * 1.15 + 6),
            Math.min(255, g + (rgb[1] - g) * 1.15 + 8),
            Math.min(255, g + (rgb[2] - g) * 1.15 + 4),
          ];
        }
      }
      const k = (py * W + pxx) * 4;
      px[k] = rgb[0];
      px[k + 1] = rgb[1];
      px[k + 2] = rgb[2];
      px[k + 3] = 255;
    }
  }
  return { data: px, W, H };
}

/**
 * Marching squares sobre os centros das células: devolve segmentos
 * [x1, y1, x2, y2, …] onde `value` cruza `level`.
 */
export function contour(
  value: (i: number) => number,
  level: number,
  skip?: (i: number) => boolean,
): Float32Array {
  const out: number[] = [];
  const lerp = (a: number, b: number) => (level - a) / (b - a || 1e-6);
  for (let y = 0; y < ROWS - 1; y++) {
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x;
      if (skip?.(i)) continue;
      // Última coluna se liga à primeira (a costura de 180°).
      const r = x === COLS - 1 ? i + 1 - COLS : i + 1;
      const a = value(i);
      const b = value(r);
      const c = value(r + COLS);
      const dd = value(i + COLS);
      const code =
        (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (dd > level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const cx = x + 0.5;
      const cy = y + 0.5;
      const top: [number, number] = [cx + lerp(a, b), cy];
      const right: [number, number] = [cx + 1, cy + lerp(b, c)];
      const bottom: [number, number] = [cx + lerp(dd, c), cy + 1];
      const left: [number, number] = [cx, cy + lerp(a, dd)];
      const seg = (p: [number, number], q: [number, number]) => out.push(p[0], p[1], q[0], q[1]);
      switch (code) {
        case 1:
        case 14:
          seg(left, bottom);
          break;
        case 2:
        case 13:
          seg(bottom, right);
          break;
        case 3:
        case 12:
          seg(left, right);
          break;
        case 4:
        case 11:
          seg(top, right);
          break;
        case 6:
        case 9:
          seg(top, bottom);
          break;
        case 7:
        case 8:
          seg(left, top);
          break;
        case 5:
          seg(left, top);
          seg(bottom, right);
          break;
        case 10:
          seg(top, right);
          seg(left, bottom);
          break;
      }
    }
  }
  return Float32Array.from(out);
}

export function segmentsPath(seg: Float32Array): Path2D {
  const p = new Path2D();
  for (let i = 0; i < seg.length; i += 4) {
    p.moveTo(seg[i]!, seg[i + 1]!);
    p.lineTo(seg[i + 2]!, seg[i + 3]!);
  }
  return p;
}

/**
 * Deixa a longitude contínua ao longo de uma linha que atravessa a costura
 * (ex.: 359 → 0 vira 359 → 360): desenhada nas cópias vizinhas, emenda certo.
 */
export function unwrap(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev) out.push([p[0], p[1]]);
    else {
      let x = p[0];
      while (x - prev[0] > COLS / 2) x -= COLS;
      while (prev[0] - x > COLS / 2) x += COLS;
      out.push([x, p[1]]);
    }
  }
  return out;
}

/** Suavização de Chaikin (corta os cantos), mantendo o primeiro e o último ponto. */
export function chaikin(pts: [number, number][], passes: number): [number, number][] {
  let out = pts;
  for (let k = 0; k < passes && out.length > 2; k++) {
    const next: [number, number][] = [out[0]!];
    for (let i = 0; i < out.length - 1; i++) {
      const [ax, ay] = out[i]!;
      const [bx, by] = out[i + 1]!;
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
      next.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    next.push(out[out.length - 1]!);
    out = next;
  }
  return out;
}

/**
 * Junta os segmentos do contorno em linhas contínuas e as suaviza (Chaikin),
 * para a costa e os lagos não ficarem poligonais de perto. As linhas fechadas
 * continuam fechadas, sem bico no ponto de partida.
 */
export function smoothSegmentsPath(seg: Float32Array, passes = 2): Path2D {
  const key = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;
  const n = seg.length / 4;
  const ends = new Map<string, number[]>();
  for (let i = 0; i < n; i++)
    for (const e of [0, 2]) {
      const k = key(seg[i * 4 + e]!, seg[i * 4 + e + 1]!);
      const list = ends.get(k);
      if (list) list.push(i);
      else ends.set(k, [i]);
    }
  const used = new Uint8Array(n);
  /** Próximo segmento livre que toca o ponto, e a outra ponta dele. */
  const next = (x: number, y: number): [number, number] | null => {
    const k = key(x, y);
    for (const j of ends.get(k) ?? []) {
      if (used[j]) continue;
      used[j] = 1;
      return key(seg[j * 4]!, seg[j * 4 + 1]!) === k
        ? [seg[j * 4 + 2]!, seg[j * 4 + 3]!]
        : [seg[j * 4]!, seg[j * 4 + 1]!];
    }
    return null;
  };
  const path = new Path2D();
  for (let i = 0; i < n; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts: [number, number][] = [
      [seg[i * 4]!, seg[i * 4 + 1]!],
      [seg[i * 4 + 2]!, seg[i * 4 + 3]!],
    ];
    for (let q = next(...pts[pts.length - 1]!); q; q = next(...pts[pts.length - 1]!)) pts.push(q);
    for (let q = next(...pts[0]!); q; q = next(...pts[0]!)) pts.unshift(q);
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    const closed = pts.length > 3 && key(first[0], first[1]) === key(last[0], last[1]);
    let out: [number, number][];
    if (closed) {
      out = pts.slice(0, -1);
      for (let p = 0; p < passes; p++) {
        const nx: [number, number][] = [];
        for (let q = 0; q < out.length; q++) {
          const [ax, ay] = out[q]!;
          const [bx, by] = out[(q + 1) % out.length]!;
          nx.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
          nx.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
        }
        out = nx;
      }
    } else out = chaikin(pts, passes);
    path.moveTo(out[0]![0], out[0]![1]);
    for (let q = 1; q < out.length; q++) path.lineTo(out[q]![0], out[q]![1]);
    if (closed) path.closePath();
  }
  return path;
}

/** Linha suave pelos centros das células (rios e estradas). */
export function cellsPath(
  cells: number[],
  path = new Path2D(),
  end?: readonly [number, number],
): Path2D {
  // Suaviza os degraus da grade (Chaikin), mantendo as pontas.
  const pts = chaikin(
    unwrap([
      ...cells.map((c) => [(c % COLS) + 0.5, Math.floor(c / COLS) + 0.5] as [number, number]),
      ...(end ? [[end[0], end[1]] as [number, number]] : []),
    ]),
    2,
  );
  if (pts.length < 2) return path;
  path.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    path.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  const last = pts[pts.length - 1]!;
  path.lineTo(last[0], last[1]);
  return path;
}

/**
 * Rio em trechos que engrossam rio abaixo (a largura cresce com a raiz da vazão),
 * com meandros onde o terreno é plano. Nasce fino (ou na margem de um lago) e
 * termina na margem, sem entrar na água.
 */
/**
 * Campo de meandros: um desvio suave que depende só da posição. Todos os rios
 * usam o mesmo campo, então um afluente continua encostado no rio principal
 * na confluência. Mais forte na planície (onde os rios serpenteiam) e fraco
 * nas serras (onde descem encaixados).
 */
function meanderAt(x: number, y: number, flat: number): [number, number] {
  const amp = 0.3 + 0.5 * flat;
  const dx =
    (vnoise(x * 0.62 + 11.3, y * 0.62 + 3.1) - 0.5) * 1.5 +
    (vnoise(x * 1.9 + 4.7, y * 1.9 + 17.2) - 0.5) * 0.55;
  const dy =
    (vnoise(x * 0.62 + 27.9, y * 0.62 + 8.4) - 0.5) * 1.5 +
    (vnoise(x * 1.9 + 31.4, y * 1.9 + 9.6) - 0.5) * 0.55;
  return [dx * amp, dy * amp];
}

/**
 * O mesmo desvio do campo de meandros para qualquer ponto (rios, estradas que
 * os cruzam e pontes): quem passa pelo mesmo lugar é deslocado igual, então as
 * pontes continuam sobre o rio e as estradas sobre as pontes. Não leva o ponto
 * para o mar.
 */
export function warpPoint(x: number, y: number, d: Derived, k = 1): [number, number] {
  if (k <= 0) return [x, y];
  const cx = Math.floor(x);
  const cy = Math.max(0, Math.min(ROWS - 1, Math.floor(y)));
  const c = cy * COLS + (((cx % COLS) + COLS) % COLS);
  const flat = Math.max(0, 1 - Math.abs(d.eff[c]! - SEA) / 36);
  let [mx, my] = meanderAt(x, y, flat);
  for (let tries = 0; tries < 3; tries++) {
    const qx = Math.floor(x + mx * k);
    const qy = Math.max(0, Math.min(ROWS - 1, Math.floor(y + my * k)));
    if (d.land[qy * COLS + (((qx % COLS) + COLS) % COLS)]) break;
    mx *= 0.4;
    my *= 0.4;
  }
  return [x + mx * k, y + my * k];
}

/** Curva de Catmull-Rom pelos pontos, com `n` pontos por trecho. */
function catmull(pts: [number, number][], n: number): [number, number][] {
  if (pts.length < 3) return pts;
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, e: number) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

function riverPieces(r: Derived["rivers"][number], d: Derived) {
  const raw = unwrap([
    ...(r.source ? [[r.source[0], r.source[1]] as [number, number]] : []),
    ...r.cells.map((c) => [(c % COLS) + 0.5, Math.floor(c / COLS) + 0.5] as [number, number]),
    ...(r.mouth ? [[r.mouth[0], r.mouth[1]] as [number, number]] : []),
  ]);
  const off = r.source ? 1 : 0;
  // Vazão em cada ponto (as pontas usam a célula vizinha).
  const flow = raw.map((_, k) => {
    const c = r.cells[Math.max(0, Math.min(r.cells.length - 1, k - off))]!;
    return d.flux[c]!;
  });
  // Curva suave pelos centros das células (nada de degraus de 45°) e, por cima,
  // o campo de meandros. As pontas que tocam a água (nascente no lago, foz)
  // ficam fixas, e o desvio diminui perto delas.
  const SUB = 4;
  const curve = catmull(raw, SUB);
  const n = curve.length;
  const fixedStart = r.source ? SUB * 1.5 : 0;
  const fixedEnd = r.mouth ? SUB * 2 : 0;
  const pts = curve.map((p, k) => {
    const taper = Math.min(
      1,
      fixedStart ? k / fixedStart : 1,
      fixedEnd ? (n - 1 - k) / fixedEnd : 1,
    );
    return warpPoint(p[0], p[1], d, taper);
  });
  const smooth = chaikin(pts, 1);
  const perRaw = smooth.length / raw.length;
  const widthAt = (k: number) => {
    const f = flow[Math.min(flow.length - 1, Math.round(k / perRaw))]!;
    return Math.min(3.2, 0.25 + Math.sqrt(f / Math.max(1, d.riverMin)) * 0.75);
  };
  // Trechos que se encostam (o último ponto de um é o primeiro do outro); a
  // largura muda aos poucos de um trecho para o outro.
  const STEP = 10;
  const pieces: { path: Path2D; width: number; butt: boolean }[] = [];
  for (let s = 0; s < smooth.length - 1; s += STEP) {
    const e = Math.min(smooth.length - 1, s + STEP);
    const path = new Path2D();
    path.moveTo(smooth[s]![0], smooth[s]![1]);
    for (let k = s + 1; k <= e; k++) path.lineTo(smooth[k]![0], smooth[k]![1]);
    // Ponta reta onde encosta na água (foz ou saída de lago); redonda nas emendas.
    const butt = (e === smooth.length - 1 && !!r.mouth) || (s === 0 && !!r.source);
    pieces.push({ path, width: widthAt((s + e) / 2), butt });
  }
  return { pieces, width: r.width, points: smooth };
}

/** Só a linha da costa (rápida, para a prévia enquanto pinta). */
export function coastPath(heights: Uint8Array): Path2D {
  return smoothSegmentsPath(contour((i) => heights[i]!, SEA - 0.5));
}

/** Costa e fronteiras como caminhos vetoriais. */
export function buildVectors(map: WorldMap, d: Derived) {
  const dh = drawHeights(d);
  const coast = smoothSegmentsPath(contour((i) => dh[i]!, SEA - 0.5));
  const borders = new Path2D();
  for (let k = 0; k < map.states.length; k++) {
    // Fronteira só em terra (a costa já tem o seu traço).
    const seg = contour(
      (i) => (d.owner[i] === k ? 1 : 0),
      0.5,
      (i) => !d.land[i] || !d.land[i + 1] || !d.land[i + COLS] || !d.land[i + COLS + 1],
    );
    borders.addPath(segmentsPath(seg));
  }
  const rivers = d.rivers.map((r) => riverPieces(r, d));
  // Nome de cada lago no centro dele.
  const lakeLabels = d.lakes
    .filter((lk) => lk.cells.length >= 4)
    .map((lk) => {
      let cx = 0;
      let cy = 0;
      const pts = unwrap(lk.cells.map((c) => [(c % COLS) + 0.5, Math.floor(c / COLS) + 0.5]));
      for (const [x, y] of pts) {
        cx += x;
        cy += y;
      }
      return { name: lk.name, x: cx / pts.length, y: cy / pts.length, area: lk.cells.length };
    });
  const roads: Record<RouteType, Path2D> = {
    principal: new Path2D(),
    estrada: new Path2D(),
    trilha: new Path2D(),
    maritima: new Path2D(),
  };
  // Estradas seguem o mesmo campo dos rios (curvas naturais e pontes no lugar);
  // as pontas (nas cidades) ficam onde estão.
  for (const r of d.roads) {
    const pts = catmull(
      unwrap(
        r.cells.map((c) => [(c % COLS) + 0.5, Math.floor(c / COLS) + 0.5] as [number, number]),
      ),
      3,
    );
    const n = pts.length;
    const warped = pts.map((p, k) => warpPoint(p[0], p[1], d, Math.min(1, k / 4, (n - 1 - k) / 4)));
    const path = roads[r.type];
    path.moveTo(warped[0]![0], warped[0]![1]);
    for (let k = 1; k < warped.length; k++) path.lineTo(warped[k]![0], warped[k]![1]);
  }
  // Estradas geradas com nome e trajeto (para selecionar e escrever o nome).
  const namedRoads = d.roads
    .filter((r) => r.type !== "trilha")
    .map((r) => ({
      name: r.name,
      type: r.type,
      points: unwrap(
        r.cells.map((c) => [(c % COLS) + 0.5, Math.floor(c / COLS) + 0.5] as [number, number]),
      ).map((p, k, all) =>
        warpPoint(p[0], p[1], d, Math.min(1, (k * 3) / 4, ((all.length - 1 - k) * 3) / 4)),
      ),
    }));
  // Rotas desenhadas: caminho suave e o ponto do meio (para o nome).
  const routes = (map.routes ?? []).map((r, k) => {
    const pts = unwrap(d.routes[k]?.points ?? r.points);
    const path = new Path2D();
    path.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i]!;
      const [nx, ny] = pts[i + 1]!;
      path.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    const last = pts[pts.length - 1]!;
    path.lineTo(last[0], last[1]);
    // Comprimento (em células) e ponto do meio com a direção, para escrever o nome.
    let len = 0;
    for (let i = 1; i < pts.length; i++)
      len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    let acc = 0;
    let mid = { x: pts[0]![0], y: pts[0]![1], angle: 0 };
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      const seg = Math.hypot(bx - ax, by - ay);
      if (acc + seg >= len / 2) {
        const t = seg ? (len / 2 - acc) / seg : 0;
        let angle = Math.atan2(by - ay, bx - ax);
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;
        mid = { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, angle };
        break;
      }
      acc += seg;
    }
    return { id: r.id, name: r.name, type: r.type, path, points: pts, length: len, mid };
  });
  // Rótulo de cada estado: a célula dele mais perto do seu centro.
  // Centro do estado: média circular na longitude (pode atravessar a costura).
  const sums = map.states.map(() => ({ c: 0, s: 0, y: 0, n: 0 }));
  for (let i = 0; i < COLS * ROWS; i++) {
    const o = d.owner[i]!;
    if (o < 0) continue;
    const s = sums[o]!;
    const a = ((i % COLS) / COLS) * Math.PI * 2;
    s.c += Math.cos(a);
    s.s += Math.sin(a);
    s.y += Math.floor(i / COLS);
    s.n++;
  }
  const labels = sums.map((s, k) => {
    if (!s.n) return null;
    const cx = ((((Math.atan2(s.s, s.c) / (Math.PI * 2)) * COLS) % COLS) + COLS) % COLS;
    const cy = s.y / s.n;
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < COLS * ROWS; i++) {
      if (d.owner[i] !== k) continue;
      const dist = Math.hypot(dCol(i % COLS, cx), Math.floor(i / COLS) - cy);
      if (dist < bd) {
        bd = dist;
        best = i;
      }
    }
    const lx = (best % COLS) + 0.5;
    const ly = Math.floor(best / COLS) + 0.5;
    // Linha para o nome curvo: o eixo mais comprido do território (PCA), com
    // um arco suave, como nos atlas.
    let xx = 0;
    let yy = 0;
    let xy = 0;
    let n = 0;
    for (let i = 0; i < COLS * ROWS; i++) {
      if (d.owner[i] !== k) continue;
      const dx = dCol(i % COLS, lx - 0.5);
      const dy = Math.floor(i / COLS) - (ly - 0.5);
      xx += dx * dx;
      yy += dy * dy;
      xy += dx * dy;
      n++;
    }
    let path: [number, number][] | null = null;
    if (n > 30) {
      xx /= n;
      yy /= n;
      xy /= n;
      let ang = 0.5 * Math.atan2(2 * xy, xx - yy);
      // Nomes quase deitados ficam mais fáceis de ler.
      ang = Math.max(-0.7, Math.min(0.7, ang > Math.PI / 2 ? ang - Math.PI : ang));
      const tr = xx + yy;
      const l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - (xx * yy - xy * xy)));
      const half = Math.min(28, Math.sqrt(l1) * 1.5);
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const sag = half * 0.16;
      path = Array.from({ length: 13 }, (_, j) => {
        const t = j / 12 - 0.5;
        const bow = (1 - 4 * t * t) * sag;
        return [lx + ux * t * 2 * half + uy * bow, ly + uy * t * 2 * half - ux * bow] as [
          number,
          number,
        ];
      });
    }
    return { x: lx, y: ly, area: s.n, path };
  });
  // Deltas: braços que se abrem na foz dos rios grandes, em terra baixa.
  const deltas = new Path2D();
  d.rivers.forEach((r, k) => {
    if (!r.mouth || r.cells.length < 10) return;
    const last = r.cells[r.cells.length - 1]!;
    if (d.flux[last]! < d.riverMin * 7 || Math.abs(d.eff[last]! - SEA) > 6) return;
    const pts = rivers[k]!.points;
    if (pts.length < 12) return;
    const from = pts[Math.max(0, pts.length - 1 - Math.round(pts.length * 0.08) - 6)]!;
    const [mx, my] = r.mouth;
    const dx = mx - from[0];
    const dy = my - from[1];
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    for (const side of [-1, -0.5, 0.5, 1]) {
      const ex = mx + px * side * 0.9 + (dx / len) * 0.15;
      const ey = my + py * side * 0.9 + (dy / len) * 0.15;
      deltas.moveTo(from[0], from[1]);
      deltas.quadraticCurveTo(
        (from[0] + mx) / 2 + px * side * 0.35,
        (from[1] + my) / 2 + py * side * 0.35,
        ex,
        ey,
      );
    }
  });
  // Relevo no estilo de atlas: picos para os pictogramas de montanha (um a cada
  // ~2 células, só onde é alto e é o ponto mais alto em volta) e isóbatas.
  const peaks: { x: number; y: number; h: number }[] = [];
  for (let y = 1; y < ROWS - 1; y += 2)
    for (let x = (y >> 1) % 2; x < COLS; x += 2) {
      const i = y * COLS + x;
      if (!d.land[i] || d.lake[i]! >= 0) continue;
      const e = (d.eff[i]! - SEA) / 127;
      if (e < 0.4) continue;
      let top = true;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const j = (y + dy) * COLS + ((x + dx + COLS) % COLS);
        if (d.eff[j]! > d.eff[i]! + 2) top = false;
      }
      if (!top) continue;
      const jx = vnoise(x * 3.1, y * 2.7) - 0.5;
      const jy = vnoise(x * 1.7 + 9, y * 3.3) - 0.5;
      peaks.push({ x: x + 0.5 + jx * 0.8, y: y + 0.5 + jy * 0.6, h: e });
    }
  const isobaths = new Path2D();
  for (const lv of [SEA - 14, SEA - 40, SEA - 75])
    isobaths.addPath(
      smoothSegmentsPath(
        contour(
          (i) => d.eff[i]!,
          lv,
          (i) => !!d.land[i],
        ),
      ),
    );
  return {
    peaks,
    isobaths,
    deltas,
    coast,
    borders,
    rivers,
    lakeLabels,
    roads,
    namedRoads,
    bridges: d.bridges.map((b) => {
      const [x, y] = warpPoint(b.x, b.y, d);
      return { ...b, x, y };
    }),
    routes,
    labels,
  };
}

/** Fronteiras entre províncias (só dentro de um mesmo estado) e o ponto do nome de cada uma. */
export function buildProvinceVectors(soc: Society, d: Derived) {
  const borders = new Path2D();
  soc.provinces.forEach((_, k) => {
    const seg = contour(
      (i) => (soc.province[i] === k ? 1 : 0),
      0.5,
      (i) => {
        const o = d.owner[i];
        return (
          !d.land[i] ||
          !d.land[i + 1] ||
          !d.land[i + COLS] ||
          !d.land[i + COLS + 1] ||
          d.owner[i + 1] !== o ||
          d.owner[i + COLS] !== o ||
          d.owner[i + COLS + 1] !== o
        );
      },
    );
    borders.addPath(segmentsPath(seg));
  });
  const sums = soc.provinces.map(() => ({ c: 0, s: 0, y: 0, n: 0 }));
  for (let i = 0; i < COLS * ROWS; i++) {
    const p = soc.province[i]!;
    if (p < 0) continue;
    const s = sums[p]!;
    const a = ((i % COLS) / COLS) * Math.PI * 2;
    s.c += Math.cos(a);
    s.s += Math.sin(a);
    s.y += Math.floor(i / COLS);
    s.n++;
  }
  const labels = sums.map((s, k) => {
    if (!s.n) return null;
    const x = ((((Math.atan2(s.s, s.c) / (Math.PI * 2)) * COLS) % COLS) + COLS) % COLS;
    return { name: soc.provinces[k]!.name, x, y: s.y / s.n + 0.5, area: s.n };
  });
  return { borders, labels };
}
