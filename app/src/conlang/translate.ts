/*
 * Tradutor simples do português para o idioma inventado: troca as palavras
 * pelo dicionário, aplica os afixos (plural, passado, futuro, negação) e
 * reordena a frase conforme a ordem das palavras e a posição do adjetivo.
 * Não é um tradutor de verdade: é um rascunho rápido para o escritor ajustar.
 */
import type { AffixRole, Language, Word, WordClass } from "./language";
import { applyAffix, capitalize, meaningsOf } from "./words";

export interface Translated {
  /** A palavra em português como veio. */
  pt: string;
  /** A tradução, ou null se falta no dicionário. */
  word: string | null;
  /** Como a palavra foi montada ("rei + plural"). */
  gloss: string;
  cls: WordClass | null;
}

export interface Translation {
  /** Frases traduzidas, cada uma na ordem do idioma. */
  sentences: Translated[][];
  /** Palavras em português sem tradução (sem repetir). */
  missing: string[];
  text: string;
}

const ARTICLES = new Set(["o", "a", "os", "as", "um", "uma", "uns", "umas"]);

/** Índice do dicionário: cada significado → palavra. */
function index(lang: Language): Map<string, Word> {
  const map = new Map<string, Word>();
  for (const w of lang.words) for (const m of meaningsOf(w.meaning)) if (!map.has(m)) map.set(m, w);
  return map;
}

/** Formas de singular que uma palavra no plural pode ter. */
function singulars(w: string): string[] {
  const out: string[] = [];
  if (w.endsWith("ões") || w.endsWith("ães")) out.push(w.slice(0, -3) + "ão");
  if (w.endsWith("is")) out.push(w.slice(0, -2) + "l");
  if (w.endsWith("es")) out.push(w.slice(0, -2));
  if (w.endsWith("ns")) out.push(w.slice(0, -2) + "m");
  if (w.endsWith("s")) out.push(w.slice(0, -1));
  return out;
}

/** Formas de verbo conjugado → infinitivo e tempo (só as mais comuns). */
function verbForms(w: string): { inf: string; tense: AffixRole }[] {
  const out: { inf: string; tense: AffixRole }[] = [];
  const add = (end: string, infs: string[], tense: AffixRole) => {
    if (w.length > end.length + 1 && w.endsWith(end))
      for (const i of infs) out.push({ inf: w.slice(0, -end.length) + i, tense });
  };
  // futuro: falará, falarão, comerá
  add("ará", ["ar"], "futuro");
  add("arão", ["ar"], "futuro");
  add("erá", ["er"], "futuro");
  add("erão", ["er"], "futuro");
  add("irá", ["ir"], "futuro");
  add("irão", ["ir"], "futuro");
  // passado: falou, falaram, comeu, comeram, partiu, partiram, vi
  add("ou", ["ar"], "passado");
  add("aram", ["ar"], "passado");
  add("eu", ["er"], "passado");
  add("eram", ["er"], "passado");
  add("iu", ["ir"], "passado");
  add("iram", ["ir"], "passado");
  // presente: fala, falam, come, comem, parte
  add("a", ["ar"], "");
  add("am", ["ar"], "");
  add("e", ["er", "ir"], "");
  add("em", ["er", "ir"], "");
  add("o", ["ar", "er", "ir"], "");
  return out;
}

/** Alguns verbos irregulares muito usados. */
const IRREGULAR: Record<string, { inf: string; tense: AffixRole }> = {
  é: { inf: "ser", tense: "" },
  são: { inf: "ser", tense: "" },
  foi: { inf: "ser", tense: "passado" },
  era: { inf: "ser", tense: "passado" },
  será: { inf: "ser", tense: "futuro" },
  está: { inf: "estar", tense: "" },
  estava: { inf: "estar", tense: "passado" },
  tem: { inf: "ter", tense: "" },
  teve: { inf: "ter", tense: "passado" },
  terá: { inf: "ter", tense: "futuro" },
  vai: { inf: "ir", tense: "" },
  vão: { inf: "ir", tense: "" },
  vem: { inf: "vir", tense: "" },
  veio: { inf: "vir", tense: "passado" },
  viu: { inf: "ver", tense: "passado" },
  vê: { inf: "ver", tense: "" },
  verá: { inf: "ver", tense: "futuro" },
  vi: { inf: "ver", tense: "passado" },
  disse: { inf: "dizer", tense: "passado" },
  diz: { inf: "dizer", tense: "" },
  dirá: { inf: "dizer", tense: "futuro" },
  fez: { inf: "fazer", tense: "passado" },
  faz: { inf: "fazer", tense: "" },
  fará: { inf: "fazer", tense: "futuro" },
  morreu: { inf: "morrer", tense: "passado" },
  dorme: { inf: "dormir", tense: "" },
};

const ROLE_NAME: Record<AffixRole, string> = {
  plural: "plural",
  passado: "passado",
  futuro: "futuro",
  negacao: "negação",
  "": "",
};

function lookup(lang: Language, dict: Map<string, Word>, raw: string): Translated {
  const w = raw.toLowerCase();
  const inflect = (base: Word, roles: AffixRole[]): Translated => {
    let word = base.word;
    const tags: string[] = [];
    for (const role of roles) {
      const affix = lang.affixes.find((a) => a.role === role && a.form);
      if (!affix) continue;
      word = applyAffix(word, affix);
      tags.push(ROLE_NAME[role]);
    }
    const head = meaningsOf(base.meaning)[0] ?? raw;
    return { pt: raw, word, gloss: [head, ...tags].join(" + "), cls: base.cls };
  };
  const exact = dict.get(w);
  if (exact) return inflect(exact, []);
  const irr = IRREGULAR[w];
  if (irr) {
    const base = dict.get(irr.inf) ?? (irr.inf === "estar" ? dict.get("ser") : undefined);
    if (base) return inflect(base, irr.tense ? [irr.tense] : []);
  }
  for (const s of singulars(w)) {
    const base = dict.get(s);
    if (base) return inflect(base, ["plural"]);
  }
  for (const f of verbForms(w)) {
    const base = dict.get(f.inf);
    if (base && base.cls === "verbo") return inflect(base, f.tense ? [f.tense] : []);
  }
  return { pt: raw, word: null, gloss: raw, cls: null };
}

/** Reordena sujeito, verbo e objeto conforme o idioma. */
function reorder(lang: Language, words: Translated[]): Translated[] {
  // Adjetivo antes ou depois do substantivo vizinho.
  const out = [...words];
  for (let i = 0; i + 1 < out.length; i++) {
    const [a, b] = [out[i]!, out[i + 1]!];
    const nounAdj = a.cls === "substantivo" && b.cls === "adjetivo";
    const adjNoun = a.cls === "adjetivo" && b.cls === "substantivo";
    if ((nounAdj && lang.adjective === "antes") || (adjNoun && lang.adjective === "depois")) {
      out[i] = b;
      out[i + 1] = a;
      i++;
    }
  }
  const v = out.findIndex((w) => w.cls === "verbo");
  if (v < 0 || lang.order === "SVO") return out;
  const parts = { S: out.slice(0, v), V: [out[v]!], O: out.slice(v + 1) };
  return [...lang.order].flatMap((k) => parts[k as "S" | "V" | "O"]);
}

/** Traduz um texto em português, frase por frase. */
export function translate(lang: Language, text: string): Translation {
  const dict = index(lang);
  const missing: string[] = [];
  const sentences: Translated[][] = [];
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?\n])/)) {
    const raw = sentence.match(/[\p{L}\p{N}'-]+/gu) ?? [];
    if (!raw.length) continue;
    const words: Translated[] = [];
    let negate = false;
    for (const pt of raw) {
      const low = pt.toLowerCase();
      // Artigo sem palavra no dicionário: o idioma não usa artigos.
      if (ARTICLES.has(low) && !dict.has(low)) continue;
      // "não" sem palavra própria vira o afixo de negação na próxima palavra.
      if (low === "não" && !dict.has(low) && lang.affixes.some((a) => a.role === "negacao")) {
        negate = true;
        continue;
      }
      let t = lookup(lang, dict, pt);
      if (negate && t.word) {
        const affix = lang.affixes.find((a) => a.role === "negacao" && a.form)!;
        t = { ...t, word: applyAffix(t.word, affix), gloss: `negação + ${t.gloss}` };
        negate = false;
      }
      if (!t.word && !missing.includes(low)) missing.push(low);
      words.push(t);
    }
    const ordered = reorder(lang, words);
    sentences.push(ordered);
    const end = /[.!?]/.exec(sentence.trim().slice(-1))?.[0] ?? "";
    const line = ordered.map((w) => w.word ?? `[${w.pt}]`).join(" ");
    if (line) out.push(capitalize(line) + end);
  }
  return { sentences, missing, text: out.join(" ") };
}

/** Classe provável de uma palavra em português que falta no dicionário. */
export function guessClass(pt: string): WordClass {
  const w = pt.toLowerCase();
  if (/(ar|er|ir)$/.test(w) && w.length > 3) return "verbo";
  if (/(oso|osa|ente|ante|vel|ivo|iva)$/.test(w)) return "adjetivo";
  return "substantivo";
}
