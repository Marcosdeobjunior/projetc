/*
 * Escritas inventadas: quais símbolos uma escrita tem (conforme o tipo) e o
 * desenho de cada um, gerado a partir de uma semente no estilo escolhido.
 * Os símbolos são traços num quadrado de 0 a 100.
 */
import { hashSeed, rng } from "../world/geom";
import type { GlyphStyle, Language, WritingSystem } from "./language";
import { meaningsOf, tokenize } from "./words";

export interface Stroke {
  d: string;
  /** Forma cheia (cunha, ponto) em vez de traço. */
  fill?: boolean;
}

/** Um símbolo do texto: o principal e, na abugida, a marca da vogal. */
export interface GlyphUnit {
  kind: "glyph";
  key: string;
  mark?: string;
  /** O pedaço do texto (na grafia latina) que ele representa. */
  text: string;
}
export type Unit = GlyphUnit | { kind: "space" } | { kind: "punct"; text: string };

/** Marca de "consoante sem vogal" da abugida (o virama). */
export const NO_VOWEL = "∅";

const syllableKey = (c: string, v: string) => `${c}·${v}`;
const wordKey = (w: string) => `w:${w}`;

/** O que uma chave de símbolo representa, para mostrar na tabela. */
export function keyLabel(key: string): string {
  if (key.startsWith("w:")) return key.slice(2);
  if (key === NO_VOWEL) return "sem vogal";
  return key.replace("·", "");
}

// --- Texto → símbolos ---

function syllabic(sounds: ReturnType<typeof tokenize>, out: Unit[]) {
  for (let i = 0; i < sounds.length; i++) {
    const s = sounds[i]!;
    const next = sounds[i + 1];
    if (s.type === "other") out.push({ kind: "punct", text: s.t });
    else if (s.type === "C" && next?.type === "V") {
      out.push({ kind: "glyph", key: syllableKey(s.t, next.t), text: s.t + next.t });
      i++;
    } else out.push({ kind: "glyph", key: s.t, text: s.t });
  }
}

function writeWord(word: string, lang: Language, script: WritingSystem, out: Unit[]) {
  const sounds = tokenize(word, lang);
  switch (script.kind) {
    case "alfabeto":
      for (const s of sounds)
        out.push(
          s.type === "other"
            ? { kind: "punct", text: s.t }
            : { kind: "glyph", key: s.t, text: s.t },
        );
      return;
    case "abjad":
      sounds.forEach((s, i) => {
        if (s.type === "other") out.push({ kind: "punct", text: s.t });
        // Vogal só se escreve no começo da palavra; as outras o leitor deduz.
        else if (s.type === "C" || i === 0) out.push({ kind: "glyph", key: s.t, text: s.t });
      });
      return;
    case "abugida": {
      const inherent = lang.vowels[0];
      for (let i = 0; i < sounds.length; i++) {
        const s = sounds[i]!;
        const next = sounds[i + 1];
        if (s.type === "other") out.push({ kind: "punct", text: s.t });
        else if (s.type === "V") out.push({ kind: "glyph", key: s.t, text: s.t });
        else if (next?.type === "V") {
          out.push({
            kind: "glyph",
            key: s.t,
            mark: next.t === inherent ? undefined : next.t,
            text: s.t + next.t,
          });
          i++;
        } else out.push({ kind: "glyph", key: s.t, mark: NO_VOWEL, text: s.t });
      }
      return;
    }
    case "silabario":
      syllabic(sounds, out);
      return;
    case "logografico": {
      const lower = word.toLowerCase();
      if (lang.words.some((w) => w.word.toLowerCase() === lower))
        out.push({ kind: "glyph", key: wordKey(lower), text: word });
      else syllabic(sounds, out);
      return;
    }
  }
}

/** Texto na grafia latina → linhas de símbolos. */
export function writeText(text: string, lang: Language, script: WritingSystem): Unit[][] {
  return text.split("\n").map((line) => {
    const out: Unit[] = [];
    for (const part of line.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) out.push({ kind: "space" });
      else {
        // Pontuação nas pontas da palavra fica de fora do logograma.
        const m = /^([^\p{L}']*)(.*?)([^\p{L}']*)$/u.exec(part)!;
        if (m[1]) out.push({ kind: "punct", text: m[1] });
        if (m[2]) writeWord(m[2], lang, script, out);
        if (m[3]) out.push({ kind: "punct", text: m[3] });
      }
    }
    return out;
  });
}

/** Todos os símbolos de uma escrita, na ordem da tabela. */
export function glyphKeys(
  lang: Language,
  script: WritingSystem,
): { glyphs: string[]; marks: string[] } {
  const { consonants: C, vowels: V } = lang;
  const syllabary = [...V, ...C.flatMap((c) => V.map((v) => syllableKey(c, v))), ...C];
  switch (script.kind) {
    case "alfabeto":
    case "abjad":
      return { glyphs: [...C, ...V], marks: [] };
    case "abugida":
      return { glyphs: [...C, ...V], marks: [...V.slice(1), NO_VOWEL] };
    case "silabario":
      return { glyphs: syllabary, marks: [] };
    case "logografico": {
      const words = [...new Set(lang.words.map((w) => w.word.toLowerCase()).filter(Boolean))];
      return { glyphs: [...words.map(wordKey), ...syllabary], marks: [] };
    }
  }
}

/** Significado de um logograma (para a dica da tabela). */
export function logogramMeaning(lang: Language, key: string): string {
  if (!key.startsWith("w:")) return "";
  const w = lang.words.find((x) => x.word.toLowerCase() === key.slice(2));
  return w ? (meaningsOf(w.meaning)[0] ?? "") : "";
}

// --- Desenho dos símbolos ---

type R = () => number;
const one = <T>(list: readonly T[], r: R): T => list[Math.floor(r() * list.length)]!;
const n = (v: number) => Math.round(Math.max(6, Math.min(94, v)));
const line = (x1: number, y1: number, x2: number, y2: number): Stroke => ({
  d: `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`,
});
const poly = (pts: [number, number][], fill = false): Stroke => ({
  d: "M" + pts.map(([x, y]) => `${n(x)} ${n(y)}`).join("L") + (fill ? "Z" : ""),
  fill,
});
const circle = (cx: number, cy: number, r: number, fill = false): Stroke => ({
  d: `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`,
  fill,
});

/** Runas: hastes verticais com galhos em diagonal (sem horizontais, que racham a madeira). */
function runic(r: R, complexity: number): Stroke[] {
  const staves = r() < 0.22 ? [32, 68] : [50];
  const out = staves.map((x) => line(x, 8, x, 92));
  const levels = [10, 30, 50, 70, 90];
  const branches = 1 + Math.floor(r() * 2) + complexity;
  for (let i = 0; i < branches; i++) {
    const x0 = one(staves, r);
    const y0 = one(levels, r);
    const dir = staves.length === 2 ? (x0 < 50 ? 1 : -1) : r() < 0.5 ? -1 : 1;
    const k = r();
    if (staves.length === 2 && k < 0.45) out.push(line(32, y0, 68, one(levels, r)));
    else if (k < 0.55) out.push(line(x0, y0, x0 + dir * 32, y0 + (r() < 0.5 ? -22 : 22)));
    else if (k < 0.8 && y0 <= 50)
      out.push(
        poly([
          [x0, y0],
          [x0 + dir * 30, y0 + 20],
          [x0, y0 + 40],
        ]),
      );
    else out.push(line(x0 - 26, y0 - 16, x0 + 26, y0 + 16));
  }
  return out;
}

/** Cursiva: uma ou duas curvas contínuas, às vezes com um ponto. */
function cursive(r: R, complexity: number): Stroke[] {
  const pt = () => `${n(10 + r() * 80)} ${n(20 + r() * 70)}`;
  const curves = 2 + complexity + Math.floor(r() * 2);
  let d = `M${pt()}C${pt()} ${pt()} ${pt()}`;
  for (let i = 1; i < curves; i++) d += `S${pt()} ${pt()}`;
  const out: Stroke[] = [{ d }];
  if (r() < 0.3) out.push(circle(n(25 + r() * 50), 10, 5, true));
  if (complexity > 0 && r() < 0.5) out.push({ d: `M${pt()}Q${pt()} ${pt()}` });
  return out;
}

/** Geométrica: círculos, arcos, retas e pontos numa grade. */
function geometric(r: R, complexity: number): Stroke[] {
  const g = [30, 50, 70];
  const out: Stroke[] = [];
  const count = 2 + complexity + (r() < 0.4 ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const k = i === 0 ? r() * 0.5 : r();
    const cx = one(g, r);
    const cy = one(g, r);
    if (k < 0.25) {
      const rad = Math.min(one([14, 20, 28], r), cx - 6, 94 - cx, cy - 6, 94 - cy);
      out.push(circle(cx, cy, rad));
    } else if (k < 0.5) {
      const rad = one([18, 26, 36], r);
      const [x0, x1] = [n(cx - rad), n(cx + rad)];
      out.push({ d: `M${x0} ${cy}A${rad} ${rad} 0 0 ${r() < 0.5 ? 1 : 0} ${x1} ${cy}` });
    } else if (k < 0.8) {
      const e = [12, 50, 88];
      out.push(line(one(e, r), one(e, r), one(e, r), one(e, r)));
    } else out.push(circle(cx, cy, 6, true));
  }
  return out;
}

/** Cuneiforme: cunhas (triângulos compridos) deitadas, em pé ou inclinadas. */
function cuneiform(r: R, complexity: number): Stroke[] {
  const out: Stroke[] = [];
  const dirs: [number, number][] = [
    [1, 0],
    [0, 1],
    [0.7, 0.7],
    [0.7, -0.7],
  ];
  const count = 2 + complexity + Math.floor(r() * 3);
  for (let i = 0; i < count; i++) {
    const [ux, uy] = r() < 0.75 ? one(dirs.slice(0, 2), r) : one(dirs.slice(2), r);
    const len = one([34, 46, 60], r);
    const x = 14 + r() * (80 - ux * len);
    const y = uy >= 0 ? 14 + r() * (80 - uy * len) : 14 + len * -uy + r() * (80 + uy * len);
    const [px, py] = [-uy, ux];
    out.push(
      poly(
        [
          [x - px * 10, y - py * 10],
          [x + px * 10, y + py * 10],
          [x + ux * len, y + uy * len],
        ],
        true,
      ),
    );
  }
  return out;
}

/** Pictográfica: blocos de traços retos, caixas e pontinhos. */
function pictographic(r: R, complexity: number): Stroke[] {
  const g = [14, 32, 50, 68, 86];
  const out: Stroke[] = [];
  const count = 3 + complexity * 2 + Math.floor(r() * 2);
  for (let i = 0; i < count; i++) {
    const k = r();
    const a = Math.floor(r() * 4);
    const b = a + 1 + Math.floor(r() * (4 - a));
    const at = one(g, r);
    if (k < 0.35) out.push(line(g[a]!, at, g[b]!, at));
    else if (k < 0.65) out.push(line(at, g[a]!, at, g[b]!));
    else if (k < 0.78)
      out.push(
        poly([
          [g[a]!, g[a]!],
          [g[b]!, g[a]!],
          [g[b]!, g[b]!],
          [g[a]!, g[b]!],
          [g[a]!, g[a]!],
        ]),
      );
    else if (k < 0.9) {
      const x = one(g, r);
      const y = one(g, r);
      out.push(line(x - 6, y - 6, x + 5, y + 6));
    } else
      out.push(
        poly([
          [g[a]!, at],
          [g[b]!, at],
          [g[b]! - 8, at + 10],
        ]),
      );
  }
  return out;
}

const STYLE: Record<GlyphStyle, (r: R, complexity: number) => Stroke[]> = {
  runico: runic,
  cursivo: cursive,
  geometrico: geometric,
  cuneiforme: cuneiform,
  pictografico: pictographic,
};

/** Desenho de um símbolo. `variant` > 0 quando foi sorteado de novo. */
export function drawGlyph(style: GlyphStyle, seed: number, key: string, variant = 0): Stroke[] {
  const r = rng(hashSeed(`${style}|${seed}|${key}|${variant}`));
  return STYLE[style](r, key.startsWith("w:") ? 2 : 0);
}

/** Marca da vogal (abugida): pequena, no estilo da escrita. Fica no quadrado de 0 a 100. */
export function drawMark(style: GlyphStyle, seed: number, key: string, variant = 0): Stroke[] {
  if (key === NO_VOWEL) return [line(30, 30, 70, 70)];
  const r = rng(hashSeed(`marca|${style}|${seed}|${key}|${variant}`));
  const shapes: Record<GlyphStyle, string[]> = {
    runico: ["reta", "v", "duas"],
    cursivo: ["arco", "gancho", "ponto"],
    geometrico: ["ponto", "anel", "dois-pontos", "arco"],
    cuneiforme: ["cunha", "duas-cunhas"],
    pictografico: ["reta", "ponto", "duas"],
  };
  const a = r() * Math.PI;
  const [dx, dy] = [Math.cos(a) * 34, Math.sin(a) * 34];
  switch (one(shapes[style], r)) {
    case "reta":
      return [line(50 - dx, 50 - dy, 50 + dx, 50 + dy)];
    case "v":
      return [
        poly([
          [20, r() < 0.5 ? 25 : 75],
          [50, r() < 0.5 ? 75 : 25],
          [80, 25],
        ]),
      ];
    case "duas":
      return [line(25, 20, 25 + dx * 0.6, 80), line(70, 20, 70 + dx * 0.6, 80)];
    case "arco":
      return [{ d: `M15 ${r() < 0.5 ? 70 : 30}Q50 ${r() < 0.5 ? 0 : 100} 85 50` }];
    case "gancho":
      return [{ d: `M20 30C60 ${n(r() * 100)} 90 40 ${n(40 + r() * 40)} 85` }];
    case "ponto":
      return [circle(50, 50, 14, true)];
    case "anel":
      return [circle(50, 50, 26)];
    case "dois-pontos":
      return [circle(25, 50, 12, true), circle(75, 50, 12, true)];
    case "cunha":
      return [
        poly(
          [
            [20, 30],
            [20, 70],
            [90, 50],
          ],
          true,
        ),
      ];
    default:
      return [
        poly(
          [
            [10, 20],
            [10, 45],
            [55, 32],
          ],
          true,
        ),
        poly(
          [
            [45, 55],
            [45, 80],
            [90, 67],
          ],
          true,
        ),
      ];
  }
}

/** A marca vai em cima ou embaixo da consoante (fixo para cada vogal). */
export const markBelow = (seed: number, key: string) =>
  key === NO_VOWEL || hashSeed(`lado|${seed}|${key}`) % 2 === 1;

const signature = (s: Stroke[]) => s.map((x) => x.d).join("|");

export interface GlyphTable {
  glyphs: Map<string, Stroke[]>;
  marks: Map<string, Stroke[]>;
}

/** Desenha todos os símbolos de uma escrita, sem dois iguais. */
export function buildGlyphs(lang: Language, script: WritingSystem): GlyphTable {
  const { glyphs, marks } = glyphKeys(lang, script);
  const seen = new Set<string>();
  const unique = (keys: string[], draw: typeof drawGlyph) => {
    const map = new Map<string, Stroke[]>();
    for (const key of keys) {
      let v = script.variants[key] ?? 0;
      let s = draw(script.style, script.seed, key, v);
      for (let i = 0; i < 20 && seen.has(signature(s)); i++)
        s = draw(script.style, script.seed, key, (v += 1000));
      seen.add(signature(s));
      map.set(key, s);
    }
    return map;
  };
  return { glyphs: unique(glyphs, drawGlyph), marks: unique(marks, drawMark) };
}
