import type { Book } from "../export/book";
import { FONTS, TRIM, type LayoutDesign } from "./design";
import { cssString } from "../export/cssString";
import { romanNumeral } from "../export/roman";

/*
 * CSS da diagramação do miolo. `typographyCss` é a parte do texto (parágrafos,
 * aberturas de capítulo, capitular, ornamento, imagens) e vale igual para a
 * impressão (PDF) e para as prévias na tela; `interiorCss` acrescenta as
 * páginas de verdade (@page): margens espelhadas (medianiz do lado da
 * costura), cabeços, fólio e quebras.
 */

const q = cssString;

/** Números por extenso para o rótulo do capítulo ("Capítulo um"). */
const EXTENSO = (() => {
  const u = ["um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove"];
  const teens = [
    "dez",
    "onze",
    "doze",
    "treze",
    "catorze",
    "quinze",
    "dezesseis",
    "dezessete",
    "dezoito",
    "dezenove",
  ];
  const tens = [
    "",
    "",
    "vinte",
    "trinta",
    "quarenta",
    "cinquenta",
    "sessenta",
    "setenta",
    "oitenta",
    "noventa",
  ];
  const out: string[] = [];
  for (let n = 1; n <= 99; n++) {
    if (n < 10) out.push(u[n - 1]!);
    else if (n < 20) out.push(teens[n - 10]!);
    else out.push(tens[Math.floor(n / 10)]! + (n % 10 ? ` e ${u[(n % 10) - 1]}` : ""));
  }
  out.push("cem");
  return out;
})();

/** Estilo de contador do número do capítulo. */
function counterStyle(l: LayoutDesign): string {
  return l.chapterNumber === "roman"
    ? "upper-roman"
    : l.chapterNumber === "words"
      ? "talia-extenso"
      : "decimal";
}

/** As regras do texto, com o prefixo `s` (vazio na impressão, ".mb-flow " na tela). */
export function typographyCss(l: LayoutDesign, s = ""): string {
  const font = FONTS[l.font].css;
  const textH = TRIM[l.trim].h - l.marginTop - l.marginBottom;
  const label = l.chapterLabel.trim();
  const numbered = l.chapterNumber !== "none";
  const labelContent = numbered
    ? `${label ? q(label + " ") + " " : ""}counter(talia-ch, ${counterStyle(l)})`
    : label
      ? q(label)
      : "none";
  const titleCase =
    l.chapterTitleCase === "upper"
      ? "text-transform: uppercase; letter-spacing: .12em; font-size: .85em;"
      : l.chapterTitleCase === "smallcaps"
        ? "font-variant: small-caps; letter-spacing: .06em;"
        : "";
  const dropEm = l.leading * (l.dropLines + 0.15);
  return `
@counter-style talia-extenso { system: fixed; symbols: ${EXTENSO.map((w) => q(w)).join(" ")}; }
${s}p { margin: 0; text-indent: ${l.indent}em; orphans: ${l.widows}; widows: ${l.widows}; ${l.paraSpace ? `margin-bottom: ${l.paraSpace}em;` : ""} }
${s}p.first, ${s}p.sep, ${s}.title-page p, ${s}.credits p, ${s}.ch-label { text-indent: 0; }
${s}p.sep { text-align: center; margin: ${l.sceneSpace}em 0; font-size: 0; }
${
  l.ornament
    ? `${s}p.sep::after { content: ${q(l.ornament)}; font-size: ${l.size * 1.15}pt; letter-spacing: ${l.ornament.length > 2 ? ".4em" : "0"}; }`
    : // Sem ornamento: a quebra de cena é só uma linha em branco.
      `${s}p.sep { height: ${(l.size * l.leading).toFixed(2)}pt; } ${s}p.sep::after { content: none; }`
}
${s}h2, ${s}h3, ${s}h4, ${s}h5 { font-family: ${font}; font-weight: 500; text-align: center; break-after: avoid; }
${s}.chapter { counter-increment: talia-ch; }
${s}.chapter > header { margin: 0 0 2.6em; padding-top: ${l.chapterSink}%; text-align: center; }
${s}.chapter > header h2 { margin: 0; font-size: ${l.chapterTitleSize}em; font-weight: 500; line-height: 1.2; ${titleCase} }
${s}.ch-label { margin: 0 0 .7em; font-size: 0; letter-spacing: .25em; text-transform: uppercase; }
${s}.ch-label::before { content: ${labelContent}; font-size: ${l.size * 0.78}pt; }
${numbered || label ? "" : `${s}.ch-label { display: none; }`}
${
  l.dropCap
    ? `${s}.chapter > p.first:not(.dialogue):first-of-type::first-letter { float: left; font-size: ${dropEm}em; line-height: .82; padding: .06em .08em 0 0; font-weight: 500; }`
    : ""
}
${
  l.smallCapsLead
    ? `${s}.chapter > p.first:not(.dialogue):first-of-type::first-line { font-variant: small-caps; letter-spacing: .04em; }`
    : ""
}
${s}h3.scene { margin: 1.6em 0 .8em; font-size: 1.05em; }
${s}h3, ${s}h4, ${s}h5 { font-size: 1em; margin: 1.2em 0 .6em; }
${s}blockquote { margin: .8em 1.6em; font-style: italic; }
${s}ul, ${s}ol { margin: .6em 0 .6em 1.5em; padding: 0; }
${s}figure { margin: 1.2em 0; text-align: center; break-inside: avoid; }
${s}figure img { max-width: 100%; height: auto; max-height: ${Math.round(textH * 0.8)}mm; object-fit: contain; }
${s}figure.img-w { margin-left: auto; margin-right: auto; }
${s}figure.img-w img { width: 100%; max-height: ${Math.round(textH * 0.85)}mm; }
${s}figure.img-left { margin-left: 0; }
${s}figure.img-right { margin-right: 0; }
${s}figure figcaption { margin: .45em 0 0; font-size: .78em; font-style: italic; line-height: 1.3; text-align: right; text-indent: 0; }
${s}figure.img-left figcaption { text-align: left; }
`;
}

/** Corpo do texto: fonte, alinhamento e divisão silábica. */
export function bodyCss(l: LayoutDesign): string {
  const font = FONTS[l.font].css;
  return `font: ${l.size}pt/${l.leading} ${font}; text-align: ${l.align}; hyphens: ${l.hyphenate ? "auto" : "manual"}; font-variant-numeric: oldstyle-nums;`;
}

export function interiorCss(book: Book, l: LayoutDesign): string {
  const trim = TRIM[l.trim];
  const font = FONTS[l.font].css;
  const small = `${Math.max(7, l.size - 2.5)}pt ${font}`;
  const heads = l.runningHeads
    ? l.heads === "title-title"
      ? {
          left: `@top-center { content: ${q(book.title)}; font: italic ${small}; }`,
          right: `@top-center { content: ${q(book.title)}; font: italic ${small}; }`,
        }
      : {
          // Padrão editorial brasileiro: autor na página par (esquerda), título na ímpar (direita).
          left: `@top-center { content: ${q(book.author || book.title)}; font: italic ${small}; }`,
          right: `@top-center { content: ${q(book.title)}; font: italic ${small}; }`,
        }
    : { left: "", right: "" };
  const folio = (side: "left" | "right") => {
    const c = `content: counter(page); font: ${small};`;
    switch (l.folio) {
      case "none":
        return "";
      case "center-bottom":
        return `@bottom-center { ${c} }`;
      case "outer-top":
        return `@top-${side} { ${c} }`;
      default:
        return `@bottom-${side} { ${c} }`;
    }
  };
  const none = "content: none;";
  return `
@page {
  size: ${trim.w}mm ${trim.h}mm;
  margin: ${l.marginTop}mm ${l.marginOuter}mm ${l.marginBottom}mm ${l.marginInner}mm;
}
@page :left {
  margin-left: ${l.marginOuter}mm; margin-right: ${l.marginInner}mm;
  ${heads.left}
  ${folio("left")}
}
@page :right {
  margin-left: ${l.marginInner}mm; margin-right: ${l.marginOuter}mm;
  ${heads.right}
  ${folio("right")}
}
/* Páginas iniciais e aberturas de capítulo: sem cabeço nem número. */
@page front { @top-center { ${none} } @top-left { ${none} } @top-right { ${none} } @bottom-left { ${none} } @bottom-right { ${none} } @bottom-center { ${none} } }
@page opener:first { @top-center { ${none} } @top-left { ${none} } @top-right { ${none} } @bottom-left { ${none} } @bottom-right { ${none} } @bottom-center { ${none} } }
html { color: #111; background: #fff; }
body { margin: 0; ${bodyCss(l)} }
.title-page, .credits, .toc { page: front; }
${matterCss(l, "", "page", trim.h - l.marginTop - l.marginBottom - 4)}
.title-page { break-after: page; text-align: center; padding-top: 28%; }
.title-page h1 { font-size: 2.1em; font-weight: 500; margin: 0 0 1.2em; letter-spacing: .02em; }
.title-page .author { font-size: 1.15em; font-variant: small-caps; letter-spacing: .08em; }
.credits { break-after: page; display: flex; flex-direction: column; justify-content: flex-end; height: ${trim.h - l.marginTop - l.marginBottom - 4}mm; font-size: .78em; text-align: left; }
.credits p { margin: .3em 0; }
.toc { break-after: page; }
.dedication, .epigraph, .colophon { page: front; break-after: page; }
.part-page { page: front; break-before: ${l.chapterOnRight ? "right" : "page"}; }
/* Imagem de página inteira: uma página só dela, sem margens, cabeço nem número. */
@page fullbleed { margin: 0; @top-center { ${none} } @top-left { ${none} } @top-right { ${none} } @bottom-left { ${none} } @bottom-right { ${none} } @bottom-center { ${none} } }
figure.img-page { page: fullbleed; break-before: page; break-after: page; position: relative; margin: 0; width: ${trim.w}mm; height: ${trim.h}mm; }
figure.img-page img { width: 100%; height: 100%; max-width: none; max-height: none; object-fit: cover; }
figure.img-page figcaption { position: absolute; right: ${l.marginOuter}mm; bottom: ${l.marginBottom / 2}mm; left: ${l.marginInner}mm; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.7); }
.acknowledgments { page: opener; break-before: page; }
/* Folha de rosto, créditos e sumário ocupam 3 páginas: a em branco faz o 1º capítulo cair na página 5 (direita). */
.blank { page: front; break-after: page; height: 1px; }
.toc h2 { margin: 0 0 1.6em; font-size: 1.3em; }
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc li { margin: .45em 0; }
.toc a { color: inherit; text-decoration: none; }
.chapter { page: opener; break-before: ${l.chapterOnRight ? "right" : "page"}; }
${typographyCss(l)}
`;
}

/**
 * Créditos completos, dedicatória, epígrafe, agradecimentos e colofão: o mesmo
 * desenho na impressão e na tela (`brk` é "page" ou "column", `h` a altura da
 * mancha em mm, para empurrar o texto para baixo).
 */
export function matterCss(l: LayoutDesign, s: string, brk: "page" | "column", h: number): string {
  return `
${s}.credits .catalog { margin-top: 1.2em; padding: .7em .8em; border: .5pt solid #555; font-size: .92em; }
${s}.credits .catalog-title { margin: 0 0 .5em; font-weight: 600; }
${s}.credits .catalog pre { margin: 0; font: inherit; white-space: pre-wrap; }
${s}.dedication { break-before: ${brk}; break-after: ${brk}; display: flex; flex-direction: column; justify-content: center; align-items: flex-end; height: ${h * 0.62}mm; padding-left: 35%; font-style: italic; text-align: right; }
${s}.dedication p { margin: .3em 0; text-indent: 0; }
${s}.epigraph { break-before: ${brk}; break-after: ${brk}; display: flex; flex-direction: column; justify-content: center; height: ${h * 0.62}mm; padding-left: 30%; }
${s}.epigraph blockquote { margin: 0; font-style: italic; font-size: .95em; }
${s}.epigraph blockquote p { margin: .3em 0; text-indent: 0; text-align: left; }
${s}.epigraph .source { margin: .8em 0 0; text-align: right; text-indent: 0; font-size: .88em; font-variant: small-caps; letter-spacing: .04em; }
${s}.acknowledgments { break-before: ${brk}; }
${s}.acknowledgments h2 { margin: ${(l.chapterSink * h) / 100}mm 0 1.6em; font-size: 1.3em; font-weight: 500; text-align: center; }
${s}.acknowledgments p { margin: 0; text-indent: ${l.indent}em; }
${s}.acknowledgments p:first-of-type { text-indent: 0; }
${s}.part-page { break-before: ${brk}; break-after: ${brk}; padding-top: ${Math.max(18, l.chapterSink + 8)}%; text-align: center; }
${s}.part-label { margin: 0 0 1em; text-indent: 0; font-size: .85em; letter-spacing: .3em; text-transform: uppercase; }
${s}.part-page h2 { margin: 0; font-size: ${(l.chapterTitleSize * 1.15).toFixed(2)}em; font-weight: 500; line-height: 1.2; }
${s}.toc li.toc-part { margin-top: 1em; font-variant: small-caps; letter-spacing: .05em; }
${s}.colophon { break-before: ${brk}; display: flex; flex-direction: column; justify-content: flex-end; height: ${h - 4}mm; text-align: center; font-size: .8em; font-style: italic; }
${s}.colophon p { margin: 0 15%; text-indent: 0; }
`;
}

/** O rótulo do capítulo escrito por extenso no HTML (o e-book não tem contadores de CSS). */
export function chapterLabelText(l: LayoutDesign, n: number): string {
  const num =
    l.chapterNumber === "none"
      ? ""
      : l.chapterNumber === "roman"
        ? romanNumeral(n)
        : l.chapterNumber === "words"
          ? (EXTENSO[n - 1] ?? String(n))
          : String(n);
  return [l.chapterLabel.trim(), num].filter(Boolean).join(" ");
}

/**
 * CSS do e-book com o projeto gráfico: as mesmas regras do texto (abertura de
 * capítulo, capitular, versalete, ornamento, pré e pós-texto), sem o que é do
 * papel (corpo em pt, margens, cabeço, fólio): no leitor, quem decide é o aparelho.
 */
export function ebookCss(l: LayoutDesign, fontFaces = ""): string {
  const font = FONTS[l.font].css;
  return `${fontFaces}
body { font-family: ${font}; line-height: ${l.leading}; text-align: ${l.align}; hyphens: ${l.hyphenate ? "auto" : "manual"}; -webkit-hyphens: ${l.hyphenate ? "auto" : "manual"}; }
h1, h2, h3 { font-family: ${font}; }
${typographyCss(l)}
${matterCss(l, "", "page", 150)}
.ch-label { font-size: .78em; }
.ch-label::before { content: none; }
p.sep::after { font-size: 1.15em; }
figure img { max-height: 90vh; }
figure.img-page { break-before: page; break-after: page; margin: 0; }
figure.img-page img { width: 100%; height: auto; max-height: 100vh; object-fit: contain; }
.chapter > header { padding-top: ${Math.min(l.chapterSink, 30)}%; }
.credits { height: auto; display: block; padding-top: 40%; }
.dedication, .epigraph { height: auto; display: block; padding-top: 35%; }
.dedication { text-align: right; }
.colophon { height: auto; display: block; padding-top: 50%; }
.acknowledgments h2 { margin-top: 0; padding-top: ${Math.min(l.chapterSink, 30)}%; }
`;
}
