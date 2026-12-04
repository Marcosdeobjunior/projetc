import { describe, expect, it } from "vitest";
import { KeyValueFs, MemoryStore } from "../platform/kvFs";
import { readLanguage, writeLanguage } from "./io";
import { LANGUAGE_PRESETS, languageFromPreset, sanitizeLanguage, type Language } from "./language";
import { buildGlyphs, glyphKeys, writeText, type GlyphUnit } from "./script";
import { translate } from "./translate";
import {
  addBasicVocabulary,
  applyAffix,
  defaultAffixes,
  generateWord,
  sampleWords,
  tokenize,
} from "./words";

const preset = (id: string) => LANGUAGE_PRESETS.find((p) => p.id === id)!;

function lang(id = "pedra", seed = 42): Language {
  const base = languageFromPreset(preset(id), seed);
  const withAffixes = { ...base, affixes: defaultAffixes(base) };
  return { ...withAffixes, words: addBasicVocabulary(withAffixes) };
}

describe("sons e palavras", () => {
  it("separa o texto pegando o som mais longo", () => {
    const l = { consonants: ["s", "sh", "k"], vowels: ["a", "aa"] };
    expect(tokenize("shaak", l).map((s) => s.t)).toEqual(["sh", "aa", "k"]);
    expect(tokenize("sa-k", l).map((s) => s.type)).toEqual(["C", "V", "other", "C"]);
  });

  it("gera palavras estáveis, só com sons do idioma", () => {
    const l = lang();
    const w = generateWord(l, "espada");
    expect(generateWord(l, "espada")).toBe(w);
    for (const s of sampleWords(l, 30, 3)) {
      expect(tokenize(s, l).every((t) => t.type !== "other")).toBe(true);
    }
  });

  it("não repete palavras no vocabulário básico", () => {
    const l = lang("ilhas");
    const words = l.words.map((w) => w.word);
    expect(new Set(words).size).toBe(words.length);
    expect(addBasicVocabulary(l)).toHaveLength(l.words.length);
  });

  it("aplica prefixos e sufixos", () => {
    expect(applyAffix("kar", { kind: "sufixo", form: "im" })).toBe("karim");
    expect(applyAffix("kar", { kind: "prefixo", form: "na" })).toBe("nakar");
  });
});

describe("tradutor", () => {
  const base = lang();
  const word = (m: string) => base.words.find((w) => w.meaning.split(",")[0] === m)!.word;
  const affix = (r: string) => base.affixes.find((a) => a.role === r)!;

  it("reordena a frase e o adjetivo, sem artigos", () => {
    const sov: Language = { ...base, order: "SOV", adjective: "antes" };
    const t = translate(sov, "O rei viu a grande montanha.");
    expect(t.missing).toEqual([]);
    const words = t.sentences[0]!.map((w) => w.gloss);
    expect(words).toEqual(["rei", "grande", "montanha", "ver + passado"]);
    expect(t.text.endsWith(".")).toBe(true);
  });

  it("entende plural, futuro e negação", () => {
    // Sem a palavra "não" no dicionário, a negação vira afixo.
    const semNao = { ...base, words: base.words.filter((w) => w.meaning !== "não") };
    const t = translate(semNao, "não lutará reis");
    const find = (g: string) => t.sentences[0]!.find((w) => w.gloss === g);
    const neg = find("negação + lutar + futuro");
    const plural = find("rei + plural");
    expect(neg!.word).toBe(
      applyAffix(applyAffix(word("lutar"), affix("futuro")), affix("negacao")),
    );
    expect(plural!.word).toBe(applyAffix(word("rei"), affix("plural")));
  });

  it("lista as palavras que faltam", () => {
    expect(translate(base, "O dragão voou").missing).toEqual(["dragão", "voou"]);
  });
});

describe("escritas", () => {
  it("escreve conforme o tipo", () => {
    const l: Language = { ...lang(), consonants: ["k", "r", "n"], vowels: ["a", "i"] };
    const units = (kind: Language["scripts"][number]["kind"], text: string) =>
      writeText(text, l, { ...l.scripts[0]!, kind })[0]!.filter(
        (u): u is GlyphUnit => u.kind === "glyph",
      );
    expect(units("alfabeto", "kira").map((u) => u.key)).toEqual(["k", "i", "r", "a"]);
    expect(units("abjad", "akira").map((u) => u.key)).toEqual(["a", "k", "r"]);
    expect(units("silabario", "kirn").map((u) => u.key)).toEqual(["k·i", "r", "n"]);
    const abugida = units("abugida", "kirak");
    expect(abugida.map((u) => [u.key, u.mark])).toEqual([
      ["k", "i"],
      ["r", undefined],
      ["k", "∅"],
    ]);
  });

  it("logogramas para palavras do dicionário", () => {
    const l = lang();
    const w = l.words[0]!.word;
    const script = { ...l.scripts[0]!, kind: "logografico" as const };
    const [u] = writeText(w, l, script)[0]!;
    expect(u).toMatchObject({ kind: "glyph", key: `w:${w.toLowerCase()}` });
  });

  it("desenha todos os símbolos, sem dois iguais", () => {
    for (const p of LANGUAGE_PRESETS) {
      // Letras latinas não têm símbolos desenhados.
      if (p.script.style === "latino") continue;
      const l = languageFromPreset(p, 7);
      for (const kind of ["alfabeto", "silabario", "abugida"] as const) {
        const script = { ...l.scripts[0]!, kind };
        const t = buildGlyphs(l, script);
        const { glyphs } = glyphKeys(l, script);
        expect(t.glyphs.size).toBe(glyphs.length);
        const sigs = [...t.glyphs.values()].map((s) => s.map((x) => x.d).join("|"));
        expect(new Set(sigs).size).toBe(sigs.length);
      }
    }
  });

  it("todos os estilos desenham símbolos distintos para muitos sons", () => {
    const l = { ...languageFromPreset(LANGUAGE_PRESETS[2]!, 3), vowels: ["a", "e", "i", "o", "u"] };
    for (const style of [
      "runico",
      "cursivo",
      "geometrico",
      "cuneiforme",
      "pictografico",
    ] as const) {
      const script = { ...l.scripts[0]!, kind: "silabario" as const, style };
      const t = buildGlyphs(l, script);
      const sigs = [...t.glyphs.values()].map((s) => s.map((x) => x.d).join("|"));
      expect(sigs.every((x) => x.length > 0)).toBe(true);
      expect(new Set(sigs).size).toBe(sigs.length);
    }
  });

  it("letras latinas escrevem o texto, sem símbolos", () => {
    const l = languageFromPreset(
      LANGUAGE_PRESETS.find((p) => p.id === "abc")!,
      1,
    );
    const t = buildGlyphs(l, l.scripts[0]!);
    expect([...t.glyphs.values()].every((s) => s.length === 0)).toBe(true);
  });

  it("trocar a variação troca só aquele símbolo", () => {
    const l = lang();
    const s = l.scripts[0]!;
    const a = buildGlyphs(l, s);
    const b = buildGlyphs(l, { ...s, variants: { k: 1 } });
    expect(b.glyphs.get("k")).not.toEqual(a.glyphs.get("k"));
    expect(b.glyphs.get("d")).toEqual(a.glyphs.get("d"));
  });
});

describe("arquivo", () => {
  it("grava e lê o idioma", async () => {
    const fs = new KeyValueFs(new MemoryStore(), "browser:teste");
    const l = lang();
    await writeLanguage(fs, "nt_1", l);
    expect(await readLanguage(fs, "nt_1")).toEqual(l);
    expect(await readLanguage(fs, "nt_2")).toBeNull();
  });

  it("confere dados ruins", () => {
    const l = sanitizeLanguage({
      consonants: ["K", "k", 3, "<b>"],
      vowels: [],
      patterns: ["CC", "CV", "XYZ"],
      order: "ZZZ",
      scripts: [{ kind: "runas", seed: -1, variants: { a: 2, b: "x" } }],
      words: [{ word: "ka", cls: "nada" }],
    })!;
    expect(l.consonants).toEqual(["k", "b"]);
    expect(l.vowels).toEqual([]);
    expect(l.patterns).toEqual(["CV"]);
    expect(l.order).toBe("SVO");
    expect(l.scripts[0]).toMatchObject({ kind: "alfabeto", seed: 1, variants: { a: 2 } });
    expect(l.words[0]!.cls).toBe("outra");
    expect(sanitizeLanguage("x")).toBeNull();
  });
});
