import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "../state/store";
import { useApp } from "../state/store";
import { registerFlush, serial } from "../state/writes";
import { KIND_LABEL } from "../links/context";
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
  type CardColor,
  type LinkStyle,
  type PlotBoard,
  type PlotCard,
} from "../plot/board";
import { Icon } from "./Icon";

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
const MIN_S = 0.2;
const MAX_S = 2.5;
const DEFAULT_H = 90;
/** [[Nome]] → Nome, [[Nome|texto]] → texto (no trecho do texto mostrado no cartão). */
const unlink = (t: string) =>
  t.replace(/\[\[([^[\]|\n]+?)(?:\|([^[\]\n]*))?\]\]/g, (_, a: string, b?: string) =>
    (b ?? a).trim(),
  );
const clampS = (s: number) => Math.min(MAX_S, Math.max(MIN_S, s));

type View = { x: number; y: number; s: number };
type Drag =
  | { kind: "pan"; id: number; sx: number; sy: number; vx: number; vy: number; moved: boolean }
  | { kind: "move"; id: number; sx: number; sy: number; dx: number; dy: number; card: string }
  | { kind: "link"; id: number; from: string; x: number; y: number }
  | { kind: "box"; id: number; x0: number; y0: number; x1: number; y1: number; base: string[] };

interface DocInfo {
  id: string;
  title: string;
  hint: string;
}

export function PlotView({ session }: { session: Session }) {
  const { fs, project, texts } = session;
  const openDoc = useApp((s) => s.openDoc);
  const [board, setBoard] = useState<PlotBoard | null>(null);
  const [history, setHistory] = useState<{ past: PlotBoard[]; future: PlotBoard[] }>({
    past: [],
    future: [],
  });
  const [view, setView] = useState<View>({ x: 80, y: 80, s: 1 });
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
      map.set(n.id, { id: n.id, title: n.title, hint: KIND_LABEL[n.kind].one });
    return map;
  }, [project]);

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
      const made = addCard(board, { x: Math.round(at.x), y: Math.round(at.y), ...extra });
      let next = made.board;
      if (linkFrom) next = addLink(next, linkFrom, made.card.id).board;
      commit(next);
      setSelected([made.card.id]);
      return made.card;
    },
    [board, commit],
  );

  const addFromDoc = (docId: string) => {
    const d = docs.get(docId);
    if (!d) return;
    const c = center();
    newCard({ x: c.x - CARD_W / 2, y: c.y - 40 }, { docId, title: d.title });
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
          title: s.title,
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
    commit(removeItems(board, selected));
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
  const addChild = useCallback(() => {
    if (!board || selected.length !== 1) return;
    const parent = board.cards.find((c) => c.id === selected[0]);
    if (!parent) return;
    const children = board.links.filter((l) => l.from === parent.id).length;
    const card = newCard(
      { x: parent.x + parent.w + 90, y: parent.y + children * 120 },
      { color: parent.color },
      parent.id,
    );
    if (card) setEditing(card.id);
  }, [board, selected, newCard]);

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
      else if (e.key === "Delete" || e.key === "Backspace") remove();
      else if (e.key === "Escape") setSelected([]);
      else if (e.key === "Tab") addChild();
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
  }, [undo, redo, duplicate, remove, addChild, board, selected, editing]);

  /* ---------- Ponteiro ---------- */

  const onWheel = (e: React.WheelEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    } else {
      setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    }
  };
  // A roda com Ctrl não pode dar zoom na página inteira.
  const ready = board !== null;
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const stop = (e: WheelEvent) => e.preventDefault();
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
        commit(moveCards(board, ids, drag.dx, drag.dy));
      } else if (!e.shiftKey) {
        setSelected([drag.card]);
      }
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
        if (card) setEditing(card.id);
      }
    } else {
      const x0 = Math.min(drag.x0, drag.x1);
      const x1 = Math.max(drag.x0, drag.x1);
      const y0 = Math.min(drag.y0, drag.y1);
      const y1 = Math.max(drag.y0, drag.y1);
      const inside = board.cards
        .filter(
          (c) => c.x < x1 && c.x + c.w > x0 && c.y < y1 && c.y + (heights[c.id] ?? DEFAULT_H) > y0,
        )
        .map((c) => c.id);
      setSelected([...new Set([...drag.base, ...inside])]);
    }
  };

  const onDouble = (e: React.MouseEvent) => {
    if (
      (e.target as HTMLElement).closest(
        ".plot-card, .plot-link-label, .plot-tools, .plot-inspector",
      )
    )
      return;
    const p = toBoard(e.clientX, e.clientY);
    const card = newCard({ x: p.x - CARD_W / 2, y: p.y - 30 });
    if (card) setEditing(card.id);
  };

  /* ---------- Desenho ---------- */

  if (!board) return <div className="plot" />;

  const moving =
    drag?.kind === "move"
      ? new Set(selected.includes(drag.card) ? selected : [drag.card])
      : new Set<string>();
  const rectOf = (c: PlotCard) => ({
    x: c.x + (moving.has(c.id) && drag?.kind === "move" ? drag.dx : 0),
    y: c.y + (moving.has(c.id) && drag?.kind === "move" ? drag.dy : 0),
    w: c.w,
    h: heights[c.id] ?? DEFAULT_H,
  });
  const byId = new Map(board.cards.map((c) => [c.id, c]));
  const sel = new Set(selected);
  const one = selected.length === 1 ? selected[0]! : null;
  const selCard = one ? byId.get(one) : undefined;
  const selLink = one ? board.links.find((l) => l.id === one) : undefined;
  const selCards = selected.filter((id) => byId.has(id));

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
      {project.notes.length > 0 && (
        <optgroup label="Fichas do Mundo">
          {project.notes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title} ({KIND_LABEL[n.kind].one})
            </option>
          ))}
        </optgroup>
      )}
    </>
  );

  return (
    <div
      className={"plot" + (drag?.kind === "pan" && drag.moved ? " panning" : "")}
      ref={wrap}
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
        {board.cards.map((c) => {
          const r = rectOf(c);
          const doc = c.docId ? docs.get(c.docId) : undefined;
          const missing = c.docId && !doc;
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
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSelected([c.id]);
                setEditing(c.id);
              }}
            >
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
              {editing === c.id ? (
                <input
                  className="plot-card-edit"
                  autoFocus
                  defaultValue={c.title}
                  placeholder="Título do cartão"
                  aria-label="Título do cartão"
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    commit(updateCard(board, c.id, { title: e.currentTarget.value.slice(0, 200) }));
                    setEditing(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                    if (e.key === "Tab") {
                      e.preventDefault();
                      e.currentTarget.blur();
                      window.setTimeout(addChild, 0);
                    }
                  }}
                />
              ) : (
                <div className={"plot-card-title" + (c.title || doc ? "" : " empty")}>
                  {c.title || doc?.title || "Sem título"}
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
            const c = center();
            const card = newCard({ x: c.x - CARD_W / 2, y: c.y - 40 });
            if (card) setEditing(card.id);
          }}
        >
          <Icon name="plus" size={15} /> Cartão
        </button>
        <select
          className="plot-select"
          value=""
          aria-label="Adicionar cartão de uma cena ou ficha"
          onChange={(e) => e.target.value && addFromDoc(e.target.value)}
        >
          <option value="">Cena ou ficha…</option>
          {docOptions}
        </select>
        <button
          type="button"
          className="btn ghost sm"
          title="Um cartão por cena, em colunas por capítulo, ligados na ordem do livro"
          onClick={fromManuscript}
        >
          <Icon name="book" size={15} /> Montar com as cenas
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

      {(selCard || selLink || selCards.length > 1) && (
        <aside
          className="plot-inspector"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {selCard ? (
            <>
              <h3>Cartão</h3>
              <label>
                Título
                <input
                  value={selCard.title}
                  placeholder={selCard.docId ? docs.get(selCard.docId)?.title : "Sem título"}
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
              <label>
                Cena ou ficha ligada
                <select
                  value={selCard.docId ?? ""}
                  onChange={(e) =>
                    commit(updateCard(board, selCard.id, { docId: e.target.value || undefined }))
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
                  <button type="button" className="btn sm" onClick={() => openDoc(selCard.docId!)}>
                    Abrir texto
                  </button>
                )}
                <button type="button" className="btn ghost sm" onClick={addChild} title="Tab">
                  Novo ligado
                </button>
                <button type="button" className="btn ghost sm" onClick={duplicate} title="Ctrl+D">
                  Duplicar
                </button>
                <button
                  type="button"
                  className="btn ghost sm danger"
                  onClick={remove}
                  title="Delete"
                >
                  Excluir
                </button>
              </div>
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
                <button type="button" className="btn ghost sm danger" onClick={remove}>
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
                <button type="button" className="btn ghost sm danger" onClick={remove}>
                  Excluir
                </button>
              </div>
            </>
          )}
        </aside>
      )}
      <p className="plot-help">
        Arraste o fundo para mover · Ctrl + roda aproxima · Shift + arrastar seleciona vários ·
        Delete exclui
      </p>
    </div>
  );
}
