import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "../state/store";
import { useApp } from "../state/store";
import { registerFlush, serial } from "../state/writes";
import { KIND_LABEL } from "../links/context";
import { NOTE_KINDS, type NoteKind } from "../manuscript/types";
import {
  CARD_COLORS,
  CARD_W,
  LINK_STYLES,
  addCard,
  addLink,
  boardBounds,
  duplicateCards,
  edgePoint,
  loadPlot,
  moveCards,
  removeItems,
  savePlot,
  updateCard,
  updateLink,
  arrangeByDate,
  CARD_TYPES,
  GROUP_W,
  GROUP_H,
  GROUP_PAD,
  GROUP_TOP,
  depths,
  fitGroups,
  groupAt,
  groupCards,
  heightOf,
  reparent,
  withContents,
  type CardType,
  type CardColor,
  type LinkStyle,
  type PlotBoard,
  type PlotCard,
} from "../plot/board";
import { Icon } from "./Icon";
import { useTimeline } from "../state/timeline";
import { StoryDateInput, formatStoryDay } from "./PlotDate";
import { attachmentKind, attachmentUrl, ATTACHMENTS_DIR } from "../editor/attachments";
import { noteImages } from "../manuscript/tree";

/*
 * Enredo: quadro livre (mapa mental) com cartões e ligações. Arraste o fundo
 * para mover, a roda (com Ctrl) ou a pinça aproxima; clique duplo no fundo cria
 * um cartão; puxe a bolinha da borda de um cartão até outro para ligar (ou até
 * o vazio, para criar um cartão já ligado).
 */

const COLOR_LABEL: Record<CardColor, string> = {
  padrao: "Neutro",
  amarelo: "Amarelo",
  vermelho: "Vermelho",
  verde: "Verde",
  azul: "Azul",
  roxo: "Roxo",
};
const STYLE_LABEL: Record<LinkStyle, string> = {
  seta: "Seta",
  linha: "Linha",
  dupla: "Seta dupla",
  tracejada: "Tracejada",
};
type PickTab = "cenas" | "datas" | NoteKind;
const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const MIN_S = 0.2;
const MAX_S = 2.5;
/** [[Nome]] → Nome, [[Nome|texto]] → texto (no trecho do texto mostrado no cartão). */
const unlink = (t: string) =>
  t.replace(/\[\[([^[\]|\n]+?)(?:\|([^[\]\n]*))?\]\]/g, (_, a: string, b?: string) =>
    (b ?? a).trim(),
  );
/** Painéis por cima do quadro, onde a roda rola o conteúdo em vez de dar zoom. */
const PANELS = ".plot-picker, .plot-inspector, .plot-tools, .plot-zoom, .plot-empty, .plot-menu";
const inPanel = (t: EventTarget | null) => !!(t as Element | null)?.closest?.(PANELS);
const clampS = (s: number) => Math.min(MAX_S, Math.max(MIN_S, s));

type View = { x: number; y: number; s: number };

/** Onde o quadro estava da última vez, por projeto (só neste computador). */
const VIEW_KEY = (projectId: string) => `talia.enredo.vista.${projectId}`;
function readView(projectId: string): View | null {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY(projectId)) ?? "null") as Partial<View>;
    if (!v || ![v.x, v.y, v.s].every((n) => typeof n === "number" && Number.isFinite(n)))
      return null;
    return { x: v.x!, y: v.y!, s: clampS(v.s!) };
  } catch {
    return null;
  }
}
type Drag =
  | { kind: "pan"; id: number; sx: number; sy: number; vx: number; vy: number; moved: boolean }
  | { kind: "move"; id: number; sx: number; sy: number; dx: number; dy: number; card: string }
  | { kind: "link"; id: number; from: string; x: number; y: number }
  | { kind: "box"; id: number; x0: number; y0: number; x1: number; y1: number; base: string[] }
  | {
      kind: "size";
      id: number;
      card: string;
      sx: number;
      sy: number;
      w0: number;
      h0: number;
      w: number;
      h: number;
    };

interface DocInfo {
  id: string;
  title: string;
  hint: string;
  /** Tipo da ficha (sem ele, é uma cena). */
  kind?: NoteKind;
}

/** Nome de cada tipo de cartão. */
const TYPE_LABEL: Record<CardType, string> = {
  livre: "Livre",
  personagens: "Personagem",
  lugares: "Lugar",
  organizacoes: "Organização",
  ideias: "Ideia",
  calendarios: "Calendário",
  idiomas: "Idioma",
  capitulo: "Capítulo",
  cena: "Cena",
  acontecimento: "Acontecimento",
};
const TYPE_COLOR: Record<CardType, CardColor> = {
  livre: "padrao",
  personagens: "vermelho",
  lugares: "verde",
  organizacoes: "azul",
  ideias: "amarelo",
  calendarios: "roxo",
  idiomas: "roxo",
  capitulo: "amarelo",
  cena: "amarelo",
  acontecimento: "roxo",
};
/** Tipos oferecidos ao criar um cartão (na ordem dos botões). */
const QUICK_TYPES: CardType[] = [
  "livre",
  "personagens",
  "lugares",
  "organizacoes",
  "capitulo",
  "cena",
  "acontecimento",
  "ideias",
];
const isNoteKind = (t: CardType): t is NoteKind => (NOTE_KINDS as readonly string[]).includes(t);

/** Imagem de anexos/ carregada como blob: (ou nada, se o arquivo não existe). */
function CardImage({ src }: { src: string }) {
  const [loaded, setLoaded] = useState<{ src: string; url: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void attachmentUrl(src).then((url) => alive && setLoaded({ src, url }));
    return () => {
      alive = false;
    };
  }, [src]);
  const url = loaded?.src === src ? loaded.url : null;
  return url ? <img className="plot-card-img" src={url} alt="" draggable={false} /> : null;
}

type Menu = {
  x: number;
  y: number;
  target: { kind: "card" | "link"; id: string } | { kind: "bg"; at: { x: number; y: number } };
};

/** Cor inicial do cartão de cada tipo de ficha. */
const KIND_COLOR: Record<NoteKind, CardColor> = {
  personagens: "vermelho",
  lugares: "verde",
  organizacoes: "azul",
  ideias: "amarelo",
  calendarios: "roxo",
  idiomas: "roxo",
};

interface MenuItem {
  label?: string;
  icon?: string;
  hint?: string;
  danger?: boolean;
  checked?: boolean;
  act?: string;
  arg?: string;
  section?: string;
  types?: boolean;
  current?: string;
  colors?: boolean;
}

const TYPE_ICON: Record<CardType, string> = {
  livre: "edit",
  personagens: "person",
  lugares: "pin",
  organizacoes: "organization",
  ideias: "bulb",
  calendarios: "calendar",
  idiomas: "language",
  capitulo: "book",
  cena: "film",
  acontecimento: "calendar",
};

/**
 * Tipos do cartão novo em círculo em volta do mouse; o nome aparece ao passar o
 * mouse (ou com o foco do teclado). Esc ou clique fora fecha.
 */
interface RadialItem {
  key: string;
  label: string;
  icon: string;
  color: CardColor;
}

/** Botões em círculo em volta do mouse: só ícones; o nome aparece ao passar o mouse. */
function Radial({
  x,
  y,
  label,
  items,
  onPick,
  onClose,
}: {
  x: number;
  y: number;
  label: string;
  items: RadialItem[];
  onPick(key: string): void;
  onClose(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Longe das bordas da janela, para o círculo caber inteiro.
  const R = items.length > 5 ? 78 : 64;
  const cx = Math.max(R + 70, Math.min(x, window.innerWidth - R - 70));
  const cy = Math.max(R + 30, Math.min(y, window.innerHeight - R - 30));
  useEffect(() => {
    // O foco fica no círculo (Tab passa pelos itens) sem abrir o nome de nenhum.
    ref.current?.focus();
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      className="plot-radial"
      role="menu"
      tabIndex={-1}
      aria-label={label}
      style={{ left: cx, top: cy }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="plot-radial-center" aria-hidden="true" />
      {items.map((it, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / items.length;
        const left = Math.cos(a) * R;
        return (
          <button
            key={it.key}
            type="button"
            role="menuitem"
            className={`plot-radial-item c-${it.color}` + (left < -1 ? " left" : "")}
            style={{ left, top: Math.sin(a) * R }}
            aria-label={it.label}
            onClick={() => onPick(it.key)}
          >
            <Icon name={it.icon} size={17} />
            <span>{it.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const TYPE_ITEMS: RadialItem[] = QUICK_TYPES.map((t) => ({
  key: t,
  label: TYPE_LABEL[t],
  icon: TYPE_ICON[t],
  color: TYPE_COLOR[t],
}));

/** Ações do botão direito no fundo do quadro. */
const BG_ITEMS: RadialItem[] = [
  { key: "new", label: "Novo cartão aqui", icon: "plus", color: "azul" },
  { key: "picker", label: "Personagem, lugar, data…", icon: "person", color: "verde" },
  { key: "group", label: "Novo grupo aqui", icon: "folder", color: "padrao" },
  { key: "byDate", label: "Ordenar por data", icon: "calendar", color: "amarelo" },
  { key: "fit", label: "Ver tudo", icon: "expand", color: "roxo" },
];

/** Menu do botão direito do quadro (cartão, ligação ou fundo). */
function PlotMenu({
  x,
  y,
  items,
  onClose,
  onAction,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose(): void;
  onAction(act: string, arg?: string): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPos({
        left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
        top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)),
      });
      el.querySelector<HTMLElement>("button")?.focus();
    }
    const away = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    // A roda rola o menu por dentro; fora dele, fecha (o quadro vai se mexer).
    const wheel = (e: WheelEvent) => {
      if (!el?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("wheel", wheel);
    };
  }, [x, y, onClose]);
  const run = (act?: string, arg?: string) => {
    onClose();
    if (act) onAction(act, arg);
  };
  return (
    <div
      ref={ref}
      className="ctx-menu plot-menu"
      role="menu"
      style={pos}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it, i) =>
        it.section ? (
          <div key={i} className="plot-menu-section">
            {it.section}
          </div>
        ) : it.types !== undefined ? (
          it.types ? (
            <div key={i} className="plot-types in-menu">
              {QUICK_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="menuitemradio"
                  aria-checked={it.current === t}
                  className={`c-${TYPE_COLOR[t]}` + (it.current === t ? " on" : "")}
                  onClick={() => run("type", t)}
                >
                  <Icon name={TYPE_ICON[t]} size={13} />
                  {TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          ) : (
            <div key={i} className="ctx-foot">
              {TYPE_LABEL[(it.current as CardType) ?? "livre"]} (vem do texto ligado)
            </div>
          )
        ) : it.colors ? (
          <div key={i} className="plot-colors in-menu">
            {CARD_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                role="menuitemradio"
                aria-checked={it.current === col}
                aria-label={COLOR_LABEL[col]}
                title={COLOR_LABEL[col]}
                className={`plot-swatch c-${col}` + (it.current === col ? " on" : "")}
                onClick={() => run("color", col)}
              />
            ))}
          </div>
        ) : (
          <button
            key={i}
            type="button"
            role={it.checked !== undefined ? "menuitemradio" : "menuitem"}
            aria-checked={it.checked}
            className={"ctx-item" + (it.danger ? " danger" : "") + (it.checked ? " on" : "")}
            onClick={() => run(it.act, it.arg)}
          >
            {it.icon ? (
              <Icon name={it.icon} size={15} />
            ) : (
              <span className="plot-menu-check">{it.checked ? "✓" : ""}</span>
            )}
            <span>{it.label}</span>
            {it.hint && <small>{it.hint}</small>}
          </button>
        ),
      )}
    </div>
  );
}

export function PlotView({ session }: { session: Session }) {
  const { fs, project, texts } = session;
  const openDoc = useApp((s) => s.openDoc);
  const createNote = useApp((s) => s.createNote);
  const [picker, setPicker] = useState<PickTab | null>(null);
  const [query, setQuery] = useState("");
  /** Cartão recém-criado que mostra os botões de tipo. */
  const [choosing, setChoosing] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  /** Escolha do tipo em círculo em volta do mouse (Novo cartão aqui). */
  const [radial, setRadial] = useState<{
    x: number;
    y: number;
    at: { x: number; y: number };
    /** "acoes": o que fazer no fundo; "tipos": o tipo do cartão novo. */
    mode: "acoes" | "tipos";
  } | null>(null);
  const addAttachments = useApp((s) => s.addAttachments);
  const imageInput = useRef<HTMLInputElement>(null);
  // Datas: as mesmas da linha do tempo (dia da história e calendário do mundo).
  const timeline = useTimeline((s) => s.data);
  useEffect(() => {
    void useTimeline.getState().load();
  }, [fs]);
  const calendar = timeline.activeCalendar
    ? timeline.calendars[timeline.activeCalendar]
    : undefined;
  const events = useMemo(() => new Map(timeline.events.map((e) => [e.id, e])), [timeline.events]);
  const [board, setBoard] = useState<PlotBoard | null>(null);
  const [history, setHistory] = useState<{ past: PlotBoard[]; future: PlotBoard[] }>({
    past: [],
    future: [],
  });
  // Volta para onde o usuário deixou; sem isso, centraliza no quadro ao carregar.
  const [view, setView] = useState<View>(() => readView(project.id) ?? { x: 80, y: 80, s: 1 });
  const needFit = useRef(readView(project.id) === null);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const wrap = useRef<HTMLDivElement>(null);
  const lastEdit = useRef({ key: "", at: 0 });
  const dirty = useRef(false);
  const pinch = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStart = useRef<{ d: number; view: View; mx: number; my: number } | null>(null);

  /* ---------- Ler e gravar ---------- */

  const load = useCallback(() => {
    void serial(() => loadPlot(fs)).then((b) => {
      if (!dirty.current) setBoard(b);
    });
  }, [fs]);
  // Lê de novo quando o projeto muda por fora (sync), se não há nada por gravar.
  useEffect(() => load(), [load, project]);

  const pending = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    const flush = async () => {
      const save = pending.current;
      pending.current = null;
      await save?.();
    };
    const unregister = registerFlush(flush);
    return () => {
      unregister();
      void flush();
    };
  }, []);
  useEffect(() => {
    if (!board || !dirty.current) return;
    const save = () =>
      serial(() => savePlot(fs, board)).then(() => {
        if (pending.current === null) dirty.current = false;
      });
    pending.current = save;
    const t = window.setTimeout(() => {
      if (pending.current === save) pending.current = null;
      void save();
    }, 500);
    return () => window.clearTimeout(t);
  }, [board, fs]);

  /** Aplica uma mudança (entra no desfazer; mudanças seguidas no mesmo campo viram uma). */
  const commit = useCallback(
    (next: PlotBoard, key = "") => {
      if (!board || next === board) return;
      const now = Date.now();
      const merge = key !== "" && lastEdit.current.key === key && now - lastEdit.current.at < 1200;
      lastEdit.current = { key, at: now };
      if (!merge) setHistory((h) => ({ past: [...h.past.slice(-99), board], future: [] }));
      dirty.current = true;
      setBoard(next);
    },
    [board],
  );
  const undo = useCallback(() => {
    const prev = history.past.at(-1);
    if (!prev || !board) return;
    dirty.current = true;
    lastEdit.current = { key: "", at: 0 };
    setBoard(prev);
    setHistory({ past: history.past.slice(0, -1), future: [board, ...history.future] });
  }, [board, history]);
  const redo = useCallback(() => {
    const next = history.future[0];
    if (!next || !board) return;
    dirty.current = true;
    lastEdit.current = { key: "", at: 0 };
    setBoard(next);
    setHistory({ past: [...history.past, board], future: history.future.slice(1) });
  }, [board, history]);

  /* ---------- Cenas e notas do projeto ---------- */

  const docs = useMemo(() => {
    const map = new Map<string, DocInfo>();
    for (const c of project.chapters)
      for (const s of c.scenes)
        map.set(s.id, { id: s.id, title: s.title, hint: `Cena · ${c.title}` });
    for (const n of project.notes)
      map.set(n.id, { id: n.id, title: n.title, hint: KIND_LABEL[n.kind].one, kind: n.kind });
    return map;
  }, [project]);

  /** Tipo do cartão: o da cena, ficha ou acontecimento ligado, ou o escolhido. */
  const typeOf = (c: PlotCard): CardType => {
    if (c.eventId) return "acontecimento";
    const d = c.docId ? docs.get(c.docId) : undefined;
    if (d) return d.kind ?? "cena";
    return c.type ?? "livre";
  };
  /** Imagem do cartão, ou a da ficha ligada. */
  const imageOf = (c: PlotCard): string | undefined => {
    if (c.image) return c.image;
    const note = c.docId ? project.notes.find((n) => n.id === c.docId) : undefined;
    return note ? noteImages(note)[0] : undefined;
  };
  const setType = (c: PlotCard, type: CardType) => {
    if (!board) return;
    // A cor acompanha o tipo enquanto o autor não escolheu outra.
    const auto = c.color === TYPE_COLOR[c.type ?? "livre"];
    commit(
      updateCard(board, c.id, {
        type: type === "livre" ? undefined : type,
        ...(auto ? { color: TYPE_COLOR[type] } : {}),
      }),
    );
  };
  /** Cria a ficha (ou o acontecimento) que o cartão representa e liga os dois. */
  const promote = async (c: PlotCard) => {
    const type = typeOf(c);
    const title = c.title.trim();
    if (isNoteKind(type)) {
      const id = await createNote(type, title || KIND_LABEL[type].new);
      if (id && board) commit(updateCard(board, c.id, { docId: id, title: "" }));
    } else if (type === "acontecimento") {
      const id = await useTimeline
        .getState()
        .addEvent({ title: title || "Novo acontecimento", day: c.day ?? 1, days: 1, notes: [] });
      if (board) commit(updateCard(board, c.id, { eventId: id, title: "", day: undefined }));
    }
  };
  const pickImage = async (c: PlotCard, files: File[]) => {
    const [added] = await addAttachments(files);
    if (added && board) commit(updateCard(board, c.id, { image: added.src }));
  };

  /** Data do cartão: a da cena ou do acontecimento ligado, ou a dele. */
  const dayOf = useCallback(
    (c: PlotCard): number | null => {
      if (c.eventId) return events.get(c.eventId)?.day ?? null;
      if (c.docId && docs.get(c.docId) && !docs.get(c.docId)!.kind)
        return timeline.scenes[c.docId]?.day ?? null;
      return c.day ?? null;
    },
    [events, docs, timeline.scenes],
  );
  /** Muda a data onde ela mora (linha do tempo, para cenas e acontecimentos). */
  const setDayOf = (c: PlotCard, day: number | null) => {
    const tl = useTimeline.getState();
    if (c.eventId && events.has(c.eventId)) {
      if (day !== null) void tl.updateEvent(c.eventId, { day });
    } else if (c.docId && docs.get(c.docId) && !docs.get(c.docId)!.kind) {
      const prev = timeline.scenes[c.docId];
      void tl.setScene(c.docId, day === null ? null : { day, days: prev?.days ?? 1 });
    } else if (board) {
      commit(updateCard(board, c.id, { day: day ?? undefined }));
    }
  };

  /** Fila por data: os selecionados (ou o quadro todo), do mais antigo ao mais novo. */
  const byDate = () => {
    if (!board) return;
    const ids = selected.length > 1 ? selected : board.cards.map((c) => c.id);
    const next = arrangeByDate(board, ids, dayOf);
    if (next !== board) commit(next);
  };

  /** Cartão de um acontecimento da linha do tempo. */
  const addFromEvent = (eventId: string) => {
    newCard(freeSpot(), { eventId, color: "roxo" });
  };
  const createEvent = async (title: string) => {
    const id = await useTimeline
      .getState()
      .addEvent({ title: title.trim() || "Novo acontecimento", day: 1, days: 1, notes: [] });
    addFromEvent(id);
    setQuery("");
  };

  /* ---------- Medidas ---------- */

  const observer = useMemo(
    () =>
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            setHeights((h) => {
              let out = h;
              for (const e of entries) {
                const id = (e.target as HTMLElement).dataset.id!;
                const v = Math.round((e.target as HTMLElement).offsetHeight);
                if (out[id] !== v) out = { ...out, [id]: v };
              }
              return out;
            });
          }),
    [],
  );
  useEffect(() => () => observer?.disconnect(), [observer]);
  const cardRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (el && observer) observer.observe(el);
    },
    [observer],
  );

  const toBoard = useCallback(
    (clientX: number, clientY: number) => {
      const r = wrap.current!.getBoundingClientRect();
      return { x: (clientX - r.left - view.x) / view.s, y: (clientY - r.top - view.y) / view.s };
    },
    [view],
  );

  /** Centro da área visível, em coordenadas do quadro. */
  const center = useCallback(() => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return toBoard(r.left + r.width / 2, r.top + r.height / 2);
  }, [toBoard]);

  const fit = useCallback(
    (b: PlotBoard | null = board) => {
      const r = wrap.current?.getBoundingClientRect();
      const bounds = b && boardBounds(b, heights);
      if (!r || !bounds) return setView({ x: 80, y: 80, s: 1 });
      const pad = 60;
      const s = clampS(
        Math.min(1.2, (r.width - pad * 2) / bounds.w, (r.height - pad * 2) / bounds.h),
      );
      setView({
        s,
        x: (r.width - bounds.w * s) / 2 - bounds.x * s,
        y: (r.height - bounds.h * s) / 2 - bounds.y * s,
      });
    },
    [board, heights],
  );

  useEffect(() => {
    if (!board || !needFit.current || !wrap.current) return;
    needFit.current = false;
    fit(board);
  }, [board, fit]);
  useEffect(() => {
    if (needFit.current) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(VIEW_KEY(project.id), JSON.stringify(view));
      } catch {
        // Sem armazenamento: só não lembra a posição.
      }
    }, 300);
    return () => clearTimeout(t);
  }, [view, project.id]);

  const zoomAt = useCallback((factor: number, sx?: number, sy?: number) => {
    setView((v) => {
      const r = wrap.current?.getBoundingClientRect();
      const mx = sx ?? (r ? r.width / 2 : 0);
      const my = sy ?? (r ? r.height / 2 : 0);
      const s = clampS(v.s * factor);
      return { s, x: mx - ((mx - v.x) * s) / v.s, y: my - ((my - v.y) * s) / v.s };
    });
  }, []);

  /* ---------- Ações ---------- */

  const newCard = useCallback(
    (at: { x: number; y: number }, extra: Partial<PlotCard> = {}, linkFrom?: string) => {
      if (!board) return null;
      // Um cartão criado dentro de um grupo fica nele.
      const inGroup =
        extra.parent ??
        (extra.group ? undefined : groupAt(board, { x: at.x + CARD_W / 2, y: at.y + 30 })?.id);
      const made = addCard(board, {
        x: Math.round(at.x),
        y: Math.round(at.y),
        ...extra,
        ...(inGroup ? { parent: inGroup } : {}),
      });
      let next = made.board;
      if (linkFrom) next = addLink(next, linkFrom, made.card.id).board;
      commit(inGroup ? fitGroups(next, heights) : next);
      setSelected([made.card.id]);
      return made.card;
    },
    [board, commit, heights],
  );

  /** Grupo novo, vazio, com o título em edição. */
  const newGroup = (at: { x: number; y: number }) => {
    const g = newCard(
      { x: at.x - GROUP_W / 2, y: at.y - 30 },
      { group: true, w: GROUP_W, h: GROUP_H, title: "Grupo" },
    );
    if (g) setEditing(g.id);
  };
  /** Põe os cartões selecionados num grupo novo (Ctrl+G). */
  const groupSelected = (ids: string[] = selected) => {
    if (!board) return;
    const cards = ids.filter((id) => board.cards.some((c) => c.id === id));
    if (!cards.length) return;
    const g = groupCards(board, cards, heights);
    if (!g.card) return;
    commit(g.board);
    setSelected([g.card.id]);
    setEditing(g.card.id);
  };
  /** Cartão novo dentro do grupo, embaixo do que já tem. */
  const addInside = (gid: string) => {
    if (!board) return;
    const g = board.cards.find((c) => c.id === gid);
    if (!g) return;
    const kids = board.cards.filter((c) => c.parent === gid);
    const y = kids.length
      ? Math.max(...kids.map((k) => k.y + heightOf(k, heights))) + 20
      : g.y + GROUP_TOP;
    const card = newCard({ x: g.x + GROUP_PAD, y }, { parent: gid });
    if (card) {
      setEditing(card.id);
      setChoosing(card.id);
    }
  };

  /** Um lugar livre perto do centro da tela (para o cartão novo não cair em cima de outro). */
  const freeSpot = () => {
    const c = center();
    const base = { x: c.x - CARD_W / 2, y: c.y - 40 };
    const cards = board?.cards ?? [];
    const hits = (x: number, y: number) =>
      cards.some(
        (k) =>
          x < k.x + k.w + 20 &&
          x + CARD_W + 20 > k.x &&
          y < k.y + heightOf(k, heights) + 20 &&
          y + 110 > k.y,
      );
    for (let ring = 0; ring < 12; ring++)
      for (let i = -ring; i <= ring; i++)
        for (const [dx, dy] of [
          [i, -ring],
          [i, ring],
          [-ring, i],
          [ring, i],
        ] as const) {
          const x = base.x + dx * (CARD_W + 30);
          const y = base.y + dy * 140;
          if (!hits(x, y)) return { x, y };
        }
    return base;
  };

  /** Cartão de uma cena ou ficha (o título acompanha o nome do texto). */
  const addFromDoc = (docId: string) => {
    const d = docs.get(docId);
    if (!d) return;
    newCard(freeSpot(), { docId, color: d.kind ? KIND_COLOR[d.kind] : "padrao" });
  };

  /** Cria a ficha no Mundo e o cartão ligado a ela. */
  const createAndAdd = async (kind: NoteKind, title: string) => {
    const id = await createNote(kind, title.trim() || KIND_LABEL[kind].new);
    if (!id) return;
    newCard(freeSpot(), { docId: id, color: KIND_COLOR[kind] });
    setQuery("");
  };

  /** Um cartão por cena, em colunas por capítulo, ligados na ordem da leitura. */
  const fromManuscript = () => {
    if (!board) return;
    let next = board;
    let prev: string | null = null;
    const used = new Set(board.cards.map((c) => c.docId).filter(Boolean));
    const base = boardBounds(board, heights);
    const x0 = base ? base.x + base.w + 120 : 0;
    const y0 = base ? base.y : 0;
    project.chapters.forEach((c, ci) => {
      c.scenes.forEach((s, si) => {
        if (used.has(s.id)) return;
        const made = addCard(next, {
          x: x0 + ci * (CARD_W + 80),
          y: y0 + si * 220,
          docId: s.id,
          color: CARD_COLORS[(ci % (CARD_COLORS.length - 1)) + 1],
        });
        next = made.board;
        if (prev) next = addLink(next, prev, made.card.id).board;
        prev = made.card.id;
      });
    });
    if (next === board) return;
    commit(next);
    // Ajusta a vista depois que os cartões novos forem medidos.
    window.setTimeout(() => fit(next), 50);
  };

  const remove = useCallback(() => {
    if (!board || !selected.length) return;
    // Um grupo sai com o que está dentro (Ctrl+Z desfaz; "Desfazer grupo" mantém os cartões).
    commit(removeItems(board, withContents(board, selected)));
    setSelected([]);
    setEditing(null);
  }, [board, selected, commit]);

  const duplicate = useCallback(() => {
    if (!board) return;
    const cards = selected.filter((id) => board.cards.some((c) => c.id === id));
    if (!cards.length) return;
    const d = duplicateCards(board, cards);
    commit(d.board);
    setSelected(d.ids);
  }, [board, selected, commit]);

  /** Cria um cartão "filho" à direita do selecionado, já ligado (Tab). */
  const addChild = () => {
    if (selected.length === 1) addChildOf(selected[0]!);
  };
  /** Cria um cartão já ligado, à direita de `id` (Tab, botão + do cartão). */
  const addChildOf = (id: string) => {
    if (!board) return;
    const parent = board.cards.find((c) => c.id === id);
    if (!parent) return;
    const children = board.links.filter((l) => l.from === parent.id).length;
    const x = parent.x + parent.w + 90;
    let y = parent.y + children * 120;
    // Desce até achar um lugar sem outro cartão.
    for (let n = 0; n < 40; n++) {
      const yy = y;
      const hit = board.cards.some(
        (k) =>
          x < k.x + k.w + 20 &&
          x + CARD_W + 20 > k.x &&
          yy < k.y + heightOf(k, heights) + 20 &&
          yy + 100 > k.y,
      );
      if (!hit) break;
      y += 60;
    }
    const card = newCard({ x, y }, { color: parent.color }, parent.id);
    if (card) {
      setEditing(card.id);
      setChoosing(card.id);
    }
  };

  /* ---------- Teclado ---------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true]") || editing)) return;
      if (!wrap.current?.isConnected) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z" && !e.shiftKey) undo();
      else if (mod && ((k === "z" && e.shiftKey) || k === "y")) redo();
      else if (mod && k === "d") duplicate();
      else if (mod && k === "a" && board) setSelected(board.cards.map((c) => c.id));
      else if (mod && k === "g") groupSelected();
      else if (e.key === "Delete" || e.key === "Backspace") remove();
      else if (e.key === "Escape") {
        if (radial) setRadial(null);
        else if (menu) setMenu(null);
        else if (picker) setPicker(null);
        else setSelected([]);
      } else if (e.key === "Tab") addChild();
      else if (
        e.key === "Enter" &&
        selected.length === 1 &&
        board?.cards.some((c) => c.id === selected[0])
      )
        setEditing(selected[0]!);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Sem lista de dependências: o atalho sempre usa o quadro e a seleção atuais.
  });

  /* ---------- Ponteiro ---------- */

  const onWheel = (e: React.WheelEvent) => {
    // Nos painéis (lista para adicionar, painel do cartão…) a roda rola o painel.
    if (inPanel(e.target)) return;
    const r = wrap.current!.getBoundingClientRect();
    if (e.shiftKey) {
      // Shift + roda: anda para os lados.
      setView((v) => ({ ...v, x: v.x - (e.deltaX || e.deltaY) }));
    } else {
      // A roda aproxima e afasta no ponto do mouse.
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomAt(Math.exp(-dy * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }
  };
  // A roda (com ou sem Ctrl) não pode rolar nem dar zoom na página inteira.
  const ready = board !== null;
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const stop = (e: WheelEvent) => {
      if (!inPanel(e.target)) e.preventDefault();
    };
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, [ready]);

  const startPinch = (e: React.PointerEvent) => {
    pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current.size === 2) {
      const [a, b] = [...pinch.current.values()];
      const r = wrap.current!.getBoundingClientRect();
      pinchStart.current = {
        d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1,
        view,
        mx: (a!.x + b!.x) / 2 - r.left,
        my: (a!.y + b!.y) / 2 - r.top,
      };
      setDrag(null);
      return true;
    }
    return false;
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (startPinch(e)) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setEditing(null);
    setPicker(null);
    setChoosing(null);
    if (e.shiftKey) {
      const p = toBoard(e.clientX, e.clientY);
      setDrag({ kind: "box", id: e.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y, base: selected });
    } else {
      setDrag({
        kind: "pan",
        id: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        vx: view.x,
        vy: view.y,
        moved: false,
      });
    }
  };

  const onCardDown = (e: React.PointerEvent, card: PlotCard) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest("input, textarea, button")) return;
    if (startPinch(e)) return;
    wrap.current!.setPointerCapture(e.pointerId);
    if (e.shiftKey) {
      setSelected((s) => (s.includes(card.id) ? s.filter((x) => x !== card.id) : [...s, card.id]));
      return;
    }
    if (!selected.includes(card.id)) setSelected([card.id]);
    setDrag({
      kind: "move",
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      dx: 0,
      dy: 0,
      card: card.id,
    });
  };

  const onSizeDown = (e: React.PointerEvent, card: PlotCard) => {
    e.stopPropagation();
    e.preventDefault();
    wrap.current!.setPointerCapture(e.pointerId);
    setSelected([card.id]);
    const h = heightOf(card);
    setDrag({
      kind: "size",
      id: e.pointerId,
      card: card.id,
      sx: e.clientX,
      sy: e.clientY,
      w0: card.w,
      h0: h,
      w: card.w,
      h,
    });
  };

  const onHandleDown = (e: React.PointerEvent, card: PlotCard) => {
    e.stopPropagation();
    e.preventDefault();
    wrap.current!.setPointerCapture(e.pointerId);
    const p = toBoard(e.clientX, e.clientY);
    setSelected([card.id]);
    setDrag({ kind: "link", id: e.pointerId, from: card.id, x: p.x, y: p.y });
  };

  const onMove = (e: React.PointerEvent) => {
    if (pinch.current.has(e.pointerId)) {
      pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const st = pinchStart.current;
      if (pinch.current.size === 2 && st) {
        const [a, b] = [...pinch.current.values()];
        const r = wrap.current!.getBoundingClientRect();
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        const mx = (a!.x + b!.x) / 2 - r.left;
        const my = (a!.y + b!.y) / 2 - r.top;
        const s = clampS((st.view.s * d) / st.d);
        setView({
          s,
          x: mx - ((st.mx - st.view.x) * s) / st.view.s,
          y: my - ((st.my - st.view.y) * s) / st.view.s,
        });
        return;
      }
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.kind === "pan") {
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      const moved = drag.moved || Math.hypot(dx, dy) > 3;
      setView((v) => ({ ...v, x: drag.vx + dx, y: drag.vy + dy }));
      if (moved !== drag.moved) setDrag({ ...drag, moved });
    } else if (drag.kind === "move") {
      setDrag({ ...drag, dx: (e.clientX - drag.sx) / view.s, dy: (e.clientY - drag.sy) / view.s });
    } else if (drag.kind === "size") {
      setDrag({
        ...drag,
        w: Math.max(160, drag.w0 + (e.clientX - drag.sx) / view.s),
        h: Math.max(120, drag.h0 + (e.clientY - drag.sy) / view.s),
      });
    } else {
      const p = toBoard(e.clientX, e.clientY);
      if (drag.kind === "link") setDrag({ ...drag, x: p.x, y: p.y });
      else setDrag({ ...drag, x1: p.x, y1: p.y });
    }
  };

  const cardAt = (clientX: number, clientY: number) => {
    const el = document.elementFromPoint(clientX, clientY);
    return (el?.closest(".plot-card") as HTMLElement | null)?.dataset.id ?? null;
  };

  const onUp = (e: React.PointerEvent) => {
    pinch.current.delete(e.pointerId);
    if (pinch.current.size < 2) pinchStart.current = null;
    if (!drag || drag.id !== e.pointerId || !board) return;
    setDrag(null);
    if (drag.kind === "pan") {
      if (!drag.moved) setSelected([]);
    } else if (drag.kind === "move") {
      if (Math.hypot(drag.dx, drag.dy) * view.s > 2) {
        const ids = selected.includes(drag.card) ? selected : [drag.card];
        // Solto dentro de um grupo, entra nele; fora, sai.
        commit(reparent(moveCards(board, ids, drag.dx, drag.dy), ids, heights));
      } else if (!e.shiftKey) {
        setSelected([drag.card]);
      }
    } else if (drag.kind === "size") {
      // Nunca menor que o que está dentro.
      commit(
        fitGroups(
          updateCard(board, drag.card, { w: Math.round(drag.w), h: Math.round(drag.h) }),
          heights,
        ),
      );
    } else if (drag.kind === "link") {
      const target = cardAt(e.clientX, e.clientY);
      if (target && target !== drag.from) {
        const { board: next, link } = addLink(board, drag.from, target);
        commit(next);
        if (link) setSelected([link.id]);
      } else if (!target) {
        const from = board.cards.find((c) => c.id === drag.from);
        const card = newCard(
          { x: drag.x - CARD_W / 2, y: drag.y - 30 },
          { color: from?.color ?? "padrao" },
          drag.from,
        );
        if (card) {
          setEditing(card.id);
          setChoosing(card.id);
        }
      }
    } else {
      const x0 = Math.min(drag.x0, drag.x1);
      const x1 = Math.max(drag.x0, drag.x1);
      const y0 = Math.min(drag.y0, drag.y1);
      const y1 = Math.max(drag.y0, drag.y1);
      const inside = board.cards
        .filter((c) => c.x < x1 && c.x + c.w > x0 && c.y < y1 && c.y + heightOf(c, heights) > y0)
        .map((c) => c.id);
      setSelected([...new Set([...drag.base, ...inside])]);
    }
  };

  const onDouble = (e: React.MouseEvent) => {
    if (
      (e.target as HTMLElement).closest(
        ".plot-card, .plot-link-label, .plot-tools, .plot-inspector, .plot-picker",
      )
    )
      return;
    const p = toBoard(e.clientX, e.clientY);
    const card = newCard({ x: p.x - CARD_W / 2, y: p.y - 30 });
    if (card) {
      setEditing(card.id);
      setChoosing(card.id);
    }
  };

  /* ---------- Desenho ---------- */

  if (!board) return <div className="plot" />;

  const moving =
    drag?.kind === "move"
      ? withContents(board, selected.includes(drag.card) ? selected : [drag.card])
      : new Set<string>();
  const sizing = drag?.kind === "size" ? drag : null;
  const rectOf = (c: PlotCard) => ({
    x: c.x + (moving.has(c.id) && drag?.kind === "move" ? drag.dx : 0),
    y: c.y + (moving.has(c.id) && drag?.kind === "move" ? drag.dy : 0),
    w: sizing?.card === c.id ? sizing.w : c.w,
    h: sizing?.card === c.id ? sizing.h : heightOf(c, heights),
  });
  // Grupo que vai receber o cartão arrastado (fica destacado).
  const dropInto = (() => {
    if (drag?.kind !== "move" || Math.hypot(drag.dx, drag.dy) * view.s <= 2) return null;
    const c = board.cards.find((x) => x.id === drag.card);
    if (!c) return null;
    const p = { x: c.x + drag.dx + c.w / 2, y: c.y + drag.dy + 30 };
    return groupAt(board, p, moving)?.id ?? null;
  })();
  const depth = depths(board);
  const groups = board.cards
    .filter((c) => c.group)
    .sort((a, b) => depth.get(a.id)! - depth.get(b.id)!);
  const plain = board.cards.filter((c) => !c.group);
  const titleInput = (c: PlotCard) => (
    <input
      className="plot-card-edit"
      autoFocus
      defaultValue={c.title}
      placeholder={c.group ? "Nome do grupo" : "Título do cartão"}
      aria-label={c.group ? "Nome do grupo" : "Título do cartão"}
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => {
        commit(updateCard(board, c.id, { title: e.currentTarget.value.slice(0, 200) }));
        setEditing(null);
        setChoosing(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        if (e.key === "Tab" && !c.group) {
          e.preventDefault();
          e.currentTarget.blur();
          window.setTimeout(addChild, 0);
        }
      }}
    />
  );
  const byId = new Map(board.cards.map((c) => [c.id, c]));
  const sel = new Set(selected);
  const one = selected.length === 1 ? selected[0]! : null;
  const selCard = one ? byId.get(one) : undefined;
  const selLink = one ? board.links.find((l) => l.id === one) : undefined;
  const selCards = selected.filter((id) => byId.has(id));

  /** Itens do menu do botão direito (só dados; as ações ficam em `menuAction`). */
  const menuItems = (m: Menu): MenuItem[] => {
    const t = m.target;
    // O fundo usa o círculo de ações (Radial), não este menu.
    if (t.kind === "bg") return [];
    if (t.kind === "link") {
      const l = board.links.find((x) => x.id === t.id);
      if (!l) return [];
      return [
        { label: "Inverter sentido", icon: "swap", act: "flip" },
        ...LINK_STYLES.map((st) => ({
          label: STYLE_LABEL[st],
          checked: l.style === st,
          act: "style",
          arg: st,
        })),
        { label: "Excluir ligação", icon: "trash", danger: true, act: "delete" },
      ];
    }
    const c = byId.get(t.id);
    if (!c) return [];
    const many = selCards.length > 1 && selCards.includes(c.id) ? selCards.length : 1;
    if (c.group && many === 1) {
      const n = withContents(board, [c.id]).size - 1;
      return [
        { label: "Renomear", icon: "edit", act: "rename" },
        { label: "Novo cartão dentro", icon: "plus", act: "inside" },
        { label: "Novo cartão ligado", icon: "link", hint: "Tab", act: "child" },
        { label: "Duplicar com o conteúdo", icon: "copy", hint: "Ctrl+D", act: "duplicate" },
        ...(c.parent ? [{ label: "Tirar do grupo", icon: "back", act: "out" }] : []),
        { label: "Desfazer grupo (manter cartões)", icon: "folder", act: "ungroup" },
        { section: "Cor" },
        { colors: true, current: c.color },
        {
          label: n ? `Excluir grupo e ${n === 1 ? "1 cartão" : `${n} cartões`}` : "Excluir grupo",
          icon: "trash",
          hint: "Delete",
          danger: true,
          act: "delete",
        },
      ];
    }
    const type = typeOf(c);
    const linked = !!(c.docId || c.eventId);
    return [
      ...(many > 1
        ? [{ label: `Agrupar ${many} cartões`, icon: "folder", hint: "Ctrl+G", act: "group" }]
        : []),
      ...(many === 1
        ? [
            { label: "Renomear", icon: "edit", act: "rename" },
            { label: "Novo cartão ligado", icon: "plus", hint: "Tab", act: "child" },
          ]
        : []),
      ...(c.docId && docs.has(c.docId)
        ? [{ label: "Abrir texto", icon: "file", act: "open" }]
        : []),
      ...(!linked && (isNoteKind(type) || type === "acontecimento")
        ? [
            {
              label:
                type === "acontecimento"
                  ? "Criar na linha do tempo"
                  : `Criar ${TYPE_LABEL[type].toLowerCase()} no Mundo`,
              icon: "plus",
              act: "promote",
            },
          ]
        : []),
      { label: "Duplicar", icon: "copy", hint: "Ctrl+D", act: "duplicate" },
      ...(c.parent && many === 1 ? [{ label: "Tirar do grupo", icon: "back", act: "out" }] : []),
      { label: "Imagem…", icon: "image", act: "image" },
      ...(c.image ? [{ label: "Tirar imagem", icon: "close", act: "noImage" }] : []),
      { section: "Tipo" },
      { types: !linked, current: type },
      { section: "Cor" },
      { colors: true, current: c.color },
      {
        label: many > 1 ? `Excluir ${many} cartões` : "Excluir cartão",
        icon: "trash",
        hint: "Delete",
        danger: true,
        act: "delete",
      },
    ];
  };

  const menuAction = (m: Menu, act: string, arg?: string) => {
    const t = m.target;
    if (t.kind === "bg") {
      if (act === "new") setRadial({ x: m.x, y: m.y, at: t.at, mode: "tipos" });
      else if (act === "picker") setPicker("personagens");
      else if (act === "group") newGroup(t.at);
      else if (act === "byDate") byDate();
      else if (act === "fit") fit();
      return;
    }
    if (t.kind === "link") {
      const l = board.links.find((x) => x.id === t.id);
      if (!l) return;
      if (act === "flip") commit(updateLink(board, l.id, { from: l.to, to: l.from }));
      else if (act === "style") commit(updateLink(board, l.id, { style: arg as LinkStyle }));
      else if (act === "delete") {
        commit(removeItems(board, [l.id]));
        setSelected([]);
      }
      return;
    }
    const c = byId.get(t.id);
    if (!c) return;
    const many = selCards.length > 1 && selCards.includes(c.id) ? selCards : [c.id];
    if (act === "rename") {
      setSelected([c.id]);
      setEditing(c.id);
    } else if (act === "child") addChild();
    else if (act === "inside") addInside(c.id);
    else if (act === "group") groupSelected(many);
    else if (act === "ungroup") {
      commit(removeItems(board, [c.id]));
      setSelected(board.cards.filter((k) => k.parent === c.id).map((k) => k.id));
    } else if (act === "out" && c.parent) {
      // Para fora, à direita do grupo (ou para o grupo de cima).
      const g = byId.get(c.parent)!;
      const moved = moveCards(board, [c.id], g.x + g.w + 40 - c.x, 0);
      commit(fitGroups(updateCard(moved, c.id, { parent: g.parent }), heights));
    } else if (act === "open" && c.docId) openDoc(c.docId);
    else if (act === "promote") void promote(c);
    else if (act === "duplicate") {
      const d = duplicateCards(board, many);
      commit(d.board);
      setSelected(d.ids);
    } else if (act === "image") {
      setSelected([c.id]);
      imageInput.current?.click();
    } else if (act === "noImage") commit(updateCard(board, c.id, { image: undefined }));
    else if (act === "type") {
      const ty = arg as CardType;
      commit(
        many.reduce((b, id) => {
          const k = b.cards.find((x) => x.id === id);
          if (!k || k.docId || k.eventId) return b;
          const auto = k.color === TYPE_COLOR[k.type ?? "livre"];
          return updateCard(b, id, {
            type: ty === "livre" ? undefined : ty,
            ...(auto ? { color: TYPE_COLOR[ty] } : {}),
          });
        }, board),
      );
    } else if (act === "color")
      commit(many.reduce((b, id) => updateCard(b, id, { color: arg as CardColor }), board));
    else if (act === "delete") {
      commit(removeItems(board, withContents(board, many)));
      setSelected([]);
    }
  };

  const linkGeom = board.links.flatMap((l) => {
    const a = byId.get(l.from);
    const b = byId.get(l.to);
    if (!a || !b) return [];
    const ra = rectOf(a);
    const rb = rectOf(b);
    const ca = { x: ra.x + ra.w / 2, y: ra.y + ra.h / 2 };
    const cb = { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 };
    const p = edgePoint(ra, cb);
    const q = edgePoint(rb, ca);
    return [{ l, p, q, mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }];
  });

  const ghost =
    drag?.kind === "link" && byId.get(drag.from)
      ? (() => {
          const r = rectOf(byId.get(drag.from)!);
          return { p: edgePoint(r, drag), q: { x: drag.x, y: drag.y } };
        })()
      : null;
  const box =
    drag?.kind === "box"
      ? {
          x: Math.min(drag.x0, drag.x1),
          y: Math.min(drag.y0, drag.y1),
          w: Math.abs(drag.x1 - drag.x0),
          h: Math.abs(drag.y1 - drag.y0),
        }
      : null;

  const onBoard = new Set(board.cards.map((c) => c.docId).filter(Boolean));
  const q = fold(query.trim());
  const pickerItems = picker
    ? [...docs.values()].filter(
        (d) =>
          picker !== "datas" &&
          (picker === "cenas" ? !d.kind : d.kind === picker) &&
          (!q || fold(d.title).includes(q)),
      )
    : [];
  const pickerEvents =
    picker === "datas"
      ? [...timeline.events]
          .filter((e) => !q || fold(e.title).includes(q))
          .sort((a, b) => a.day - b.day)
      : [];
  const onBoardEvents = new Set(board.cards.map((c) => c.eventId).filter(Boolean));

  const docOptions = (
    <>
      {project.chapters.map((c) => (
        <optgroup key={c.id} label={c.title}>
          {c.scenes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </optgroup>
      ))}
      {NOTE_KINDS.map((k) => {
        const notes = project.notes.filter((n) => n.kind === k);
        return notes.length ? (
          <optgroup key={k} label={KIND_LABEL[k].many}>
            {notes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </optgroup>
        ) : null;
      })}
    </>
  );

  return (
    <div
      className={"plot" + (drag?.kind === "pan" && drag.moved ? " panning" : "")}
      ref={wrap}
      onContextMenu={(e) => {
        if (
          (e.target as HTMLElement).closest(
            ".plot-tools, .plot-zoom, .plot-inspector, .plot-picker, input, textarea, select",
          )
        )
          return;
        e.preventDefault();
        setMenu(null);
        setRadial({
          x: e.clientX,
          y: e.clientY,
          at: toBoard(e.clientX, e.clientY),
          mode: "acoes",
        });
      }}
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onWheel={onWheel}
      onDoubleClick={onDouble}
      style={
        {
          "--plot-grid": `${24 * view.s}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        } as React.CSSProperties
      }
    >
      <div
        className="plot-layer"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
      >
        {groups.map((g) => {
          const r = rectOf(g);
          const count = board.cards.filter((c) => c.parent === g.id).length;
          return (
            <div
              key={g.id}
              data-id={g.id}
              className={
                `plot-card plot-group c-${g.color}` +
                (sel.has(g.id) ? " on" : "") +
                (moving.has(g.id) ? " moving" : "") +
                (dropInto === g.id ? " drop" : "")
              }
              style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
              onPointerDown={(e) => onCardDown(e, g)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!selected.includes(g.id)) setSelected([g.id]);
                setMenu({ x: e.clientX, y: e.clientY, target: { kind: "card", id: g.id } });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if ((e.target as HTMLElement).closest(".plot-group-head")) {
                  setSelected([g.id]);
                  setEditing(g.id);
                  return;
                }
                // Duplo clique no vazio do grupo: cartão novo ali dentro.
                const p = toBoard(e.clientX, e.clientY);
                const card = newCard({ x: p.x - CARD_W / 2, y: p.y - 30 }, { parent: g.id });
                if (card) {
                  setEditing(card.id);
                  setChoosing(card.id);
                }
              }}
            >
              <div className="plot-group-head">
                <Icon name="folder" size={14} />
                {editing === g.id ? (
                  titleInput(g)
                ) : (
                  <span className={"plot-group-title" + (g.title ? "" : " empty")}>
                    {g.title || "Grupo sem nome"}
                  </span>
                )}
                <small>{count === 1 ? "1 cartão" : `${count} cartões`}</small>
              </div>
              {!count && <div className="plot-group-hint">Arraste cartões para cá</div>}
              <span
                className="plot-handle"
                title="Arraste até um cartão para ligar o grupo a ele"
                onPointerDown={(e) => onHandleDown(e, g)}
              />
              <button
                type="button"
                className="plot-plus"
                title="Novo cartão ligado ao grupo"
                aria-label="Novo cartão ligado ao grupo"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected([g.id]);
                  addChildOf(g.id);
                }}
              >
                <Icon name="plus" size={12} />
              </button>
              <span
                className="plot-group-size"
                title="Arraste para mudar o tamanho"
                onPointerDown={(e) => onSizeDown(e, g)}
              />
            </div>
          );
        })}
        <svg className="plot-links" aria-hidden="true">
          <defs>
            <marker
              id="plot-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
            >
              <path d="M0 1 9 5 0 9z" fill="context-stroke" />
            </marker>
          </defs>
          {linkGeom.map(({ l, p, q }) => (
            <g key={l.id} className={"plot-link" + (sel.has(l.id) ? " on" : "")}>
              <line
                className="hit"
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelected([l.id]);
                  setMenu({ x: e.clientX, y: e.clientY, target: { kind: "link", id: l.id } });
                }}
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelected(e.shiftKey ? [...selected, l.id] : [l.id]);
                }}
              />
              <line
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                strokeDasharray={l.style === "tracejada" ? "7 6" : undefined}
                markerEnd={l.style === "linha" ? undefined : "url(#plot-arrow)"}
                markerStart={l.style === "dupla" ? "url(#plot-arrow)" : undefined}
              />
            </g>
          ))}
          {ghost && (
            <line
              className="plot-ghost"
              x1={ghost.p.x}
              y1={ghost.p.y}
              x2={ghost.q.x}
              y2={ghost.q.y}
              markerEnd="url(#plot-arrow)"
            />
          )}
        </svg>
        {linkGeom
          .filter(({ l }) => l.label || sel.has(l.id))
          .map(({ l, mid }) => (
            <button
              key={l.id}
              type="button"
              className={
                "plot-link-label" + (sel.has(l.id) ? " on" : "") + (l.label ? "" : " empty")
              }
              style={{ left: mid.x, top: mid.y }}
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelected([l.id]);
              }}
            >
              {l.label || "rótulo"}
            </button>
          ))}
        {plain.map((c) => {
          const r = rectOf(c);
          const doc = c.docId ? docs.get(c.docId) : undefined;
          const missing = c.docId && !doc;
          const event = c.eventId ? events.get(c.eventId) : undefined;
          const day = dayOf(c);
          const snippet = !c.text && c.docId ? unlink(texts[c.docId] ?? "").slice(0, 140) : "";
          return (
            <div
              key={c.id}
              ref={cardRef}
              data-id={c.id}
              className={
                `plot-card c-${c.color}` +
                (sel.has(c.id) ? " on" : "") +
                (moving.has(c.id) ? " moving" : "")
              }
              style={{ left: r.x, top: r.y, width: c.w }}
              onPointerDown={(e) => onCardDown(e, c)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!selected.includes(c.id)) setSelected([c.id]);
                setMenu({ x: e.clientX, y: e.clientY, target: { kind: "card", id: c.id } });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSelected([c.id]);
                setEditing(c.id);
              }}
            >
              {imageOf(c) && <CardImage src={imageOf(c)!} />}
              {!doc && !missing && (c.eventId || typeOf(c) !== "livre") ? (
                <div className="plot-card-doc">
                  <span>
                    {c.eventId && !event ? "Acontecimento excluído" : TYPE_LABEL[typeOf(c)]}
                  </span>
                </div>
              ) : null}
              {(doc || missing) && (
                <div className="plot-card-doc">
                  <span>{doc ? doc.hint : "Texto excluído"}</span>
                  {doc && (
                    <button
                      type="button"
                      title={`Abrir “${doc.title}”`}
                      aria-label={`Abrir “${doc.title}”`}
                      onClick={() => openDoc(doc.id)}
                    >
                      <Icon name="file" size={13} />
                    </button>
                  )}
                </div>
              )}
              {choosing === c.id && !c.docId && !c.eventId && (
                <div
                  className="plot-types"
                  role="group"
                  aria-label="Tipo do cartão"
                  // Sem tirar o foco do título que está sendo digitado.
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                >
                  {QUICK_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`c-${TYPE_COLOR[t]}` + (typeOf(c) === t ? " on" : "")}
                      aria-pressed={typeOf(c) === t}
                      onClick={() => setType(c, t)}
                    >
                      {TYPE_LABEL[t]}
                    </button>
                  ))}
                </div>
              )}
              {editing === c.id ? (
                titleInput(c)
              ) : (
                <div className={"plot-card-title" + (c.title || doc || event ? "" : " empty")}>
                  {c.title || doc?.title || event?.title || "Sem título"}
                </div>
              )}
              {day !== null && (
                <div className="plot-card-date">
                  <Icon name="calendar" size={12} /> {formatStoryDay(day, calendar)}
                </div>
              )}
              {(c.text || snippet) && (
                <div className={"plot-card-text" + (c.text ? "" : " snippet")}>
                  {c.text || snippet}
                </div>
              )}
              <span
                className="plot-handle"
                title="Arraste até outro cartão para ligar (ou até o vazio para criar um novo)"
                onPointerDown={(e) => onHandleDown(e, c)}
              />
              <button
                type="button"
                className="plot-plus"
                title="Novo cartão ligado a este (Tab)"
                aria-label="Novo cartão ligado a este"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected([c.id]);
                  addChildOf(c.id);
                }}
              >
                <Icon name="plus" size={12} />
              </button>
            </div>
          );
        })}
        {box && (
          <div
            className="plot-box"
            style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
          />
        )}
      </div>

      <div
        className="plot-tools"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            const card = newCard(freeSpot());
            if (card) {
              setEditing(card.id);
              setChoosing(card.id);
            }
          }}
        >
          <Icon name="plus" size={15} /> Cartão
        </button>
        <button
          type="button"
          className="btn ghost sm"
          title={
            selCards.length > 1
              ? "Põe os cartões selecionados num grupo (Ctrl+G)"
              : "Um grupo: uma moldura que guarda outros cartões"
          }
          onClick={() => (selCards.length > 1 ? groupSelected(selCards) : newGroup(center()))}
        >
          <Icon name="folder" size={15} /> {selCards.length > 1 ? "Agrupar" : "Grupo"}
        </button>
        <button
          type="button"
          className={"btn ghost sm" + (picker ? " on" : "")}
          aria-expanded={picker !== null}
          onClick={() => {
            setQuery("");
            setPicker(picker ? null : "personagens");
          }}
        >
          <Icon name="person" size={15} /> Personagem, lugar, data…
        </button>
        <button
          type="button"
          className="btn ghost sm"
          title="Um cartão por cena, em colunas por capítulo, ligados na ordem do livro"
          onClick={fromManuscript}
        >
          <Icon name="book" size={15} /> Montar com as cenas
        </button>
        <button
          type="button"
          className="btn ghost sm"
          title="Põe os cartões com data numa fila, do mais antigo ao mais recente (os selecionados, ou todos)"
          onClick={byDate}
        >
          <Icon name="calendar" size={15} /> Ordenar por data
        </button>
        <span className="plot-sep" />
        <button
          type="button"
          className="icon-btn"
          title="Desfazer (Ctrl+Z)"
          aria-label="Desfazer"
          disabled={!history.past.length}
          onClick={undo}
        >
          <Icon name="undo" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Refazer (Ctrl+Shift+Z)"
          aria-label="Refazer"
          disabled={!history.future.length}
          onClick={redo}
        >
          <Icon name="redo" size={16} />
        </button>
      </div>

      <div
        className="plot-zoom"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="icon-btn"
          aria-label="Afastar"
          title="Afastar"
          onClick={() => zoomAt(1 / 1.25)}
        >
          <Icon name="minus" size={16} />
        </button>
        <button
          type="button"
          className="plot-zoom-pct"
          title="Voltar a 100%"
          onClick={() => zoomAt(1 / view.s)}
        >
          {Math.round(view.s * 100)}%
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Aproximar"
          title="Aproximar"
          onClick={() => zoomAt(1.25)}
        >
          <Icon name="plus" size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Ver tudo"
          title="Ver tudo"
          onClick={() => fit()}
        >
          <Icon name="expand" size={15} />
        </button>
      </div>

      {board.cards.length === 0 && (
        <div className="plot-empty" onPointerDown={(e) => e.stopPropagation()}>
          <h2>Enredo</h2>
          <p>
            Um quadro livre para pensar a história: cartões com ideias, cenas e personagens, e
            ligações entre eles.
          </p>
          <ul>
            <li>Clique duas vezes no fundo (ou em “+ Cartão”) para criar um cartão.</li>
            <li>
              Puxe a bolinha da borda de um cartão até outro para ligar os dois; solte no vazio para
              criar um cartão já ligado.
            </li>
            <li>Com um cartão selecionado, Tab cria o próximo, ligado a ele.</li>
          </ul>
          {project.chapters.some((c) => c.scenes.length) && (
            <button type="button" className="btn" onClick={fromManuscript}>
              Começar com as cenas do livro
            </button>
          )}
        </div>
      )}

      {menu && (
        <PlotMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={menuItems(menu)}
          onAction={(act, arg) => menuAction(menu, act, arg)}
        />
      )}
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif"
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (selCard && files.length) void pickImage(selCard, files);
        }}
      />

      {radial && (
        <Radial
          key={radial.mode}
          x={radial.x}
          y={radial.y}
          label={radial.mode === "tipos" ? "Tipo do cartão novo" : "Ações do quadro"}
          items={radial.mode === "tipos" ? TYPE_ITEMS : BG_ITEMS}
          onClose={() => setRadial(null)}
          onPick={(key) => {
            if (radial.mode === "acoes") {
              if (key === "new") setRadial({ ...radial, mode: "tipos" });
              else {
                setRadial(null);
                menuAction(
                  { x: radial.x, y: radial.y, target: { kind: "bg", at: radial.at } },
                  key,
                );
              }
              return;
            }
            setRadial(null);
            const type = key as CardType;
            const card = newCard(
              { x: radial.at.x - CARD_W / 2, y: radial.at.y - 30 },
              { type: type === "livre" ? undefined : type, color: TYPE_COLOR[type] },
            );
            if (card) setEditing(card.id);
          }}
        />
      )}
      {picker && (
        <div
          className="plot-picker"
          role="dialog"
          aria-label="Adicionar ao quadro"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <div className="plot-picker-tabs" role="tablist">
            {(
              [
                "personagens",
                "lugares",
                "organizacoes",
                "cenas",
                "datas",
                "ideias",
                "calendarios",
                "idiomas",
              ] as const
            ).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={picker === t}
                className={picker === t ? "on" : ""}
                onClick={() => setPicker(t)}
              >
                {t === "cenas" ? "Cenas" : t === "datas" ? "Datas" : KIND_LABEL[t].many}
              </button>
            ))}
          </div>
          <input
            className="plot-picker-search"
            autoFocus
            value={query}
            placeholder={
              picker === "cenas"
                ? "Buscar cena…"
                : picker === "datas"
                  ? "Buscar ou criar acontecimento…"
                  : `Buscar ou criar ${KIND_LABEL[picker].one.toLowerCase()}…`
            }
            aria-label="Buscar"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setPicker(null);
            }}
          />
          <ul className="plot-picker-list">
            {pickerEvents.map((ev) => (
              <li key={ev.id}>
                <button
                  type="button"
                  onClick={() => addFromEvent(ev.id)}
                  title="Adicionar ao quadro"
                >
                  <i className="plot-dot c-roxo" />
                  <span>{ev.title || "Sem título"}</span>
                  <small>{formatStoryDay(ev.day, calendar)}</small>
                  {onBoardEvents.has(ev.id) && <Icon name="check" size={13} />}
                </button>
              </li>
            ))}
            {pickerItems.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => addFromDoc(d.id)}
                  title={
                    onBoard.has(d.id)
                      ? "Já está no quadro (adiciona outro cartão)"
                      : "Adicionar ao quadro"
                  }
                >
                  <i className={`plot-dot c-${d.kind ? KIND_COLOR[d.kind] : "padrao"}`} />
                  <span>{d.title}</span>
                  {picker === "cenas" && (
                    <small>
                      {timeline.scenes[d.id]
                        ? formatStoryDay(timeline.scenes[d.id]!.day, calendar)
                        : d.hint.replace(/^Cena · /, "")}
                    </small>
                  )}
                  {onBoard.has(d.id) && <Icon name="check" size={13} />}
                </button>
              </li>
            ))}
            {pickerItems.length === 0 && pickerEvents.length === 0 && (
              <li className="plot-picker-none">
                {picker === "cenas"
                  ? "Nenhuma cena encontrada."
                  : picker === "datas"
                    ? `Nenhum acontecimento ${query ? "com esse nome" : "na linha do tempo ainda"}.`
                    : `Nenhum(a) ${KIND_LABEL[picker].one.toLowerCase()} ${query ? "com esse nome" : "ainda"}.`}
              </li>
            )}
          </ul>
          {picker === "datas" ? (
            <button
              type="button"
              className="btn sm plot-picker-new"
              onClick={() => void createEvent(query)}
            >
              <Icon name="plus" size={14} />{" "}
              {query.trim() ? `Criar “${query.trim()}”` : "Novo acontecimento"}
            </button>
          ) : picker !== "cenas" ? (
            <button
              type="button"
              className="btn sm plot-picker-new"
              onClick={() => void createAndAdd(picker, query)}
            >
              <Icon name="plus" size={14} />{" "}
              {query.trim() ? `Criar “${query.trim()}”` : KIND_LABEL[picker].new}
            </button>
          ) : null}
        </div>
      )}

      {(selCard || selLink || selCards.length > 1) && (
        <aside
          className="plot-inspector"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {selCard ? (
            <>
              <h3>{selCard.group ? "Grupo" : "Cartão"}</h3>
              <label>
                Título
                <input
                  value={selCard.title}
                  placeholder={
                    (selCard.docId && docs.get(selCard.docId)?.title) ||
                    (selCard.eventId && events.get(selCard.eventId)?.title) ||
                    "Sem título"
                  }
                  maxLength={200}
                  onChange={(e) =>
                    commit(
                      updateCard(board, selCard.id, { title: e.target.value }),
                      `t:${selCard.id}`,
                    )
                  }
                />
              </label>
              <label>
                Anotações
                <textarea
                  rows={5}
                  value={selCard.text}
                  maxLength={5000}
                  placeholder="O que acontece, o que muda, por que importa…"
                  onChange={(e) =>
                    commit(
                      updateCard(board, selCard.id, { text: e.target.value }),
                      `x:${selCard.id}`,
                    )
                  }
                />
              </label>
              <div className="plot-field">
                <span>Cor</span>
                <div className="plot-colors">
                  {CARD_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      className={`plot-swatch c-${col}` + (selCard.color === col ? " on" : "")}
                      aria-label={COLOR_LABEL[col]}
                      aria-pressed={selCard.color === col}
                      title={COLOR_LABEL[col]}
                      onClick={() => commit(updateCard(board, selCard.id, { color: col }))}
                    />
                  ))}
                </div>
              </div>
              {selCard.group ? (
                <div className="plot-actions">
                  <button type="button" className="btn sm" onClick={() => addInside(selCard.id)}>
                    Novo cartão dentro
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() =>
                      menuAction(
                        { x: 0, y: 0, target: { kind: "card", id: selCard.id } },
                        "ungroup",
                      )
                    }
                    title="Tira o grupo e deixa os cartões onde estão"
                  >
                    Desfazer grupo
                  </button>
                  <button type="button" className="btn ghost sm" onClick={duplicate} title="Ctrl+D">
                    Duplicar
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm plot-danger"
                    onClick={remove}
                    title="Exclui o grupo e o que está dentro (Delete)"
                  >
                    Excluir
                  </button>
                </div>
              ) : (
                <>
                  <label>
                    Tipo
                    <select
                      value={typeOf(selCard)}
                      disabled={!!(selCard.docId || selCard.eventId)}
                      title={
                        selCard.docId || selCard.eventId
                          ? "Vem da cena, ficha ou acontecimento ligado"
                          : undefined
                      }
                      onChange={(e) => setType(selCard, e.target.value as CardType)}
                    >
                      {CARD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {TYPE_LABEL[t]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!selCard.docId &&
                    !selCard.eventId &&
                    (isNoteKind(typeOf(selCard)) || typeOf(selCard) === "acontecimento") && (
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => void promote(selCard)}
                        title="Cria a ficha (ou o acontecimento) com o título do cartão e liga os dois"
                      >
                        <Icon name="plus" size={14} />
                        {typeOf(selCard) === "acontecimento"
                          ? "Criar na linha do tempo"
                          : `Criar ${TYPE_LABEL[typeOf(selCard)].toLowerCase()} no Mundo`}
                      </button>
                    )}
                  <label>
                    Imagem
                    <select
                      value={selCard.image ?? ""}
                      onChange={(e) => {
                        if (e.target.value === "__file") return imageInput.current?.click();
                        commit(
                          updateCard(board, selCard.id, { image: e.target.value || undefined }),
                        );
                      }}
                    >
                      <option value="">
                        {imageOf({ ...selCard, image: undefined }) ? "A da ficha" : "Nenhuma"}
                      </option>
                      {session.attachments
                        .filter((a) => attachmentKind(a) === "image")
                        .map((a) => (
                          <option key={a} value={`${ATTACHMENTS_DIR}/${a}`}>
                            {a}
                          </option>
                        ))}
                      {selCard.image &&
                        !session.attachments.includes(
                          selCard.image.slice(ATTACHMENTS_DIR.length + 1),
                        ) && <option value={selCard.image}>(arquivo não encontrado)</option>}
                      <option value="__file">Escolher arquivo…</option>
                    </select>
                  </label>
                  <div className="plot-field">
                    <span>Data</span>
                    <StoryDateInput
                      key={selCard.id}
                      day={dayOf(selCard)}
                      calendar={calendar}
                      canClear={!selCard.eventId}
                      onChange={(d) => setDayOf(selCard, d)}
                    />
                    {selCard.eventId ? (
                      <small className="muted">A data do acontecimento na linha do tempo.</small>
                    ) : selCard.docId &&
                      docs.get(selCard.docId) &&
                      !docs.get(selCard.docId)!.kind ? (
                      <small className="muted">A mesma data da cena na linha do tempo.</small>
                    ) : null}
                  </div>
                  <label>
                    Cena ou ficha ligada
                    <select
                      value={selCard.docId ?? ""}
                      onChange={(e) =>
                        commit(
                          updateCard(board, selCard.id, { docId: e.target.value || undefined }),
                        )
                      }
                    >
                      <option value="">Nenhuma</option>
                      {selCard.docId && !docs.has(selCard.docId) && (
                        <option value={selCard.docId}>(texto excluído)</option>
                      )}
                      {docOptions}
                    </select>
                  </label>
                  <label>
                    Largura
                    <input
                      type="range"
                      min={140}
                      max={420}
                      step={10}
                      value={selCard.w}
                      onChange={(e) =>
                        commit(
                          updateCard(board, selCard.id, { w: Number(e.target.value) }),
                          `w:${selCard.id}`,
                        )
                      }
                    />
                  </label>
                  <div className="plot-actions">
                    {selCard.docId && docs.has(selCard.docId) && (
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => openDoc(selCard.docId!)}
                      >
                        Abrir texto
                      </button>
                    )}
                    <button type="button" className="btn ghost sm" onClick={addChild} title="Tab">
                      Novo ligado
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={duplicate}
                      title="Ctrl+D"
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm plot-danger"
                      onClick={remove}
                      title="Delete"
                    >
                      Excluir
                    </button>
                  </div>
                </>
              )}
            </>
          ) : selLink ? (
            <>
              <h3>Ligação</h3>
              <p className="muted small">
                {byId.get(selLink.from)?.title || "Sem título"} →{" "}
                {byId.get(selLink.to)?.title || "Sem título"}
              </p>
              <label>
                Rótulo
                <input
                  value={selLink.label}
                  maxLength={80}
                  placeholder="ex.: causa, revela, trai"
                  onChange={(e) =>
                    commit(
                      updateLink(board, selLink.id, { label: e.target.value }),
                      `l:${selLink.id}`,
                    )
                  }
                />
              </label>
              <label>
                Estilo
                <select
                  value={selLink.style}
                  onChange={(e) =>
                    commit(updateLink(board, selLink.id, { style: e.target.value as LinkStyle }))
                  }
                >
                  {LINK_STYLES.map((s) => (
                    <option key={s} value={s}>
                      {STYLE_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="plot-actions">
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() =>
                    commit(updateLink(board, selLink.id, { from: selLink.to, to: selLink.from }))
                  }
                >
                  Inverter sentido
                </button>
                <button type="button" className="btn ghost sm plot-danger" onClick={remove}>
                  Excluir
                </button>
              </div>
            </>
          ) : (
            <>
              <h3>{selCards.length} cartões</h3>
              <div className="plot-field">
                <span>Cor</span>
                <div className="plot-colors">
                  {CARD_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      className={`plot-swatch c-${col}`}
                      aria-label={COLOR_LABEL[col]}
                      title={COLOR_LABEL[col]}
                      onClick={() =>
                        commit(selCards.reduce((b, id) => updateCard(b, id, { color: col }), board))
                      }
                    />
                  ))}
                </div>
              </div>
              <div className="plot-actions">
                <button type="button" className="btn ghost sm" onClick={duplicate}>
                  Duplicar
                </button>
                <button type="button" className="btn ghost sm plot-danger" onClick={remove}>
                  Excluir
                </button>
              </div>
            </>
          )}
        </aside>
      )}
      <p className="plot-help">
        Arraste o fundo para mover · Roda aproxima · Shift + arrastar seleciona vários · Delete
        exclui
      </p>
    </div>
  );
}
