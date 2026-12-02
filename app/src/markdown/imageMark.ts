import type { PMNode } from "./types";

/*
 * Tamanho, posição e legenda de uma imagem no livro. No Markdown, o tamanho e a
 * posição vão num comentário na linha de cima (como o alinhamento) e a legenda
 * no título da imagem:
 *
 *   <!-- imagem: 60% direita -->
 *   ![mapa](anexos/mapa.png "O vale, por Ana")
 *
 *   <!-- imagem: página inteira -->
 *
 * Sem comentário: o tamanho automático de sempre (até a largura do texto).
 */

/** Largura: "" (automático), "10".."100" (% da largura do texto) ou "page" (página inteira). */
export type ImageWidth = string;
export type ImageAlign = "" | "left" | "right";

export interface ImageLayout {
  width: ImageWidth;
  align: ImageAlign;
}

export const IMAGE_MARK = /^<!--\s*imagem:\s*(.+?)\s*-->\s*$/;

const ALIGN_WORDS: Record<string, ImageAlign> = { esquerda: "left", direita: "right", centro: "" };
const WORD_OF: Record<ImageAlign, string> = { "": "", left: "esquerda", right: "direita" };

/** Lê o comentário (só valores conhecidos: o texto vem de fora). */
export function parseImageMark(text: string): ImageLayout {
  const t = text.toLowerCase();
  if (/p[áa]gina(\s+inteira)?/.test(t)) return { width: "page", align: "" };
  const pct = /(\d{1,3})\s*%/.exec(t);
  const width = pct ? String(clampWidth(Number(pct[1]))) : "";
  const word = /(esquerda|direita|centro)/.exec(t)?.[1];
  return { width, align: word ? ALIGN_WORDS[word]! : "" };
}

export const clampWidth = (n: number) => Math.max(10, Math.min(100, Math.round(n)));

/** Valor de largura válido (ou "" para automático). */
export function validWidth(v: unknown): ImageWidth {
  if (v === "page") return "page";
  const n = Number(v);
  return v !== "" && v !== null && v !== undefined && Number.isFinite(n)
    ? String(clampWidth(n))
    : "";
}

export function validAlign(v: unknown): ImageAlign {
  return v === "left" || v === "right" ? v : "";
}

/** O comentário para o Markdown, ou "" se a imagem está no automático. */
export function imageMark(node: PMNode): string {
  const width = validWidth(node.attrs?.width);
  const align = validAlign(node.attrs?.align);
  if (width === "page") return "<!-- imagem: página inteira -->\n";
  if (!width && !align) return "";
  const parts = [width ? `${width}%` : "", WORD_OF[align]].filter(Boolean);
  return `<!-- imagem: ${parts.join(" ")} -->\n`;
}
