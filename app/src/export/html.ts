import type { PMNode } from "../markdown/types";
import { chapterHeading, type Book, type BookChapter, type ExportOptions } from "./book";
import type { LayoutDesign } from "../book/design";
import { interiorCss } from "../book/interior";
import { cssString } from "./cssString";
import { romanNumeral } from "./roman";
import { validAlign, validWidth } from "../markdown/imageMark";

/*
 * O livro em (X)HTML. O mesmo texto serve para o PDF (impressão com CSS de
 * página) e para os capítulos do EPUB, por isso é XHTML bem formado.
 */

export const esc = (s: string) =>
  s
    // Caracteres de controle (ex.: a quebra de linha que o Word cola) não são válidos em XML.
    // eslint-disable-next-line no-control-regex -- é justamente o que precisa sair
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Texto dentro de uma string CSS ("..."), sem como fechar a string nem a tag <style>. */
export { cssString };

function inline(nodes: PMNode[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === "hardBreak") return "<br/>";
      let out = esc(n.text ?? "");
      for (const m of n.marks ?? []) {
        if (m.type === "bold") out = `<strong>${out}</strong>`;
        else if (m.type === "italic") out = `<em>${out}</em>`;
        else if (m.type === "strike") out = `<s>${out}</s>`;
      }
      return out;
    })
    .join("");
}

/** Blocos de uma cena. `image` diz o endereço de cada anexo (blob: no PDF, arquivo no EPUB). */
export function blocksHtml(blocks: PMNode[], image: (src: string) => string): string {
  let first = true; // o primeiro parágrafo depois de um título ou separador fica sem recuo
  return blocks
    .map((b) => {
      const c = b.content ?? [];
      switch (b.type) {
        case "paragraph": {
          if (!c.length) return "";
          // Fala começando com travessão ou aspas: sem capitular (a letra grande seria o sinal).
          const dialogue = /^[—–\-"“«']/.test(c[0]?.text ?? "");
          const cls = [first && "first", dialogue && "dialogue"].filter(Boolean).join(" ");
          first = false;
          return `<p${cls ? ` class="${cls}"` : ""}${alignStyle(b)}>${inline(c)}</p>`;
        }
        case "heading": {
          first = true;
          const level = Math.min(5, 2 + Number(b.attrs?.level ?? 1));
          return `<h${level}${alignStyle(b)}>${inline(c)}</h${level}>`;
        }
        case "blockquote":
          return `<blockquote>${blocksHtml(c, image)}</blockquote>`;
        case "bulletList":
        case "orderedList": {
          const tag = b.type === "bulletList" ? "ul" : "ol";
          const items = c.map((li) => `<li>${blocksHtml(li.content ?? [], image)}</li>`).join("");
          return `<${tag}>${items}</${tag}>`;
        }
        case "horizontalRule":
          first = true;
          return '<p class="sep">* * *</p>';
        case "attachment":
          return figureHtml(b, image);
        default:
          return "";
      }
    })
    .join("\n");
}

export function chapterHtml(c: BookChapter, opts: ExportOptions, image: (src: string) => string) {
  const h = chapterHeading(c, opts);
  const scenes = c.scenes
    .map((s, i) => {
      const head = opts.sceneTitles
        ? `<h3 class="scene">${esc(s.title)}</h3>`
        : i > 0
          ? '<p class="sep">* * *</p>'
          : "";
      return head + blocksHtml(s.blocks, image);
    })
    .join("\n");
  return (
    (c.part ? partHtml(c.part) : "") +
    `<section class="chapter" id="cap-${c.number}">` +
    `<header>${h.label ? `<p class="ch-label">${esc(h.label)}</p>` : ""}<h2>${esc(h.title)}</h2></header>` +
    `${scenes}</section>`
  );
}

/**
 * Uma imagem do livro, com o tamanho e a posição escolhidos no editor
 * (`img-page` = página inteira) e a legenda.
 */
export function figureHtml(b: PMNode, image: (src: string) => string) {
  const alt = esc(String(b.attrs?.name ?? ""));
  const width = validWidth(b.attrs?.width);
  const align = validAlign(b.attrs?.align);
  const caption = String(b.attrs?.caption ?? "").trim();
  const cls =
    width === "page"
      ? "img-page"
      : [width && "img-w", align && `img-${align}`].filter(Boolean).join(" ");
  const style = width && width !== "page" ? ` style="width:${width}%"` : "";
  return (
    `<figure${cls ? ` class="${cls}"` : ""}${style}><img src="${esc(image(String(b.attrs?.src)))}" alt="${alt}"/>` +
    (caption ? `<figcaption>${esc(caption)}</figcaption>` : "") +
    `</figure>`
  );
}

/** Página de abertura de uma parte do livro. */
export function partHtml(part: { number: number; title: string }) {
  return (
    `<section class="part-page"><p class="part-label">Parte ${romanNumeral(part.number)}</p>` +
    (part.title ? `<h2>${esc(part.title)}</h2>` : "") +
    `</section>`
  );
}

export function titlePageHtml(book: Book, credits = false, layout?: LayoutDesign) {
  return (
    `<section class="title-page"><h1>${esc(book.title)}</h1>` +
    (book.author ? `<p class="author">${esc(book.author)}</p>` : "") +
    `</section>` +
    (credits ? creditsHtml(book, layout) : "") +
    (layout ? dedicationHtml(layout) : "")
  );
}

/** Parágrafos de um texto livre (linha em branco separa parágrafos; quebra simples vira <br/>). */
const paras = (text: string) =>
  text
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br/>")}</p>`)
    .join("");

/** Verso da folha de rosto: direitos, edição, editora, ISBN e ficha catalográfica. */
export function creditsHtml(book: Book, l?: LayoutDesign) {
  const year = new Date().getFullYear();
  const lines = [
    `<p>© ${year} ${esc(book.author || book.title)}</p>`,
    `<p>Todos os direitos reservados. Nenhuma parte desta obra pode ser reproduzida sem autorização.</p>`,
  ];
  if (l?.edition.trim()) lines.push(`<p>${esc(l.edition.trim())}</p>`);
  if (l?.publisher.trim()) lines.push(`<p>${esc(l.publisher.trim())}</p>`);
  if (l?.isbn.trim()) lines.push(`<p>ISBN ${esc(l.isbn.trim())}</p>`);
  if (l?.catalog.trim())
    lines.push(
      `<div class="catalog"><p class="catalog-title">Dados Internacionais de Catalogação na Publicação (CIP)</p><pre>${esc(l.catalog.trim())}</pre></div>`,
    );
  return `<section class="credits">${lines.join("")}</section>`;
}

/** Dedicatória e epígrafe, cada uma numa página (depois dos créditos). */
function dedicationHtml(l: LayoutDesign) {
  return dedicationPageHtml(l) + epigraphPageHtml(l);
}

export function dedicationPageHtml(l: LayoutDesign) {
  return l.dedication.trim() ? `<section class="dedication">${paras(l.dedication)}</section>` : "";
}

export function epigraphPageHtml(l: LayoutDesign) {
  if (!l.epigraph.trim()) return "";
  return (
    `<section class="epigraph"><blockquote>${paras(l.epigraph)}</blockquote>` +
    (l.epigraphSource.trim() ? `<p class="source">${esc(l.epigraphSource.trim())}</p>` : "") +
    `</section>`
  );
}

/** Depois do último capítulo: agradecimentos e colofão. */
export function backMatterHtml(l: LayoutDesign, colophon: string) {
  return acknowledgmentsHtml(l) + colophonHtml(l, colophon);
}

export function acknowledgmentsHtml(l: LayoutDesign) {
  return l.acknowledgments.trim()
    ? `<section class="acknowledgments"><h2>Agradecimentos</h2>${paras(l.acknowledgments)}</section>`
    : "";
}

export function colophonHtml(l: LayoutDesign, text: string) {
  return l.colophon ? `<section class="colophon"><p>${esc(text)}</p></section>` : "";
}

/** Quantas páginas o pré-texto ocupa (folha de rosto, créditos, dedicatória, epígrafe, sumário). */
export function frontPages(l: LayoutDesign | undefined, toc: boolean) {
  return 2 + (l?.dedication.trim() ? 1 : 0) + (l?.epigraph.trim() ? 1 : 0) + (toc ? 1 : 0);
}

export function tocHtml(book: Book, opts: ExportOptions, href: (c: BookChapter) => string) {
  const items = book.chapters
    .map((c) => {
      const h = chapterHeading(c, opts);
      const part = c.part
        ? `<li class="toc-part"><a href="${href(c)}">Parte ${romanNumeral(c.part.number)}${c.part.title ? ` – ${esc(c.part.title)}` : ""}</a></li>`
        : "";
      return (
        part +
        `<li><a href="${href(c)}">${h.label ? `${esc(h.label)}: ` : ""}${esc(h.title)}</a></li>`
      );
    })
    .join("");
  return `<section class="toc"><h2>Sumário</h2><ol>${items}</ol></section>`;
}

const PAGE: Record<ExportOptions["pageSize"], string> = {
  A4: "210mm 297mm",
  A5: "148mm 210mm",
  "14x21": "140mm 210mm",
};

/** Estilos do livro. `print` acrescenta tamanho de página, margens e números de página. */
export function bookCss(book: Book, opts: ExportOptions, print: boolean, layout?: LayoutDesign) {
  if (layout && opts.style === "book" && print) return interiorCss(book, layout);
  const manuscript = opts.style === "manuscript";
  const running = [book.author.split(/\s+/).pop(), book.title.toUpperCase()]
    .filter(Boolean)
    .join(" / ");
  const pageRules = print
    ? manuscript
      ? `@page { size: A4; margin: 25mm;
           @top-right { content: ${cssString(running + " / ")} counter(page); font: 10pt "Times New Roman", serif; } }
         @page :first { @top-right { content: none; } }`
      : `@page { size: ${PAGE[opts.pageSize]}; margin: ${opts.pageSize === "A4" ? "25mm 22mm" : "18mm 16mm 20mm"};
           @bottom-center { content: counter(page); font: 9pt var(--serif); } }
         @page :first { @bottom-center { content: none; } }`
    : "";
  return `
:root { --serif: ${manuscript ? '"Times New Roman", Times, serif' : '"Literata Variable", Georgia, "Times New Roman", serif'}; }
${pageRules}
html { color: #111; background: #fff; }
body { margin: 0; font: ${manuscript ? "12pt/2" : "11pt/1.55"} var(--serif); text-align: ${manuscript ? "left" : "justify"}; hyphens: auto; }
p { margin: 0; text-indent: ${manuscript ? "12.7mm" : "1.5em"}; orphans: 2; widows: 2; }
p.first, p.sep, .title-page p, .ch-label { text-indent: 0; }
p.sep { text-align: center; margin: ${manuscript ? "0" : "1em 0"}; letter-spacing: .4em; }
h2, h3, h4, h5 { font-family: var(--serif); font-weight: 600; text-align: center; break-after: avoid; }
.chapter { break-before: page; }
.chapter > header { margin: ${manuscript ? "0 0 2em" : "18% 0 2.5em"}; text-align: center; }
.chapter > header h2 { margin: 0; font-size: ${manuscript ? "12pt" : "1.6em"}; ${manuscript ? "text-transform: uppercase;" : ""} }
.ch-label { margin: 0 0 .6em; font-size: ${manuscript ? "12pt" : ".85em"}; letter-spacing: .15em; text-transform: uppercase; }
h3.scene { margin: 1.6em 0 .8em; font-size: 1.05em; }
h3, h4, h5 { font-size: 1em; margin: 1.2em 0 .6em; }
blockquote { margin: .8em 2em; font-style: italic; }
ul, ol { margin: .6em 0 .6em 1.5em; padding: 0; }
figure { margin: 1.2em 0; text-align: center; break-inside: avoid; }
figure img { max-width: 100%; max-height: 70vh; }
.title-page { text-align: center; padding-top: 30%; break-after: page; }
.title-page h1 { font-size: ${manuscript ? "14pt" : "2.2em"}; margin: 0 0 1em; font-weight: 600; }
.title-page .author { font-size: 1.2em; }
.toc { break-after: page; }
.toc h2 { margin: 0 0 1.5em; }
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc li { margin: .4em 0; }
.toc a { color: inherit; text-decoration: none; }
`;
}

/** Alinhamento do bloco (só valores conhecidos: o texto vem de fora). */
function alignStyle(b: { attrs?: Record<string, unknown> }): string {
  const a = b.attrs?.textAlign;
  return a === "center" || a === "right" || a === "justify" ? ` style="text-align:${a}"` : "";
}
