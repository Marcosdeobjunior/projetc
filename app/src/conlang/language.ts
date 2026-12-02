/*
 * Idiomas inventados (conlangs): a definição de um idioma e a conferência do
 * que vem do arquivo. Gerar palavras fica em `words.ts`, as escritas em
 * `script.ts` e o tradutor em `translate.ts`.
 */

/** Como a escrita representa os sons. */
export type ScriptKind = "alfabeto" | "abjad" | "abugida" | "silabario" | "logografico";
/** O traço dos símbolos. */
export type GlyphStyle =
  "runico" | "cursivo" | "geometrico" | "cuneiforme" | "pictografico" | "latino";
/** Para que lado se escreve. */
export type Direction = "ltr" | "rtl" | "ttb" | "boustrofedon";
export type WordOrder = "SVO" | "SOV" | "VSO" | "VOS" | "OVS" | "OSV";
export type WordClass = "substantivo" | "verbo" | "adjetivo" | "pronome" | "numero" | "outra";
/** Afixos que o tradutor sabe aplicar sozinho. */
export type AffixRole = "plural" | "passado" | "futuro" | "negacao" | "";

export interface Affix {
  id: string;
  /** O que o afixo indica, em português ("plural", "lugar de", "pequeno"…). */
  meaning: string;
  role: AffixRole;
  kind: "prefixo" | "sufixo";
  form: string;
}

export interface Word {
  id: string;
  /** A palavra no idioma, na grafia latina (romanização). */
  word: string;
  /** Significado(s) em português, separados por vírgula. */
  meaning: string;
  cls: WordClass;
}

export interface WritingSystem {
  id: string;
  name: string;
  kind: ScriptKind;
  style: GlyphStyle;
  direction: Direction;
  /** Semente dos símbolos: trocar sorteia todos de novo. */
  seed: number;
  /** Símbolos sorteados de novo um a um (chave → variação). */
  variants: Record<string, number>;
}

export interface Language {
  /** Consoantes e vogais, na grafia latina. As primeiras aparecem mais. */
  consonants: string[];
  vowels: string[];
  /** Formas de sílaba ("CV", "CVC"…). As primeiras aparecem mais. */
  patterns: string[];
  /** Consoantes que podem fechar sílaba (vazio = todas). */
  codas: string[];
  minSyllables: number;
  maxSyllables: number;
  /** Semente das palavras geradas. */
  seed: number;
  order: WordOrder;
  adjective: "antes" | "depois";
  affixes: Affix[];
  words: Word[];
  scripts: WritingSystem[];
}

export interface Phoneme {
  p: string;
  hint: string;
}

/** Consoantes que a ficha oferece, com um exemplo de som em português. */
export const CONSONANTS: Phoneme[] = [
  { p: "p", hint: "p de pato" },
  { p: "b", hint: "b de bola" },
  { p: "t", hint: "t de tatu" },
  { p: "d", hint: "d de dado" },
  { p: "k", hint: "c de casa" },
  { p: "g", hint: "g de gato" },
  { p: "q", hint: "um k bem no fundo da garganta" },
  { p: "'", hint: "parada na garganta, como no meio de “uh-oh”" },
  { p: "m", hint: "m de mão" },
  { p: "n", hint: "n de nó" },
  { p: "ng", hint: "o n do inglês “sing”" },
  { p: "nh", hint: "nh de ninho" },
  { p: "f", hint: "f de faca" },
  { p: "v", hint: "v de vaca" },
  { p: "s", hint: "s de sapo" },
  { p: "z", hint: "z de zebra" },
  { p: "sh", hint: "ch de chuva" },
  { p: "zh", hint: "j de janela" },
  { p: "th", hint: "o th do inglês “think”" },
  { p: "dh", hint: "o th do inglês “this”" },
  { p: "kh", hint: "o ch do alemão “Bach”, raspado" },
  { p: "gh", hint: "um r raspado e vibrante na garganta" },
  { p: "h", hint: "o h do inglês “hello”" },
  { p: "r", hint: "r de caro" },
  { p: "rr", hint: "r vibrante, rolado na língua" },
  { p: "l", hint: "l de lua" },
  { p: "lh", hint: "lh de filho" },
  { p: "y", hint: "i de iate" },
  { p: "w", hint: "u de água" },
  { p: "ts", hint: "ts de tsé-tsé" },
  { p: "ch", hint: "tch de tchau" },
  { p: "j", hint: "dj de Djalma" },
];

export const VOWELS: Phoneme[] = [
  { p: "a", hint: "a de pá" },
  { p: "e", hint: "e de vê" },
  { p: "i", hint: "i de vi" },
  { p: "o", hint: "o de avô" },
  { p: "u", hint: "u de tu" },
  { p: "ae", hint: "é aberto, de pé" },
  { p: "oe", hint: "ó aberto, de pó" },
  { p: "ü", hint: "u do francês “lune”" },
  { p: "aa", hint: "a longo (dura mais)" },
  { p: "ii", hint: "i longo" },
  { p: "uu", hint: "u longo" },
  { p: "ai", hint: "ai de pai" },
  { p: "au", hint: "au de mau" },
  { p: "ei", hint: "ei de lei" },
  { p: "oi", hint: "oi de boi" },
];

export const PATTERNS: { p: string; hint: string }[] = [
  { p: "CV", hint: "consoante + vogal: ka, lo" },
  { p: "CVC", hint: "fechada por consoante: kan, lor" },
  { p: "V", hint: "só a vogal: a, e" },
  { p: "VC", hint: "vogal + consoante: an, or" },
  { p: "CCV", hint: "duas consoantes no começo: tra, kla" },
  { p: "CCVC", hint: "trak, klon" },
  { p: "CVCC", hint: "duas consoantes no fim: kant, lorn" },
];

export const WORD_ORDERS: { o: WordOrder; hint: string; example: string }[] = [
  { o: "SVO", hint: "como o português e o inglês", example: "O rei viu a montanha" },
  { o: "SOV", hint: "a mais comum do mundo (japonês, latim)", example: "O rei a montanha viu" },
  { o: "VSO", hint: "verbo primeiro (galês, árabe clássico)", example: "Viu o rei a montanha" },
  { o: "VOS", hint: "rara (malgaxe)", example: "Viu a montanha o rei" },
  { o: "OVS", hint: "muito rara, soa estranha e antiga", example: "A montanha viu o rei" },
  { o: "OSV", hint: "raríssima, como o Mestre Yoda", example: "A montanha o rei viu" },
];

export const SCRIPT_KINDS: { k: ScriptKind; name: string; hint: string }[] = [
  {
    k: "alfabeto",
    name: "Alfabeto",
    hint: "Um símbolo para cada som, consoantes e vogais (como o latino e o grego).",
  },
  {
    k: "abjad",
    name: "Abjad",
    hint: "Só as consoantes; quem lê deduz as vogais (como o hebraico e o árabe).",
  },
  {
    k: "abugida",
    name: "Abugida",
    hint: "A consoante leva uma vogal embutida; as outras vogais são marquinhas em cima ou embaixo (como o devanágari).",
  },
  {
    k: "silabario",
    name: "Silabário",
    hint: "Um símbolo para cada sílaba: ka, ke, ki… (como os kana do japonês).",
  },
  {
    k: "logografico",
    name: "Logográfico",
    hint: "Um símbolo para cada palavra do dicionário; o resto é escrito por sílabas (como o chinês).",
  },
];

export const GLYPH_STYLES: { s: GlyphStyle; name: string; hint: string }[] = [
  { s: "runico", name: "Rúnico", hint: "Traços retos, fáceis de entalhar em pedra e madeira." },
  { s: "cursivo", name: "Cursivo", hint: "Curvas fluidas, feitas com pena e tinta." },
  { s: "geometrico", name: "Geométrico", hint: "Círculos, arcos e pontos: arcano, celeste." },
  { s: "cuneiforme", name: "Cuneiforme", hint: "Cunhas marcadas no barro, como na Mesopotâmia." },
  { s: "pictografico", name: "Pictográfico", hint: "Blocos de traços que lembram desenhos." },
  {
    s: "latino",
    name: "Letras (abc)",
    hint: "Sem símbolos inventados: o idioma escrito com o nosso alfabeto.",
  },
];

export const DIRECTIONS: { d: Direction; name: string }[] = [
  { d: "ltr", name: "Da esquerda para a direita" },
  { d: "rtl", name: "Da direita para a esquerda" },
  { d: "ttb", name: "De cima para baixo, em colunas" },
  { d: "boustrofedon", name: "Bustrofédon (vai e volta, espelhando)" },
];

export const WORD_CLASSES: { c: WordClass; name: string }[] = [
  { c: "substantivo", name: "Substantivo" },
  { c: "verbo", name: "Verbo" },
  { c: "adjetivo", name: "Adjetivo" },
  { c: "pronome", name: "Pronome" },
  { c: "numero", name: "Número" },
  { c: "outra", name: "Outra" },
];

export const AFFIX_ROLES: { r: AffixRole; name: string }[] = [
  { r: "plural", name: "plural" },
  { r: "passado", name: "passado" },
  { r: "futuro", name: "futuro" },
  { r: "negacao", name: "negação" },
];

export interface LanguagePreset {
  id: string;
  /** Começa vazio: sem palavras nem afixos. */
  blank?: boolean;
  name: string;
  hint: string;
  consonants: string[];
  vowels: string[];
  patterns: string[];
  codas: string[];
  order: WordOrder;
  adjective: "antes" | "depois";
  script: { kind: ScriptKind; style: GlyphStyle; direction: Direction };
}

/** Pontos de partida: cada um com um "sabor" de som e uma escrita. */
export const LANGUAGE_PRESETS: LanguagePreset[] = [
  {
    id: "branco",
    blank: true,
    name: "Em branco",
    hint: "Sem sons, palavras nem gramática: monte tudo do seu jeito, passo a passo.",
    consonants: [],
    vowels: [],
    patterns: ["CV"],
    codas: [],
    order: "SVO",
    adjective: "depois",
    script: { kind: "alfabeto", style: "latino", direction: "ltr" },
  },
  {
    id: "abc",
    name: "Com letras (abc)",
    hint: "Sons próximos aos do português, escritos com o nosso alfabeto. Simples de ler.",
    consonants: ["t", "n", "r", "s", "l", "m", "d", "k", "v", "p", "b", "g", "f", "sh"],
    vowels: ["a", "e", "i", "o", "u"],
    patterns: ["CV", "CVC", "V"],
    codas: ["n", "r", "s", "l"],
    order: "SVO",
    adjective: "depois",
    script: { kind: "alfabeto", style: "latino", direction: "ltr" },
  },
  {
    id: "suave",
    name: "Suave e fluido",
    hint: "Muitos l, n e vogais abertas. Bom para povos antigos da floresta.",
    consonants: ["l", "n", "r", "th", "s", "m", "v", "f", "d", "y"],
    vowels: ["a", "e", "i", "o", "ae"],
    patterns: ["CV", "CVC", "V"],
    codas: ["l", "n", "r", "s", "th"],
    order: "VSO",
    adjective: "depois",
    script: { kind: "alfabeto", style: "cursivo", direction: "ltr" },
  },
  {
    id: "pedra",
    name: "Duro como pedra",
    hint: "Consoantes fortes e sílabas fechadas. Bom para povos da montanha.",
    consonants: ["k", "d", "r", "g", "z", "b", "kh", "m", "n", "t", "rr"],
    vowels: ["a", "u", "o", "i"],
    patterns: ["CVC", "CV", "CCVC", "CVCC"],
    codas: ["k", "r", "n", "m", "z", "d", "rr"],
    order: "SOV",
    adjective: "antes",
    script: { kind: "alfabeto", style: "runico", direction: "ltr" },
  },
  {
    id: "norte",
    name: "Do norte gelado",
    hint: "Sons secos e ásperos, de navegantes e guerreiros.",
    consonants: ["k", "t", "r", "s", "v", "h", "g", "n", "m", "l", "th", "f", "dh"],
    vowels: ["a", "e", "i", "o", "u", "ü"],
    patterns: ["CVC", "CV", "CCVC", "VC"],
    codas: ["r", "n", "k", "t", "l", "s", "th"],
    order: "SVO",
    adjective: "antes",
    script: { kind: "alfabeto", style: "runico", direction: "boustrofedon" },
  },
  {
    id: "deserto",
    name: "Das areias",
    hint: "Consoantes de garganta e vogais longas. Escrita sem vogais, da direita para a esquerda.",
    consonants: ["q", "s", "kh", "m", "r", "z", "sh", "d", "n", "l", "h", "'", "b", "t"],
    vowels: ["a", "i", "u", "aa", "ii", "uu"],
    patterns: ["CVC", "CV", "CVCC"],
    codas: [],
    order: "VSO",
    adjective: "depois",
    script: { kind: "abjad", style: "cursivo", direction: "rtl" },
  },
  {
    id: "ilhas",
    name: "Melodia das ilhas",
    hint: "Poucos sons e sílabas abertas, muito musical. Escrita por sílabas.",
    consonants: ["k", "l", "m", "n", "h", "p", "t", "w"],
    vowels: ["a", "e", "i", "o", "u"],
    patterns: ["CV", "V"],
    codas: [],
    order: "VSO",
    adjective: "depois",
    script: { kind: "silabario", style: "geometrico", direction: "ltr" },
  },
  {
    id: "imperio",
    name: "Império antigo",
    hint: "Sílabas curtas e precisas. Escrita de símbolos-palavra, em colunas.",
    consonants: ["sh", "t", "k", "m", "n", "ts", "ch", "l", "s", "h", "p", "y"],
    vowels: ["a", "o", "i", "u", "e", "ai", "au"],
    patterns: ["CV", "CVC"],
    codas: ["n", "ng"],
    order: "SOV",
    adjective: "antes",
    script: { kind: "logografico", style: "pictografico", direction: "ttb" },
  },
  {
    id: "serpente",
    name: "Sibilante",
    hint: "Cheio de s, sh e z, sussurrado. Escrita de marquinhas vocálicas.",
    consonants: ["s", "sh", "z", "h", "th", "k", "l", "n", "zh", "ts"],
    vowels: ["i", "e", "a", "ai", "ei"],
    patterns: ["CVC", "CV", "VC"],
    codas: ["s", "sh", "th", "z", "n"],
    order: "OSV",
    adjective: "depois",
    script: { kind: "abugida", style: "geometrico", direction: "ltr" },
  },
  {
    id: "barro",
    name: "Tábuas de barro",
    hint: "Sons da planície antiga, escritos com cunhas por sílaba.",
    consonants: ["b", "d", "g", "k", "l", "m", "n", "r", "s", "sh", "t", "z"],
    vowels: ["a", "e", "i", "u"],
    patterns: ["CV", "CVC", "V", "VC"],
    codas: ["n", "m", "r", "l", "sh", "k"],
    order: "SOV",
    adjective: "depois",
    script: { kind: "silabario", style: "cuneiforme", direction: "ltr" },
  },
];

const uid = () => crypto.randomUUID();

export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function newScript(
  name: string,
  kind: ScriptKind,
  style: GlyphStyle,
  direction: Direction = "ltr",
): WritingSystem {
  return { id: uid(), name, kind, style, direction, seed: newSeed(), variants: {} };
}

/** Idioma novo a partir de um modelo (as palavras e afixos vêm de `words.ts`). */
export function languageFromPreset(preset: LanguagePreset, seed = newSeed()): Language {
  const kindName =
    preset.script.style === "latino"
      ? "Letras latinas"
      : SCRIPT_KINDS.find((k) => k.k === preset.script.kind)!.name;
  return {
    consonants: [...preset.consonants],
    vowels: [...preset.vowels],
    patterns: [...preset.patterns],
    codas: [...preset.codas],
    minSyllables: 1,
    maxSyllables: 3,
    seed,
    order: preset.order,
    adjective: preset.adjective,
    affixes: [],
    words: [],
    scripts: [
      {
        ...newScript(kindName, preset.script.kind, preset.script.style, preset.script.direction),
        seed,
      },
    ],
  };
}

// --- Conferência do arquivo ---

const LIMIT = { list: 400, words: 5000, text: 200, form: 40 };

const pick = <T extends string>(v: unknown, ok: readonly T[], fallback: T): T =>
  typeof v === "string" && (ok as readonly string[]).includes(v) ? (v as T) : fallback;

/** Grafia de um som: letras minúsculas, sem espaço, curta. */
export function cleanPhoneme(v: unknown): string {
  if (typeof v !== "string") return "";
  return v
    .toLowerCase()
    .replace(/[\s<>&"]/g, "")
    .slice(0, 4);
}

function phonemeList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v.slice(0, LIMIT.list)) {
    const p = cleanPhoneme(x);
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

const text = (v: unknown, max = LIMIT.text) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fallback;
const id = (v: unknown) => (typeof v === "string" && v && v.length <= 64 ? v : uid());

const ORDERS = WORD_ORDERS.map((o) => o.o);
const KINDS = SCRIPT_KINDS.map((k) => k.k);
const STYLES = GLYPH_STYLES.map((s) => s.s);
const DIRS = DIRECTIONS.map((d) => d.d);
const CLASSES = WORD_CLASSES.map((c) => c.c);
const ROLES: AffixRole[] = ["plural", "passado", "futuro", "negacao", ""];

/** Confere um idioma lido do arquivo (pode ter sido editado à mão). */
export function sanitizeLanguage(raw: unknown): Language | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const consonants = phonemeList(r.consonants);
  const vowels = phonemeList(r.vowels).filter((v) => !consonants.includes(v));
  const patterns = Array.isArray(r.patterns)
    ? [
        ...new Set(
          r.patterns
            .filter((p): p is string => typeof p === "string" && /^[CV]{1,6}$/.test(p))
            .filter((p) => p.includes("V")),
        ),
      ]
    : [];
  const min = int(r.minSyllables, 1, 6, 1);
  const affixes: Affix[] = Array.isArray(r.affixes)
    ? r.affixes
        .slice(0, 100)
        .filter((a): a is Record<string, unknown> => !!a && typeof a === "object")
        .map((a) => ({
          id: id(a.id),
          meaning: text(a.meaning, 60),
          role: pick(a.role, ROLES, ""),
          kind: pick(a.kind, ["prefixo", "sufixo"] as const, "sufixo"),
          form: text(a.form, LIMIT.form).replace(/\s/g, ""),
        }))
    : [];
  const words: Word[] = Array.isArray(r.words)
    ? r.words
        .slice(0, LIMIT.words)
        .filter((w): w is Record<string, unknown> => !!w && typeof w === "object")
        .map((w) => ({
          id: id(w.id),
          word: text(w.word, 60).trim(),
          meaning: text(w.meaning),
          cls: pick(w.cls, CLASSES, "outra"),
        }))
    : [];
  const scripts: WritingSystem[] = Array.isArray(r.scripts)
    ? r.scripts
        .slice(0, 20)
        .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
        .map((s) => {
          const variants: Record<string, number> = {};
          if (s.variants && typeof s.variants === "object") {
            for (const [k, v] of Object.entries(s.variants as Record<string, unknown>).slice(
              0,
              2000,
            ))
              if (k.length <= 64 && typeof v === "number" && Number.isInteger(v) && v > 0)
                variants[k] = Math.min(v, 1e6);
          }
          return {
            id: id(s.id),
            name: text(s.name, 60) || "Escrita",
            kind: pick(s.kind, KINDS, "alfabeto"),
            style: pick(s.style, STYLES, "runico"),
            direction: pick(s.direction, DIRS, "ltr"),
            seed: int(s.seed, 0, 2 ** 32 - 1, 1),
            variants,
          };
        })
    : [];
  return {
    consonants,
    vowels,
    patterns: patterns.length ? patterns : ["CV"],
    codas: phonemeList(r.codas).filter((c) => consonants.includes(c)),
    minSyllables: min,
    maxSyllables: int(r.maxSyllables, min, 6, Math.max(min, 3)),
    seed: int(r.seed, 0, 2 ** 32 - 1, 1),
    order: pick(r.order, ORDERS, "SVO"),
    adjective: pick(r.adjective, ["antes", "depois"] as const, "depois"),
    affixes,
    words,
    scripts,
  };
}
