import { TRIM, type BookDesign } from "./design";
import { normalizeIsbn } from "./isbn";

/*
 * Verificação antes de mandar à gráfica: olha o projeto gráfico, o número de
 * páginas e as imagens (com os tamanhos já medidos pela tela) e lista o que
 * pode dar errado na impressão. Funções puras, sem E/S.
 */

export type IssueLevel = "problema" | "dica";
/** Onde se corrige (a aba da diagramação). */
export type IssueTab = "capa" | "quarta" | "lombada" | "miolo";

export interface Issue {
  level: IssueLevel;
  tab: IssueTab;
  text: string;
}

export interface ImageSize {
  /** Nome para mostrar (o arquivo). */
  name: string;
  w: number;
  h: number;
  /** Tamanho no livro (imagens do miolo): "" automático, "10".."100" %, "page". */
  width?: string;
}

export interface PreflightInput {
  design: BookDesign;
  /** Páginas usadas na capa (informadas ou contadas). */
  pages: number;
  /** Páginas do miolo paginado (0 = ainda contando). */
  counted: number;
  spineMm: number;
  author: string;
  /** Imagens da capa, por campo (`image`, `frontArt`…), já medidas. */
  coverImages: Partial<Record<CoverImageField, ImageSize>>;
  /** Imagens do miolo, já medidas. */
  interiorImages: ImageSize[];
}

export type CoverImageField = "image" | "backImage" | "frontArt" | "backArt" | "spineArt";

/** Resolução mínima aceitável (dpi); o ideal é 300. */
export const MIN_DPI = 200;
const IDEAL_DPI = 300;
const BLEED_MM = 3;
const inch = (mm: number) => mm / 25.4;
const CSS_PX_MM = 25.4 / 96;

/** Medianiz mínima recomendada (mm) para o número de páginas (a lombada "come" a margem). */
export function minInnerMargin(pages: number): number {
  if (pages <= 150) return 13;
  if (pages <= 300) return 16;
  if (pages <= 500) return 19;
  return 22;
}

/** Resolução efetiva (dpi) de uma imagem do miolo, no tamanho em que entra na página. */
export function interiorDpi(
  img: ImageSize,
  textW: number,
  maxH: number,
  page?: { w: number; h: number },
): number {
  // Página inteira: cobre a folha toda (corta o que sobra).
  if (img.width === "page" && page) {
    const k = Math.max(page.w / img.w, page.h / img.h); // mm por pixel
    return Math.round(25.4 / k);
  }
  const w = img.w * CSS_PX_MM;
  const h = img.h * CSS_PX_MM;
  // Com largura escolhida, a imagem estica até ela; no automático, só encolhe.
  const pct = Number(img.width);
  const k =
    img.width && Number.isFinite(pct)
      ? Math.min((textW * pct) / 100 / w, maxH / h)
      : Math.min(1, textW / w, maxH / h);
  return Math.round(img.w / inch(w * k));
}

export function preflight(input: PreflightInput): Issue[] {
  const { design, pages, counted, spineMm } = input;
  const l = design.layout;
  const c = design.cover;
  const trim = TRIM[l.trim];
  const out: Issue[] = [];
  const problem = (tab: IssueTab, text: string) => out.push({ level: "problema", tab, text });
  const tip = (tab: IssueTab, text: string) => out.push({ level: "dica", tab, text });

  /* ---- Imagens da capa ---- */
  const parts: [CoverImageField, string, number, IssueTab][] = [
    ["image", "Imagem da capa", trim.w, "capa"],
    ["frontArt", "Capa pronta", trim.w, "capa"],
    ["backImage", "Imagem da quarta capa", trim.w, "quarta"],
    ["backArt", "Quarta capa pronta", trim.w, "quarta"],
    ["spineArt", "Lombada pronta", spineMm, "lombada"],
  ];
  for (const [field, label, wMm, tab] of parts) {
    const img = input.coverImages[field];
    if (!c[field] || !img) continue;
    const needW = Math.ceil(inch(wMm + 2 * BLEED_MM) * IDEAL_DPI);
    const needH = Math.ceil(inch(trim.h + 2 * BLEED_MM) * IDEAL_DPI);
    const dpi = Math.min(img.w / inch(wMm + 2 * BLEED_MM), img.h / inch(trim.h + 2 * BLEED_MM));
    if (dpi < MIN_DPI)
      problem(
        tab,
        `${label} (${img.name}) tem resolução baixa: ${img.w} × ${img.h} px, ~${Math.round(dpi)} dpi. Para sair nítida, use pelo menos ${needW} × ${needH} px.`,
      );
  }

  /* ---- Imagens do miolo ---- */
  const textW = trim.w - l.marginInner - l.marginOuter;
  const textH = trim.h - l.marginTop - l.marginBottom;
  for (const img of input.interiorImages) {
    const dpi = interiorDpi(img, textW, textH * (img.width ? 0.85 : 0.8), trim);
    if (dpi < MIN_DPI)
      problem(
        "miolo",
        `A imagem ${img.name} sai com ~${dpi} dpi no miolo (${img.w} × ${img.h} px) e pode ficar borrada; o ideal é ${IDEAL_DPI} dpi.`,
      );
  }

  /* ---- Margens ---- */
  const inner = minInnerMargin(pages);
  if (l.marginInner < inner)
    problem(
      "miolo",
      `Margem interna (medianiz) de ${l.marginInner} mm é pequena para ${pages} páginas: o texto pode sumir na dobra. Use pelo menos ${inner} mm.`,
    );
  const thin = (
    [
      ["superior", l.marginTop],
      ["inferior", l.marginBottom],
      ["externa", l.marginOuter],
    ] as const
  ).filter(([, v]) => v < 10);
  if (thin.length)
    problem(
      "miolo",
      `Margem ${thin.map(([n, v]) => `${n} (${v} mm)`).join(", ")} abaixo de 10 mm: o corte da gráfica pode pegar o texto ou o número da página.`,
    );

  /* ---- Texto ---- */
  if (l.size < 9)
    problem(
      "miolo",
      `Corpo de ${l.size} pt é pequeno para leitura longa; livros usam de 10 a 12 pt.`,
    );
  if (l.leading < 1.2)
    problem("miolo", `Entrelinha de ${l.leading} deixa as linhas apertadas; use de 1,3 a 1,5.`);
  if (l.widows < 2)
    tip(
      "miolo",
      "Linhas viúvas e órfãs estão liberadas: um parágrafo pode deixar uma linha sozinha no pé ou no alto da página. Em Texto, use 2 linhas.",
    );

  /* ---- Lombada e páginas ---- */
  if (spineMm < 6) {
    if (c.spineArt)
      problem(
        "lombada",
        `A lombada tem só ${fmt(spineMm)} mm: uma arte de lombada com texto não cabe e pode invadir a capa.`,
      );
    else
      tip(
        "lombada",
        `A lombada tem ${fmt(spineMm)} mm, fina demais para o título: ela sai só com a cor da capa.`,
      );
  }
  if (l.pages > 0 && counted > 0 && Math.abs(l.pages - counted) > 4)
    problem(
      "lombada",
      `O número de páginas informado (${l.pages}) é diferente do miolo paginado (${counted}). A lombada sai com a largura errada; apague o número para usar a contagem automática.`,
    );
  if (pages % 4 !== 0)
    tip(
      "lombada",
      `${pages} páginas não é múltiplo de 4: a gráfica imprime em cadernos e vai acrescentar ${4 - (pages % 4)} em branco no fim.`,
    );

  /* ---- ISBN ---- */
  const isbn = l.isbn.trim();
  if (isbn && !normalizeIsbn(isbn))
    problem("miolo", `O ISBN "${isbn}" não é válido (o dígito verificador não confere).`);
  else if (c.barcode && !isbn && !c.backArt)
    // Dica, não problema: sem ISBN, o espaço reservado é o normal (a gráfica aplica o código).
    tip(
      "quarta",
      "Sem ISBN, a quarta capa sai só com o espaço do código de barras. Com o ISBN (em Miolo → Créditos e ISBN), o app gera o código; sem livro à venda em loja, desligue o código na Quarta capa.",
    );

  /* ---- Capa e quarta capa ---- */
  if (!input.author.trim()) problem("capa", "Falta o nome do autor na capa e na lombada.");
  if (!c.synopsis.trim() && !c.backArt) tip("quarta", "A quarta capa está sem sinopse.");

  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "problema" ? -1 : 1));
}

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
