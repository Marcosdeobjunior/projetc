import {
  COLS,
  ROWS,
  type Burg,
  type Era,
  type Derived,
  type RouteType,
  type WorldMap,
  kmPerCell,
} from "../../world/worldgen";
import { FEATURE_KINDS } from "../../world/geography";
import type { buildProvinceVectors, buildVectors } from "../../world/worldRender";
import { MARKER_TYPES, type Society } from "../../world/society";
import { drawMarkerGlyph } from "./mapIcons";
import { textOnPath } from "./mapText";

/*
 * Desenho do mapa-múndi num canvas (tela ou exportação): fundo assado,
 * costa, rios, estradas, fronteiras, destaque do estado, nomes, cidades,
 * escala e rosa dos ventos.
 */

export interface View {
  s: number;
  x: number;
  y: number;
}

export interface BurgMeta {
  population: number;
  port: boolean;
}

export interface DrawOptions {
  map: WorldMap;
  derived: Derived;
  base: HTMLCanvasElement;
  /**
   * Só as linhas e o que vai por cima do fundo (costa, rios, estradas,
   * fronteiras), em fundo transparente: o globo reprojeta isso sobre os polos.
   */
  linesOnly?: boolean;
  vectors: ReturnType<typeof buildVectors>;
  view: View;
  size: { w: number; h: number };
  layers: Record<"rios" | "estradas" | "fronteiras" | "estados" | "cidades" | "rotulos", boolean> &
    Partial<Record<"provincias" | "marcadores" | "geografia" | "grade", boolean>>;
  /** Províncias e marcadores (derivados do mapa). */
  society?: Society | null;
  provinceVectors?: ReturnType<typeof buildProvinceVectors> | null;
  capitals: Set<string>;
  meta: Map<string, BurgMeta>;
  selectedBurg?: string | null;
  selectedRoute?: string | null;
  /** Marcador selecionado (pela chave). */
  selectedMarker?: string | null;
  /** Estrada gerada selecionada (pelo nome). */
  selectedRoad?: string | null;
  /** Rota sendo desenhada (pontos em células). */
  draft?: [number, number][] | null;
  /** Máscara do estado selecionado (uma célula por pixel). */
  highlight?: HTMLCanvasElement | null;
  /** Pincel sob o mouse (em células). */
  /** Cursor do pincel; `core`: parte do raio com força cheia (anel de dentro). */
  brush?: { x: number; y: number; r: number; core?: number } | null;
  /** Escala e rosa dos ventos. */
  furniture?: boolean;
  /**
   * Zoom em relação ao planeta inteiro (1 = 100%). Só no mapa na tela: de
   * longe, só os nomes dos estados; os outros nomes e ícones aparecem aos poucos.
   * Sem ele (imagens exportadas, atlas), tudo segue só o tamanho na tela.
   */
  zoomLevel?: number;
  /** Altura da rosa dos ventos (abaixo do minimapa, quando ele aparece). */
  compassY?: number;
  /** Estilo do fundo: no satélite, costa e rios ficam mais naturais. */
  style?: string;
  /** Um planeta só (sem repetir na horizontal), recortado nas bordas. */
  single?: boolean;
  /**
   * Trecho em alta resolução (zoom de perto), desenhado por cima da imagem do
   * planeta inteiro, que de perto fica borrada.
   */
  detail?: {
    canvas: HTMLCanvasElement;
    region: { x: number; y: number; w: number; h: number };
  } | null;
}

/** Quilômetros por célula (1° no equador de um planeta do tamanho da Terra). */

const SERIF = 'Georgia, "Times New Roman", serif';

/** Estilo de cada época: cores das linhas e rótulos, e a fonte. */
interface Theme {
  font: string;
  bg: string;
  coast: string;
  coastHalo: string;
  glow: string | null;
  river: string;
  roadCase: string;
  roadFill: string;
  road: string;
  trail: string;
  sea: string;
  province: string;
  border: string;
  halo: string;
  text: string;
  text2: string;
  state: string;
  lake: string;
  markerBg: string;
  markerStroke: string;
  cityDark: string;
  cityLight: string;
}
const SANS = '"Inter", "Segoe UI", system-ui, sans-serif';
const THEMES: Record<Era, Theme> = {
  fantasia: {
    font: SERIF,
    bg: "#1f3a55",
    coast: "#2b2a26",
    coastHalo: "rgba(255,255,255,0.35)",
    glow: null,
    river: "#4f86b8",
    roadCase: "#5a3a22",
    roadFill: "#f2c66b",
    road: "rgba(92,58,34,0.85)",
    trail: "rgba(92,58,34,0.75)",
    sea: "rgba(20,40,70,0.75)",
    province: "rgba(70,40,50,0.45)",
    border: "rgba(60,30,40,0.75)",
    halo: "rgba(255,250,235,0.85)",
    text: "#24201b",
    text2: "#4a2f1a",
    state: "#3b2a2a",
    lake: "#1f4c73",
    markerBg: "rgba(255,250,238,0.92)",
    markerStroke: "rgba(60,40,30,0.55)",
    cityDark: "#2b2a26",
    cityLight: "#fffaf0",
  },
  atual: {
    font: SANS,
    bg: "#7fb2d9",
    coast: "#4a7ea8",
    coastHalo: "rgba(255,255,255,0.5)",
    glow: null,
    river: "#4a90d0",
    roadCase: "#a83224",
    roadFill: "#f06a4a",
    road: "#e2a83a",
    trail: "rgba(110,110,110,0.8)",
    sea: "rgba(30,70,120,0.7)",
    province: "rgba(110,90,130,0.55)",
    border: "rgba(120,60,140,0.85)",
    halo: "rgba(255,255,255,0.9)",
    text: "#1d2329",
    text2: "#3a4450",
    state: "#5b4a6e",
    lake: "#1e5a8c",
    markerBg: "rgba(255,255,255,0.95)",
    markerStroke: "rgba(40,60,80,0.45)",
    cityDark: "#c62828",
    cityLight: "#ffffff",
  },
};
let T: Theme = THEMES.fantasia;

/** Raio do marcador da cidade pela população. */
function dotRadius(pop: number, capital: boolean) {
  const r = 2.2 + Math.min(2.6, Math.log10(Math.max(100, pop)) - 2) * 0.9;
  return capital ? r + 1 : r;
}

function anchor(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "#1f3a55";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, -3.2, 1.2, 0, Math.PI * 2);
  ctx.moveTo(0, -2);
  ctx.lineTo(0, 3.2);
  ctx.moveTo(-2.4, -0.6);
  ctx.lineTo(2.4, -0.6);
  ctx.moveTo(-3, 1.2);
  ctx.quadraticCurveTo(-2.4, 3.6, 0, 3.4);
  ctx.quadraticCurveTo(2.4, 3.6, 3, 1.2);
  ctx.stroke();
  ctx.restore();
}

function scaleBar(
  ctx: CanvasRenderingContext2D,
  view: View,
  size: { w: number; h: number },
  km: number,
) {
  // Na latitude do meio da tela (no plano, o grau de longitude encolhe com o cosseno).
  const lat = 90 - ((size.h / 2 - view.y) / view.s / ROWS) * 180;
  const shrink = Math.max(0.05, Math.cos((Math.max(-89, Math.min(89, lat)) * Math.PI) / 180));
  // Um comprimento "redondo" que ocupe ~120 px.
  const kmPerPx = (km * shrink) / view.s;
  const target = kmPerPx * 120;
  const pow = 10 ** Math.floor(Math.log10(target));
  const nice = [1, 2, 5, 10].map((m) => m * pow).find((v) => v >= target * 0.6) ?? pow * 10;
  const len = nice / kmPerPx;
  // Pílula escura no canto de baixo, à esquerda do zoom (mesmo estilo dos controles).
  ctx.save();
  const label = `${nice.toLocaleString("pt-BR")} km`;
  const where = `a ${Math.abs(Math.round(lat))}° ${lat >= 0 ? "N" : "S"}`;
  ctx.font = `600 11px ${SANS}`;
  const lw = ctx.measureText(label).width;
  ctx.font = `500 10.5px ${SANS}`;
  const ww = ctx.measureText(where).width;
  const boxW = len + Math.max(lw, ww) + 34;
  const boxH = 38;
  const right = size.w - 76;
  const bx = right - boxW;
  const by = size.h - 14 - boxH;
  ctx.fillStyle = "rgba(13,17,26,0.72)";
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 12);
  ctx.fill();
  ctx.stroke();
  const x = bx + 12;
  const y = by + boxH / 2;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.35)" : "#eef2f7";
    ctx.fillRect(x + (len / 4) * i, y - 2, len / 4, 4);
  }
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#eef2f7";
  ctx.font = `600 11px ${SANS}`;
  ctx.fillText(label, x + len + 10, y - 6);
  ctx.fillStyle = "rgba(238,242,247,0.62)";
  ctx.font = `500 10.5px ${SANS}`;
  ctx.fillText(where, x + len + 10, y + 7);
  ctx.restore();
}

/**
 * Grade de latitude e longitude, com os números nas bordas da tela (a cada
 * 30°, 15° ou 5° conforme o zoom).
 */
function latLonGrid(ctx: CanvasRenderingContext2D, view: View, size: { w: number; h: number }) {
  const pxPerDeg = view.s; // 1 célula = 1°
  const step = pxPerDeg > 40 ? 5 : pxPerDeg > 12 ? 10 : pxPerDeg > 5 ? 15 : 30;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.13)";
  ctx.lineWidth = 1;
  ctx.font = `600 10.5px ${SANS}`;
  const label = (text: string, x: number, y: number, align: CanvasTextAlign) => {
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(8,12,20,0.6)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = "rgba(238,242,247,0.85)";
    ctx.fillText(text, x, y);
    ctx.strokeStyle = "rgba(255,255,255,0.13)";
    ctx.lineWidth = 1;
  };
  // Paralelos.
  for (let lat = -90 + step; lat < 90; lat += step) {
    const y = view.y + ((90 - lat) / 180) * ROWS * view.s;
    if (y < 0 || y > size.h) continue;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size.w, y);
    ctx.stroke();
    if (y > 70 && y < size.h - 60)
      label(`${Math.abs(lat)}°${lat > 0 ? "N" : lat < 0 ? "S" : ""}`, size.w - 8, y, "right");
  }
  // Meridianos (dando a volta).
  const first = Math.floor(-view.x / view.s / step) * step;
  for (let x0 = first; x0 * view.s + view.x < size.w; x0 += step) {
    const x = view.x + x0 * view.s;
    if (x < 0) continue;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size.h);
    ctx.stroke();
    const lon = (((((x0 / COLS) * 360 - 180 + 180) % 360) + 360) % 360) - 180;
    // Na borda de baixo da tela, mas nunca abaixo do planeta (lá fica o nome do polo).
    const ly = Math.min(size.h - 66, view.y + ROWS * view.s - 14);
    if (x > 70 && x < size.w - 90 && ly > 70)
      label(`${Math.abs(Math.round(lon))}°${lon > 0 ? "L" : lon < 0 ? "O" : ""}`, x, ly, "center");
  }
  ctx.restore();
}

function compass(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.85;
  for (let i = 0; i < 8; i++) {
    const long = i % 2 === 0;
    const l = long ? r : r * 0.55;
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, -l);
    ctx.lineTo(r * 0.14, 0);
    ctx.lineTo(0, r * 0.14);
    ctx.closePath();
    ctx.fillStyle = "#2b2a26";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -l);
    ctx.lineTo(-r * 0.14, 0);
    ctx.lineTo(0, r * 0.14);
    ctx.closePath();
    ctx.fillStyle = "#f5eedc";
    ctx.fill();
    ctx.strokeStyle = "#2b2a26";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(43,42,38,0.6)";
  ctx.stroke();
  ctx.fillStyle = "#2b2a26";
  ctx.font = `700 ${Math.round(r * 0.42)}px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText("N", 0, -r - 2);
  ctx.restore();
}

export function drawWorld(ctx: CanvasRenderingContext2D, o: DrawOptions) {
  const { view, size } = o;
  T = THEMES[o.derived.era] ?? THEMES.fantasia;
  if (!o.linesOnly) {
    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, size.w, size.h);
  }
  const width = COLS * view.s;
  const placed: [number, number, number, number][] = [];
  if (o.single) {
    // Sobra da área (o planeta é 2:1): continua o mar polar em cima e embaixo e o
    // próprio planeta dos lados, sem faixas vazias.
    const top = view.y;
    const bottom = view.y + ROWS * view.s;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    // Além do polo não há mais mapa: uma faixa neutra com o nome do polo (o
    // planeta de cabeça para baixo ali confundia; os polos têm vista própria).
    const beyondPole = (edge: number, up: boolean) => {
      ctx.save();
      const g = ctx.createLinearGradient(0, edge, 0, up ? 0 : size.h);
      g.addColorStop(0, "rgba(255,255,255,0.10)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      if (up) ctx.fillRect(view.x, 0, width, edge);
      else ctx.fillRect(view.x, edge, width, size.h - edge);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(view.x, edge - 0.5, width, 1);
      const room = up ? edge : size.h - edge;
      if (room > 26) {
        ctx.font = `600 12px ${SERIF}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.fillText(
          up ? "Polo Norte · 90° N" : "Polo Sul · 90° S",
          view.x + width / 2,
          up ? edge - 14 : edge + 14,
        );
      }
      ctx.restore();
    };
    if (top > 0) beyondPole(top, true);
    if (bottom < size.h) beyondPole(bottom, false);
    if (view.x > 0 || view.x + width < size.w) {
      ctx.globalAlpha = 0.55;
      for (const k of [-1, 1]) ctx.drawImage(o.base, view.x + k * width, top, width, ROWS * view.s);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Um planeta só, recortado nas bordas; as cópias vizinhas só completam o que
    // atravessa a costura de 180° (rios, estradas e fronteiras que dão a volta).
    ctx.save();
    ctx.beginPath();
    ctx.rect(view.x, view.y, width, ROWS * view.s);
    ctx.clip();
    for (const k of [0, -1, 1])
      drawCopy(ctx, { ...o, view: { ...view, x: view.x + k * width } }, placed);
    ctx.restore();
    if (o.furniture && o.layers.grade !== false) latLonGrid(ctx, view, size);
  } else {
    // O planeta dá a volta: desenha as cópias à esquerda e à direita que aparecem na tela.
    const first = Math.floor(-view.x / width) - 1;
    for (let k = first; k <= first + 2 + Math.ceil(size.w / width); k++) {
      const x = view.x + k * width;
      if (x > size.w || x + width < 0) continue;
      drawCopy(ctx, { ...o, view: { ...view, x } }, placed);
    }
  }
}

function drawCopy(
  ctx: CanvasRenderingContext2D,
  o: DrawOptions,
  placed: [number, number, number, number][],
) {
  const { map, vectors, view, size, layers } = o;
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(view.s, view.s);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (!o.linesOnly) ctx.drawImage(o.base, 0, 0, COLS, ROWS);
  if (o.detail && !o.linesOnly) {
    const r = o.detail.region;
    ctx.drawImage(o.detail.canvas, r.x, r.y, r.w, r.h);
  }
  const px = 1 / view.s; // um pixel de tela, em unidades do mapa
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const sat = o.style === "satelite";
  ctx.strokeStyle = sat ? "rgba(170,215,235,0.22)" : T.coastHalo;
  ctx.lineWidth = px * (sat ? 3 : 4);
  ctx.stroke(vectors.coast);
  ctx.strokeStyle = sat ? "rgba(225,240,245,0.55)" : T.coast;
  ctx.lineWidth = px * (sat ? 0.7 : 1.2);
  if (T.glow) {
    ctx.shadowColor = T.glow;
    ctx.shadowBlur = 6;
  }
  ctx.stroke(vectors.coast);
  ctx.shadowBlur = 0;
  const atlas = o.style === "biomas" || o.style === "relevo" || o.style === "altitude";
  if (atlas && vectors.isobaths) {
    // Linhas de profundidade no mar (isóbatas), finas.
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = px * 0.8;
    ctx.stroke(vectors.isobaths);
  }
  if ((o.style === "biomas" || o.style === "relevo") && vectors.peaks && view.s >= 2.6) {
    // Pictogramas de montanha: face clara para a luz (noroeste) e face na sombra.
    const x0 = -view.x / view.s - 1;
    const x1 = (size.w - view.x) / view.s + 1;
    const y0 = -view.y / view.s - 1;
    const y1 = (size.h - view.y) / view.s + 1;
    const k = Math.min(1.25, Math.max(0.8, Math.sqrt(view.s / 5)));
    ctx.lineJoin = "round";
    for (const pk of vectors.peaks) {
      if (pk.x < x0 || pk.x > x1 || pk.y < y0 || pk.y > y1) continue;
      const w = ((11 + pk.h * 10) / view.s) * k;
      const hgt = w * (0.7 + pk.h * 0.5);
      const bx = pk.x;
      const by = pk.y + hgt * 0.35;
      ctx.beginPath();
      ctx.moveTo(bx - w / 2, by);
      ctx.lineTo(bx, by - hgt);
      ctx.lineTo(bx + w * 0.08, by);
      ctx.closePath();
      ctx.fillStyle = "rgba(250,244,232,0.7)";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx, by - hgt);
      ctx.lineTo(bx + w / 2, by);
      ctx.lineTo(bx + w * 0.08, by);
      ctx.closePath();
      ctx.fillStyle = "rgba(70,52,36,0.5)";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx - w / 2, by);
      ctx.lineTo(bx, by - hgt);
      ctx.lineTo(bx + w / 2, by);
      ctx.strokeStyle = "rgba(60,45,30,0.55)";
      ctx.lineWidth = px * 0.9;
      ctx.stroke();
      // Neve no cume dos mais altos.
      if (pk.h > 0.7) {
        ctx.beginPath();
        ctx.moveTo(bx - w * 0.14, by - hgt * 0.72);
        ctx.lineTo(bx, by - hgt);
        ctx.lineTo(bx + w * 0.14, by - hgt * 0.72);
        ctx.closePath();
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.fill();
      }
    }
  }
  if (layers.rios) {
    // Rio em três passadas: margem escura e larga, a água e um brilho fino no
    // meio dos rios grandes. Engrossa rio abaixo; ponta reta na foz (termina na
    // margem, sem avançar sobre o mar ou o lago) e emendas redondas.
    ctx.lineJoin = "round";
    const zoom = Math.min(2.4, Math.sqrt(view.s / 3));
    const water = sat ? "#2f73a3" : T.river;
    const bank = sat ? "rgba(18,40,28,0.45)" : "rgba(30,60,90,0.28)";
    const shine = sat ? "rgba(170,215,240,0.55)" : "rgba(220,240,255,0.55)";
    const widthOf = (w: number) => px * (0.4 + w * 0.8) * zoom;
    for (const pass of [0, 1, 2] as const) {
      ctx.strokeStyle = pass === 0 ? bank : pass === 1 ? water : shine;
      // Braços do delta, finos.
      if (pass < 2 && vectors.deltas) {
        ctx.lineCap = "round";
        ctx.lineWidth = pass === 0 ? px * 2.2 : px * 0.9 * zoom;
        ctx.stroke(vectors.deltas);
      }
      for (const r of vectors.rivers)
        for (const p of r.pieces) {
          const w = widthOf(p.width);
          if (pass === 2 && w < px * 2.2) continue;
          ctx.lineCap = p.butt ? "butt" : "round";
          ctx.lineWidth = pass === 0 ? w + px * 1.6 : pass === 1 ? w : w * 0.28;
          ctx.stroke(p.path);
        }
    }
    ctx.lineCap = "round";
  }
  if (layers.estradas) {
    const routeStyle = (type: RouteType, scale = 1) => {
      // Rodovia: faixa clara com bordas; estrada: traço contínuo; trilha: pontilhado;
      // marítima: tracejado azul-escuro sobre o mar.
      ctx.setLineDash([]);
      if (type === "principal") {
        ctx.strokeStyle = T.roadCase;
        ctx.lineWidth = px * 3.6 * scale;
        return () => {
          ctx.strokeStyle = T.roadFill;
          ctx.lineWidth = px * 1.8 * scale;
        };
      }
      if (type === "estrada") {
        ctx.strokeStyle = T.road;
        ctx.lineWidth = px * 1.4 * scale;
      } else if (type === "trilha") {
        ctx.strokeStyle = T.trail;
        ctx.lineWidth = px * 1.1 * scale;
        ctx.setLineDash([px * 1.2, px * 3]);
      } else {
        ctx.strokeStyle = T.sea;
        ctx.lineWidth = px * 1.3 * scale;
        ctx.setLineDash([px * 6, px * 4]);
      }
      return null;
    };
    // As geradas ficam mais finas que as desenhadas (que têm nome e importância).
    for (const type of ["trilha", "estrada", "principal"] as const) {
      const inner = routeStyle(type, type === "principal" ? 0.7 : 0.9);
      ctx.stroke(vectors.roads[type]);
      if (inner) {
        inner();
        ctx.stroke(vectors.roads[type]);
      }
    }
    // Pontes: um tabuleiro claro com guarda-corpos escuros, atravessando o rio.
    if (view.s > 2.2) {
      for (const b of vectors.bridges) {
        const len = b.type === "principal" ? 1.5 : 1.1;
        const wid = (b.type === "principal" ? 3.6 : 2.4) * px;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.fillStyle = "#efe6cf";
        ctx.fillRect(-len / 2, -wid / 2, len, wid);
        ctx.strokeStyle = "#3a2c1e";
        ctx.lineWidth = px * 1.1;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(-len / 2, -wid / 2);
        ctx.lineTo(len / 2, -wid / 2);
        ctx.moveTo(-len / 2, wid / 2);
        ctx.lineTo(len / 2, wid / 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    // Estrada gerada selecionada: destaque por baixo.
    const selRoad = o.selectedRoad
      ? vectors.namedRoads.find((r) => r.name === o.selectedRoad)
      : null;
    if (selRoad) {
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(224,165,44,0.55)";
      ctx.lineWidth = px * 9;
      ctx.beginPath();
      selRoad.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    // Rotas desenhadas, um pouco mais fortes que as geradas.
    const order = { maritima: 0, trilha: 1, estrada: 2, principal: 3 } as const;
    for (const r of [...vectors.routes].sort((a, b) => order[a.type] - order[b.type])) {
      const sel = o.selectedRoute === r.id;
      if (sel) {
        ctx.setLineDash([]);
        ctx.strokeStyle = "rgba(224,165,44,0.55)";
        ctx.lineWidth = px * 9;
        ctx.stroke(r.path);
      }
      const inner = routeStyle(r.type, 1.25);
      ctx.stroke(r.path);
      if (inner) {
        inner();
        ctx.lineWidth *= 1.25;
        ctx.stroke(r.path);
      }
    }
    ctx.setLineDash([]);
  }
  if (layers.provincias && o.provinceVectors) {
    // Províncias: linha fina pontilhada, mais discreta que a fronteira do estado.
    ctx.strokeStyle = T.province;
    ctx.lineWidth = px * 0.8;
    ctx.setLineDash([px * 1.5, px * 2.5]);
    ctx.stroke(o.provinceVectors.borders);
    ctx.setLineDash([]);
  }
  if (layers.fronteiras) {
    ctx.strokeStyle = T.border;
    ctx.lineWidth = px * 1.6;
    ctx.setLineDash([px * 5, px * 2, px * 1, px * 2]);
    ctx.stroke(vectors.borders);
    ctx.setLineDash([]);
  }
  if (o.highlight) {
    ctx.globalAlpha = 0.3;
    ctx.drawImage(o.highlight, 0, 0, COLS, ROWS);
    ctx.globalAlpha = 1;
  }
  if (o.draft && o.draft.length) {
    ctx.setLineDash([px * 4, px * 3]);
    ctx.strokeStyle = "#e0a52c";
    ctx.lineWidth = px * 2.2;
    ctx.beginPath();
    o.draft.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of o.draft) {
      ctx.beginPath();
      ctx.arc(x, y, px * 4, 0, Math.PI * 2);
      ctx.fillStyle = "#e0a52c";
      ctx.fill();
    }
  }
  if (o.brush) {
    ctx.beginPath();
    ctx.arc(o.brush.x, o.brush.y, o.brush.r, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = px * 1.5;
    ctx.setLineDash([px * 4, px * 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (o.brush.core && o.brush.core > 0.05) {
      ctx.beginPath();
      ctx.arc(o.brush.x, o.brush.y, o.brush.r * o.brush.core, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = px;
      ctx.stroke();
    }
  }
  ctx.restore();

  // Texto e marcadores em pixels de tela (tamanho fixo ao dar zoom).
  // Níveis de detalhe: 1 = sem zoom (só estados), depois capitais e grandes
  // formações, depois cidades, ícones e rios, e o resto pelos limites de cada um.
  const rel = o.zoomLevel ?? Infinity;
  // (O mapa abre em 150%: ainda só os estados.)
  const L1 = rel >= 2;
  const L2 = rel >= 2.8;
  const L3 = rel >= 4;
  const toS = (x: number, y: number) => [x * view.s + view.x, y * view.s + view.y] as const;
  // Retângulos já ocupados por texto (nomes de reinos primeiro, depois cidades).
  const free = (x: number, y: number, w: number, h: number) =>
    placed.every(([a, b, c, d]) => x > c || x + w < a || y > d || y + h < b);
  if (layers.rotulos && layers.estradas && view.s > 4 && L3) {
    // Nome das rodovias geradas, no meio delas, quando o mapa está bem aproximado.
    for (const r of vectors.namedRoads) {
      if (r.type !== "principal" || r.points.length < 12) continue;
      const m = Math.floor(r.points.length / 2);
      const a = r.points[m - 3]!;
      const b = r.points[m + 3]!;
      let angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (angle > Math.PI / 2) angle -= Math.PI;
      if (angle < -Math.PI / 2) angle += Math.PI;
      const [sx, sy] = toS(r.points[m]![0], r.points[m]![1]);
      if (!free(sx - 40, sy - 10, 80, 12)) continue;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle);
      ctx.font = `italic 600 10.5px ${T.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = 3;
      ctx.strokeStyle = T.halo;
      ctx.strokeText(r.name, 0, -3);
      ctx.fillStyle = T.text2;
      ctx.fillText(r.name, 0, -3);
      ctx.restore();
    }
  }
  if (layers.rotulos && layers.estradas) {
    // Nome da rota no meio dela, seguindo a direção do traço.
    for (const r of vectors.routes) {
      if (r.length * view.s < 90 || !L1) continue;
      const [sx, sy] = toS(r.mid.x, r.mid.y);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(r.mid.angle);
      ctx.font = `italic 600 11.5px ${T.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = 3;
      ctx.strokeStyle = T.halo;
      ctx.strokeText(r.name, 0, -4);
      ctx.fillStyle = r.type === "maritima" ? T.lake : T.text2;
      ctx.fillText(r.name, 0, -4);
      ctx.restore();
    }
  }
  if (layers.marcadores && o.society && L2) {
    // Marcadores: disco na cor da categoria com o ícone em traço branco, de
    // tamanho fixo na tela (de longe, menores). Ícone próprio do autor: emoji.
    const r = view.s > 6 ? 9 : view.s > 4 ? 7.5 : 6;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const m of o.society.markers) {
      const [sx, sy] = toS(m.x, m.y);
      if (sx < -20 || sy < -20 || sx > size.w + 20 || sy > size.h + 20) continue;
      drawMarkerGlyph(ctx, m, sx, sy, r, MARKER_TYPES[m.type].icon, T.markerBg);
      if (o.selectedMarker === m.key) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = "#e0a52c";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      placed.push([sx - r, sy - r, sx + r, sy + r]);
    }
    for (const m of o.society.markers) {
      if (!layers.rotulos || view.s < 9) break;
      const [sx, sy] = toS(m.x, m.y);
      if (sx < -20 || sy < -20 || sx > size.w + 20 || sy > size.h + 20) continue;
      ctx.font = `italic 500 10.5px ${T.font}`;
      const tw = ctx.measureText(m.name).width;
      if (!free(sx - tw / 2, sy + r + 2, tw, 12)) continue;
      placed.push([sx - tw / 2, sy + r + 2, sx + tw / 2, sy + r + 14]);
      {
        ctx.save();
        ctx.font = `italic 500 10.5px ${T.font}`;
        ctx.textBaseline = "top";
        ctx.lineWidth = 3;
        ctx.strokeStyle = T.halo;
        ctx.strokeText(m.name, sx, sy + r + 2);
        ctx.fillStyle = T.text2;
        ctx.fillText(m.name, sx, sy + r + 2);
        ctx.restore();
      }
    }
  }
  if (layers.rotulos && layers.provincias && o.provinceVectors && view.s > 4.5 && L2) {
    // Nome das províncias (pequeno, em itálico), onde couber.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `italic 500 10.5px ${T.font}`;
    for (const l of o.provinceVectors.labels) {
      if (!l || Math.sqrt(l.area) * view.s < 60) continue;
      const [sx, sy] = toS(l.x, l.y);
      const tw = ctx.measureText(l.name).width;
      if (!free(sx - tw / 2, sy - 6, tw, 12)) continue;
      placed.push([sx - tw / 2, sy - 6, sx + tw / 2, sy + 6]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = T.halo;
      ctx.strokeText(l.name, sx, sy);
      ctx.fillStyle = T.text2;
      ctx.fillText(l.name, sx, sy);
    }
  }
  if (layers.rotulos && layers.rios) {
    // Nome dos lagos (os grandes primeiro; os pequenos só de perto).
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const l of [...vectors.lakeLabels].sort((a, b) => b.area - a.area)) {
      if (Math.sqrt(l.area) * view.s < 14 || !L1 || (!L2 && Math.sqrt(l.area) * view.s < 40))
        continue;
      const [sx, sy] = toS(l.x, l.y);
      ctx.font = `italic 600 11px ${T.font}`;
      const tw = ctx.measureText(l.name).width;
      if (!free(sx - tw / 2, sy - 7, tw, 14)) continue;
      placed.push([sx - tw / 2, sy - 7, sx + tw / 2, sy + 7]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = T.halo;
      ctx.strokeText(l.name, sx, sy);
      ctx.fillStyle = T.lake;
      ctx.fillText(l.name, sx, sy);
    }
  }
  if (layers.rotulos) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Os maiores primeiro; um nome não passa por cima do outro: curvo ao longo do
    // território, senão reto no centro, senão menor (e, sem lugar, ainda assim
    // aparece, menor, para nenhum estado ficar sem nome).
    const order = map.states
      .map((s, k) => ({ s, l: vectors.labels[k] }))
      .filter((x) => !!x.l)
      .sort((a, b) => b.l!.area - a.l!.area);
    for (const { s, l } of order) {
      const [sx, sy] = toS(l!.x, l!.y);
      const fs = Math.max(11, Math.min(30, Math.sqrt(l!.area) * view.s * 0.09));
      const upper = s.name.toUpperCase();
      if (l!.path) {
        const pts = l!.path.map(([x, y]) => toS(x, y) as unknown as [number, number]);
        const ok = textOnPath(ctx, upper, pts, {
          font: `600 ${fs}px ${T.font}`,
          fill: T.state,
          halo: T.halo,
          spacing: fs * 0.45,
          free,
          placed,
        });
        if (ok) continue;
      }
      const straight = (size: number, force: boolean) => {
        ctx.font = `600 ${size}px ${T.font}`;
        const text = upper.split("").join(size > 13 ? " " : "\u2009");
        const tw = ctx.measureText(text).width;
        const box = [sx - tw / 2, sy - size / 2, tw, size] as const;
        if (!force && !free(...box)) return false;
        placed.push([box[0], box[1], box[0] + tw, box[1] + size]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = T.halo;
        ctx.strokeText(text, sx, sy);
        ctx.fillStyle = T.state;
        ctx.fillText(text, sx, sy);
        return true;
      };
      if (!straight(fs, false) && !straight(Math.max(10, fs * 0.72), false))
        straight(Math.max(10, fs * 0.72), true);
    }
  }
  if (layers.rotulos && layers.rios && o.society && view.s > 3.2 && L2) {
    // Nomes dos rios principais, ao longo do curso (o trecho do meio).
    for (const [k, name] of o.society.geography.riverNames) {
      const r = vectors.rivers[k];
      if (!r || r.points.length < 8) continue;
      const a = Math.floor(r.points.length * 0.08);
      const b = Math.ceil(r.points.length * 0.95);
      const pts = r.points.slice(a, b).map(([x, y]) => toS(x, y) as unknown as [number, number]);
      const onScreen = pts.some(([x, y]) => x > 0 && y > 0 && x < size.w && y < size.h);
      if (!onScreen) continue;
      textOnPath(ctx, name, pts, {
        font: `italic 600 ${view.s > 9 ? 11.5 : 10}px ${T.font}`,
        fill: o.style === "satelite" ? "#cfe6ff" : T.lake,
        halo: o.style === "satelite" ? "rgba(8,20,32,0.75)" : T.halo,
        spacing: 0.6,
        offset: -6,
        smooth: 10,
        maxTurn: 0.8,
        free,
        placed,
      });
    }
  }
  if (layers.rotulos && layers.geografia !== false && o.society) {
    // Formações geográficas: água em azul, terra em marrom; as grandes primeiro.
    const feats = [...o.society.geography.features].sort((a, b) => b.size - a.size);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const f of feats) {
      const span = Math.sqrt(f.size) * view.s;
      const small =
        f.kind === "cabo" ||
        f.kind === "falesia" ||
        f.kind === "istmo" ||
        f.kind === "delta" ||
        f.kind === "estreito" ||
        f.kind === "baia" ||
        f.kind === "fiorde";
      // Menos nomes de uma vez: os detalhes do litoral só bem de perto; ilhas e
      // penínsulas a meia distância; serras, desertos e golfos sempre que couberem.
      const medium = f.kind === "peninsula" || f.kind === "ilha" || f.kind === "planalto";
      if (small ? view.s < 8 || span < 12 : medium ? view.s < 4.5 || span < 30 : span < 30)
        continue;
      if (!L1 || (!L2 && (small || medium)) || (!L3 && small)) continue;
      const water = FEATURE_KINDS[f.kind].water;
      const big =
        f.kind === "cordilheira" ||
        f.kind === "deserto" ||
        f.kind === "golfo" ||
        f.kind === "planalto";
      const fs = big ? Math.max(10, Math.min(17, span * 0.12)) : 10.5;
      const text =
        big && f.kind !== "golfo" ? f.name.toUpperCase().split("").join("\u2009") : f.name;
      ctx.font = `italic ${big ? 600 : 500} ${fs}px ${T.font}`;
      const tw = ctx.measureText(text).width;
      const [sx, sy] = toS(f.x, f.y);
      if (f.angle) {
        // Inclinado ao longo da cordilheira: confere a área pelo retângulo que o contém.
        const c = Math.abs(Math.cos(f.angle));
        const si = Math.abs(Math.sin(f.angle));
        const bw = tw * c + fs * si;
        const bh = tw * si + fs * c;
        if (!free(sx - bw / 2, sy - bh / 2, bw, bh)) continue;
        placed.push([sx - bw / 2, sy - bh / 2, sx + bw / 2, sy + bh / 2]);
      } else {
        if (!free(sx - tw / 2, sy - fs / 2, tw, fs)) continue;
        placed.push([sx - tw / 2, sy - fs / 2, sx + tw / 2, sy + fs / 2]);
      }
      ctx.save();
      ctx.translate(sx, sy);
      // Texto sempre de pé (nunca de cabeça para baixo).
      let a = f.angle;
      if (a > Math.PI / 2) a -= Math.PI;
      if (a < -Math.PI / 2) a += Math.PI;
      if (a) ctx.rotate(a);
      ctx.lineWidth = 3;
      ctx.strokeStyle = T.halo;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = water ? T.lake : f.kind === "deserto" ? "#8a5a1e" : T.text2;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }
  if (layers.cidades) {
    // Rótulos que não se sobrepõem: capitais primeiro, depois as maiores.
    const pop = (b: Burg) => o.meta.get(b.id)?.population ?? 0;
    const ordered = [...map.burgs].sort(
      (a, b) => Number(o.capitals.has(b.id)) - Number(o.capitals.has(a.id)) || pop(b) - pop(a),
    );
    for (const b of ordered) {
      const [sx, sy] = toS(b.x, b.y);
      if (sx < -50 || sy < -50 || sx > size.w + 50 || sy > size.h + 50) continue;
      const cap = o.capitals.has(b.id);
      const sel = o.selectedBurg === b.id;
      // Sem zoom, nenhuma cidade; depois as capitais; as outras um pouco mais perto.
      if (!sel && (!L1 || (!cap && !L2))) continue;
      const meta = o.meta.get(b.id);
      const r = dotRadius(meta?.population ?? 500, cap);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = cap ? T.cityDark : T.cityLight;
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = cap ? T.cityLight : T.cityDark;
      ctx.stroke();
      if (cap) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 2.6, 0, Math.PI * 2);
        ctx.strokeStyle = T.cityDark;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (meta?.port && view.s > 2.4) anchor(ctx, sx - r - 6, sy + 3);
      if (sel) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 7, 0, Math.PI * 2);
        ctx.strokeStyle = "#e0a52c";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      const big = (meta?.population ?? 0) >= 5000;
      if (layers.rotulos && (cap || sel || (L3 && view.s > 3.2) || (big && L2 && view.s > 2.2))) {
        ctx.font = `${cap ? "700 13px" : big ? "600 12px" : "500 11.5px"} ${T.font}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const tw = ctx.measureText(b.name).width;
        // Tenta à direita, depois à esquerda e embaixo do marcador.
        const spots: [number, number][] = [
          [sx + r + 4, sy - 6],
          [sx - r - 6 - tw, sy - 6],
          [sx - tw / 2, sy + r + 9],
        ];
        const spot = spots.find(([x, y]) => free(x, y - 7, tw + 2, 14)) ?? (sel ? spots[0] : null);
        if (!spot) continue;
        const [lx, ly] = spot;
        placed.push([lx, ly - 7, lx + tw + 2, ly + 7]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = T.halo;
        ctx.strokeText(b.name, lx, ly);
        ctx.fillStyle = T.text;
        ctx.fillText(b.name, lx, ly);
      }
    }
  }
  if (o.furniture) {
    scaleBar(ctx, view, size, kmPerCell(o.map));
    compass(ctx, size.w - 50, o.compassY ?? 100, 26);
  }
}

/** Máscara de um estado: um pixel por célula, para destacar a área dele. */
export function stateMask(derived: Derived, k: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = COLS;
  c.height = ROWS;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(COLS, ROWS);
  for (let i = 0; i < COLS * ROWS; i++) {
    if (derived.owner[i] !== k) continue;
    img.data[i * 4] = 255;
    img.data[i * 4 + 1] = 250;
    img.data[i * 4 + 2] = 235;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
