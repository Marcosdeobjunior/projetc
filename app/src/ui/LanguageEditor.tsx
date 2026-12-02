import { useEffect, useMemo, useState, type ReactNode } from "react";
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
  type WordOrder,
  type WritingSystem,
} from "../conlang/language";
import { drawGlyph, glyphKeys, keyLabel, logogramMeaning, markBelow } from "../conlang/script";
import { guessClass, translate } from "../conlang/translate";
import {
  BASIC_VOCABULARY,
  addBasicVocabulary,
  applyAffix,
  capitalize,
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
import { InlineEdit } from "./InlineEdit";
import { ConfirmRow } from "./ManuscriptTree";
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

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Step = "visao" | "sons" | "palavras" | "gramatica" | "escrita" | "tradutor";
const STEPS: { k: Step; name: string; icon: string; lead: string }[] = [
  {
    k: "visao",
    name: "Visão geral",
    icon: "language",
    lead: "A ficha do idioma: quem fala, onde se fala, anotações, imagens e onde aparece no livro.",
  },
  {
    k: "sons",
    name: "Sons",
    icon: "music",
    lead: "Os sons e o formato das sílabas dão o sotaque do idioma.",
  },
  {
    k: "palavras",
    name: "Dicionário",
    icon: "book",
    lead: "As palavras e o que elas significam. O Tália cria palavras com os sons do idioma.",
  },
  {
    k: "gramatica",
    name: "Gramática",
    icon: "list",
    lead: "Como as palavras se juntam: ordem da frase, adjetivo e afixos.",
  },
  {
    k: "escrita",
    name: "Escritas",
    icon: "type",
    lead: "Como o idioma é escrito: tipo, traço e direção dos símbolos.",
  },
  {
    k: "tradutor",
    name: "Tradutor",
    icon: "swap",
    lead: "Escreva em português e veja a frase no idioma, na sua escrita.",
  },
];

/**
 * Criador de idiomas da ficha de idioma: sons, dicionário, gramática,
 * escritas (alfabeto, runas, silabário…) e um tradutor de rascunho.
 */
export function LanguageEditor({
  noteId,
  title,
  onRename,
  onDelete,
  cover,
  overview,
}: {
  noteId: string;
  title: string;
  /** Renomeia a nota do idioma (o arquivo e os links junto). */
  onRename(title: string): void;
  /** Manda o idioma para a lixeira. */
  onDelete(): void;
  /** Imagem principal da ficha (URL), mostrada no topo. */
  cover?: string | null;
  /** A ficha da nota (campos, anotações, imagens), no passo "Visão geral". */
  overview: ReactNode;
}) {
  const lang = useLanguages((s) => s.langs[noteId]);
  const save = useLanguages((s) => s.save);
  const [step, setStep] = useState<Step>("visao");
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
    setStep("sons");
  };

  if (lang === null || restart) {
    return (
      <section className="lx" aria-label="Criador de idioma">
        <header className="lx-start">
          <div>
            <p className="lx-eyebrow">Criador de idioma</p>
            {restart ? (
              <h2>Recomeçar com outro modelo</h2>
            ) : (
              <NameEdit title={title} onRename={onRename} />
            )}
            <p className="lx-lead">
              {restart
                ? "O modelo escolhido substitui tudo deste idioma: sons, dicionário, gramática e escritas."
                : "Escolha um ponto de partida. Cada modelo já vem com sons, gramática, uma escrita e um vocabulário básico, e tudo muda depois em cinco passos."}
            </p>
          </div>
          {restart ? (
            <button type="button" className="btn ghost sm" onClick={() => setRestart(false)}>
              Cancelar
            </button>
          ) : (
            <DeleteLanguage title={title} onDelete={onDelete} />
          )}
        </header>
        <PresetPicker onPick={start} />
        {!restart && (
          <section className="lx-panel lx-start-sheet" aria-label="Ficha do idioma">
            <header className="lx-panel-head">
              <span className="lx-panel-icon" aria-hidden>
                <Icon name="language" size={18} />
              </span>
              <div>
                <h3>Ficha do idioma</h3>
                <p>Dá para preencher a ficha antes de montar o idioma, ou só ela.</p>
              </div>
            </header>
            {overview}
          </section>
        )}
      </section>
    );
  }

  const update = (patch: Partial<Language>) => void save(noteId, { ...lang, ...patch });
  const done: Record<Step, boolean> = {
    visao: true,
    sons: lang.vowels.length > 0 && lang.consonants.length > 0,
    palavras: lang.words.length > 0,
    gramatica: lang.affixes.length > 0,
    escrita: lang.scripts.length > 0,
    tradutor: lang.words.length > 0,
  };
  const summary: Record<Step, string> = {
    visao: "ficha, anotações e imagens",
    sons: `${plural(lang.consonants.length, "consoante", "consoantes")} · ${plural(lang.vowels.length, "vogal", "vogais")}`,
    palavras: plural(lang.words.length, "palavra", "palavras"),
    gramatica: `${lang.order} · ${plural(lang.affixes.length, "afixo", "afixos")}`,
    escrita: lang.scripts.length ? lang.scripts.map((s) => s.name).join(", ") : "só falado",
    tradutor: "teste frases",
  };
  const index = STEPS.findIndex((s) => s.k === step);
  const current = STEPS[index]!;
  const prev = STEPS[index - 1];
  const next = STEPS[index + 1];

  return (
    <section className="lx" aria-label="Criador de idioma">
      <Hero
        lang={lang}
        title={title}
        onRename={onRename}
        onDelete={onDelete}
        cover={cover}
        onRestart={() => setRestart(true)}
      />
      <div className="lx-body">
        <nav className="lx-steps" aria-label="Passos do idioma">
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.k}>
                <button
                  type="button"
                  aria-current={step === s.k ? "step" : undefined}
                  onClick={() => setStep(s.k)}
                >
                  <span
                    className={
                      "lx-step-num" + (s.k === "visao" ? " is-home" : done[s.k] ? " done" : "")
                    }
                    aria-hidden
                  >
                    {s.k === "visao" ? (
                      <Icon name="home" size={13} />
                    ) : done[s.k] && step !== s.k ? (
                      <Icon name="check" size={13} />
                    ) : (
                      i
                    )}
                  </span>
                  <span className="lx-step-text">
                    <b>{s.name}</b>
                    <small>{summary[s.k]}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="lx-panel">
          <header className="lx-panel-head">
            <span className="lx-panel-icon" aria-hidden>
              <Icon name={current.icon} size={18} />
            </span>
            <div>
              <h3>
                <span className="lx-panel-step">
                  {index === 0 ? "Ficha" : `Passo ${index} de 5`}
                </span>
                {current.name}
              </h3>
              <p>{current.lead}</p>
            </div>
          </header>
          {step === "visao" && overview}
          {step === "sons" && <SoundsStep lang={lang} update={update} />}
          {step === "palavras" && <WordsStep lang={lang} update={update} />}
          {step === "gramatica" && <GrammarStep lang={lang} update={update} />}
          {step === "escrita" && <ScriptsStep lang={lang} update={update} />}
          {step === "tradutor" && <TranslatorStep lang={lang} update={update} />}
          <footer className="lx-panel-foot">
            {prev ? (
              <button type="button" className="btn ghost sm" onClick={() => setStep(prev.k)}>
                <Icon name="chevron-left" size={14} /> {prev.name}
              </button>
            ) : (
              <span />
            )}
            {next && (
              <button type="button" className="btn sm" onClick={() => setStep(next.k)}>
                Próximo: {next.name} <Icon name="chevron" size={14} />
              </button>
            )}
          </footer>
        </div>
      </div>
    </section>
  );
}

type StepProps = { lang: Language; update(patch: Partial<Language>): void };

/** Topo: nome, uma amostra na escrita principal e os números do idioma. */
/** O nome do idioma, com um botão para renomear ali mesmo. */
function NameEdit({ title, onRename }: { title: string; onRename(title: string): void }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <InlineEdit
        className="lx-name-input"
        value={title}
        label="Nome do idioma"
        onCommit={(t) => {
          onRename(t);
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  return (
    <div className="lx-name">
      <h2>{title}</h2>
      <button
        type="button"
        className="icon-btn"
        title="Renomear o idioma"
        aria-label="Renomear o idioma"
        onClick={() => setEditing(true)}
      >
        <Icon name="edit" size={16} />
      </button>
    </div>
  );
}

/** Botão de excluir, com confirmação no lugar. */
function DeleteLanguage({ title, onDelete }: { title: string; onDelete(): void }) {
  const [asking, setAsking] = useState(false);
  if (asking)
    return (
      <div className="lx-confirm">
        <ConfirmRow
          text={`Excluir o idioma “${title}”?`}
          detail="Vai para a Lixeira com o dicionário, a gramática e as escritas. Dá para restaurar."
          onYes={onDelete}
          onNo={() => setAsking(false)}
        />
      </div>
    );
  return (
    <button type="button" className="btn ghost sm lx-delete" onClick={() => setAsking(true)}>
      <Icon name="trash" size={13} /> Excluir idioma
    </button>
  );
}

function Hero({
  lang,
  title,
  onRename,
  onDelete,
  cover,
  onRestart,
}: {
  lang: Language;
  title: string;
  onRename(title: string): void;
  onDelete(): void;
  cover?: string | null;
  onRestart(): void;
}) {
  const script = lang.scripts[0];
  const sample = useMemo(() => {
    const words = lang.words.slice(0, 3).map((w) => w.word);
    return words.length ? words.join(" ") : sampleWords(lang, 3, 1).join(" ");
  }, [lang]);
  const stats: [number, string][] = [
    [lang.consonants.length + lang.vowels.length, "sons"],
    [lang.words.length, "palavras"],
    [lang.affixes.length, "afixos"],
    [lang.scripts.length, lang.scripts.length === 1 ? "escrita" : "escritas"],
  ];
  return (
    <header className="lx-hero">
      {cover && <img className="lx-hero-cover" src={cover} alt="" />}
      <div className="lx-hero-main">
        <p className="lx-eyebrow">Criador de idioma</p>
        <NameEdit title={title} onRename={onRename} />
        {sample ? (
          <div className="lx-hero-sample">
            {script && (
              <span className="lx-hero-script">
                <ScriptText lang={lang} script={script} text={sample} size={30} />
              </span>
            )}
            <span className="lx-hero-roman">{capitalize(sample)}</span>
          </div>
        ) : (
          <p className="lx-lead">Escolha sons no passo 1 para o idioma ganhar voz.</p>
        )}
      </div>
      <div className="lx-hero-side">
        <dl className="lx-stats">
          {stats.map(([n, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{n}</dd>
            </div>
          ))}
        </dl>
        <div className="lx-hero-actions">
          <button type="button" className="btn ghost sm" onClick={onRestart}>
            <Icon name="refresh" size={13} /> Outro modelo
          </button>
          <DeleteLanguage title={title} onDelete={onDelete} />
        </div>
      </div>
    </header>
  );
}

/** Cartões dos modelos, com palavras e símbolos de amostra. */
function PresetPicker({ onPick }: { onPick(p: LanguagePreset): void }) {
  const previews = useMemo(
    () =>
      LANGUAGE_PRESETS.map((p) => {
        const lang = languageFromPreset(p, hashSeed(p.id));
        const script = lang.scripts[0]!;
        return {
          p,
          words: sampleWords(lang, 3, 1),
          glyphs: lang.consonants.slice(0, 5).map((c) => drawGlyph(script.style, script.seed, c)),
          kind: SCRIPT_KINDS.find((k) => k.k === p.script.kind)!.name,
          style: GLYPH_STYLES.find((s) => s.s === p.script.style)!.name,
        };
      }),
    [],
  );
  return (
    <ul className="lx-presets">
      {previews.map(({ p, words, glyphs, kind, style }) => (
        <li key={p.id}>
          <button
            type="button"
            className={"lx-preset" + (p.blank ? " blank" : "")}
            onClick={() => onPick(p)}
          >
            <span className="lx-preset-art" aria-hidden>
              {p.blank ? (
                <Icon name="plus" size={26} />
              ) : p.script.style === "latino" ? (
                <span className="lx-abc">Aa Bb Cc</span>
              ) : (
                glyphs.map((g, i) => <Glyph key={i} strokes={g} size={28} />)
              )}
            </span>
            <span className="lx-preset-text">
              <b>{p.name}</b>
              <small>{p.hint}</small>
            </span>
            {!p.blank && (
              <span className="lx-preset-meta">
                <i>{words.join(" · ")}</i>
                <span className="lx-tag">
                  {kind} · {style}
                </span>
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Um bloco do painel: título, explicação curta, ações à direita. */
function Block({
  title,
  hint,
  actions,
  children,
  className = "",
}: {
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"lx-block " + className}>
      <div className="lx-block-head">
        <div>
          <h4>{title}</h4>
          {hint && <p>{hint}</p>}
        </div>
        {actions && <div className="lx-block-actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Escolha única em botões lado a lado. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { v: T; name: string; title?: string }[];
  onChange(v: T): void;
}) {
  return (
    <div className="lx-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          title={o.title}
          onClick={() => onChange(o.v)}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}

// --- 1. Sons ---

const CONSONANT_GROUPS: [string, string[]][] = [
  ["Oclusivas", ["p", "b", "t", "d", "k", "g", "q", "'"]],
  ["Nasais", ["m", "n", "ng", "nh"]],
  ["Fricativas", ["f", "v", "s", "z", "sh", "zh", "th", "dh", "kh", "gh", "h"]],
  ["Vibrantes e laterais", ["r", "rr", "l", "lh"]],
  ["Semivogais", ["y", "w"]],
  ["Africadas", ["ts", "ch", "j"]],
];
const VOWEL_GROUPS: [string, string[]][] = [
  ["Simples", ["a", "e", "i", "o", "u", "ae", "oe", "ü"]],
  ["Longas", ["aa", "ii", "uu"]],
  ["Ditongos", ["ai", "au", "ei", "oi"]],
];

function PhonemeGroups({
  catalog,
  groups,
  chosen,
  onChange,
  label,
}: {
  catalog: Phoneme[];
  groups: [string, string[]][];
  chosen: string[];
  onChange(next: string[]): void;
  label: string;
}) {
  const [extra, setExtra] = useState("");
  const hint = (p: string) => catalog.find((c) => c.p === p)?.hint ?? "som criado por você";
  const custom = chosen.filter((p) => !catalog.some((c) => c.p === p));
  const all: [string, string[]][] = custom.length ? [...groups, ["Seus sons", custom]] : groups;
  const add = () => {
    const p = cleanPhoneme(extra);
    if (p && !chosen.includes(p)) onChange([...chosen, p]);
    setExtra("");
  };
  return (
    <div className="lx-groups" role="group" aria-label={label}>
      {all.map(([name, list]) => (
        <div key={name} className="lx-group">
          <span className="lx-group-name">{name}</span>
          <div className="lx-chips">
            {list.map((p) => {
              const on = chosen.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  className="lx-phon"
                  aria-pressed={on}
                  title={hint(p)}
                  aria-label={`${p}: ${hint(p)}`}
                  onClick={() => onChange(on ? chosen.filter((x) => x !== p) : [...chosen, p])}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="lx-group">
        <span className="lx-group-name">Outro som</span>
        <div className="lx-inline-add">
          <input
            className="text-input"
            value={extra}
            placeholder="ex.: tl"
            aria-label={`Acrescentar ${label.toLowerCase()}`}
            maxLength={4}
            onChange={(e) => setExtra(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
          <button type="button" className="btn ghost sm" onClick={add} disabled={!extra.trim()}>
            <Icon name="plus" size={13} /> Acrescentar
          </button>
        </div>
      </div>
    </div>
  );
}

/** Ordem de frequência: clicar num item leva-o para o primeiro lugar. */
function FrequencyOrder({ items, onChange }: { items: string[]; onChange(v: string[]): void }) {
  if (items.length < 2) return null;
  return (
    <div className="lx-freq">
      <span>Mais comuns primeiro</span>
      <ol>
        {items.map((p, i) => (
          <li key={p}>
            <button
              type="button"
              disabled={i === 0}
              title={i === 0 ? "O mais comum" : "Tornar o mais comum"}
              onClick={() => onChange([p, ...items.filter((x) => x !== p)])}
            >
              <small>{i + 1}</small>
              {p}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function SoundsStep({ lang, update }: StepProps) {
  const [sample, setSample] = useState(1);
  const words = useMemo(() => sampleWords(lang, 12, sample), [lang, sample]);
  const names = useMemo(() => generateNames(lang, 4, sample), [lang, sample]);
  const sylOptions = [1, 2, 3, 4, 5, 6].map((n) => ({ v: String(n), name: String(n) }));
  return (
    <div className="lx-split">
      <div className="lx-main">
        <Block
          title="Consoantes"
          hint="Clique para ligar ou desligar. Passe o mouse para ver como soa."
          actions={<span className="lx-count">{lang.consonants.length} escolhidas</span>}
        >
          <PhonemeGroups
            catalog={CONSONANTS}
            groups={CONSONANT_GROUPS}
            chosen={lang.consonants}
            label="Consoantes"
            onChange={(consonants) =>
              update({ consonants, codas: lang.codas.filter((c) => consonants.includes(c)) })
            }
          />
          <FrequencyOrder
            items={lang.consonants}
            onChange={(consonants) => update({ consonants })}
          />
        </Block>
        <Block
          title="Vogais"
          actions={<span className="lx-count">{lang.vowels.length} escolhidas</span>}
        >
          <PhonemeGroups
            catalog={VOWELS}
            groups={VOWEL_GROUPS}
            chosen={lang.vowels}
            label="Vogais"
            onChange={(vowels) => vowels.length && update({ vowels })}
          />
          <FrequencyOrder items={lang.vowels} onChange={(vowels) => update({ vowels })} />
        </Block>
        <Block title="Sílabas" hint="C = consoante, V = vogal. Marque as formas que o idioma usa.">
          <div className="lx-patterns" role="group" aria-label="Formas de sílaba">
            {PATTERNS.map(({ p, hint }) => {
              const on = lang.patterns.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  className="lx-pattern"
                  aria-pressed={on}
                  onClick={() => {
                    const n = on ? lang.patterns.filter((x) => x !== p) : [...lang.patterns, p];
                    if (n.length) update({ patterns: n });
                  }}
                >
                  <b>{p}</b>
                  <small>{hint.split(":")[1]?.trim() ?? hint}</small>
                </button>
              );
            })}
          </div>
          <FrequencyOrder items={lang.patterns} onChange={(patterns) => update({ patterns })} />
          {lang.patterns.some((p) => /VC/.test(p)) && lang.consonants.length > 0 && (
            <div className="lx-sub">
              <p>Consoantes que podem fechar sílaba (nenhuma marcada = todas)</p>
              <div className="lx-chips" role="group" aria-label="Consoantes no fim da sílaba">
                {lang.consonants.map((c) => {
                  const on = lang.codas.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      className="lx-phon sm"
                      aria-pressed={on}
                      onClick={() =>
                        update({
                          codas: on ? lang.codas.filter((x) => x !== c) : [...lang.codas, c],
                        })
                      }
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="lx-sub lx-row">
            <span>Sílabas por palavra: no mínimo</span>
            <Segmented
              label="Mínimo de sílabas"
              value={String(lang.minSyllables)}
              options={sylOptions}
              onChange={(v) => {
                const min = Number(v);
                update({ minSyllables: min, maxSyllables: Math.max(min, lang.maxSyllables) });
              }}
            />
            <span>no máximo</span>
            <Segmented
              label="Máximo de sílabas"
              value={String(lang.maxSyllables)}
              options={sylOptions}
              onChange={(v) => {
                const max = Number(v);
                update({ maxSyllables: max, minSyllables: Math.min(max, lang.minSyllables) });
              }}
            />
          </div>
        </Block>
      </div>
      <aside className="lx-aside">
        <div className="lx-card lx-listen">
          <div className="lx-block-head">
            <h4>Como soa</h4>
            <button
              type="button"
              className="icon-btn"
              title="Outras palavras"
              aria-label="Outras palavras"
              onClick={() => setSample((s) => s + 1)}
            >
              <Icon name="refresh" size={15} />
            </button>
          </div>
          {words.length ? (
            <>
              <ul className="lx-sample-words">
                {words.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p className="lx-mini-label">Nomes</p>
              <p className="lx-sample-names">{names.join(" · ")}</p>
            </>
          ) : (
            <p className="lx-empty">Escolha pelo menos uma vogal para ouvir palavras.</p>
          )}
        </div>
      </aside>
    </div>
  );
}

// --- 2. Dicionário ---

function WordsStep({ lang, update }: StepProps) {
  const [meaning, setMeaning] = useState("");
  const [cls, setCls] = useState<WordClass>("substantivo");
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<WordClass | "">("");
  const [nameSeed, setNameSeed] = useState(1);
  const script = lang.scripts[0];
  const table = useGlyphTable(lang, script);
  const names = useMemo(() => generateNames(lang, 10, nameSeed), [lang, nameSeed]);
  const known = new Set(lang.words.flatMap((w) => meaningsOf(w.meaning)));
  const missingBasic = BASIC_VOCABULARY.filter(
    ([m]) => !meaningsOf(m).some((x) => known.has(x)),
  ).length;
  const classOptions = WORD_CLASSES.map((c) => ({ value: c.c, label: c.name }));
  const counts = new Map<WordClass, number>();
  for (const w of lang.words) counts.set(w.cls, (counts.get(w.cls) ?? 0) + 1);
  const q = query.trim().toLowerCase();
  const shown = lang.words
    .filter((w) => !filter || w.cls === filter)
    .filter((w) => !q || w.word.toLowerCase().includes(q) || w.meaning.toLowerCase().includes(q))
    .sort((a, b) => a.meaning.localeCompare(b.meaning, "pt-BR"));
  const setWord = (id: string, patch: Partial<(typeof lang.words)[number]>) =>
    update({ words: lang.words.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  const canGenerate = lang.vowels.length > 0;
  const canAdd = !!meaning.trim() && (!!typed.trim() || canGenerate);
  const preview =
    meaning.trim() && !typed.trim() && canGenerate
      ? generateWord(
          lang,
          meaningsOf(meaning)[0] ?? meaning,
          new Set(lang.words.map((w) => w.word)),
        )
      : typed.trim();
  const add = () => {
    if (!canAdd) return;
    update({ words: [...lang.words, newWord(lang, meaning, cls, typed)] });
    setMeaning("");
    setTyped("");
  };

  return (
    <div className="lx-split">
      <div className="lx-main">
        <form
          className="lx-card lx-new-word"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <h4>Nova palavra</h4>
          <div className="lx-new-word-fields">
            <label>
              <span>Significado</span>
              <input
                className="text-input"
                placeholder="ex.: espada, lâmina"
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
              />
            </label>
            <label>
              <span>Classe</span>
              <Select
                value={cls}
                options={classOptions}
                onChange={(v) => setCls((v || "outra") as WordClass)}
              />
            </label>
            <label>
              <span>Palavra no idioma</span>
              <input
                className="text-input"
                placeholder={canGenerate ? "vazio = o Tália cria" : "escolha vogais em Sons"}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
            <button type="submit" className="btn" disabled={!canAdd}>
              <Icon name="plus" size={14} /> Adicionar
            </button>
          </div>
          {preview && (
            <p className="lx-new-word-preview">
              Vai entrar como <b>{preview}</b>
              {script && (
                <ScriptText lang={lang} script={script} text={preview} size={18} table={table} />
              )}
            </p>
          )}
        </form>

        <div className="lx-toolbar">
          <label className="lx-search">
            <Icon name="search" size={15} />
            <input
              placeholder="Procurar palavra ou significado"
              aria-label="Procurar no dicionário"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="lx-filters" role="group" aria-label="Filtrar por classe">
            <button type="button" aria-pressed={!filter} onClick={() => setFilter("")}>
              Todas <small>{lang.words.length}</small>
            </button>
            {WORD_CLASSES.filter((c) => counts.get(c.c)).map((c) => (
              <button
                key={c.c}
                type="button"
                aria-pressed={filter === c.c}
                onClick={() => setFilter(filter === c.c ? "" : c.c)}
              >
                {c.name} <small>{counts.get(c.c)}</small>
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="lx-empty-box">
            <p>{q || filter ? "Nada encontrado." : "O dicionário está vazio."}</p>
            {!q && !filter && missingBasic > 0 && canGenerate && (
              <button
                type="button"
                className="btn sm"
                onClick={() => update({ words: addBasicVocabulary(lang) })}
              >
                <Icon name="sparkle" size={13} /> Começar com o vocabulário básico
              </button>
            )}
          </div>
        ) : (
          <div className="lx-table-wrap">
            <table className="lx-table">
              <thead>
                <tr>
                  <th>Palavra</th>
                  {script && <th>{script.name}</th>}
                  <th>Significado</th>
                  <th>Classe</th>
                  <th>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((w) => (
                  <tr key={w.id}>
                    <td>
                      <TextField
                        className="lx-cell strong"
                        value={w.word}
                        label={`Palavra para “${w.meaning}”`}
                        onCommit={(v) => v.trim() && setWord(w.id, { word: v.trim() })}
                      />
                    </td>
                    {script && (
                      <td className="lx-script-cell">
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
                        className="lx-cell"
                        value={w.meaning}
                        label={`Significado de ${w.word}`}
                        onCommit={(v) => v.trim() && setWord(w.id, { meaning: v.trim() })}
                      />
                    </td>
                    <td className="lx-class-cell">
                      <Select
                        value={w.cls}
                        options={classOptions}
                        onChange={(v) => setWord(w.id, { cls: (v || "outra") as WordClass })}
                      />
                    </td>
                    <td className="lx-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Criar outra palavra para este significado"
                        aria-label={`Criar outra palavra para ${w.meaning}`}
                        disabled={!canGenerate}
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
                        aria-label={`Tirar ${w.word} do dicionário`}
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
      <aside className="lx-aside">
        {missingBasic > 0 && canGenerate && lang.words.length > 0 && (
          <div className="lx-card">
            <h4>Vocabulário básico</h4>
            <p className="lx-card-text">
              Faltam {missingBasic} palavras do dia a dia: pronomes, números, natureza, família e
              verbos comuns.
            </p>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => update({ words: addBasicVocabulary(lang) })}
            >
              <Icon name="sparkle" size={13} /> Acrescentar
            </button>
          </div>
        )}
        {canGenerate && (
          <div className="lx-card">
            <div className="lx-block-head">
              <h4>Nomes prontos</h4>
              <button
                type="button"
                className="icon-btn"
                title="Outros nomes"
                aria-label="Outros nomes"
                onClick={() => setNameSeed((s) => s + 1)}
              >
                <Icon name="refresh" size={15} />
              </button>
            </div>
            <p className="lx-card-text">Para personagens e lugares. Clique para copiar.</p>
            <div className="lx-names">
              {names.map((n) => (
                <button key={n} type="button" title="Copiar" onClick={() => copy(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

// --- 3. Gramática ---

const EXAMPLE = "O rei viu a montanha.";

function GrammarStep({ lang, update }: StepProps) {
  const noun = lang.words.find((w) => w.cls === "substantivo")?.word ?? "kala";
  const verb = lang.words.find((w) => w.cls === "verbo")?.word ?? "mori";
  const setAffix = (id: string, patch: Partial<Affix>) =>
    update({ affixes: lang.affixes.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const roleName = (r: Affix["role"]) => AFFIX_ROLES.find((x) => x.r === r)?.name;
  const live = (order: WordOrder) => {
    const t = translate({ ...lang, order }, EXAMPLE);
    return t.missing.length ? "" : t.text;
  };
  const adjExample = (adjective: Language["adjective"]) => {
    const t = translate({ ...lang, adjective }, "casa grande");
    return t.missing.length ? "" : t.text;
  };
  return (
    <div className="lx-stack">
      <Block
        title="Ordem da frase"
        hint="S = sujeito (quem faz), V = verbo, O = objeto (o que sofre a ação)."
      >
        <div className="lx-options" role="radiogroup" aria-label="Ordem da frase">
          {WORD_ORDERS.map(({ o, hint, example }) => {
            const conlang = live(o);
            return (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={lang.order === o}
                className="lx-option"
                onClick={() => update({ order: o })}
              >
                <span className="lx-order-tokens" aria-hidden>
                  {[...o].map((c) => (
                    <span key={c} className={`tok tok-${c}`}>
                      {c}
                    </span>
                  ))}
                </span>
                <small>{hint}</small>
                <i>“{example}”</i>
                {conlang && <b className="lx-option-live">{conlang}</b>}
              </button>
            );
          })}
        </div>
      </Block>
      <Block title="Posição do adjetivo">
        <div className="lx-options two" role="radiogroup" aria-label="Posição do adjetivo">
          {(
            [
              ["antes", "Antes do substantivo", "“grande casa”, como no inglês"],
              ["depois", "Depois do substantivo", "“casa grande”, como no português"],
            ] as const
          ).map(([v, name, hint]) => {
            const conlang = adjExample(v);
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={lang.adjective === v}
                className="lx-option"
                onClick={() => update({ adjective: v })}
              >
                <b>{name}</b>
                <small>{hint}</small>
                {conlang && <b className="lx-option-live">{conlang}</b>}
              </button>
            );
          })}
        </div>
      </Block>
      <Block
        title="Afixos"
        hint="Pedacinhos grudados no começo (prefixo) ou no fim (sufixo) da palavra. Os marcados com o tradutor são aplicados sozinhos."
        actions={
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
        }
      >
        {lang.affixes.length === 0 ? (
          <div className="lx-empty-box">
            <p>Nenhum afixo ainda.</p>
            {lang.vowels.length > 0 && (
              <button
                type="button"
                className="btn sm"
                onClick={() => update({ affixes: defaultAffixes(lang) })}
              >
                <Icon name="sparkle" size={13} /> Criar plural, passado, futuro e negação
              </button>
            )}
          </div>
        ) : (
          <div className="lx-table-wrap">
            <table className="lx-table">
              <thead>
                <tr>
                  <th>O que indica</th>
                  <th>Posição</th>
                  <th>Forma</th>
                  <th>Exemplo</th>
                  <th>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lang.affixes.map((a) => {
                  const base = a.role === "passado" || a.role === "futuro" ? verb : noun;
                  return (
                    <tr key={a.id}>
                      <td>
                        <div className="lx-affix-meaning">
                          <TextField
                            className="lx-cell"
                            value={a.meaning}
                            label="O que o afixo indica"
                            placeholder="ex.: diminutivo"
                            onCommit={(v) => setAffix(a.id, { meaning: v })}
                          />
                          {a.role && <span className="lx-tag">tradutor: {roleName(a.role)}</span>}
                        </div>
                      </td>
                      <td>
                        <Segmented
                          label="Posição do afixo"
                          value={a.kind}
                          options={[
                            { v: "prefixo", name: "Prefixo" },
                            { v: "sufixo", name: "Sufixo" },
                          ]}
                          onChange={(kind) => setAffix(a.id, { kind })}
                        />
                      </td>
                      <td>
                        <TextField
                          className="lx-cell strong short"
                          value={a.form}
                          label="Forma do afixo"
                          onCommit={(v) => setAffix(a.id, { form: v.replace(/\s/g, "") })}
                        />
                      </td>
                      <td className="lx-example">
                        {base} → <b>{applyAffix(base, a)}</b>
                      </td>
                      <td className="lx-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          title="Criar outra forma"
                          aria-label="Criar outra forma"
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
                          aria-label="Tirar este afixo"
                          onClick={() =>
                            update({ affixes: lang.affixes.filter((x) => x.id !== a.id) })
                          }
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Block>
    </div>
  );
}

// --- 4. Escritas ---

const TABLE_LIMIT = 240;

function ScriptsStep({ lang, update }: StepProps) {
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
  const glyphSamples = lang.consonants.length ? lang.consonants : ["b", "k", "t", "m"];

  return (
    <div className="lx-split scripts">
      <aside className="lx-aside lx-script-list" aria-label="Escritas do idioma">
        {lang.scripts.map((s) => (
          <button
            key={s.id}
            type="button"
            className="lx-script-item"
            aria-pressed={s.id === script?.id}
            onClick={() => setCurrentId(s.id)}
          >
            <span className="lx-script-item-art" aria-hidden>
              {s.style === "latino" ? (
                <span className="lx-abc">Abc</span>
              ) : (
                glyphSamples
                  .slice(0, 3)
                  .map((c) => (
                    <Glyph
                      key={c}
                      strokes={drawGlyph(s.style, s.seed, c, s.variants[c])}
                      size={20}
                    />
                  ))
              )}
            </span>
            <b>{s.name}</b>
            <small>
              {SCRIPT_KINDS.find((k) => k.k === s.kind)?.name} ·{" "}
              {GLYPH_STYLES.find((g) => g.s === s.style)?.name}
            </small>
          </button>
        ))}
        <button type="button" className="lx-script-add" onClick={addScript}>
          <Icon name="plus" size={15} /> Nova escrita
        </button>
      </aside>
      <div className="lx-main">
        {!script || !table ? (
          <div className="lx-empty-box">
            <p>Nenhuma escrita: o idioma é só falado.</p>
            <button type="button" className="btn sm" onClick={addScript}>
              <Icon name="plus" size={13} /> Criar uma escrita
            </button>
          </div>
        ) : (
          <>
            <div className="lx-card lx-proof-card">
              <div className="lx-script-head">
                <TextField
                  className="lx-title-input"
                  value={script.name}
                  label="Nome da escrita"
                  onCommit={(v) => v.trim() && setScript({ name: v.trim().slice(0, 60) })}
                />
                <div className="lx-block-actions">
                  {script.style !== "latino" && (
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => setScript({ seed: newSeed(), variants: {} })}
                    >
                      <Icon name="refresh" size={13} /> Sortear símbolos
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    title="Tirar esta escrita"
                    aria-label="Tirar esta escrita"
                    onClick={() => {
                      update({ scripts: lang.scripts.filter((s) => s.id !== script.id) });
                      setCurrentId("");
                    }}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </div>
              <div className="lx-proof">
                <ScriptText
                  lang={lang}
                  script={script}
                  text={proof || sampleText}
                  size={38}
                  table={table}
                />
              </div>
              <input
                className="text-input lx-proof-input"
                aria-label="Texto para testar a escrita"
                placeholder={`Teste com outro texto (ex.: ${sampleText})`}
                value={proof}
                onChange={(e) => setProof(e.target.value)}
              />
            </div>
            <Block title="Tipo" hint="O que cada símbolo representa.">
              <div className="lx-options five" role="radiogroup" aria-label="Tipo de escrita">
                {SCRIPT_KINDS.map(({ k, name, hint }) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={script.kind === k}
                    className="lx-option"
                    onClick={() => setScript({ kind: k })}
                  >
                    <b>{name}</b>
                    <small>{hint}</small>
                  </button>
                ))}
              </div>
            </Block>
            <Block title="Estilo do traço">
              <div className="lx-options three" role="radiogroup" aria-label="Estilo dos símbolos">
                {GLYPH_STYLES.map(({ s, name, hint }) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={script.style === s}
                    className="lx-option lx-style"
                    onClick={() => setScript({ style: s, variants: {} })}
                  >
                    <span className="lx-style-art" aria-hidden>
                      {s === "latino" ? (
                        <span className="lx-abc">Aa Bb Cc</span>
                      ) : (
                        glyphSamples
                          .slice(0, 4)
                          .map((c) => (
                            <Glyph key={c} strokes={drawGlyph(s, script.seed, c)} size={24} />
                          ))
                      )}
                    </span>
                    <b>{name}</b>
                    <small>{hint}</small>
                  </button>
                ))}
              </div>
            </Block>
            <Block title="Direção">
              <Segmented
                label="Direção da escrita"
                value={script.direction}
                options={DIRECTIONS.map((d) => ({
                  v: d.d,
                  name: {
                    ltr: "→ Esquerda p/ direita",
                    rtl: "← Direita p/ esquerda",
                    ttb: "↓ Colunas",
                    boustrofedon: "⇄ Bustrofédon",
                  }[d.d],
                  title: d.name,
                }))}
                onChange={(direction) => setScript({ direction })}
              />
            </Block>
            <GlyphTableView lang={lang} script={script} table={table} setScript={setScript} />
          </>
        )}
      </div>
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
  const latin = script.style === "latino";
  const reroll = (key: string) =>
    setScript({ variants: { ...script.variants, [key]: (script.variants[key] ?? 0) + 1 } });
  const sample = lang.consonants[0];
  const sampleGlyph = sample ? table.glyphs.get(sample) : undefined;
  if (!glyphs.length) return null;
  return (
    <Block
      title={`Símbolos (${glyphs.length + marks.length})`}
      hint={
        latin
          ? "Escrita com as letras do próprio texto."
          : "Clique num símbolo para sortear outro no lugar."
      }
    >
      <ul className="lx-glyphs">
        {glyphs.slice(0, TABLE_LIMIT).map((key) => {
          const meaning = logogramMeaning(lang, key);
          return (
            <li key={key}>
              <button
                type="button"
                title={
                  latin
                    ? keyLabel(key)
                    : `${keyLabel(key)}${meaning ? ` (${meaning})` : ""}: sortear outro`
                }
                disabled={latin}
                onClick={() => reroll(key)}
              >
                {latin ? (
                  <b className="lx-letter">{keyLabel(key)}</b>
                ) : (
                  <Glyph strokes={table.glyphs.get(key)!} size={32} />
                )}
                {!latin && <span>{meaning || keyLabel(key)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {glyphs.length > TABLE_LIMIT && (
        <p className="lx-note">
          E mais {glyphs.length - TABLE_LIMIT} símbolos, que aparecem ao escrever.
        </p>
      )}
      {marks.length > 0 && sampleGlyph && !latin && (
        <div className="lx-sub">
          <p>
            Marcas das vogais: sem marca, a consoante se lê com “{lang.vowels[0]}”. Exemplos com “
            {sample}”.
          </p>
          <ul className="lx-glyphs">
            {marks.map((key) => (
              <li key={key}>
                <button type="button" title="Sortear outra marca" onClick={() => reroll(key)}>
                  <Glyph
                    strokes={sampleGlyph}
                    mark={table.marks.get(key)}
                    below={markBelow(script.seed, key)}
                    tall
                    size={32}
                  />
                  <span>{key === "∅" ? `${sample} (sem vogal)` : sample + key}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Block>
  );
}

// --- 5. Tradutor ---

const QUICK = [
  "O rei viu a grande montanha.",
  "Nós amamos o mar.",
  "A guerra não terminará.",
  "Eu vi duas estrelas.",
];

function TranslatorStep({ lang, update }: StepProps) {
  const [pt, setPt] = useState(QUICK[0]!);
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
    <div className="lx-stack">
      <div className="lx-translator">
        <div className="lx-card lx-tr-in">
          <label className="lx-tr-label" htmlFor="lx-pt">
            Português
          </label>
          <textarea
            id="lx-pt"
            className="lx-textarea"
            rows={4}
            value={pt}
            onChange={(e) => setPt(e.target.value)}
          />
          <div className="lx-quick" role="group" aria-label="Frases de exemplo">
            {QUICK.map((q) => (
              <button key={q} type="button" aria-pressed={pt === q} onClick={() => setPt(q)}>
                {q}
              </button>
            ))}
          </div>
        </div>
        <div className="lx-card lx-tr-out" aria-live="polite">
          <div className="lx-block-head">
            <span className="lx-tr-label">No idioma</span>
            <div className="lx-block-actions">
              {lang.scripts.length > 1 && script && (
                <Select
                  value={script.id}
                  options={lang.scripts.map((s) => ({ value: s.id, label: s.name }))}
                  onChange={(v) => v && setScriptId(v)}
                />
              )}
              {result.text && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Copiar a tradução"
                  aria-label="Copiar a tradução"
                  onClick={() => copy(result.text)}
                >
                  <Icon name="copy" size={15} />
                </button>
              )}
            </div>
          </div>
          {result.text ? (
            <>
              <p className="lx-translation">{result.text}</p>
              {script && (
                <div className="lx-proof">
                  <ScriptText
                    lang={lang}
                    script={script}
                    text={result.sentences
                      .map((s) => s.map((w) => w.word ?? "").join(" "))
                      .join("\n")}
                    size={32}
                  />
                </div>
              )}
              <p className="lx-mini-label">Palavra por palavra</p>
              <ul className="lx-gloss">
                {result.sentences.flat().map((w, i) => (
                  <li key={i} className={w.word ? "" : "missing"}>
                    <b>{w.word ?? "?"}</b>
                    <small>{w.gloss}</small>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="lx-empty">Escreva algo em português ao lado.</p>
          )}
          {result.missing.length > 0 && lang.vowels.length > 0 && (
            <div className="lx-missing">
              <span>
                Faltam no dicionário: <b>{result.missing.join(", ")}</b>
              </span>
              <button type="button" className="btn sm" onClick={createMissing}>
                <Icon name="sparkle" size={13} /> Criar{" "}
                {result.missing.length === 1 ? "essa palavra" : `essas ${result.missing.length}`}
              </button>
            </div>
          )}
        </div>
      </div>
      {script && (
        <Block
          title="Escrever direto no idioma"
          hint="Digite na grafia latina do idioma (nomes, inscrições, placas) para ver na escrita."
        >
          <textarea
            className="lx-textarea"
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
            <div className="lx-proof">
              <ScriptText lang={lang} script={script} text={direct} size={34} />
            </div>
          )}
        </Block>
      )}
    </div>
  );
}
