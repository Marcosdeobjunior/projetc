/*
 * Formações geográficas do mapa-múndi, achadas no relevo e no clima já
 * derivados (como um geógrafo leria um mapa físico) e batizadas no idioma do
 * povo do lugar:
 *
 * - relevo: cordilheiras (cristas altas e contínuas), planaltos (terra alta e
 *   plana) e geleiras (mantos de gelo);
 * - desertos, com a causa: subtropical (o ar que desce seco por volta de 30°),
 *   sombra de chuva (atrás de uma serra, contra o vento predominante),
 *   continental (longe do mar), costeiro (costa oeste fria) ou polar;
 * - costa: penínsulas, istmos, ilhas e arquipélagos; baías, golfos, estreitos,
 *   fiordes (baías estreitas entre montanhas, em latitudes altas) e deltas;
 * - vulcões onde a geologia os põe: arcos vulcânicos junto a fossas (serras
 *   costeiras ao lado de mar fundo, onde uma placa mergulha sob a outra) e
 *   pontos quentes (ilhas isoladas no meio do oceano, como o Havaí).
 */
import { COLS, ROWS, SEA, dCol, type Derived, type WorldMap } from "./worldgen";

export type FeatureKind =
  | "cordilheira"
  | "planalto"
  | "meseta"
  | "deserto"
  | "geleira"
  | "peninsula"
  | "cabo"
  | "falesia"
  | "istmo"
  | "ilha"
  | "arquipelago"
  | "baia"
  | "golfo"
  | "estreito"
  | "fiorde"
  | "delta";

export const FEATURE_KINDS: Record<FeatureKind, { label: string; water: boolean }> = {
  cordilheira: { label: "Cordilheira", water: false },
  planalto: { label: "Planalto", water: false },
  meseta: { label: "Meseta", water: false },
  deserto: { label: "Deserto", water: false },
  geleira: { label: "Geleira", water: false },
  peninsula: { label: "Península", water: false },
  cabo: { label: "Cabo", water: false },
  falesia: { label: "Falésia", water: false },
  istmo: { label: "Istmo", water: false },
  ilha: { label: "Ilha", water: false },
  arquipelago: { label: "Arquipélago", water: false },
  baia: { label: "Baía", water: true },
  golfo: { label: "Golfo", water: true },
  estreito: { label: "Estreito", water: true },
  fiorde: { label: "Fiorde", water: true },
  delta: { label: "Delta", water: false },
};

export interface GeoFeature {
  kind: FeatureKind;
  name: string;
  /** Onde vai o nome (em células). */
  x: number;
  y: number;
  /** Inclinação do nome (radianos), ao longo da forma (cordilheiras). */
  angle: number;
  /** Tamanho em células (decide a partir de que zoom o nome aparece). */
  size: number;
  /** Uma frase sobre como a formação surgiu. */
  legend: string;
}

export interface Volcano {
  cell: number;
  kind: "arco" | "ponto-quente";
}

export interface Geography {
  features: GeoFeature[];
  /** Nome dos rios principais (índice em `d.rivers` → nome). */
  riverNames: Map<number, string>;
  /** Formação de cada célula (índice em `features`) ou −1. */
  featureAt: Int16Array;
  volcanoes: Volcano[];
}

const N = COLS * ROWS;
const N8: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
/** 16 direções para os "raios" que medem quanto a terra cerca um ponto. */
const RAYS: [number, number][] = Array.from({ length: 16 }, (_, k) => {
  const a = (k / 16) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)];
});

/** Passos inteiros de cada raio (até 16 células). */
const RAY_STEPS: [number, number][][] = RAYS.map(([dx, dy]) =>
  Array.from({ length: 16 }, (_, s) => [Math.round(dx * (s + 1)), Math.round(dy * (s + 1))]),
);

const xOf = (c: number) => c % COLS;
const yOf = (c: number) => (c / COLS) | 0;
const latOf = (y: number) => 90 - ((y + 0.5) / ROWS) * 180;
const at = (x: number, y: number) => {
  const yy = Math.round(y);
  if (yy < 0 || yy >= ROWS) return -1;
  return yy * COLS + ((((Math.round(x) % COLS) + COLS) % COLS) | 0);
};

/** Componentes conexos (8 vizinhos, dando a volta na longitude) das células que passam no teste. */
function components(test0: (c: number) => boolean): number[][] {
  // Cada célula é testada uma vez só (o teste pode ser caro).
  const memo = new Int8Array(N).fill(-1);
  const test = (c: number) => (memo[c]! >= 0 ? memo[c] === 1 : (memo[c] = test0(c) ? 1 : 0) === 1);
  const seen = new Uint8Array(N);
  const out: number[][] = [];
  for (let s = 0; s < N; s++) {
    if (seen[s] || !test(s)) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      comp.push(c);
      const x = xOf(c);
      const y = yOf(c);
      for (const [dx, dy] of N8) {
        const yy = y + dy;
        if (yy < 0 || yy >= ROWS) continue;
        const j = yy * COLS + ((x + dx + COLS) % COLS);
        if (!seen[j] && test(j)) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    out.push(comp);
  }
  return out;
}

/** Centro (dando a volta na longitude) e direção principal de um grupo de células. */
function shape(cells: number[]): { x: number; y: number; angle: number; long: number } {
  const x0 = xOf(cells[0]!);
  let sx = 0;
  let sy = 0;
  for (const c of cells) {
    sx += x0 + dCol(xOf(c), x0);
    sy += yOf(c);
  }
  const mx = sx / cells.length;
  const my = sy / cells.length;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const c of cells) {
    const dx = x0 + dCol(xOf(c), x0) - mx;
    const dy = yOf(c) - my;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const tr = (xx + yy) / cells.length;
  const det = (xx * yy - xy * xy) / cells.length ** 2;
  const l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l2 = Math.max(1e-6, tr - l1);
  return { x: (((mx % COLS) + COLS) % COLS) + 0.5, y: my + 0.5, angle, long: Math.sqrt(l1 / l2) };
}

/**
 * A célula do grupo mais perto do centro (o nome fica sobre a formação, não fora
 * dela). Com `inland` (distância até a água de cada célula), prefere células
 * longe da água: o nome de uma península não fica por cima do mar ou do lago ao lado.
 */
function anchor(cells: number[], s: { x: number; y: number }, inland?: Uint8Array): number {
  let best = cells[0]!;
  let bd = Infinity;
  for (const c of cells) {
    const d =
      Math.hypot(dCol(xOf(c) + 0.5, s.x), yOf(c) + 0.5 - s.y) -
      (inland ? Math.min(inland[c]!, 4) * 1.5 : 0);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

export function deriveGeography(
  map: WorldMap,
  d: Derived,
  /** Nome no idioma do povo da célula. */
  nameAt: (cell: number, salt: number) => string,
): Geography {
  const h = map.heights;
  const e = (c: number) => Math.max(0, (h[c]! - SEA) / 127);
  const land = d.land;
  const sea = (c: number) => c >= 0 && !land[c] && d.lake[c]! < 0;
  const features: GeoFeature[] = [];
  // Distância de cada célula de terra até a água (mar ou lago), até 6.
  const inland = new Uint8Array(N).fill(6);
  {
    let q: number[] = [];
    for (let c = 0; c < N; c++)
      if (!land[c]) {
        inland[c] = 0;
        q.push(c);
      }
    for (let k = 1; k < 6 && q.length; k++) {
      const next: number[] = [];
      for (const c of q)
        for (const [dx, dy] of N8) {
          const y = yOf(c) + dy;
          if (y < 0 || y >= ROWS) continue;
          const j = y * COLS + ((xOf(c) + dx + COLS) % COLS);
          if (inland[j]! > k) {
            inland[j] = k;
            next.push(j);
          }
        }
      q = next;
    }
  }
  const featureAt = new Int16Array(N).fill(-1);
  const add = (
    kind: FeatureKind,
    cells: number[],
    name: string,
    legend: string,
    own = true,
  ): GeoFeature => {
    const s = shape(cells);
    const c = anchor(cells, s, FEATURE_KINDS[kind].water ? undefined : inland);
    const f: GeoFeature = {
      kind,
      name,
      x: kind === "cordilheira" ? s.x : xOf(c) + 0.5,
      y: kind === "cordilheira" ? s.y : yOf(c) + 0.5,
      angle: kind === "cordilheira" && s.long > 1.6 ? s.angle : 0,
      size: cells.length,
      legend,
    };
    const k = features.push(f) - 1;
    if (own) for (const cell of cells) if (featureAt[cell]! < 0) featureAt[cell] = k;
    return f;
  };
  // Quanto da volta (16 raios) encontra o que se procura até `len` células.
  const surround = (c: number, len: number, hit: (j: number) => boolean) => {
    const x = xOf(c);
    const y = yOf(c);
    let n = 0;
    for (let r = 0; r < RAY_STEPS.length; r++) {
      const steps = RAY_STEPS[r]!;
      for (let s = 0; s < len && s < steps.length; s++) {
        const yy = y + steps[s]![1];
        if (yy < 0 || yy >= ROWS) break;
        const j = yy * COLS + ((x + steps[s]![0] + COLS) % COLS);
        if (hit(j)) {
          n++;
          break;
        }
      }
    }
    return n / RAY_STEPS.length;
  };
  // Distância (em células) até `hit` numa direção, até `len`.
  const reach = (c: number, dx: number, dy: number, len: number, hit: (j: number) => boolean) => {
    for (let s = 1; s <= len; s++) {
      const j = at(xOf(c) + dx * s, yOf(c) + dy * s);
      if (j < 0) return Infinity;
      if (hit(j)) return s;
    }
    return Infinity;
  };

  // Distância do mar até a terra (até 15 células): só a água perto da costa é medida.
  const seaDist = new Uint8Array(N).fill(255);
  {
    const q: number[] = [];
    for (let c = 0; c < N; c++)
      if (land[c]) {
        seaDist[c] = 0;
        q.push(c);
      }
    for (let k = 0; k < q.length; k++) {
      const c = q[k]!;
      if (seaDist[c]! >= 15) continue;
      const x = xOf(c);
      const y = yOf(c);
      for (const [dx, dy] of N8) {
        const j = at(x + dx, y + dy);
        if (j >= 0 && seaDist[j] === 255) {
          seaDist[j] = seaDist[c]! + 1;
          q.push(j);
        }
      }
    }
  }
  // Massas de terra (para separar continentes de ilhas).
  const landComps = components((c) => !!land[c]);
  const compOf = new Int32Array(N).fill(-1);
  landComps.forEach((cells, k) => cells.forEach((c) => (compOf[c] = k)));
  const big = (c: number) => compOf[c]! >= 0 && landComps[compOf[c]!]!.length >= 400;

  /* ---------- Relevo ---------- */
  for (const cells of components((c) => !!land[c] && e(c) >= 0.42)) {
    if (cells.length < 22) continue;
    const top = cells.reduce((a, c) => (h[c]! > h[a]! ? c : a));
    const metres = Math.round(e(top) ** 1.6 * 5200);
    const coastal = cells.some((c) => d.coastDist[c]! <= 3);
    const name = nameAt(top, 11);
    const word = cells.length >= 110 ? "Cordilheira" : cells.length >= 45 ? "Montes" : "Serra";
    add(
      "cordilheira",
      cells,
      word === "Montes" ? `Montes ${name}` : `${word} de ${name}`,
      (coastal
        ? "Dobrada pelo choque de placas junto à costa (como os Andes)"
        : "Erguida no interior pelo choque de dois blocos de continente (como o Himalaia)") +
        `; o ponto mais alto passa de ${metres.toLocaleString("pt-BR")} m.`,
    );
  }
  for (const cells of components((c) => {
    if (!land[c] || e(c) < 0.2 || e(c) >= 0.42) return false;
    const x = xOf(c);
    const y = yOf(c);
    for (const [dx, dy] of N8) {
      const j = at(x + dx, y + dy);
      if (j >= 0 && Math.abs(h[j]! - h[c]!) > 4) return false;
    }
    return true;
  })) {
    if (cells.length < 60) continue;
    add(
      "planalto",
      cells,
      `Planalto de ${nameAt(cells[0]!, 12)}`,
      "Terra alta e quase plana, gasta pela erosão ao longo de milhões de anos; rios descem dela em degraus.",
    );
  }
  // Mesetas: topo plano e alto, pequeno, com encostas íngremes em volta.
  for (const cells of components((c) => {
    if (!land[c] || e(c) < 0.26 || featureAt[c]! >= 0) return false;
    const x = xOf(c);
    const y = yOf(c);
    for (const [dx, dy] of N8) {
      const j = at(x + dx, y + dy);
      if (j >= 0 && h[j]! - h[c]! > 3) return false;
    }
    return true;
  })) {
    if (cells.length < 6 || cells.length > 70) continue;
    const inside = new Set(cells);
    let edge = 0;
    let steep = 0;
    for (const c of cells)
      for (const [dx, dy] of N8) {
        const j = at(xOf(c) + dx, yOf(c) + dy);
        if (j < 0 || inside.has(j)) continue;
        edge++;
        if (h[c]! - h[j]! > 5) steep++;
      }
    if (!edge || steep / edge < 0.5) continue;
    add(
      "meseta",
      cells,
      `Meseta de ${nameAt(cells[0]!, 23)}`,
      "Morro de topo plano e paredes a pique: a rocha dura de cima protegeu o resto da erosão.",
    );
  }
  for (const cells of components((c) => !!land[c] && d.biome[c] === 11)) {
    if (cells.length < 35) continue;
    const s = shape(cells);
    const polar = Math.abs(latOf(s.y)) > 60;
    add(
      "geleira",
      cells,
      polar ? `Manto de gelo de ${nameAt(cells[0]!, 13)}` : `Geleira de ${nameAt(cells[0]!, 13)}`,
      polar
        ? "Gelo acumulado por milênios; desliza devagar até o mar, onde se parte em icebergs."
        : "Rio de gelo que desce das montanhas e cava vales em forma de U.",
    );
  }

  /* ---------- Desertos ---------- */
  // Vento predominante pela faixa de latitude: alísios (de leste) até 30°,
  // ventos de oeste até 60°, de leste de novo perto dos polos.
  const windFrom = (lat: number) => (Math.abs(lat) < 30 || Math.abs(lat) > 60 ? 1 : -1);
  for (const cells of components((c) => !!land[c] && (d.biome[c] === 1 || d.biome[c] === 2))) {
    if (cells.length < 35) continue;
    const s = shape(cells);
    const c0 = anchor(cells, s);
    const lat = latOf(s.y);
    const cold = d.biome[c0] === 2 || d.tempC[c0]! < 5;
    const meanCoast = cells.reduce((a, c) => a + d.coastDist[c]!, 0) / cells.length;
    // Serra alta contra o vento (até 12 células na direção de onde ele vem)?
    const dir = windFrom(lat);
    const shadow = cells.some(
      (c) => reach(c, dir, 0, 12, (j) => !!land[j] && e(j) >= 0.45) < Infinity,
    );
    const westCoast =
      Math.abs(lat) > 12 &&
      Math.abs(lat) < 32 &&
      cells.filter((c) => reach(c, -1, 0, 3, sea) < Infinity).length > cells.length * 0.08;
    const [type, legend] =
      Math.abs(lat) > 60
        ? [
            "polar",
            "Frio e seco: quase não chove, a pouca neve não derrete e o vento varre o chão.",
          ]
        : westCoast && !cold
          ? [
              "costeiro",
              "Uma corrente fria passa rente à costa: o ar esfria por baixo, forma neblina e não chove (como o Atacama).",
            ]
          : shadow
            ? [
                "de sombra de chuva",
                "As serras ao lado barram o vento úmido: a chuva cai do outro lado e aqui chega só ar seco.",
              ]
            : Math.abs(lat) >= 14 && Math.abs(lat) <= 36 && !cold
              ? [
                  "subtropical",
                  "Por volta de 30° o ar que subiu no equador desce seco e quente: céu limpo quase o ano todo (como o Saara).",
                ]
              : meanCoast > 12
                ? [
                    "continental",
                    "Tão longe do mar que a umidade chega gasta: verões quentes, invernos gelados (como o Gobi).",
                  ]
                : [
                    cold ? "frio" : "quente",
                    "Pouca chuva e muita evaporação: dunas, pedras e oásis raros.",
                  ];
    add("deserto", cells, `Deserto de ${nameAt(c0, 14)}`, `Deserto ${type}. ${legend}`);
  }

  /* ---------- Costa: terra ---------- */
  for (const cells of landComps) {
    if (cells.length >= 8 && cells.length < 250) {
      const s = shape(cells);
      const c0 = anchor(cells, s);
      const hot = cells.length <= 60 && distToBig(c0) > 12;
      add(
        "ilha",
        cells,
        `Ilha de ${nameAt(c0, 15)}`,
        hot
          ? "Ilha vulcânica no meio do oceano, erguida por uma pluma de magma que sobe do manto."
          : "Ilha da plataforma do continente, separada dele quando o mar subiu.",
      );
    }
  }
  // Arquipélagos: três ou mais ilhas próximas umas das outras.
  {
    const small = landComps.map((cells, k) => ({ cells, k })).filter((g) => g.cells.length < 250);
    const centers = small.map((g) => {
      const s = shape(g.cells);
      return { ...g, x: s.x, y: s.y };
    });
    const group = new Int32Array(centers.length).fill(-1);
    let ng = 0;
    for (let i = 0; i < centers.length; i++) {
      if (group[i]! >= 0) continue;
      group[i] = ng;
      const stack = [i];
      while (stack.length) {
        const a = centers[stack.pop()!]!;
        for (let j = 0; j < centers.length; j++)
          if (group[j]! < 0 && Math.hypot(dCol(a.x, centers[j]!.x), a.y - centers[j]!.y) < 10) {
            group[j] = ng;
            stack.push(j);
          }
      }
      ng++;
    }
    for (let g = 0; g < ng; g++) {
      const members = centers.filter((_, i) => group[i] === g);
      if (members.length < 3) continue;
      const cells = members.flatMap((m) => m.cells);
      add(
        "arquipelago",
        cells,
        `Arquipélago de ${nameAt(cells[0]!, 16)}`,
        "Rosário de ilhas: cumes de uma cordilheira submersa ou de vulcões em fila.",
        false,
      );
    }
  }
  function distToBig(c: number): number {
    let best = Infinity;
    for (const [dx, dy] of RAYS) {
      const r = reach(c, dx, dy, 14, (j) => big(j));
      if (r < best) best = r;
    }
    return best;
  }
  // Penínsulas: pontas de continente cercadas de mar.
  for (const cells of components(
    (c) => big(c) && d.coastDist[c]! <= 5 && surround(c, 9, sea) >= 0.56,
  )) {
    if (cells.length < 18) continue;
    add(
      "peninsula",
      cells,
      `Península de ${nameAt(cells[0]!, 17)}`,
      "Terra que avança mar adentro, presa ao continente por um lado só.",
    );
  }
  // Cabos: pontas de terra que avançam no mar (só as mais marcadas).
  {
    const tips = components((c) => big(c) && d.coastDist[c]! <= 1 && surround(c, 4, sea) >= 0.6)
      .filter((cells) => cells.length <= 8)
      .map((cells) => ({ cells, k: surround(cells[0]!, 6, sea) }))
      .sort((a, b) => b.k - a.k)
      .slice(0, 14);
    for (const { cells } of tips)
      add(
        "cabo",
        cells,
        `Cabo ${nameAt(cells[0]!, 24)}`,
        "Ponta de terra que avança para o mar; ventos fortes, ondas bravas e, quase sempre, um farol.",
      );
  }
  // Falésias: terra alta caindo direto no mar.
  for (const cells of components((c) => {
    if (!land[c] || e(c) < 0.22) return false;
    const x = xOf(c);
    const y = yOf(c);
    return N8.some(([dx, dy]) => sea(at(x + dx, y + dy)));
  })) {
    if (cells.length < 3) continue;
    add(
      "falesia",
      cells,
      `Falésias de ${nameAt(cells[0]!, 25)}`,
      "Paredões de rocha que caem direto no mar, roídos pelas ondas ano após ano.",
    );
  }
  // Istmos: faixa estreita de terra com mar dos dois lados, ligando duas terras.
  const narrowLand = (c: number) => {
    if (!land[c] || !big(c)) return false;
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ] as const) {
      const a = reach(c, dx, dy, 3, sea);
      const b = reach(c, -dx, -dy, 3, sea);
      if (a + b > 5) continue;
      const l1 = reach(c, -dy, dx, 6, (j) => !land[j]);
      const l2 = reach(c, dy, -dx, 6, (j) => !land[j]);
      if (l1 === Infinity && l2 === Infinity) return true;
    }
    return false;
  };
  for (const cells of components(narrowLand)) {
    if (cells.length < 2) continue;
    add(
      "istmo",
      cells,
      `Istmo de ${nameAt(cells[0]!, 18)}`,
      "Faixa estreita de terra entre dois mares; passagem disputada por quem anda e por quem navega.",
    );
  }

  /* ---------- Costa: água ---------- */
  const isLand = (j: number) => land[j] === 1;
  // Versão grossa para distâncias longas: 8 raios, de 2 em 2 células (até 14).
  const surroundCoarse = (c: number) => {
    const x = xOf(c);
    const y = yOf(c);
    let n = 0;
    for (let r = 0; r < RAY_STEPS.length; r += 2) {
      const steps = RAY_STEPS[r]!;
      for (let s = 1; s < 14; s += 2) {
        const yy = y + steps[s]![1];
        if (yy < 0 || yy >= ROWS) break;
        if (land[yy * COLS + ((x + steps[s]![0] + COLS) % COLS)] === 1) {
          n++;
          break;
        }
      }
    }
    return n / 8;
  };
  const enclosed = new Float32Array(N);
  const enclosedWide = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    if (!sea(c) || seaDist[c]! > 10) continue;
    if (seaDist[c]! <= 4) enclosed[c] = surround(c, 5, isLand);
    enclosedWide[c] = surroundCoarse(c);
  }
  const mountainsNear = (c: number) => {
    for (const [dx, dy] of RAYS)
      if (reach(c, dx, dy, 3, (j) => e(j) >= 0.3) < Infinity) return true;
    return false;
  };
  for (const cells of components((c) => sea(c) && enclosedWide[c]! >= 0.62)) {
    if (cells.length < 30) continue;
    const s = shape(cells);
    const c0 = anchor(cells, s);
    add(
      "golfo",
      cells,
      `Golfo de ${nameAt(c0, 19)}`,
      "Mar largo e abrigado, cercado de terra por quase todos os lados; águas mais quentes e calmas.",
    );
  }
  for (const cells of components((c) => sea(c) && enclosed[c]! >= 0.6 && featureAt[c]! < 0)) {
    if (cells.length < 3 || cells.length > 90) continue;
    const s = shape(cells);
    const c0 = anchor(cells, s);
    const lat = Math.abs(latOf(s.y));
    const fjord = lat > 48 && cells.some(mountainsNear);
    add(
      fjord ? "fiorde" : "baia",
      cells,
      fjord ? `Fiorde de ${nameAt(c0, 20)}` : `Baía de ${nameAt(c0, 20)}`,
      fjord
        ? "Vale cavado por uma geleira e invadido pelo mar: paredões altos e água muito funda."
        : "Recorte da costa onde o mar entra e fica calmo; bom abrigo para barcos.",
    );
  }
  // Estreitos: passagem de mar entre duas terras, aberta nas pontas.
  const narrowSea = (c: number) => {
    if (!sea(c)) return false;
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ] as const) {
      const a = reach(c, dx, dy, 3, (j) => !!land[j]);
      const b = reach(c, -dx, -dy, 3, (j) => !!land[j]);
      if (a + b > 5) continue;
      const w1 = reach(c, -dy, dx, 5, (j) => !!land[j]);
      const w2 = reach(c, dy, -dx, 5, (j) => !!land[j]);
      if (w1 === Infinity && w2 === Infinity) return true;
    }
    return false;
  };
  for (const cells of components(narrowSea)) {
    if (cells.length < 2 || cells.length > 60) continue;
    add(
      "estreito",
      cells,
      `Estreito de ${nameAt(cells[0]!, 21)}`,
      "Passagem apertada entre duas terras; correntes fortes e rota obrigatória dos navios.",
    );
  }
  // Deltas: rios grandes que chegam ao mar em terra plana.
  {
    const mouths = d.rivers
      .filter((r) => r.mouth && r.cells.length > 8)
      .map((r) => ({ r, last: r.cells[r.cells.length - 1]! }))
      .filter(({ last }) => e(last) < 0.06 && d.flux[last]! >= d.riverMin * 6)
      .sort((a, b) => d.flux[b.last]! - d.flux[a.last]!)
      .slice(0, 6);
    for (const { last } of mouths) {
      const cells = [last];
      const x = xOf(last);
      const y = yOf(last);
      for (const [dx, dy] of N8) {
        const j = at(x + dx, y + dy);
        if (j >= 0 && land[j] && e(j) < 0.08) cells.push(j);
      }
      add(
        "delta",
        cells,
        `Delta de ${nameAt(last, 22)}`,
        "O rio perde força ao chegar ao mar, deixa a lama que trazia e se abre em braços: terra fértil e cheia de aves.",
      );
    }
  }

  /* ---------- Vulcões ---------- */
  const volcanoes: Volcano[] = [];
  // Arco vulcânico: pico de serra costeira com mar fundo perto (a fossa).
  for (let c = 0; c < N; c++) {
    if (!land[c] || e(c) < 0.38 || d.coastDist[c]! > 5) continue;
    const x = xOf(c);
    const y = yOf(c);
    let peak = true;
    for (const [dx, dy] of N8) {
      const j = at(x + dx, y + dy);
      if (j >= 0 && h[j]! > h[c]!) peak = false;
    }
    if (!peak) continue;
    const deep = RAYS.some(
      ([dx, dy]) => reach(c, dx, dy, 9, (j) => sea(j) && h[j]! < SEA - 50) < Infinity,
    );
    if (deep) volcanoes.push({ cell: c, kind: "arco" });
  }
  // Ponto quente: o ponto mais alto de ilhas pequenas longe dos continentes.
  for (const cells of landComps) {
    if (cells.length > 60) continue;
    const top = cells.reduce((a, c) => (h[c]! > h[a]! ? c : a));
    if (distToBig(top) > 12) volcanoes.push({ cell: top, kind: "ponto-quente" });
  }
  // Rios: os mais longos e caudalosos ganham nome (no idioma do povo da nascente).
  const riverNames = new Map<number, string>();
  d.rivers
    .map((r, k) => ({
      k,
      r,
      score: r.cells.length * Math.sqrt(d.flux[r.cells[r.cells.length - 1]!]!),
    }))
    .filter(({ r }) => r.cells.length >= 10)
    .sort((a, b) => b.score - a.score)
    .slice(0, 60)
    .forEach(({ k, r }) => riverNames.set(k, `Rio ${nameAt(r.cells[0]!, 26)}`));
  return { features, featureAt, volcanoes, riverNames };
}
