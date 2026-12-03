import type { VaultFs } from "../platform/types";
import type { Project } from "../manuscript/types";
import { scenePath } from "../manuscript/tree";
import { parseMarkdown } from "../markdown/parse";
import { toPlainText } from "../markdown/serialize";
import type { PMNode } from "../markdown/types";
import { countWords } from "../manuscript/wordCount";
import { attachmentKind } from "../editor/attachments";
import { folderName } from "../vault/paths";

/*
 * O livro a exportar: capítulos e cenas escolhidos, já limpos para leitura
 * ([[links]] viram texto, o marca-texto sai, anexos que não são imagem saem).
 */

export type ExportFormat = "docx" | "pdf" | "epub" | "md" | "txt";
export type PageSize = "A4" | "A5" | "14x21";

export interface ExportOptions {
  format: ExportFormat;
  title: string;
  author: string;
  /** Capítulos incluídos (na ordem do projeto). */
  chapterIds: string[];
  /** "book": pronto para ler; "manuscript": formato padrão para enviar a editoras. */
  style: "book" | "manuscript";
  titlePage: boolean;
  toc: boolean;
  /** Mostra o título de cada cena; sem isso, as cenas são separadas por "* * *". */
  sceneTitles: boolean;
  /** "Capítulo 1" acima do título do capítulo. */
  chapterNumbers: boolean;
  pageSize: PageSize;
  images: boolean;
}

export interface BookScene {
  title: string;
  blocks: PMNode[];
}

export interface BookChapter {
  number: number;
  title: string;
  scenes: BookScene[];
  /** Uma parte do livro começa neste capítulo (número romano na página de abertura). */
  part?: { number: number; title: string };
}

export interface BookImage {
  bytes: Uint8Array;
  mime: string;
  /** Nome de arquivo seguro, usado dentro do EPUB. */
  name: string;
}

export interface Book {
  title: string;
  author: string;
  chapters: BookChapter[];
  /** Imagens usadas, pelo caminho no vault (anexos/x.png). */
  images: Map<string, BookImage>;
  words: number;
}

const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
  bmp: "image/bmp",
};

/** Tipos que todo leitor de EPUB aceita; os outros viram PNG no EPUB. */
const EPUB_MIME = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"]);

/** Converte uma imagem para PNG (null se o navegador não consegue). */
async function toPng(bytes: Uint8Array, mime: string): Promise<Uint8Array | null> {
  try {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined")
      return null;
    const bitmap = await createImageBitmap(
      new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
  } catch {
    return null;
  }
}

const WIKILINK = /\[\[([^[\]|\n]+?)(?:\|([^[\]\n]*))?\]\]/g;

/** [[Nome]] → Nome, [[Nome|texto]] → texto. */
export const unlink = (text: string) =>
  text.replace(WIKILINK, (_, target: string, alias?: string) => (alias ?? target).trim());

/** Prepara um bloco para o livro. Devolve null se ele não entra. */
export function clean(node: PMNode, images: boolean): PMNode | null {
  if (node.type === "text") {
    const marks = node.marks?.filter((m) => m.type !== "highlight");
    const out: PMNode = { type: "text", text: unlink(node.text ?? "") };
    if (marks?.length) out.marks = marks;
    return out.text ? out : null;
  }
  if (node.type === "attachment") {
    const src = String(node.attrs?.src ?? "");
    return images &&
      attachmentKind(src) === "image" &&
      IMAGE_MIME[src.split(".").pop()!.toLowerCase()]
      ? node
      : null;
  }
  if (!node.content) return node;
  // Os links podem estar quebrados em vários pedaços de texto (ex.: parte em itálico).
  const content = node.content.map((c) => clean(c, images)).filter((c): c is PMNode => c !== null);
  return { ...node, content };
}

/** Tira os anexos cujo arquivo não existe (em qualquer nível). */
function dropMissing(nodes: PMNode[], images: Map<string, BookImage>): PMNode[] {
  return nodes
    .filter((n) => n.type !== "attachment" || images.has(String(n.attrs!.src)))
    .map((n) => (n.content ? { ...n, content: dropMissing(n.content, images) } : n));
}

/**
 * Endereços (blob:) das imagens do livro, para as prévias e a impressão. Um mapa
 * por livro montado (o mesmo livro não cria os endereços de novo).
 */
const imageUrlCache = new WeakMap<Book, Map<string, string>>();
export function bookImageUrl(book: Book): (src: string) => string {
  let urls = imageUrlCache.get(book);
  if (!urls) {
    urls = new Map();
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function")
      for (const [src, img] of book.images)
        urls.set(
          src,
          URL.createObjectURL(new Blob([img.bytes as Uint8Array<ArrayBuffer>], { type: img.mime })),
        );
    imageUrlCache.set(book, urls);
  }
  const map = urls;
  return (src) => map.get(src) ?? "";
}

export async function buildBook(fs: VaultFs, project: Project, opts: ExportOptions): Promise<Book> {
  const wanted = new Set(opts.chapterIds);
  const chapters: BookChapter[] = [];
  // Onde cada parte abre: no capítulo marcado ou, se ele ficou de fora, no próximo escolhido.
  const partFor = new Map<string, string>();
  let pending: string | null = null;
  for (const c of project.chapters) {
    if (c.part !== undefined) pending = c.part;
    if (pending !== null && wanted.has(c.id)) {
      partFor.set(c.id, pending);
      pending = null;
    }
  }
  let parts = 0;
  const images = new Map<string, BookImage>();
  let words = 0;
  for (const c of project.chapters) {
    if (!wanted.has(c.id)) continue;
    const scenes: BookScene[] = [];
    for (const s of c.scenes) {
      const md = (await fs.readText(scenePath(c, s))) ?? "";
      const doc = parseMarkdown(md);
      words += countWords(toPlainText(doc));
      const blocks = (doc.content ?? [])
        .map((b) => clean(b, opts.images))
        .filter((b): b is PMNode => b !== null);
      // Imagens em qualquer nível (também dentro de citações e listas).
      const attachments: PMNode[] = [];
      const collect = (n: PMNode) => {
        if (n.type === "attachment") attachments.push(n);
        n.content?.forEach(collect);
      };
      blocks.forEach(collect);
      for (const b of attachments) {
        const src = String(b.attrs!.src);
        if (images.has(src)) continue;
        let bytes = await fs.readBytes(src);
        let ext = src.split(".").pop()!.toLowerCase();
        let mime = IMAGE_MIME[ext]!;
        if (bytes && opts.format === "epub" && !EPUB_MIME.has(mime)) {
          bytes = await toPng(bytes, mime);
          [ext, mime] = ["png", "image/png"];
        }
        if (bytes) images.set(src, { bytes, mime, name: `img${images.size + 1}.${ext}` });
      }
      scenes.push({
        title: s.title,
        blocks: dropMissing(blocks, images),
      });
    }
    // Parte do livro: começa no primeiro capítulo escolhido dela.
    const part = partFor.get(c.id);
    chapters.push({
      number: chapters.length + 1,
      title: c.title,
      scenes,
      ...(part ? { part: { number: ++parts, title: part } } : {}),
    });
  }
  return {
    title: opts.title.trim() || project.title,
    author: opts.author.trim(),
    chapters,
    images,
    words,
  };
}

export function chapterHeading(
  c: BookChapter,
  opts: ExportOptions,
): { label: string | null; title: string } {
  return { label: opts.chapterNumbers ? `Capítulo ${c.number}` : null, title: c.title };
}

/** Nome de arquivo para salvar (sem caracteres que o Windows não aceita). */
export function fileName(title: string, format: ExportFormat) {
  return `${folderName(title)}.${format}`;
}
