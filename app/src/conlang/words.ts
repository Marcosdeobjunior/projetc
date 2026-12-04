/* Sons em palavras: separar um texto em sons e gerar palavras novas. */
import { hashSeed, rng } from "../world/geom";
import type { Affix, AffixRole, Language, Word, WordClass } from "./language";

export interface Sound {
  t: string;
  type: "C" | "V" | "other";
}

/**
 * Separa um texto (na grafia latina do idioma) em sons, pegando sempre o mais
 * longo que casa ("sh" antes de "s"). O que não é som do idioma passa como está.
 */
export function tokenize(text: string, lang: Pick<Language, "consonants" | "vowels">): Sound[] {
  const all = [
    ...lang.consonants.map((t) => ({ t, type: "C" as const })),
    ...lang.vowels.map((t) => ({ t, type: "V" as const })),
  ].sort((a, b) => b.t.length - a.t.length);
  const out: Sound[] = [];
  const s = text.toLowerCase();
  let i = 0;
  while (i < s.length) {
    const hit = all.find((p) => s.startsWith(p.t, i));
    if (hit) {
      out.push(hit);
      i += hit.t.length;
    } else {
      out.push({ t: s[i]!, type: "other" });
      i++;
    }
  }
  return out;
}

/** Sorteio em que os primeiros da lista saem mais (como nas línguas reais). */
function weighted<T>(list: T[], r: () => number): T {
  let total = 0;
  const w = list.map((_, i) => (total += 1 / Math.pow(i + 1, 0.7)));
  const x = r() * total;
  return list[w.findIndex((v) => v >= x)] ?? list[list.length - 1]!;
}

const LIQUIDS = ["r", "l", "w", "y"];

/** Mais de duas consoantes seguidas soa embolado ("krrkh"). */
function tooManyConsonants(parts: string[], lang: Language): boolean {
  let run = 0;
  for (const p of parts) {
    run = lang.vowels.includes(p) ? 0 : run + 1;
    if (run > 2) return true;
  }
  return false;
}

function syllable(lang: Language, r: () => number, last: boolean): string[] {
  const pattern = weighted(lang.patterns, r);
  const out: string[] = [];
  const vowelAt = pattern.indexOf("V");
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === "V") {
      out.push(weighted(lang.vowels, r));
      continue;
    }
    if (!lang.consonants.length) continue;
    const onset = i < vowelAt;
    let pool = lang.consonants;
    if (onset && i > 0) {
      // Segunda consoante do começo: de preferência r, l, w, y (tra, kla).
      const liq = lang.consonants.filter((c) => LIQUIDS.includes(c) && c !== out[out.length - 1]);
      if (liq.length) pool = liq;
    } else if (!onset && lang.codas.length) pool = lang.codas;
    // No fim da palavra, sílabas fechadas são um pouco mais raras.
    if (!onset && last && r() < 0.15) continue;
    out.push(weighted(pool, r));
  }
  return out;
}

/** Uma palavra (em sons) a partir de um sorteador. */
function makeWord(lang: Language, r: () => number): string[] {
  const span = lang.maxSyllables - lang.minSyllables + 1;
  // Palavras curtas são mais comuns que as longas.
  const n = lang.minSyllables + Math.min(span - 1, Math.floor(Math.pow(r(), 1.6) * span));
  const sounds: string[] = [];
  for (let i = 0; i < n; i++) {
    const s = syllable(lang, r, i === n - 1);
    // Evita a mesma consoante dobrada na emenda das sílabas.
    if (sounds.length && s[0] === sounds[sounds.length - 1]) s.shift();
    sounds.push(...s);
  }
  return sounds;
}

/** A palavra se lê do jeito que foi gerada? ("s"+"h" viraria "sh".) */
function readsBack(parts: string[], lang: Language): boolean {
  const t = tokenize(parts.join(""), lang);
  return t.length === parts.length && t.every((x, i) => x.t === parts[i]);
}

/**
 * Gera uma palavra nova. `key` deixa o resultado estável (o mesmo significado
 * gera a mesma palavra); `taken` evita repetir palavras do dicionário.
 */
export function generateWord(lang: Language, key: string, taken: Set<string> = new Set()): string {
  // Sem vogais não há sílaba: nada a gerar.
  if (!lang.vowels.length) return "";
  for (let attempt = 0; attempt < 60; attempt++) {
    const r = rng(hashSeed(`${lang.seed}|${key}|${attempt}`));
    const parts = makeWord(lang, r);
    const w = parts.join("");
    if (w && !taken.has(w) && readsBack(parts, lang) && !tooManyConsonants(parts, lang)) return w;
  }
  // Sem saída (idioma com pouquíssimos sons): aceita repetir.
  return makeWord(lang, rng(hashSeed(`${lang.seed}|${key}`))).join("") || lang.vowels[0] || "a";
}

/** Várias palavras soltas, para ouvir o som do idioma. */
export function sampleWords(lang: Language, n: number, seed: number): string[] {
  const out: string[] = [];
  const taken = new Set<string>();
  for (let i = 0; out.length < n && i < n * 5; i++) {
    const w = generateWord(lang, `amostra-${seed}-${i}`, taken);
    if (!w) break;
    if (!taken.has(w)) {
      taken.add(w);
      out.push(w);
    }
  }
  return out;
}

export const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** Nomes próprios: palavras de 2 a 3 sílabas, com maiúscula. */
export function generateNames(lang: Language, n: number, seed: number): string[] {
  const named: Language = {
    ...lang,
    minSyllables: Math.max(2, lang.minSyllables),
    maxSyllables: Math.max(3, Math.min(lang.maxSyllables, 4)),
  };
  return sampleWords(named, n, seed + 7919).map(capitalize);
}

export function applyAffix(word: string, affix: Pick<Affix, "kind" | "form">): string {
  if (!affix.form) return word;
  return affix.kind === "prefixo" ? affix.form + word : word + affix.form;
}

/** Afixo curto gerado com os sons do idioma. */
export function generateAffix(lang: Language, key: string): string {
  if (!lang.vowels.length) return "";
  const short: Language = { ...lang, minSyllables: 1, maxSyllables: 1 };
  const r = rng(hashSeed(`${lang.seed}|afixo|${key}`));
  for (let i = 0; i < 30; i++) {
    const parts = syllable(short, r, true);
    const s = parts.join("");
    if (s && s.length <= 4 && readsBack(parts, lang)) return s;
  }
  return lang.vowels[0] ?? "a";
}

/** Os quatro afixos que o tradutor entende, com formas geradas. */
export function defaultAffixes(lang: Language): Affix[] {
  const base: [AffixRole, string, Affix["kind"]][] = [
    ["plural", "plural", "sufixo"],
    ["passado", "passado (verbo)", "sufixo"],
    ["futuro", "futuro (verbo)", "sufixo"],
    ["negacao", "negação", "prefixo"],
  ];
  const used = new Set<string>();
  return base.map(([role, meaning, kind]) => {
    let form = generateAffix(lang, role);
    for (let i = 1; used.has(form) && i < 10; i++) form = generateAffix(lang, role + i);
    used.add(form);
    return { id: crypto.randomUUID(), meaning, role, kind, form };
  });
}

/** Vocabulário básico para começar (como as listas que os linguistas usam). */
export const BASIC_VOCABULARY: [string, WordClass][] = [
  ["eu", "pronome"],
  ["você, tu", "pronome"],
  ["ele, ela", "pronome"],
  ["nós", "pronome"],
  ["eles, elas", "pronome"],
  ["um", "numero"],
  ["dois", "numero"],
  ["três", "numero"],
  ["água", "substantivo"],
  ["fogo", "substantivo"],
  ["terra", "substantivo"],
  ["céu", "substantivo"],
  ["sol", "substantivo"],
  ["lua", "substantivo"],
  ["estrela", "substantivo"],
  ["pedra", "substantivo"],
  ["árvore", "substantivo"],
  ["rio", "substantivo"],
  ["mar", "substantivo"],
  ["montanha", "substantivo"],
  ["casa", "substantivo"],
  ["caminho, estrada", "substantivo"],
  ["pai", "substantivo"],
  ["mãe", "substantivo"],
  ["filho, filha", "substantivo"],
  ["amigo", "substantivo"],
  ["inimigo", "substantivo"],
  ["rei, rainha", "substantivo"],
  ["povo", "substantivo"],
  ["espada", "substantivo"],
  ["guerra", "substantivo"],
  ["paz", "substantivo"],
  ["amor", "substantivo"],
  ["morte", "substantivo"],
  ["vida", "substantivo"],
  ["nome", "substantivo"],
  ["dia", "substantivo"],
  ["noite", "substantivo"],
  ["ser, estar", "verbo"],
  ["ter", "verbo"],
  ["ir", "verbo"],
  ["vir", "verbo"],
  ["ver", "verbo"],
  ["falar, dizer", "verbo"],
  ["comer", "verbo"],
  ["beber", "verbo"],
  ["dormir", "verbo"],
  ["lutar", "verbo"],
  ["amar", "verbo"],
  ["morrer", "verbo"],
  ["grande", "adjetivo"],
  ["pequeno", "adjetivo"],
  ["bom", "adjetivo"],
  ["mau", "adjetivo"],
  ["velho, antigo", "adjetivo"],
  ["novo, jovem", "adjetivo"],
  ["forte", "adjetivo"],
  ["escuro", "adjetivo"],
  ["claro, brilhante", "adjetivo"],
  ["sim", "outra"],
  ["não", "outra"],
  ["e", "outra"],
  ["de", "outra"],
  ["em", "outra"],
];

/** Separa os significados ("rei, rainha" → ["rei", "rainha"]). */
export const meaningsOf = (meaning: string) =>
  meaning
    .toLowerCase()
    .split(/[,;/]/)
    .map((m) => m.trim())
    .filter(Boolean);

/** Uma palavra nova para o dicionário, gerada a partir do significado. */
export function newWord(lang: Language, meaning: string, cls: WordClass, word?: string): Word {
  const taken = new Set(lang.words.map((w) => w.word));
  return {
    id: crypto.randomUUID(),
    word: word?.trim() || generateWord(lang, meaningsOf(meaning)[0] ?? meaning, taken),
    meaning: meaning.trim(),
    cls,
  };
}

/** Acrescenta o vocabulário básico que ainda falta no dicionário. */
export function addBasicVocabulary(lang: Language): Word[] {
  if (!lang.vowels.length) return lang.words;
  const known = new Set(lang.words.flatMap((w) => meaningsOf(w.meaning)));
  const words = [...lang.words];
  for (const [meaning, cls] of BASIC_VOCABULARY) {
    if (meaningsOf(meaning).some((m) => known.has(m))) continue;
    words.push(newWord({ ...lang, words }, meaning, cls));
  }
  return words;
}
