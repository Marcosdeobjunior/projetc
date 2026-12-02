import { useEffect, useMemo, useState } from "react";
import {
  AFFIX_ROLES,
  CONSONANTS,
  DIRECTIONS,
  GLYPH_STYLES,
  LANGUAGE_PRESETS,
  PATTERNS,
  SCRIPT_KINDS,
  VOWELS,
  WORD_CLASSES,
  WORD_ORDERS,
  cleanPhoneme,
  languageFromPreset,
  newScript,
  newSeed,
  type Affix,
  type Language,
  type LanguagePreset,
  type Phoneme,
  type WordClass,
  type WritingSystem,
} from "../conlang/language";
import { drawGlyph, glyphKeys, keyLabel, logogramMeaning, markBelow } from "../conlang/script";
import { guessClass, translate } from "../conlang/translate";
import {
  BASIC_VOCABULARY,
  addBasicVocabulary,
  applyAffix,
  defaultAffixes,
  generateAffix,
  generateNames,
  generateWord,
  meaningsOf,
  newWord,
  sampleWords,
} from "../conlang/words";
import { hashSeed } from "../world/geom";
import { useLanguages } from "../state/languages";
import { Icon } from "./Icon";
import { Glyph, ScriptText, useGlyphTable } from "./ScriptText";
import { Select } from "./Select";

/** Texto que só grava ao sair do campo (ou Enter). */
function TextField({
  value,
  label,
  placeholder,
  className = "text-input",
  onCommit,
}: {
  value: string;
  label: string;
  placeholder?: string;
  className?: string;
  onCommit(v: string): void;
}) {
  return (
    <input
      key={value}
      className={className}
      aria-label={label}
      placeholder={placeholder}
      defaultValue={value}
      onBlur={(e) => e.target.value !== value && onCommit(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

const copy = (text: string) => {
  try {
    void navigator.clipboard?.writeText(text);
  } catch {
    // sem área de transferência: tudo bem
  }
};

type Tab = "sons" | "palavras" | "gramatica" | "escrita" | "tradutor";
const TABS: [Tab, string, string][] = [
  ["sons", "1. Sons", "music"],
  ["palavras", "2. Dicionário", "book"],
  ["gramatica", "3. Gramática", "list"],
  ["escrita", "4. Escritas", "type"],
  ["tradutor", "5. Tradutor", "swap"],
];

/**
 * Criador de idiomas da ficha de idioma: sons, dicionário, gramática,
 * escritas (alfabeto, runas, silabário…) e um tradutor de rascunho.
 */
export function LanguageEditor({ noteId }: { noteId: string }) {
  const lang = useLanguages((s) => s.langs[noteId]);
  const save = useLanguages((s) => s.save);
  const [tab, setTab] = useState<Tab>("sons");
  const [restart, setRestart] = useState(false);

  useEffect(() => {
    void useLanguages.getState().load(noteId);
  }, [noteId]);

  if (lang === undefined) return null;

  const start = (preset: LanguagePreset) => {
    const base = languageFromPreset(preset);
    if (preset.blank) void save(noteId, base);
    else {
      const withAffixes = { ...base, affixes: defaultAffixes(base) };
      void save(noteId, { ...withAffixes, words: addBasicVocabulary(withAffixes) });
    }
    setRestart(false);
    setTab("sons");
  };

  if (lang === null || restart) {
    return (
      <section className="lang-editor">
        <div className="lang-head">
          <h3>Criador de idioma</h3>
          {restart && (
            <button type="button" className="btn ghost sm" onClick={() => setRestart(false)}>
              Cancelar
            </button>
          )}
        </div>
        <p className="muted small">
          {restart
            ? "Escolher outro modelo troca tudo deste idioma: sons, dicionário, gramática e escritas."
            : "Monte o idioma em cinco passos: os sons, as palavras, a gramática, a escrita e um tradutor para testar. Comece por um modelo; tudo muda à vontade depois."}
        </p>
        <PresetPicker onPick={start} />
      </section>
    );
  }

  const update = (patch: Partial<Language>) => void save(noteId, { ...lang, ...patch });

  return (
    <section className="lang-editor">
      <div className="lang-head">
        <h3>Criador de idioma</h3>
        <span className="muted small">
          {lang.consonants.length + lang.vowels.length} sons · {lang.words.length} palavras ·{" "}
          {lang.scripts.length} {lang.scripts.length === 1 ? "escrita" : "escritas"}
        </span>
        <button
          type="button"
          className="btn ghost sm"
          title="Recomeçar a partir de outro modelo"
          onClick={() => setRestart(true)}
        >
          <Icon name="refresh" size={13} /> Outro modelo
        </button>
      </div>
      <nav className="lang-tabs" aria-label="Passos do idioma">
        {TABS.map(([k, name, icon]) => (
          <button
            key={k}
            type="button"
            aria-current={tab === k ? "page" : undefined}
            onClick={() => setTab(k)}
          >
            <Icon name={icon} size={14} /> {name}
          </button>
        ))}
      </nav>
      {tab === "sons" && <SoundsTab lang={lang} update={update} />}
      {tab === "palavras" && <WordsTab lang={lang} update={update} />}
      {tab === "gramatica" && <GrammarTab lang={lang} update={update} />}
      {tab === "escrita" && <ScriptsTab lang={lang} update={update} />}
      {tab === "tradutor" && <TranslatorTab lang={lang} update={update} />}
    </section>
  );
}

type TabProps = { lang: Language; update(patch: Partial<Language>): void };

/** Cartões dos modelos, com palavras e símbolos de amostra. */
function PresetPicker({ onPick }: { onPick(p: LanguagePreset): void }) {
  const previews = useMemo(
    () =>
      LANGUAGE_PRESETS.map((p) => {
        const lang = languageFromPreset(p, hashSeed(p.id));
        const script = lang.scripts[0]!;
        return {
          p,
          words: sampleWords(lang, 4, 1),
          glyphs: lang.consonants.slice(0, 5).map((c) => drawGlyph(script.style, script.seed, c)),
        };
      }),
    [],
  );
  return (
    <ul className="lang-presets">
      {previews.map(({ p, words, glyphs }) => (
        <li key={p.id}>
          <button type="button" className="lang-preset" onClick={() => onPick(p)}>
            <span className="lang-preset-glyphs" aria-hidden>
              {p.blank ? (
                <Icon name="plus" size={22} />
              ) : p.script.style === "latino" ? (
                <span className="lang-abc">Aa Bb Cc</span>
              ) : (
                glyphs.map((g, i) => <Glyph key={i} strokes={g} size={26} />)
              )}
            </span>
            <b>{p.name}</b>
            <small>{p.hint}</small>
            {words.length > 0 && <i>{words.join(" · ")}</i>}
          </button>
        </li>
      ))}
    </ul>
  );
}

// --- 1. Sons ---

function PhonemeChips({
  catalog,
  chosen,
  onChange,
  label,
}: {
  catalog: Phoneme[];
  chosen: string[];
  onChange(next: string[]): void;
  label: string;
}) {
  const [extra, setExtra] = useState("");
  const custom = chosen.filter((p) => !catalog.some((c) => c.p === p));
  const all = [...catalog, ...custom.map((p) => ({ p, hint: "som criado por você" }))];
  const add = () => {
    const p = cleanPhoneme(extra);
    if (p && !chosen.includes(p)) onChange([...chosen, p]);
    setExtra("");
  };
  return (
    <>
      <div className="lang-chips" role="group" aria-label={label}>
        {all.map(({ p, hint }) => {
          const on = chosen.includes(p);
          return (
            <button
              key={p}
              type="button"
              className="lang-chip"
              aria-pressed={on}
              title={hint}
              onClick={() => onChange(on ? chosen.filter((x) => x !== p) : [...chosen, p])}
            >
              {p}
            </button>
          );
        })}
        <span className="lang-add">
          <input
            className="text-input"
            value={extra}
            placeholder="outro"
            aria-label={`Acrescentar ${label.toLowerCase()}`}
            maxLength={4}
            onChange={(e) => setExtra(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <button type="button" className="btn ghost sm" onClick={add} disabled={!extra.trim()}>
            <Icon name="plus" size={13} />
          </button>
        </span>
      </div>
    </>
  );
}

/** Lista na ordem de frequência: clicar leva o item para a frente. */
function FrequencyOrder({ items, onChange }: { items: string[]; onChange(v: string[]): void }) {
  if (items.length < 2) return null;
  return (
    <p className="lang-order small">
      <span className="muted">Mais comuns primeiro (clique para trazer para a frente):</span>{" "}
      {items.map((p, i) => (
        <button
          key={p}
          type="button"
          className="lang-order-item"
          disabled={i === 0}
          onClick={() => onChange([p, ...items.filter((x) => x !== p)])}
        >
          {p}
        </button>
      ))}
    </p>
  );
}

function SoundsTab({ lang, update }: TabProps) {
  const [sample, setSample] = useState(1);
  const words = useMemo(() => sampleWords(lang, 16, sample), [lang, sample]);
  const sylOptions = [1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }));
  return (
    <div className="lang-tab">
      <p className="lang-intro">
        Todo idioma começa pelos sons. Escolha as consoantes e vogais que ele usa (passe o mouse
        para ver como cada uma soa) e o formato das sílabas. Embaixo aparecem palavras de amostra
        para você ouvir o “sotaque” do idioma.
      </p>
      <div className="lang-block">
        <h4>Consoantes</h4>
        <PhonemeChips
          catalog={CONSONANTS}
          chosen={lang.consonants}
          label="Consoantes"
          onChange={(consonants) =>
            update({ consonants, codas: lang.codas.filter((c) => consonants.includes(c)) })
          }
        />
        <FrequencyOrder items={lang.consonants} onChange={(consonants) => update({ consonants })} />
      </div>
      <div className="lang-block">
        <h4>Vogais</h4>
        <PhonemeChips
          catalog={VOWELS}
          chosen={lang.vowels}
          label="Vogais"
          onChange={(vowels) => vowels.length && update({ vowels })}
        />
        <FrequencyOrder items={lang.vowels} onChange={(vowels) => update({ vowels })} />
      </div>
      <div className="lang-block">
        <h4>Sílabas</h4>
        <p className="muted small">C = consoante, V = vogal.</p>
        <div className="lang-chips" role="group" aria-label="Formas de sílaba">
          {PATTERNS.map(({ p, hint }) => {
            const on = lang.patterns.includes(p);
            return (
              <button
                key={p}
                type="button"
                className="lang-chip"
                aria-pressed={on}
                title={hint}
                onClick={() => {
                  const next = on ? lang.patterns.filter((x) => x !== p) : [...lang.patterns, p];
                  if (next.length) update({ patterns: next });
                }}
              >
                {p}
              </button>
            );
          })}
        </div>
        <FrequencyOrder items={lang.patterns} onChange={(patterns) => update({ patterns })} />
        {lang.patterns.some((p) => /VC/.test(p)) && (
          <>
            <p className="muted small">
              Consoantes que podem fechar sílaba (nenhuma marcada = todas):
            </p>
            <div className="lang-chips" role="group" aria-label="Consoantes no fim da sílaba">
              {lang.consonants.map((c) => {
                const on = lang.codas.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    className="lang-chip sm"
                    aria-pressed={on}
                    onClick={() =>
                      update({ codas: on ? lang.codas.filter((x) => x !== c) : [...lang.codas, c] })
                    }
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </>
        )}
        <div className="lang-row">
          <span className="muted small">Sílabas por palavra: de</span>
          <Select
            value={String(lang.minSyllables)}
            options={sylOptions}
            onChange={(v) => {
              const min = Number(v) || 1;
              update({ minSyllables: min, maxSyllables: Math.max(min, lang.maxSyllables) });
            }}
          />
          <span className="muted small">a</span>
          <Select
            value={String(lang.maxSyllables)}
            options={sylOptions}
            onChange={(v) => {
              const max = Number(v) || 1;
              update({ maxSyllables: max, minSyllables: Math.min(max, lang.minSyllables) });
            }}
          />
        </div>
      </div>
      <div className="lang-block lang-sample">
        <div className="lang-row">
          <h4>Como soa</h4>
          <button type="button" className="btn ghost sm" onClick={() => setSample((s) => s + 1)}>
            <Icon name="refresh" size={13} /> Outras palavras
          </button>
        </div>
        {words.length ? (
          <p className="lang-words">{words.join(" · ")}</p>
        ) : (
          <p className="muted small">Escolha pelo menos uma vogal para ouvir palavras.</p>
        )}
      </div>
    </div>
  );
}

// --- 2. Dicionário ---

function WordsTab({ lang, update }: TabProps) {
  const [meaning, setMeaning] = useState("");
  const [cls, setCls] = useState<WordClass>("substantivo");
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [nameSeed, setNameSeed] = useState(1);
  const script = lang.scripts[0];
  const table = useGlyphTable(lang, script);
  const names = useMemo(() => generateNames(lang, 12, nameSeed), [lang, nameSeed]);
  const known = new Set(lang.words.flatMap((w) => meaningsOf(w.meaning)));
  const missingBasic = BASIC_VOCABULARY.filter(
    ([m]) => !meaningsOf(m).some((x) => known.has(x)),
  ).length;
  const classOptions = WORD_CLASSES.map((c) => ({ value: c.c, label: c.name }));
  const q = query.trim().toLowerCase();
  const shown = lang.words
    .filter((w) => !q || w.word.toLowerCase().includes(q) || w.meaning.toLowerCase().includes(q))
    .sort((a, b) => a.meaning.localeCompare(b.meaning, "pt-BR"));
  const setWord = (id: string, patch: Partial<(typeof lang.words)[number]>) =>
    update({ words: lang.words.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  const canGenerate = lang.vowels.length > 0;
  const add = () => {
    if (!meaning.trim() || (!typed.trim() && !canGenerate)) return;
    update({ words: [...lang.words, newWord(lang, meaning, cls, typed)] });
    setMeaning("");
    setTyped("");
  };

  return (
    <div className="lang-tab">
      <p className="lang-intro">
        O dicionário guarda as palavras do idioma. Escreva o significado em português e deixe a
        palavra em branco para o Tália criar uma com os sons do idioma, ou escreva a sua. Vários
        significados vão separados por vírgula (“rei, rainha”).
      </p>
      <div className="lang-block">
        <div className="lang-row lang-new-word">
          <input
            className="text-input"
            placeholder="Significado (ex.: espada)"
            aria-label="Significado"
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <Select value={cls} options={classOptions} onChange={(v) => setCls(v as WordClass)} />
          <input
            className="text-input"
            placeholder={
              canGenerate
                ? "Palavra (vazio = criar)"
                : "Palavra (escolha vogais em Sons para criar)"
            }
            aria-label="Palavra no idioma"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <button
            type="button"
            className="btn sm"
            disabled={!meaning.trim() || (!typed.trim() && !canGenerate)}
            onClick={add}
          >
            <Icon name="plus" size={13} /> Adicionar
          </button>
        </div>
        <div className="lang-row">
          <input
            className="text-input"
            placeholder="Procurar no dicionário"
            aria-label="Procurar no dicionário"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {missingBasic > 0 && canGenerate && (
            <button
              type="button"
              className="btn ghost sm"
              title="Palavras do dia a dia: pronomes, números, natureza, família, verbos comuns"
              onClick={() => update({ words: addBasicVocabulary(lang) })}
            >
              <Icon name="sparkle" size={13} /> Vocabulário básico ({missingBasic})
            </button>
          )}
        </div>
        {shown.length === 0 ? (
          <p className="muted small">{q ? "Nada encontrado." : "Nenhuma palavra ainda."}</p>
        ) : (
          <div className="lang-table-wrap">
            <table className="lang-table">
              <thead>
                <tr>
                  {script && <th>{script.name}</th>}
                  <th>Palavra</th>
                  <th>Significado</th>
                  <th>Classe</th>
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {shown.map((w) => (
                  <tr key={w.id}>
                    {script && (
                      <td className="lang-script-cell">
                        <ScriptText
                          lang={lang}
                          script={script}
                          text={w.word}
                          size={18}
                          table={table}
                        />
                      </td>
                    )}
                    <td>
                      <TextField
                        className="lang-cell-input strong"
                        value={w.word}
                        label="Palavra"
                        onCommit={(v) => v.trim() && setWord(w.id, { word: v.trim() })}
                      />
                    </td>
                    <td>
                      <TextField
                        className="lang-cell-input"
                        value={w.meaning}
                        label="Significado"
                        onCommit={(v) => v.trim() && setWord(w.id, { meaning: v.trim() })}
                      />
                    </td>
                    <td>
                      <Select
                        value={w.cls}
                        options={classOptions}
                        onChange={(v) => setWord(w.id, { cls: (v || "outra") as WordClass })}
                      />
                    </td>
                    <td className="lang-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Criar outra palavra para este significado"
                        onClick={() =>
                          setWord(w.id, {
                            word: generateWord(
                              { ...lang, seed: newSeed() },
                              w.meaning,
                              new Set(lang.words.map((x) => x.word)),
                            ),
                          })
                        }
                      >
                        <Icon name="refresh" size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Tirar do dicionário"
                        onClick={() => update({ words: lang.words.filter((x) => x.id !== w.id) })}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {canGenerate && (
        <div className="lang-block">
          <div className="lang-row">
            <h4>Nomes para personagens e lugares</h4>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setNameSeed((s) => s + 1)}
            >
              <Icon name="refresh" size={13} /> Outros
            </button>
          </div>
          <p className="muted small">Clique num nome para copiar.</p>
          <div className="lang-chips">
            {names.map((n) => (
              <button key={n} type="button" className="lang-chip name" onClick={() => copy(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// --- 3. Gramática ---

function GrammarTab({ lang, update }: TabProps) {
  const noun = lang.words.find((w) => w.cls === "substantivo")?.word ?? "kala";
  const verb = lang.words.find((w) => w.cls === "verbo")?.word ?? "mori";
  const setAffix = (id: string, patch: Partial<Affix>) =>
    update({ affixes: lang.affixes.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const roleName = (r: Affix["role"]) => AFFIX_ROLES.find((x) => x.r === r)?.name;
  return (
    <div className="lang-tab">
      <p className="lang-intro">
        A gramática diz como as palavras se juntam. Aqui ficam o essencial: a ordem da frase, onde
        vai o adjetivo e os afixos, pedacinhos grudados no começo (prefixo) ou no fim (sufixo) da
        palavra para mudar o sentido, como o “-s” do plural em português.
      </p>
      <div className="lang-block">
        <h4>Ordem da frase</h4>
        <p className="muted small">S = sujeito (quem faz), V = verbo, O = objeto (o que sofre).</p>
        <div className="lang-cards" role="radiogroup" aria-label="Ordem da frase">
          {WORD_ORDERS.map(({ o, hint, example }) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={lang.order === o}
              className="lang-card"
              onClick={() => update({ order: o })}
            >
              <b>{o}</b>
              <small>{hint}</small>
              <i>“{example}”</i>
            </button>
          ))}
        </div>
      </div>
      <div className="lang-block">
        <h4>Adjetivo</h4>
        <div className="lang-cards" role="radiogroup" aria-label="Posição do adjetivo">
          {(
            [
              ["antes", "Antes do substantivo", "“grande casa”, como no inglês"],
              ["depois", "Depois do substantivo", "“casa grande”, como no português"],
            ] as const
          ).map(([v, name, hint]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={lang.adjective === v}
              className="lang-card"
              onClick={() => update({ adjective: v })}
            >
              <b>{name}</b>
              <small>{hint}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="lang-block">
        <div className="lang-row">
          <h4>Afixos</h4>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() =>
              update({
                affixes: [
                  ...lang.affixes,
                  {
                    id: crypto.randomUUID(),
                    meaning: "",
                    role: "",
                    kind: "sufixo",
                    form: generateAffix(lang, `novo-${lang.affixes.length}-${newSeed()}`),
                  },
                ],
              })
            }
          >
            <Icon name="plus" size={13} /> Novo afixo
          </button>
        </div>
        <p className="muted small">
          Os de plural, passado, futuro e negação são usados pelo tradutor. Crie outros à vontade:
          diminutivo, “lugar de”, “pessoa que faz”…
        </p>
        <ul className="lang-affixes">
          {lang.affixes.map((a) => {
            const example = applyAffix(
              a.role === "passado" || a.role === "futuro" ? verb : noun,
              a,
            );
            return (
              <li key={a.id}>
                <TextField
                  className="lang-cell-input"
                  value={a.meaning}
                  label="O que indica"
                  placeholder="o que indica (ex.: diminutivo)"
                  onCommit={(v) => setAffix(a.id, { meaning: v })}
                />
                {a.role && <span className="lang-tag">tradutor: {roleName(a.role)}</span>}
                <Select
                  value={a.kind}
                  options={[
                    { value: "prefixo", label: "Prefixo (antes)" },
                    { value: "sufixo", label: "Sufixo (depois)" },
                  ]}
                  onChange={(v) => setAffix(a.id, { kind: v === "prefixo" ? "prefixo" : "sufixo" })}
                />
                <TextField
                  className="lang-cell-input strong short"
                  value={a.form}
                  label="Forma"
                  onCommit={(v) => setAffix(a.id, { form: v.replace(/\s/g, "") })}
                />
                <span className="muted small lang-example">{example}</span>
                <span className="lang-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Criar outra forma"
                    onClick={() =>
                      setAffix(a.id, { form: generateAffix(lang, `${a.id}-${newSeed()}`) })
                    }
                  >
                    <Icon name="refresh" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Tirar este afixo"
                    onClick={() => update({ affixes: lang.affixes.filter((x) => x.id !== a.id) })}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// --- 4. Escritas ---

const TABLE_LIMIT = 240;

function ScriptsTab({ lang, update }: TabProps) {
  const [currentId, setCurrentId] = useState(lang.scripts[0]?.id ?? "");
  const script = lang.scripts.find((s) => s.id === currentId) ?? lang.scripts[0];
  const table = useGlyphTable(lang, script);
  const sampleText = useMemo(
    () =>
      lang.words
        .slice(0, 4)
        .map((w) => w.word)
        .join(" ") || lang.vowels.join(""),
    [lang.words, lang.vowels],
  );
  const [proof, setProof] = useState("");
  const setScript = (patch: Partial<WritingSystem>) =>
    script &&
    update({ scripts: lang.scripts.map((s) => (s.id === script.id ? { ...s, ...patch } : s)) });
  const addScript = () => {
    const s = newScript(`Escrita ${lang.scripts.length + 1}`, "alfabeto", "runico");
    update({ scripts: [...lang.scripts, s] });
    setCurrentId(s.id);
  };

  return (
    <div className="lang-tab">
      <p className="lang-intro">
        Um idioma pode ter várias escritas: runas para entalhar, uma cursiva para os livros, uma
        antiga só dos sacerdotes. Escolha o tipo (o que cada símbolo representa) e o estilo (o
        traço); o Tália desenha os símbolos. Clique num símbolo da tabela para sortear outro.
      </p>
      <div className="lang-row lang-script-list">
        {lang.scripts.map((s) => (
          <button
            key={s.id}
            type="button"
            className="lang-chip"
            aria-pressed={s.id === script?.id}
            onClick={() => setCurrentId(s.id)}
          >
            {s.name}
          </button>
        ))}
        <button type="button" className="btn ghost sm" onClick={addScript}>
          <Icon name="plus" size={13} /> Nova escrita
        </button>
      </div>
      {!script || !table ? (
        <p className="muted small">Nenhuma escrita: o idioma é só falado.</p>
      ) : (
        <>
          <div className="lang-block">
            <div className="lang-row">
              <TextField
                value={script.name}
                label="Nome da escrita"
                onCommit={(v) => v.trim() && setScript({ name: v.trim().slice(0, 60) })}
              />
              <Select
                value={script.direction}
                options={DIRECTIONS.map((d) => ({ value: d.d, label: d.name }))}
                onChange={(v) => v && setScript({ direction: v as WritingSystem["direction"] })}
              />
              {script.style !== "latino" && (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setScript({ seed: newSeed(), variants: {} })}
                >
                  <Icon name="refresh" size={13} /> Sortear todos os símbolos
                </button>
              )}
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  update({ scripts: lang.scripts.filter((s) => s.id !== script.id) });
                  setCurrentId("");
                }}
              >
                <Icon name="trash" size={13} /> Tirar escrita
              </button>
            </div>
          </div>
          <div className="lang-block">
            <h4>Tipo</h4>
            <div className="lang-cards" role="radiogroup" aria-label="Tipo de escrita">
              {SCRIPT_KINDS.map(({ k, name, hint }) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={script.kind === k}
                  className="lang-card"
                  onClick={() => setScript({ kind: k })}
                >
                  <b>{name}</b>
                  <small>{hint}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="lang-block">
            <h4>Estilo</h4>
            <div className="lang-cards" role="radiogroup" aria-label="Estilo dos símbolos">
              {GLYPH_STYLES.map(({ s, name, hint }) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={script.style === s}
                  className="lang-card"
                  onClick={() => setScript({ style: s, variants: {} })}
                >
                  <span className="lang-preset-glyphs" aria-hidden>
                    {s === "latino" ? (
                      <span className="lang-abc">Aa Bb Cc</span>
                    ) : (
                      (lang.consonants.length ? lang.consonants : ["b", "k", "t", "m"])
                        .slice(0, 4)
                        .map((c) => (
                          <Glyph key={c} strokes={drawGlyph(s, script.seed, c)} size={22} />
                        ))
                    )}
                  </span>
                  <b>{name}</b>
                  <small>{hint}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="lang-block">
            <h4>Teste</h4>
            <input
              className="text-input wide"
              aria-label="Texto para escrever"
              placeholder={sampleText}
              value={proof}
              onChange={(e) => setProof(e.target.value)}
            />
            <div className="lang-proof">
              <ScriptText
                lang={lang}
                script={script}
                text={proof || sampleText}
                size={34}
                table={table}
              />
            </div>
          </div>
          <GlyphTableView lang={lang} script={script} table={table} setScript={setScript} />
        </>
      )}
    </div>
  );
}

function GlyphTableView({
  lang,
  script,
  table,
  setScript,
}: {
  lang: Language;
  script: WritingSystem;
  table: NonNullable<ReturnType<typeof useGlyphTable>>;
  setScript(patch: Partial<WritingSystem>): void;
}) {
  const { glyphs, marks } = glyphKeys(lang, script);
  const reroll = (key: string) =>
    setScript({ variants: { ...script.variants, [key]: (script.variants[key] ?? 0) + 1 } });
  const sample = lang.consonants[0];
  const sampleGlyph = sample ? table.glyphs.get(sample) : undefined;
  return (
    <div className="lang-block">
      <h4>
        Símbolos <span className="muted small">({glyphs.length + marks.length})</span>
      </h4>
      <ul className="lang-glyphs">
        {glyphs.slice(0, TABLE_LIMIT).map((key) => {
          const meaning = logogramMeaning(lang, key);
          return (
            <li key={key}>
              <button
                type="button"
                title={
                  script.style === "latino"
                    ? keyLabel(key)
                    : `${keyLabel(key)}${meaning ? ` (${meaning})` : ""}: clique para sortear outro`
                }
                onClick={() => script.style !== "latino" && reroll(key)}
              >
                {script.style === "latino" ? (
                  <b className="lang-letter">{keyLabel(key)}</b>
                ) : (
                  <Glyph strokes={table.glyphs.get(key)!} size={30} />
                )}
                {script.style !== "latino" && <span>{meaning || keyLabel(key)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {glyphs.length > TABLE_LIMIT && (
        <p className="muted small">
          E mais {glyphs.length - TABLE_LIMIT} símbolos (aparecem ao escrever).
        </p>
      )}
      {marks.length > 0 && sampleGlyph && script.style !== "latino" && (
        <>
          <h4>Marcas das vogais</h4>
          <p className="muted small">
            Sem marca, a consoante se lê com “{lang.vowels[0]}”. Exemplos com “{sample}”:
          </p>
          <ul className="lang-glyphs">
            {marks.map((key) => (
              <li key={key}>
                <button type="button" title="Clique para sortear outra" onClick={() => reroll(key)}>
                  <Glyph
                    strokes={sampleGlyph}
                    mark={table.marks.get(key)}
                    below={markBelow(script.seed, key)}
                    tall
                    size={30}
                  />
                  <span>{key === "∅" ? `${sample} (sem vogal)` : sample + key}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// --- 5. Tradutor ---

function TranslatorTab({ lang, update }: TabProps) {
  const [pt, setPt] = useState("O rei viu a grande montanha.");
  const [direct, setDirect] = useState("");
  const [scriptId, setScriptId] = useState(lang.scripts[0]?.id ?? "");
  const script = lang.scripts.find((s) => s.id === scriptId) ?? lang.scripts[0];
  const result = useMemo(() => translate(lang, pt), [lang, pt]);
  const createMissing = () => {
    let next = lang;
    for (const m of result.missing)
      next = { ...next, words: [...next.words, newWord(next, m, guessClass(m))] };
    update({ words: next.words });
  };
  return (
    <div className="lang-tab">
      <p className="lang-intro">
        Escreva em português e veja a frase no idioma: as palavras vêm do dicionário, os afixos
        entram sozinhos (plural, passado, futuro, “não”) e a ordem segue a gramática. É um rascunho
        para você ajustar, não um tradutor perfeito.
      </p>
      <div className="lang-block">
        <textarea
          className="lang-textarea"
          aria-label="Texto em português"
          rows={3}
          value={pt}
          onChange={(e) => setPt(e.target.value)}
        />
        {result.text && (
          <div className="lang-result">
            <div className="lang-row">
              <p className="lang-translation">{result.text}</p>
              <button
                type="button"
                className="icon-btn"
                title="Copiar a tradução"
                onClick={() => copy(result.text)}
              >
                <Icon name="copy" size={14} />
              </button>
            </div>
            <ul className="lang-gloss" aria-label="Palavra por palavra">
              {result.sentences.flat().map((w, i) => (
                <li key={i} className={w.word ? "" : "missing"}>
                  <b>{w.word ?? "?"}</b>
                  <small>{w.gloss}</small>
                </li>
              ))}
            </ul>
            {script && (
              <>
                {lang.scripts.length > 1 && (
                  <div className="lang-row">
                    <span className="muted small">Escrita:</span>
                    <Select
                      value={script.id}
                      options={lang.scripts.map((s) => ({ value: s.id, label: s.name }))}
                      onChange={(v) => v && setScriptId(v)}
                    />
                  </div>
                )}
                <div className="lang-proof">
                  <ScriptText
                    lang={lang}
                    script={script}
                    text={result.sentences
                      .map((s) => s.map((w) => w.word ?? "").join(" "))
                      .join("\n")}
                    size={32}
                  />
                </div>
              </>
            )}
          </div>
        )}
        {result.missing.length > 0 && lang.vowels.length > 0 && (
          <div className="lang-row lang-missing">
            <span className="small">
              Faltam no dicionário: <b>{result.missing.join(", ")}</b>
            </span>
            <button type="button" className="btn sm" onClick={createMissing}>
              <Icon name="sparkle" size={13} /> Criar{" "}
              {result.missing.length === 1 ? "essa palavra" : `essas ${result.missing.length}`}
            </button>
          </div>
        )}
      </div>
      {script && (
        <div className="lang-block">
          <h4>Escrever direto no idioma</h4>
          <p className="muted small">
            Digite na grafia latina do idioma (ex.: nomes, inscrições) para ver na escrita.
          </p>
          <textarea
            className="lang-textarea"
            aria-label="Texto no idioma"
            rows={2}
            value={direct}
            placeholder={lang.words
              .slice(0, 3)
              .map((w) => w.word)
              .join(" ")}
            onChange={(e) => setDirect(e.target.value)}
          />
          {direct.trim() && (
            <div className="lang-proof">
              <ScriptText lang={lang} script={script} text={direct} size={32} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
