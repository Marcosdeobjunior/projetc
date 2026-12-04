import type { VaultFs } from "../platform/types";

/*
 * Enredo: um quadro livre (mapa mental) com cartões e ligações entre eles.
 * Fica em `.talia/enredo.json`. Funções puras: a tela só chama estas e grava.
 */

export const PLOT_FILE = ".talia/enredo.json";

export const CARD_COLORS = ["padrao", "amarelo", "vermelho", "verde", "azul", "roxo"] as const;
export type CardColor = (typeof CARD_COLORS)[number];

/** Tipo do cartão (o de um cartão ligado a cena, ficha ou acontecimento vem dele). */
export const CARD_TYPES = [
  "livre",
  "personagens",
  "lugares",
  "organizacoes",
  "ideias",
  "calendarios",
  "idiomas",
  "capitulo",
  "cena",
  "acontecimento",
] as const;
export type CardType = (typeof CARD_TYPES)[number];

export const LINK_STYLES = ["seta", "linha", "dupla", "tracejada"] as const;
export type LinkStyle = (typeof LINK_STYLES)[number];

export interface PlotCard {
  id: string;
  /** Canto superior esquerdo, em pixels do quadro (zoom 100%). */
  x: number;
  y: number;
  /** Largura em pixels do quadro. */
  w: number;
  title: string;
  text: string;
  color: CardColor;
  /** Cena ou nota do projeto que o cartão representa (abre com um clique). */
  docId?: string;
  /** Acontecimento da linha do tempo que o cartão representa (data e nome vêm dele). */
  eventId?: string;
  /** Dia da história (o mesmo da linha do tempo) de um cartão sem cena nem acontecimento. */
  day?: number;
  /** Tipo escolhido pelo autor (sem ele, "livre"). */
  type?: CardType;
  /** Imagem do cartão: `anexos/<arquivo>`. */
  image?: string;
  /** Grupo: um cartão que contém outros (moldura com título, altura própria). */
  group?: true;
  /** Altura de um grupo, em pixels do quadro. */
  h?: number;
  /** Grupo em que o cartão está. */
  parent?: string;
}

export interface PlotLink {
  id: string;
  from: string;
  to: string;
  label: string;
  style: LinkStyle;
}

export interface PlotBoard {
  format: 1;
  cards: PlotCard[];
  links: PlotLink[];
}

export const EMPTY_BOARD: PlotBoard = { format: 1, cards: [], links: [] };
export const CARD_W = 200;
export const GROUP_W = 460;
export const GROUP_H = 300;
/** Folga entre a borda do grupo e os cartões de dentro (em cima, há o título). */
export const GROUP_PAD = 24;
export const GROUP_TOP = 52;
const CARD_H = 90;
const MAX_GROUP = 20000;
const MAX_CARDS = 2000;
const MAX_LINKS = 4000;
const MAX_TITLE = 200;
const MAX_TEXT = 5000;
const MAX_LABEL = 80;
const LIMIT = 1e6;
/** Mesma faixa de dias da linha do tempo (±1 bilhão de dias). */
const MAX_DAY = 1e9;

export const newPlotId = (prefix: "cd" | "lk") =>
  `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, min: number, max: number, def: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
/** Só arquivos direto em anexos/ (sem subir de pasta). */
const IMAGE = /^anexos\/[^/\\]{1,200}$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);

/** Confere cada campo (o arquivo pode ter sido editado fora do app ou chegado pelo Drive). */
export function sanitizePlot(raw: unknown): PlotBoard {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cards: PlotCard[] = [];
  const ids = new Set<string>();
  for (const c of Array.isArray(o.cards) ? o.cards : []) {
    if (cards.length >= MAX_CARDS) break;
    if (!c || typeof c !== "object") continue;
    const r = c as Record<string, unknown>;
    if (!isId(r.id) || ids.has(r.id)) continue;
    ids.add(r.id);
    const card: PlotCard = {
      id: r.id,
      x: Math.round(num(r.x, -LIMIT, LIMIT, 0)),
      y: Math.round(num(r.y, -LIMIT, LIMIT, 0)),
      w: Math.round(
        r.group === true ? num(r.w, 160, MAX_GROUP, GROUP_W) : num(r.w, 120, 600, CARD_W),
      ),
      title: str(r.title, MAX_TITLE),
      text: str(r.text, MAX_TEXT),
      color: CARD_COLORS.includes(r.color as CardColor) ? (r.color as CardColor) : "padrao",
    };
    if (isId(r.docId)) card.docId = r.docId;
    if (isId(r.eventId)) card.eventId = r.eventId;
    if (CARD_TYPES.includes(r.type as CardType) && r.type !== "livre")
      card.type = r.type as CardType;
    if (typeof r.image === "string" && IMAGE.test(r.image) && !r.image.includes(".."))
      card.image = r.image;
    if (typeof r.day === "number" && Number.isInteger(r.day) && Math.abs(r.day) <= MAX_DAY)
      card.day = r.day;
    if (r.group === true) {
      card.group = true;
      card.h = Math.round(num(r.h, 120, MAX_GROUP, GROUP_H));
    }
    if (isId(r.parent)) card.parent = r.parent;
    cards.push(card);
  }
  // O grupo de cada cartão precisa existir, ser um grupo e não formar um ciclo.
  const byId = new Map(cards.map((c) => [c.id, c]));
  for (const c of cards) {
    if (!c.parent) continue;
    let ok = byId.get(c.parent)?.group === true;
    for (let p = c.parent, n = 0; ok && p; n++) {
      if (p === c.id || n > cards.length) ok = false;
      else p = byId.get(p)?.parent as string;
    }
    if (!ok) delete c.parent;
  }
  const links: PlotLink[] = [];
  const linkIds = new Set<string>();
  for (const l of Array.isArray(o.links) ? o.links : []) {
    if (links.length >= MAX_LINKS) break;
    if (!l || typeof l !== "object") continue;
    const r = l as Record<string, unknown>;
    if (!isId(r.id) || linkIds.has(r.id)) continue;
    if (!isId(r.from) || !isId(r.to) || r.from === r.to) continue;
    if (!ids.has(r.from) || !ids.has(r.to)) continue;
    linkIds.add(r.id);
    links.push({
      id: r.id,
      from: r.from,
      to: r.to,
      label: str(r.label, MAX_LABEL),
      style: LINK_STYLES.includes(r.style as LinkStyle) ? (r.style as LinkStyle) : "seta",
    });
  }
  return { format: 1, cards, links };
}

export function parsePlot(text: string | null): PlotBoard {
  if (!text) return EMPTY_BOARD;
  try {
    return sanitizePlot(JSON.parse(text));
  } catch {
    return EMPTY_BOARD;
  }
}

export const serializePlot = (b: PlotBoard) => JSON.stringify(b, null, 1) + "\n";

export async function loadPlot(fs: VaultFs): Promise<PlotBoard> {
  return parsePlot(await fs.readText(PLOT_FILE));
}

export async function savePlot(fs: VaultFs, board: PlotBoard) {
  await fs.writeText(PLOT_FILE, serializePlot(board));
}

/* ---------- Mudanças (cada uma devolve um quadro novo) ---------- */

export function addCard(b: PlotBoard, card: Partial<PlotCard> & { x: number; y: number }) {
  const c: PlotCard = {
    id: newPlotId("cd"),
    w: CARD_W,
    title: "",
    text: "",
    color: "padrao",
    ...card,
  };
  return { board: { ...b, cards: [...b.cards, c] }, card: c };
}

export function updateCard(b: PlotBoard, id: string, patch: Partial<Omit<PlotCard, "id">>) {
  return { ...b, cards: b.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

/** Os cartões dados e tudo o que está dentro deles (grupos dentro de grupos também). */
export function withContents(b: PlotBoard, ids: Iterable<string>) {
  const kids = new Map<string, string[]>();
  for (const c of b.cards) if (c.parent) kids.set(c.parent, [...(kids.get(c.parent) ?? []), c.id]);
  const out = new Set(ids);
  const stack = [...out];
  while (stack.length)
    for (const k of kids.get(stack.pop()!) ?? [])
      if (!out.has(k)) {
        out.add(k);
        stack.push(k);
      }
  return out;
}

/** Move os cartões (um grupo leva o que está dentro dele). */
export function moveCards(b: PlotBoard, ids: Iterable<string>, dx: number, dy: number) {
  const set = withContents(b, ids);
  if (!set.size || (!dx && !dy)) return b;
  return {
    ...b,
    cards: b.cards.map((c) =>
      set.has(c.id) ? { ...c, x: Math.round(c.x + dx), y: Math.round(c.y + dy) } : c,
    ),
  };
}

const setParent = (c: PlotCard, parent: string | undefined): PlotCard => {
  if (c.parent === parent) return c;
  const rest = { ...c };
  delete rest.parent;
  return parent ? { ...rest, parent } : rest;
};

/**
 * Tira cartões e ligações; ligações de um cartão tirado saem junto. Cartões de um
 * grupo tirado (e não tirados com ele) passam para o grupo de cima, ou para o quadro.
 */
export function removeItems(b: PlotBoard, ids: Iterable<string>) {
  const set = new Set(ids);
  const parentOf = new Map(b.cards.map((c) => [c.id, c.parent]));
  const lift = (p: string | undefined) => {
    while (p && set.has(p)) p = parentOf.get(p);
    return p;
  };
  const cards = b.cards
    .filter((c) => !set.has(c.id))
    .map((c) => (c.parent && set.has(c.parent) ? setParent(c, lift(c.parent)) : c));
  const left = new Set(cards.map((c) => c.id));
  const links = b.links.filter((l) => !set.has(l.id) && left.has(l.from) && left.has(l.to));
  return { ...b, cards, links };
}

/** Liga dois cartões. Não liga um cartão a ele mesmo nem repete a mesma ligação. */
export function addLink(b: PlotBoard, from: string, to: string) {
  if (from === to) return { board: b, link: null };
  const has = (id: string) => b.cards.some((c) => c.id === id);
  if (!has(from) || !has(to)) return { board: b, link: null };
  const dup = b.links.find(
    (l) => (l.from === from && l.to === to) || (l.from === to && l.to === from),
  );
  if (dup) return { board: b, link: dup };
  const link: PlotLink = { id: newPlotId("lk"), from, to, label: "", style: "seta" };
  return { board: { ...b, links: [...b.links, link] }, link };
}

export function updateLink(b: PlotBoard, id: string, patch: Partial<Omit<PlotLink, "id">>) {
  return { ...b, links: b.links.map((l) => (l.id === id ? { ...l, ...patch } : l)) };
}

/** Duplica cartões (com o que está dentro dos grupos e as ligações entre eles), deslocados. */
export function duplicateCards(b: PlotBoard, ids: Iterable<string>, offset = 24) {
  const set = withContents(b, ids);
  const map = new Map<string, string>();
  const copies: PlotCard[] = [];
  for (const c of b.cards) {
    if (!set.has(c.id)) continue;
    const id = newPlotId("cd");
    map.set(c.id, id);
    copies.push({ ...c, id, x: c.x + offset, y: c.y + offset });
  }
  for (let i = 0; i < copies.length; i++) {
    const p = copies[i]!.parent;
    if (p && map.has(p)) copies[i] = { ...copies[i]!, parent: map.get(p)! };
  }
  const copyIds = new Set(map.values());
  const links = b.links
    .filter((l) => map.has(l.from) && map.has(l.to))
    .map((l) => ({ ...l, id: newPlotId("lk"), from: map.get(l.from)!, to: map.get(l.to)! }));
  return {
    board: { ...b, cards: [...b.cards, ...copies], links: [...b.links, ...links] },
    // Só os de cima (o que está dentro vem junto com o grupo).
    ids: copies.filter((c) => !c.parent || !copyIds.has(c.parent)).map((c) => c.id),
  };
}

/** Altura do cartão: a do grupo, ou a medida na tela (com uma estimativa antes disso). */
export const heightOf = (c: PlotCard, heights: Record<string, number> = {}) =>
  c.group ? (c.h ?? GROUP_H) : (heights[c.id] ?? CARD_H);

/** Quantos grupos há acima de cada cartão (para desenhar os de fora atrás). */
export function depths(b: PlotBoard) {
  const byId = new Map(b.cards.map((c) => [c.id, c]));
  const out = new Map<string, number>();
  const depth = (c: PlotCard): number => {
    const known = out.get(c.id);
    if (known !== undefined) return known;
    const p = c.parent ? byId.get(c.parent) : undefined;
    out.set(c.id, 0); // trava contra ciclo (sanitizePlot já os tira)
    const d = p ? depth(p) + 1 : 0;
    out.set(c.id, d);
    return d;
  };
  for (const c of b.cards) depth(c);
  return out;
}

/** O grupo mais de dentro que contém o ponto (fora os de `exclude`). */
export function groupAt(
  b: PlotBoard,
  p: { x: number; y: number },
  exclude: Set<string> = new Set(),
) {
  let best: PlotCard | null = null;
  for (const g of b.cards) {
    if (!g.group || exclude.has(g.id)) continue;
    const h = heightOf(g);
    if (p.x < g.x || p.x > g.x + g.w || p.y < g.y || p.y > g.y + h) continue;
    if (!best || g.w * h < best.w * heightOf(best)) best = g;
  }
  return best;
}

/**
 * Depois de mover: cada cartão movido passa a ser do grupo onde o centro dele caiu
 * (ou sai do grupo, se caiu fora), e os grupos crescem para caber o que têm dentro.
 */
export function reparent(
  b: PlotBoard,
  ids: Iterable<string>,
  heights: Record<string, number> = {},
) {
  const moved = new Set(ids);
  const byId = new Map(b.cards.map((c) => [c.id, c]));
  const next = new Map<string, string | undefined>();
  for (const id of moved) {
    const c = byId.get(id);
    // Quem foi junto com o grupo dele continua lá.
    if (!c || (c.parent && moved.has(c.parent))) continue;
    const center = { x: c.x + c.w / 2, y: c.y + Math.min(heightOf(c, heights), 60) / 2 };
    next.set(id, groupAt(b, center, withContents(b, [id]))?.id);
  }
  const out = b.cards.some((c) => next.has(c.id) && next.get(c.id) !== c.parent)
    ? { ...b, cards: b.cards.map((c) => (next.has(c.id) ? setParent(c, next.get(c.id)) : c)) }
    : b;
  return fitGroups(out, heights);
}

/** Aumenta cada grupo (nunca diminui) até caber o que está dentro dele. */
export function fitGroups(b: PlotBoard, heights: Record<string, number> = {}) {
  const d = depths(b);
  const groups = b.cards.filter((c) => c.group).sort((p, q) => d.get(q.id)! - d.get(p.id)!);
  if (!groups.length) return b;
  const cur = new Map(b.cards.map((c) => [c.id, c]));
  let changed = false;
  for (const g0 of groups) {
    const g = cur.get(g0.id)!;
    const kids = b.cards.filter((c) => c.parent === g.id).map((c) => cur.get(c.id)!);
    if (!kids.length) continue;
    const h = heightOf(g);
    const x0 = Math.min(g.x, ...kids.map((k) => k.x - GROUP_PAD));
    const y0 = Math.min(g.y, ...kids.map((k) => k.y - GROUP_TOP));
    const x1 = Math.max(g.x + g.w, ...kids.map((k) => k.x + k.w + GROUP_PAD));
    const y1 = Math.max(g.y + h, ...kids.map((k) => k.y + heightOf(k, heights) + GROUP_PAD));
    if (x0 === g.x && y0 === g.y && x1 === g.x + g.w && y1 === g.y + h) continue;
    changed = true;
    cur.set(g.id, {
      ...g,
      x: Math.round(x0),
      y: Math.round(y0),
      w: Math.round(Math.min(MAX_GROUP, x1 - x0)),
      h: Math.round(Math.min(MAX_GROUP, y1 - y0)),
    });
  }
  return changed ? { ...b, cards: b.cards.map((c) => cur.get(c.id)!) } : b;
}

/** Põe os cartões dentro de um grupo novo, do tamanho deles. */
export function groupCards(
  b: PlotBoard,
  ids: Iterable<string>,
  heights: Record<string, number> = {},
  title = "Grupo",
) {
  const set = new Set(ids);
  const top = b.cards.filter((c) => set.has(c.id) && !(c.parent && set.has(c.parent)));
  if (!top.length) return { board: b, card: null };
  const parents = new Set(top.map((c) => c.parent));
  const parent = parents.size === 1 ? [...parents][0] : undefined;
  const x0 = Math.min(...top.map((c) => c.x)) - GROUP_PAD;
  const y0 = Math.min(...top.map((c) => c.y)) - GROUP_TOP;
  const x1 = Math.max(...top.map((c) => c.x + c.w)) + GROUP_PAD;
  const y1 = Math.max(...top.map((c) => c.y + heightOf(c, heights))) + GROUP_PAD;
  const made = addCard(b, {
    x: Math.round(x0),
    y: Math.round(y0),
    w: Math.round(x1 - x0),
    h: Math.round(y1 - y0),
    group: true,
    title,
    ...(parent ? { parent } : {}),
  });
  const g = made.card;
  const topIds = new Set(top.map((c) => c.id));
  const board = {
    ...made.board,
    cards: made.board.cards.map((c) => (topIds.has(c.id) ? setParent(c, g.id) : c)),
  };
  return { board: fitGroups(board, heights), card: g };
}

/** Retângulo que contém todos os cartões (altura estimada), ou null se o quadro está vazio. */
export function boardBounds(b: PlotBoard, heights: Record<string, number> = {}) {
  if (!b.cards.length) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const c of b.cards) {
    x0 = Math.min(x0, c.x);
    y0 = Math.min(y0, c.y);
    x1 = Math.max(x1, c.x + c.w);
    y1 = Math.max(y1, c.y + heightOf(c, heights));
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Junta duas versões do quadro (sync: mudou nos dois computadores). Cartões e
 * ligações são juntados pelo id; quando os dois lados têm o mesmo, vale o local.
 * Nada some: o que só um lado tem entra.
 */
export function mergePlot(local: PlotBoard, remote: PlotBoard): PlotBoard {
  const cardIds = new Set(local.cards.map((c) => c.id));
  const linkIds = new Set(local.links.map((l) => l.id));
  return sanitizePlot({
    format: 1,
    cards: [...local.cards, ...remote.cards.filter((c) => !cardIds.has(c.id))],
    links: [...local.links, ...remote.links.filter((l) => !linkIds.has(l.id))],
  });
}

/**
 * Põe os cartões com data numa fila, do mais antigo ao mais recente, a partir do
 * canto do grupo. `dayOf` dá a data de cada cartão (ou null).
 */
export function arrangeByDate(
  b: PlotBoard,
  ids: Iterable<string>,
  dayOf: (c: PlotCard) => number | null,
  gap = 60,
) {
  const set = new Set(ids);
  const dated = b.cards
    .filter((c) => set.has(c.id) && dayOf(c) !== null)
    .map((c, i) => ({ c, day: dayOf(c)!, i }))
    .sort((p, q) => p.day - q.day || p.i - q.i);
  if (dated.length < 2) return b;
  const x0 = Math.min(...dated.map((d) => d.c.x));
  const y0 = Math.min(...dated.map((d) => d.c.y));
  const pos = new Map<string, { x: number; y: number }>();
  let x = x0;
  for (const { c } of dated) {
    pos.set(c.id, { x, y: y0 });
    x += c.w + gap;
  }
  return { ...b, cards: b.cards.map((c) => (pos.has(c.id) ? { ...c, ...pos.get(c.id)! } : c)) };
}

/**
 * Ponto onde a reta do centro do cartão até `toward` cruza a borda dele (para a
 * ligação começar e terminar na borda, e não no meio do cartão).
 */
export function edgePoint(
  r: { x: number; y: number; w: number; h: number },
  toward: { x: number; y: number },
) {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const sx = dx ? r.w / 2 / Math.abs(dx) : Infinity;
  const sy = dy ? r.h / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}
