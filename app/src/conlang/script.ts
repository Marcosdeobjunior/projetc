/*
 * Escritas inventadas: quais símbolos uma escrita tem (conforme o tipo) e o
 * desenho de cada um, gerado a partir de uma semente no estilo escolhido.
 * Os símbolos são traços num quadrado de 0 a 100.
 */
import { hashSeed, rng } from "../world/geom";
import type { GlyphStyle, Language, WritingSystem } from "./language";
import { STYLE_DRAW, circle, line, one, poly, type Stroke } from "./glyphs";
import { meaningsOf, tokenize } from "./words";

export type { Stroke } from "./glyphs";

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

/** Desenho de um símbolo. `variant` > 0 quando foi sorteado de novo. */
export function drawGlyph(style: GlyphStyle, seed: number, key: string, variant = 0): Stroke[] {
  // Letras latinas: não há símbolo a desenhar, o texto aparece como está.
  if (style === "latino") return [];
  const r = rng(hashSeed(`${style}|${seed}|${key}|${variant}`));
  return STYLE_DRAW[style](r, key.startsWith("w:") ? 1 : 0);
}

/** Marca da vogal (abugida): pequena, no estilo da escrita. Fica no quadrado de 0 a 100. */
export function drawMark(style: GlyphStyle, seed: number, key: string, variant = 0): Stroke[] {
  if (style === "latino") return [];
  if (key === NO_VOWEL) return [line(30, 30, 70, 70)];
  const r = rng(hashSeed(`marca|${style}|${seed}|${key}|${variant}`));
  const shapes: Record<Exclude<GlyphStyle, "latino">, string[]> = {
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
      return [{ d: `M20 30C60 ${Math.round(r() * 100)} 90 40 ${Math.round(40 + r() * 40)} 85` }];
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
      for (let i = 0; i < 40 && s.length && seen.has(signature(s)); i++)
        s = draw(script.style, script.seed, key, (v += 1000));
      seen.add(signature(s));
      map.set(key, s);
    }
    return map;
  };
  return { glyphs: unique(glyphs, drawGlyph), marks: unique(marks, drawMark) };
}
