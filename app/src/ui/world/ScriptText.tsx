import { useMemo } from "react";
import type { Language, WritingSystem } from "../../conlang/language";
import {
  buildGlyphs,
  markBelow,
  writeText,
  type GlyphTable,
  type Stroke,
  type Unit,
} from "../../conlang/script";

function Strokes({ strokes }: { strokes: Stroke[] }) {
  return (
    <>
      {strokes.map((s, i) =>
        s.fill ? (
          <path key={i} d={s.d} fill="currentColor" stroke="none" />
        ) : (
          <path key={i} d={s.d} />
        ),
      )}
    </>
  );
}

/** Um símbolo desenhado (com a marca da vogal, se houver). */
export function Glyph({
  strokes,
  mark,
  below = false,
  tall = false,
  mirrored = false,
  size = 28,
  title,
}: {
  strokes: Stroke[];
  mark?: Stroke[];
  below?: boolean;
  /** Deixa espaço para marcas em cima e embaixo (abugida). */
  tall?: boolean;
  mirrored?: boolean;
  size?: number;
  title?: string;
}) {
  const box = tall ? "-12 -46 124 192" : "-12 -12 124 124";
  return (
    <svg
      className="glyph"
      viewBox={box}
      width={size}
      height={tall ? size * (192 / 124) : size}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title && <title>{title}</title>}
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={8}
        strokeLinecap="round"
        strokeLinejoin="round"
        transform={mirrored ? "translate(100 0) scale(-1 1)" : undefined}
      >
        <Strokes strokes={strokes} />
        {mark && (
          <g transform={`translate(30 ${below ? 106 : -40}) scale(0.4)`} strokeWidth={16}>
            <Strokes strokes={mark} />
          </g>
        )}
      </g>
    </svg>
  );
}

export function useGlyphTable(
  lang: Language,
  script: WritingSystem | undefined,
): GlyphTable | null {
  return useMemo(() => (script ? buildGlyphs(lang, script) : null), [lang, script]);
}

/** Separador de palavras: dois pontinhos nas runas, espaço nas outras. */
function Space({ script, size }: { script: WritingSystem; size: number }) {
  if (script.style !== "runico") return <span style={{ width: size * 0.45 }} />;
  return (
    <svg className="glyph" viewBox="0 0 40 124" width={size * 0.32} height={size} aria-hidden>
      <circle cx={20} cy={42} r={6} fill="currentColor" />
      <circle cx={20} cy={82} r={6} fill="currentColor" />
    </svg>
  );
}

/** Texto (na grafia latina do idioma) escrito com uma escrita inventada. */
export function ScriptText({
  lang,
  script,
  text,
  size = 28,
  table,
}: {
  lang: Language;
  script: WritingSystem;
  text: string;
  size?: number;
  table?: GlyphTable | null;
}) {
  const own = useGlyphTable(lang, table ? undefined : script);
  const t = table ?? own!;
  const lines = useMemo(() => writeText(text, lang, script), [text, lang, script]);
  const tall = script.kind === "abugida";
  if (script.style === "latino") {
    // Letras latinas: o texto como está (no abjad, só as consoantes).
    const shown =
      script.kind === "abjad"
        ? lines.map((l) => l.map((u) => (u.kind === "space" ? " " : u.text)).join(""))
        : text.split("\n");
    return (
      <div
        className={`script-text script-latin dir-${script.direction}`}
        style={{ fontSize: size * 0.8 }}
      >
        {shown.map((l, i) => (
          <div
            key={i}
            className={
              "script-line" +
              (script.direction === "boustrofedon" && i % 2 === 1 ? " mirrored" : "")
            }
          >
            {l || "\u00a0"}
          </div>
        ))}
      </div>
    );
  }
  const unit = (u: Unit, i: number, mirrored: boolean) => {
    if (u.kind === "space") return <Space key={i} script={script} size={size} />;
    if (u.kind === "punct")
      return (
        <span key={i} className="script-punct" style={{ fontSize: size * 0.7 }}>
          {u.text}
        </span>
      );
    const strokes = t.glyphs.get(u.key);
    if (!strokes) return null;
    return (
      <span key={i} title={u.text}>
        <Glyph
          strokes={strokes}
          mark={u.mark ? t.marks.get(u.mark) : undefined}
          below={u.mark ? markBelow(script.seed, u.mark) : false}
          tall={tall}
          mirrored={mirrored}
          size={size}
        />
      </span>
    );
  };
  return (
    <div className={`script-text dir-${script.direction}`} aria-label={text}>
      {lines.map((line, li) => {
        // Bustrofédon: as linhas pares voltam, com os símbolos espelhados.
        const back = script.direction === "boustrofedon" && li % 2 === 1;
        const units = back ? [...line].reverse() : line;
        return (
          <div key={li} className="script-line">
            {units.map((u, i) => unit(u, i, back))}
          </div>
        );
      })}
    </div>
  );
}
