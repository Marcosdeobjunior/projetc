import type { LayoutDesign } from "./design";

/*
 * Modelos de miolo: um ponto de partida que ajusta fonte, corpo, margens,
 * texto e abertura de capítulo de uma vez. Tudo continua editável; os textos
 * (dedicatória, ISBN…), o formato e o papel não mudam.
 */

export type TemplateLayout = Pick<
  LayoutDesign,
  | "font"
  | "size"
  | "leading"
  | "marginTop"
  | "marginBottom"
  | "marginInner"
  | "marginOuter"
  | "align"
  | "hyphenate"
  | "indent"
  | "paraSpace"
  | "dropCap"
  | "dropLines"
  | "smallCapsLead"
  | "ornament"
  | "chapterSink"
  | "chapterLabel"
  | "chapterNumber"
  | "chapterTitleSize"
  | "chapterTitleCase"
  | "runningHeads"
  | "folio"
  | "heads"
>;

export interface BookTemplate {
  id: string;
  name: string;
  hint: string;
  layout: TemplateLayout;
}

export const TEMPLATES: BookTemplate[] = [
  {
    id: "classico",
    name: "Clássico",
    hint: "Romance de editora: Garamond justificado, capitular e versalete",
    layout: {
      font: "garamond",
      size: 11.5,
      leading: 1.45,
      marginTop: 18,
      marginBottom: 20,
      marginInner: 20,
      marginOuter: 15,
      align: "justify",
      hyphenate: true,
      indent: 1.4,
      paraSpace: 0,
      dropCap: true,
      dropLines: 2,
      smallCapsLead: true,
      ornament: "❦",
      chapterSink: 22,
      chapterLabel: "Capítulo",
      chapterNumber: "arabic",
      chapterTitleSize: 1.55,
      chapterTitleCase: "normal",
      runningHeads: true,
      folio: "outer-bottom",
      heads: "author-title",
    },
  },
  {
    id: "moderno",
    name: "Moderno",
    hint: "Limpo e arejado: alinhado à esquerda, títulos grandes, sem capitular",
    layout: {
      font: "literata",
      size: 10.5,
      leading: 1.55,
      marginTop: 20,
      marginBottom: 22,
      marginInner: 20,
      marginOuter: 17,
      align: "left",
      hyphenate: false,
      indent: 0,
      paraSpace: 0.7,
      dropCap: false,
      dropLines: 2,
      smallCapsLead: false,
      ornament: "◆",
      chapterSink: 30,
      chapterLabel: "",
      chapterNumber: "arabic",
      chapterTitleSize: 2.2,
      chapterTitleCase: "normal",
      runningHeads: false,
      folio: "center-bottom",
      heads: "title-title",
    },
  },
  {
    id: "poesia",
    name: "Poesia",
    hint: "Margens largas, versos à esquerda, títulos em versalete",
    layout: {
      font: "garamond",
      size: 11,
      leading: 1.6,
      marginTop: 24,
      marginBottom: 26,
      marginInner: 22,
      marginOuter: 20,
      align: "left",
      hyphenate: false,
      indent: 0,
      paraSpace: 0.9,
      dropCap: false,
      dropLines: 2,
      smallCapsLead: false,
      ornament: "✦",
      chapterSink: 16,
      chapterLabel: "",
      chapterNumber: "roman",
      chapterTitleSize: 1.35,
      chapterTitleCase: "smallcaps",
      runningHeads: false,
      folio: "center-bottom",
      heads: "title-title",
    },
  },
  {
    id: "infantil",
    name: "Infantil",
    hint: "Letra grande e entrelinha folgada, capitular de 3 linhas",
    layout: {
      font: "literata",
      size: 14,
      leading: 1.6,
      marginTop: 20,
      marginBottom: 22,
      marginInner: 20,
      marginOuter: 18,
      align: "left",
      hyphenate: false,
      indent: 0,
      paraSpace: 0.7,
      dropCap: true,
      dropLines: 3,
      smallCapsLead: false,
      ornament: "✦",
      chapterSink: 14,
      chapterLabel: "Capítulo",
      chapterNumber: "words",
      chapterTitleSize: 1.9,
      chapterTitleCase: "normal",
      runningHeads: false,
      folio: "center-bottom",
      heads: "title-title",
    },
  },
];

/** O modelo que o miolo segue à risca, se houver. */
export function currentTemplate(l: LayoutDesign): BookTemplate | null {
  return (
    TEMPLATES.find((t) =>
      (Object.keys(t.layout) as (keyof TemplateLayout)[]).every((k) => t.layout[k] === l[k]),
    ) ?? null
  );
}

export const applyTemplate = (l: LayoutDesign, t: BookTemplate): LayoutDesign => ({
  ...l,
  ...t.layout,
});
