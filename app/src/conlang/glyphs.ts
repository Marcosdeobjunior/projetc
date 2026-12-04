/*
 * Desenho dos símbolos inventados, um gerador por estilo. Cada um monta o
 * símbolo com peças que seguem as regras do estilo (runas presas à haste,
 * cursiva numa linha de base, ideogramas em blocos), para a escrita ter cara
 * de sistema e não de rabisco. Tudo num quadrado de 0 a 100.
 */
import type { GlyphStyle } from "./language";

export interface Stroke {
  d: string;
  /** Forma cheia (cunha, ponto) em vez de traço. */
  fill?: boolean;
}

export type R = () => number;
type Pt = [number, number];

export const one = <T>(list: readonly T[], r: R): T => list[Math.floor(r() * list.length)]!;
const k = (v: number) => Math.round(Math.max(4, Math.min(96, v)));
export const line = (x1: number, y1: number, x2: number, y2: number): Stroke => ({
  d: `M${k(x1)} ${k(y1)}L${k(x2)} ${k(y2)}`,
});
export const poly = (pts: Pt[], fill = false): Stroke => ({
  d: "M" + pts.map(([x, y]) => `${k(x)} ${k(y)}`).join("L") + (fill ? "Z" : ""),
  fill,
});
export const circle = (cx: number, cy: number, r: number, fill = false): Stroke => ({
  d: `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`,
  fill,
});

// --- Rúnico ---

/**
 * Runas: uma haste vertical (ou duas) com galhos em diagonal presos nela;
 * nada na horizontal, que racharia ao entalhar na madeira. Algumas runas
 * não têm haste (losango, ângulo, X).
 */
function runic(r: R, complexity: number): Stroke[] {
  if (complexity === 0 && r() < 0.14) {
    const flip = r() < 0.5 ? -1 : 1;
    switch (Math.floor(r() * 5)) {
      case 0: // ângulo ‹
        return [
          poly([
            [50 + flip * 22, 18],
            [50 - flip * 22, 50],
            [50 + flip * 22, 82],
          ]),
        ];
      case 1: // X
        return [line(24, 14, 76, 86), line(76, 14, 24, 86)];
      case 2: // losango com pernas cruzadas
        return [
          poly([
            [50, 8],
            [76, 34],
            [50, 60],
            [24, 34],
            [50, 8],
          ]),
          line(50, 60, 26, 92),
          line(50, 60, 74, 92),
        ];
      case 3: // losango pequeno
        return [
          poly([
            [50, 22],
            [76, 50],
            [50, 78],
            [24, 50],
            [50, 22],
          ]),
        ];
      default: // dois ângulos
        return [
          poly([
            [30, 14],
            [62, 36],
            [30, 58],
          ]),
          poly([
            [30, 50],
            [62, 72],
            [30, 92],
          ]),
        ];
    }
  }
  const two = r() < 0.2;
  const staves = two ? [30, 70] : [50];
  const out = staves.map((x) => line(x, 8, x, 92));
  if (two) {
    // Como ᛗ e ᛞ: diagonais ligando as hastes.
    const kind = Math.floor(r() * 3);
    if (kind === 0) out.push(line(30, 8, 70, 40), line(70, 8, 30, 40));
    else if (kind === 1) out.push(line(30, 8, 70, 92), line(70, 8, 30, 92));
    else out.push(line(30, 30, 70, 60));
    if (complexity > 0) out.push(line(70, 50, 92, 30));
    return out;
  }
  const used = new Set<string>();
  const parts = 1 + (r() < 0.5 ? 1 : 0) + (r() < 0.15 ? 1 : 0) + complexity;
  for (let i = 0, tries = 0; i < parts && tries < 20; tries++) {
    const side = r() < 0.6 ? 1 : -1;
    const kind = r();
    if (kind < 0.42) {
      // galho: sai da haste para cima ou para baixo
      const y = one([8, 30, 50, 70], r);
      const up = y > 8 && r() < 0.5;
      const id = `g${side}${y}`;
      if (used.has(id)) continue;
      used.add(id);
      out.push(line(50, y, 50 + side * 28, up ? y - 22 : y + 22));
    } else if (kind < 0.7) {
      // bolso: como ᚦ e ᛒ
      const y = one([8, 30, 50], r);
      const id = `b${side}${y}`;
      if (used.has(id) || used.has(`b${side}${y + 22}`) || used.has(`b${side}${y - 22}`)) continue;
      used.add(id);
      out.push(
        poly([
          [50, y],
          [50 + side * 26, y + 16],
          [50, y + 32],
        ]),
      );
    } else if (kind < 0.85) {
      // ponta de flecha: como ᛏ
      const y = one([8, 50], r);
      const id = `f${y}`;
      if (used.has(id)) continue;
      used.add(id);
      out.push(
        poly([
          [24, y + 24],
          [50, y],
          [76, y + 24],
        ]),
      );
    } else {
      // corte inclinado: como ᚾ
      const id = "c";
      if (used.has(id)) continue;
      used.add(id);
      out.push(line(30, 38, 70, 62));
    }
    i++;
  }
  return out;
}

// --- Cursivo ---

/** Movimentos de pena, em coordenadas relativas: [largura, caminho]. */
const PEN: [number, string][] = [
  [28, "c0 -36 28 -36 28 0"], // arco (n)
  [28, "c0 20 28 20 28 0"], // cuia (u)
  [26, "c8 -14 18 14 26 0"], // onda
  [22, "c14 -10 18 -56 4 -58c-12 0 -10 44 18 58"], // laço alto (l)
  [22, "c10 4 8 30 -6 30c-10 0 -8 -14 28 -30"], // laço baixo (descendente)
  [24, "c0 -24 24 -24 20 -6c-3 8 -14 6 -10 -2c4 -6 14 6 14 8"], // caracol
  [26, "c-6 -30 30 -30 26 0"], // gota
  [20, "c4 -26 20 -26 20 0"], // arco estreito
];

/**
 * Cursiva: um traço contínuo da esquerda para a direita sobre a linha de base
 * (y = 70), juntando dois ou três movimentos de pena; às vezes um ponto ou um
 * til em cima, como nas escritas feitas com pena.
 */
function cursive(r: R, complexity: number): Stroke[] {
  const count = 2 + (r() < 0.35 ? 1 : 0) + complexity;
  const moves = Array.from({ length: count }, () => one(PEN, r));
  const width = moves.reduce((s, [w]) => s + w, 0) + 8;
  const scale = Math.min(1, 84 / width);
  const x0 = 50 - (width * scale) / 2;
  // Entrada curta, os movimentos e uma saída (que liga à próxima letra).
  const body = `m4 0${moves.map(([, d]) => d).join("")}l6 -2`;
  const out: Stroke[] = [
    {
      d: `M${Math.round(x0)} 70${scaleRel(body, scale)}`,
    },
  ];
  const mark = r();
  if (mark < 0.22) out.push(circle(k(30 + r() * 40), 16, 5, true));
  else if (mark < 0.34) out.push({ d: `M${k(28 + r() * 16)} 18c6 -6 10 6 16 0s10 6 16 0` });
  else if (mark < 0.42) out.push(circle(k(30 + r() * 40), 90, 4, true));
  return out;
}

/** Aplica uma escala a um caminho só com comandos relativos. */
function scaleRel(d: string, s: number): string {
  if (s === 1) return d;
  return d.replace(/-?\d+(\.\d+)?/g, (v) => String(Math.round(Number(v) * s * 10) / 10));
}

// --- Geométrico ---

/**
 * Geométrico: uma forma central (círculo, meio círculo, haste com anel) e um
 * ou dois complementos simétricos (ponto, anel interno, traço que corta,
 * pontos nas pontas). Limpo e regular, como um alfabeto arcano.
 */
function geometric(r: R, complexity: number): Stroke[] {
  const out: Stroke[] = [];
  const base = Math.floor(r() * 5);
  const ends: Pt[] = [];
  switch (base) {
    case 0:
      out.push(circle(50, 50, 30));
      ends.push([50, 20], [50, 80], [20, 50], [80, 50]);
      break;
    case 1: {
      // meio círculo, aberto para um lado
      const dir = Math.floor(r() * 4);
      const d = [
        "M20 40A30 30 0 0 0 80 40",
        "M20 60A30 30 0 0 1 80 60",
        "M60 20A30 30 0 0 0 60 80",
        "M40 20A30 30 0 0 1 40 80",
      ][dir]!;
      out.push({ d });
      ends.push(
        ...([
          [
            [20, 40],
            [80, 40],
          ],
          [
            [20, 60],
            [80, 60],
          ],
          [
            [60, 20],
            [60, 80],
          ],
          [
            [40, 20],
            [40, 80],
          ],
        ][dir] as Pt[]),
      );
      break;
    }
    case 2: {
      // haste com anel em cima ou embaixo
      const top = r() < 0.5;
      out.push(circle(50, top ? 28 : 72, 18), line(50, top ? 46 : 10, 50, top ? 92 : 54));
      ends.push([50, top ? 92 : 10]);
      break;
    }
    case 3:
      // arco de três quartos
      out.push({ d: "M74 30A30 30 0 1 0 74 70" });
      ends.push([74, 30], [74, 70]);
      break;
    default:
      // dois círculos encostados
      if (r() < 0.5) out.push(circle(32, 50, 18), circle(68, 50, 18));
      else out.push(circle(50, 32, 18), circle(50, 68, 18));
      break;
  }
  const extras = 1 + (r() < 0.4 ? 1 : 0) + complexity;
  const done = new Set<number>();
  for (let i = 0; i < extras; i++) {
    const e = Math.floor(r() * 5);
    if (done.has(e)) continue;
    done.add(e);
    if (e === 0) out.push(circle(50, 50, 6, true));
    else if (e === 1 && base === 0) out.push(circle(50, 50, 14));
    else if (e === 2) {
      const v = r() < 0.5;
      out.push(v ? line(50, 8, 50, 92) : line(8, 50, 92, 50));
    } else if (e === 3 && ends.length)
      for (const [x, y] of ends.slice(0, 2)) out.push(circle(x, y, 5, true));
    else out.push(circle(one([20, 50, 80], r), r() < 0.5 ? 8 : 92, 5, true));
  }
  return out;
}

// --- Cuneiforme ---

/** Uma cunha: cabeça triangular e cauda afinando, apontando na direção (ux, uy). */
function wedge(x: number, y: number, ux: number, uy: number, len: number): Stroke {
  const [px, py] = [-uy, ux];
  const head = 13;
  return poly(
    [
      [x - px * head, y - py * head],
      [x + px * head, y + py * head],
      [x + ux * 16 + px * 5, y + uy * 16 + py * 5],
      [x + ux * len + px * 2, y + uy * len + py * 2],
      [x + ux * len - px * 2, y + uy * len - py * 2],
      [x + ux * 16 - px * 5, y + uy * 16 - py * 5],
    ],
    true,
  );
}

/** "Winkelhaken": a cunha de canto, uma ponta de seta. */
function corner(x: number, y: number): Stroke {
  return poly(
    [
      [x + 22, y - 18],
      [x, y],
      [x + 22, y + 18],
      [x + 13, y],
    ],
    true,
  );
}

/**
 * Cuneiforme: cunhas arrumadas numa grade, como nas tábuas de barro:
 * horizontais empilhadas, verticais em fila, cunhas de canto e, às vezes,
 * uma inclinada. Cada símbolo junta de duas a cinco cunhas sem se atropelar.
 */
function cuneiform(r: R, complexity: number): Stroke[] {
  const out: Stroke[] = [];
  const taken = new Set<string>();
  const count = 2 + Math.floor(r() * 3) + complexity * 2;
  for (let i = 0, tries = 0; i < count && tries < 40; tries++) {
    const t = r();
    if (t < 0.38) {
      // horizontal: começa numa coluna, numa das linhas
      const y = one([16, 34, 50, 66, 84], r);
      const x = one([10, 26, 42], r);
      const len = Math.min(one([30, 44, 60], r), 90 - x);
      const id = `h${y}`;
      if (taken.has(id) || taken.has(`h${y - 16}`) || taken.has(`h${y + 16}`)) continue;
      taken.add(id);
      out.push(wedge(x, y, 1, 0, len));
    } else if (t < 0.72) {
      // vertical
      const x = one([22, 40, 58, 76], r);
      const y = one([10, 28, 46], r);
      const len = Math.min(one([34, 50, 70], r), 90 - y);
      const id = `v${x}`;
      if (taken.has(id) || taken.has(`v${x - 18}`) || taken.has(`v${x + 18}`)) continue;
      taken.add(id);
      out.push(wedge(x, y, 0, 1, len));
    } else if (t < 0.9) {
      // cunha de canto
      const x = one([10, 30, 52], r);
      const y = one([20, 50, 80], r);
      const id = `c${x}${y}`;
      if (taken.has(id)) continue;
      taken.add(id);
      out.push(corner(x, y));
    } else {
      // inclinada
      const id = "d";
      if (taken.has(id)) continue;
      taken.add(id);
      const down = r() < 0.5;
      out.push(
        down
          ? wedge(one([14, 40], r), 18, 0.7, 0.7, 40)
          : wedge(one([14, 40], r), 82, 0.7, -0.7, 40),
      );
    }
    i++;
  }
  return out;
}

// --- Pictográfico ---

type Box = [number, number, number, number];

/** Radicais simples, desenhados dentro de uma caixa (x, y, largura, altura). */
const RADICALS: ((b: Box, r: R) => Stroke[])[] = [
  // 口 boca
  ([x, y, w, h]) => [
    poly([
      [x + w * 0.1, y + h * 0.15],
      [x + w * 0.9, y + h * 0.15],
      [x + w * 0.9, y + h * 0.85],
      [x + w * 0.1, y + h * 0.85],
      [x + w * 0.1, y + h * 0.15],
    ]),
  ],
  // 日 sol
  ([x, y, w, h]) => [
    poly([
      [x + w * 0.15, y + h * 0.08],
      [x + w * 0.85, y + h * 0.08],
      [x + w * 0.85, y + h * 0.92],
      [x + w * 0.15, y + h * 0.92],
      [x + w * 0.15, y + h * 0.08],
    ]),
    line(x + w * 0.15, y + h * 0.5, x + w * 0.85, y + h * 0.5),
  ],
  // 十 dez
  ([x, y, w, h]) => [
    line(x + w * 0.08, y + h * 0.45, x + w * 0.92, y + h * 0.45),
    line(x + w * 0.5, y + h * 0.08, x + w * 0.5, y + h * 0.92),
  ],
  // 三 três
  ([x, y, w, h], r) => {
    const n = r() < 0.5 ? 2 : 3;
    return Array.from({ length: n }, (_, i) => {
      const yy = y + h * (0.2 + (0.6 * i) / (n - 1));
      const inset = i === n - 1 ? 0.06 : 0.18;
      return line(x + w * inset, yy, x + w * (1 - inset), yy);
    });
  },
  // 人 pessoa
  ([x, y, w, h]) => [
    {
      d: `M${k(x + w * 0.52)} ${k(y + h * 0.1)}Q${k(x + w * 0.45)} ${k(y + h * 0.6)} ${k(x + w * 0.1)} ${k(y + h * 0.9)}`,
    },
    line(x + w * 0.5, y + h * 0.42, x + w * 0.9, y + h * 0.9),
  ],
  // 木 árvore
  ([x, y, w, h]) => [
    line(x + w * 0.1, y + h * 0.35, x + w * 0.9, y + h * 0.35),
    line(x + w * 0.5, y + h * 0.08, x + w * 0.5, y + h * 0.92),
    line(x + w * 0.5, y + h * 0.38, x + w * 0.12, y + h * 0.78),
    line(x + w * 0.5, y + h * 0.38, x + w * 0.88, y + h * 0.78),
  ],
  // 宀 telhado
  ([x, y, w, h]) => [
    line(x + w * 0.5, y + h * 0.08, x + w * 0.55, y + h * 0.25),
    poly([
      [x + w * 0.1, y + h * 0.55],
      [x + w * 0.1, y + h * 0.3],
      [x + w * 0.9, y + h * 0.3],
      [x + w * 0.85, y + h * 0.5],
    ]),
  ],
  // 田 campo
  ([x, y, w, h]) => [
    poly([
      [x + w * 0.1, y + h * 0.1],
      [x + w * 0.9, y + h * 0.1],
      [x + w * 0.9, y + h * 0.9],
      [x + w * 0.1, y + h * 0.9],
      [x + w * 0.1, y + h * 0.1],
    ]),
    line(x + w * 0.5, y + h * 0.1, x + w * 0.5, y + h * 0.9),
    line(x + w * 0.1, y + h * 0.5, x + w * 0.9, y + h * 0.5),
  ],
  // 亅 gancho
  ([x, y, w, h]) => [
    poly([
      [x + w * 0.2, y + h * 0.12],
      [x + w * 0.6, y + h * 0.12],
      [x + w * 0.6, y + h * 0.88],
      [x + w * 0.4, y + h * 0.78],
    ]),
  ],
  // 氵 água: três pingos
  ([x, y, w, h]) => [
    line(x + w * 0.3, y + h * 0.12, x + w * 0.55, y + h * 0.24),
    line(x + w * 0.25, y + h * 0.42, x + w * 0.5, y + h * 0.54),
    line(x + w * 0.2, y + h * 0.9, x + w * 0.6, y + h * 0.66),
  ],
  // 山 montanha
  ([x, y, w, h]) => [
    line(x + w * 0.5, y + h * 0.1, x + w * 0.5, y + h * 0.88),
    poly([
      [x + w * 0.12, y + h * 0.4],
      [x + w * 0.12, y + h * 0.88],
      [x + w * 0.88, y + h * 0.88],
      [x + w * 0.88, y + h * 0.4],
    ]),
  ],
  // 八 dois traços abertos
  ([x, y, w, h]) => [
    line(x + w * 0.4, y + h * 0.2, x + w * 0.12, y + h * 0.85),
    line(x + w * 0.6, y + h * 0.2, x + w * 0.9, y + h * 0.85),
  ],
];

/**
 * Pictográfico: blocos montados com radicais, como os ideogramas: um radical
 * sozinho, ou dois lado a lado / um em cima do outro (três nos logogramas).
 */
function pictographic(r: R, complexity: number): Stroke[] {
  const rad = (b: Box) => one(RADICALS, r)(b, r);
  const full: Box = [8, 8, 84, 84];
  const split = complexity > 0 ? 1 : r();
  if (split < 0.35) return rad(full);
  if (split < 0.7 || complexity === 0) {
    return r() < 0.5
      ? [...rad([6, 8, 34, 84]), ...rad([42, 8, 52, 84])]
      : [...rad([8, 6, 84, 36]), ...rad([8, 44, 84, 50])];
  }
  // Logograma: lado esquerdo + direita dividida em cima e embaixo.
  return [...rad([6, 8, 32, 84]), ...rad([40, 6, 54, 40]), ...rad([40, 50, 54, 44])];
}

export const STYLE_DRAW: Record<
  Exclude<GlyphStyle, "latino">,
  (r: R, complexity: number) => Stroke[]
> = {
  runico: runic,
  cursivo: cursive,
  geometrico: geometric,
  cuneiforme: cuneiform,
  pictografico: pictographic,
};
