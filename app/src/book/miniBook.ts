import type { VaultFs } from "../platform/types";
import { loadProject } from "../vault/vault";
import { bookImageUrl, buildBook, type Book, type ExportOptions } from "../export/book";
import { backMatterHtml, chapterHtml, titlePageHtml, tocHtml } from "../export/html";
import { bodyCss, matterCss, typographyCss } from "./interior";
import { colophonText, FONTS, TRIM, loadDesign, type LayoutDesign } from "./design";

/*
 * O miolo do livro para a miniatura da tela de projetos: o mesmo texto e o
 * mesmo projeto gráfico da diagramação (fonte, corpo, entrelinha, margens,
 * capitular, ornamento), mas paginado na tela com colunas CSS em vez de
 * @page. Cada coluna é uma página; capítulos começam numa coluna nova.
 */

export interface MiniBook {
  title: string;
  author: string;
  layout: LayoutDesign;
  /** HTML do miolo (folha de rosto, sumário e capítulos). */
  html: string;
  /**
   * O mesmo miolo em partes: o pré-texto (folha de rosto, créditos, sumário)
   * e depois um capítulo por parte. Cada capítulo começa numa página nova, então
   * cada página pode ser desenhada só com a parte em que cai, e não com o livro
   * inteiro (bem mais leve em livros grandes).
   */
  parts: string[];
  /** CSS do miolo, restrito a `.mb-flow`. */
  css: string;
  /** O livro e os capítulos já montados (para refazer as partes quando o projeto gráfico muda). */
  source: { book: Book; opts: ExportOptions; chapters: string[] };
}

/**
 * As partes do miolo: pré-texto (folha de rosto, créditos, dedicatória,
 * epígrafe, sumário) e um capítulo por parte; agradecimentos e colofão vão no
 * fim da última parte.
 */
function buildParts(src: MiniBook["source"], layout: LayoutDesign): string[] {
  const { book, opts, chapters } = src;
  const front =
    titlePageHtml(book, true, layout) + (opts.toc ? tocHtml(book, opts, () => "#") : "");
  const parts = [front, ...chapters];
  parts[parts.length - 1] += backMatterHtml(layout, colophonText(layout));
  return parts;
}

export async function loadMiniBook(fs: VaultFs): Promise<MiniBook> {
  const project = await loadProject(fs);
  const { layout } = await loadDesign(fs);
  const opts: ExportOptions = {
    format: "pdf",
    title: project.title,
    author: project.author ?? "",
    chapterIds: project.chapters.map((c) => c.id),
    style: "book",
    titlePage: true,
    toc: project.chapters.length > 1,
    sceneTitles: false,
    chapterNumbers: true,
    pageSize: "14x21",
    // As imagens fazem parte da diagramação (como no livro exportado).
    images: true,
  };
  const book = await buildBook(fs, project, opts);
  const source = {
    book,
    opts,
    // Cada parte é desenhada sozinha: o contador do capítulo começa no número certo.
    chapters: book.chapters.map(
      (c, i) =>
        `<div class="mb-part" style="counter-reset: talia-ch ${i}">${chapterHtml(c, opts, bookImageUrl(book))}</div>`,
    ),
  };
  const parts = buildParts(source, layout);
  return {
    title: book.title,
    author: book.author,
    layout,
    html: parts.join("\n"),
    parts,
    css: miniCss(layout),
    source,
  };
}

/**
 * Carrega o miolo e espera a fonte da diagramação chegar, para a paginação
 * ser medida uma vez só (sem refazer quando a fonte troca).
 */
export async function prepareMiniBook(fs: VaultFs): Promise<MiniBook> {
  const book = await loadMiniBook(fs);
  // As imagens precisam estar carregadas antes de medir as páginas (senão
  // entrariam com altura zero e o texto depois delas cairia na página errada).
  let out = book;
  if (typeof Image !== "undefined") {
    const srcs = [...new Set([...book.html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]!))];
    const sizes = new Map<string, { w: number; h: number }>();
    await Promise.race([
      Promise.all(
        srcs.map(async (src) => {
          const img = new Image();
          img.src = src;
          await img.decode().catch(() => undefined);
          if (img.naturalWidth) sizes.set(src, { w: img.naturalWidth, h: img.naturalHeight });
        }),
      ),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    // Largura e altura no HTML: a página reserva o espaço da imagem mesmo antes de
    // ela aparecer, e a paginação não muda quando ela carrega.
    if (sizes.size) out = withImageSizes(book, sizes);
  }
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (fonts) {
    const family = FONTS[book.layout.font].css;
    const size = `${book.layout.size}pt`;
    const wait = Promise.all([
      fonts.load(`${size} ${family}`),
      fonts.load(`italic ${size} ${family}`),
      fonts.load(`500 ${size} ${family}`),
    ]).catch(() => undefined);
    // Sem esperar para sempre: se a fonte demorar, mede com a que houver.
    await Promise.race([wait, new Promise((r) => setTimeout(r, 1500))]);
  }
  return out;
}

function withImageSizes(book: MiniBook, sizes: Map<string, { w: number; h: number }>): MiniBook {
  const fix = (html: string) =>
    html.replace(/<img src="([^"]+)"/g, (m, src: string) => {
      const s = sizes.get(src);
      return s ? `<img width="${s.w}" height="${s.h}" src="${src}"` : m;
    });
  const source = { ...book.source, chapters: book.source.chapters.map(fix) };
  const parts = book.parts.map(fix);
  return { ...book, source, parts, html: parts.join("\n") };
}

/**
 * O mesmo miolo com outro projeto gráfico (só o CSS muda; o texto já lido é
 * aproveitado). Espera a fonte nova chegar, para medir as páginas uma vez só.
 */
export async function withLayout(book: MiniBook, layout: LayoutDesign): Promise<MiniBook> {
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (fonts) {
    const family = FONTS[layout.font].css;
    await Promise.race([
      Promise.all([
        fonts.load(`${layout.size}pt ${family}`),
        fonts.load(`italic ${layout.size}pt ${family}`),
      ]).catch(() => undefined),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  }
  // Dedicatória, epígrafe, créditos e colofão vêm do projeto gráfico: refaz as partes.
  const parts = buildParts(book.source, layout);
  return { ...book, layout, parts, html: parts.join("\n"), css: miniCss(layout) };
}

/** Tamanho da página e da mancha (área do texto), em mm. */
export function pageBox(l: LayoutDesign) {
  const trim = TRIM[l.trim];
  return {
    w: trim.w,
    h: trim.h,
    textW: trim.w - l.marginInner - l.marginOuter,
    textH: trim.h - l.marginTop - l.marginBottom,
  };
}

function miniCss(l: LayoutDesign): string {
  const box = pageBox(l);
  const s = ".mb-flow";
  // O texto usa as mesmas regras da impressão (typographyCss); aqui só entram a
  // cor, as quebras em colunas (cada coluna é uma página) e o pré-texto.
  return `
${s} { color: #1a1714; ${bodyCss(l)} }
${s} .title-page { text-align: center; padding-top: 28%; break-after: column; }
${s} .title-page h1 { font-size: 2.1em; font-weight: 500; margin: 0 0 1.2em; letter-spacing: .02em; line-height: 1.2; }
${s} .title-page .author { font-size: 1.15em; font-variant: small-caps; letter-spacing: .08em; }
${s} .credits { break-before: column; break-after: column; display: flex; flex-direction: column; justify-content: flex-end; height: ${box.textH - 4}mm; font-size: .78em; text-align: left; }
${s} .credits p { margin: .3em 0; }
${s} .toc { break-before: column; }
${s} .toc h2 { margin: 0 0 1.6em; font-size: 1.3em; }
${s} .toc ol { list-style: none; margin: 0; padding: 0; }
${s} .toc li { margin: .45em 0; }
${s} .toc a { color: inherit; text-decoration: none; pointer-events: none; }
${s} .chapter { break-before: column; }
${s} figure.img-page { break-before: column; break-after: column; height: ${box.textH - 1}mm; margin: 0; visibility: hidden; }
${typographyCss(l, `${s} `)}
${matterCss(l, `${s} `, "column", box.textH)}
`;
}

/*
 * Cache dos miolos já carregados, por projeto e versão (data da última
 * mudança). Abrir o mesmo livro de novo, ou depois do pré-carregamento, não lê
 * nem diagrama nada outra vez.
 */
const CACHE_MAX = 6;
const cache = new Map<string, { promise: Promise<MiniBook>; value?: MiniBook }>();

/** O miolo já pronto para esta chave, se houver. */
export function peekMiniBook(key: string): MiniBook | null {
  return cache.get(key)?.value ?? null;
}

/** Carrega (uma vez só por chave) e guarda no cache. Falhas não ficam guardadas. */
export function getMiniBook(key: string, load: () => Promise<MiniBook>): Promise<MiniBook> {
  const hit = cache.get(key);
  if (hit) return hit.promise;
  const entry: { promise: Promise<MiniBook>; value?: MiniBook } = {
    promise: load().then(
      (b) => {
        entry.value = b;
        return b;
      },
      (err: unknown) => {
        cache.delete(key);
        throw err;
      },
    ),
  };
  cache.set(key, entry);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return entry.promise;
}
