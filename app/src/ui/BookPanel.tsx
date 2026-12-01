import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Session } from "../state/store";
import { flushAll } from "../state/writes";
import { pageBox, prepareMiniBook, type MiniBook } from "../book/miniBook";
import { TRIM } from "../book/design";
import { PageView, paginate, type BookLayout } from "./BookScene";
import { Icon } from "./Icon";

/*
 * O livro diagramado ao lado do editor, em páginas duplas (verso à esquerda,
 * frente à direita, como o livro aberto). Usa o mesmo projeto gráfico da
 * Diagramação (formato, fonte, margens, capitular, cabeçalhos) e se refaz
 * sozinho pouco depois de cada pausa na escrita: folha de rosto, sumário,
 * capítulos abrindo em página nova e números de página saem automaticamente.
 */

const PX_PER_MM = 96 / 25.4;
const GAP = 22; // espaço entre as aberturas
const PAD = 20;

export function BookPanel({
  session,
  sceneId,
  full,
  onFull,
  onClose,
}: {
  /** Só o livro (o editor some e as páginas ficam em tamanho de leitura). */
  full: boolean;
  onFull(full: boolean): void;
  session: Session;
  /** Cena aberta no editor: o livro mostra a abertura em que o capítulo dela começa. */
  sceneId: string;
  onClose(): void;
}) {
  const [book, setBook] = useState<{ mini: MiniBook; layout: BookLayout } | null>(null);
  const [busy, setBusy] = useState(true);
  const [width, setWidth] = useState(0);
  const [scroll, setScroll] = useState(0);
  const [viewH, setViewH] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const followed = useRef<string | null>(null);

  // Refaz a diagramação um pouco depois da última mudança (texto ou estrutura).
  useEffect(() => {
    let dead = false;
    const t = window.setTimeout(async () => {
      setBusy(true);
      try {
        await flushAll();
        const mini = await prepareMiniBook(session.fs);
        if (dead) return;
        setBook({ mini, layout: paginate(mini) });
      } finally {
        if (!dead) setBusy(false);
      }
    }, 1200);
    return () => {
      dead = true;
      window.clearTimeout(t);
    };
  }, [session.fs, session.texts, session.project]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      setViewH(el.clientHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geom = useMemo(() => {
    if (!book || width < 50) return null;
    const b = pageBox(book.mini.layout);
    // Página no máximo um pouco maior que o tamanho real; centralizada se sobrar espaço.
    const pageW = Math.max(60, Math.min((width - PAD * 2) / 2, b.w * PX_PER_MM * 1.15));
    const scale = pageW / (b.w * PX_PER_MM);
    const pageH = b.h * PX_PER_MM * scale;
    const spreads = Math.ceil((book.layout.pages + 1) / 2);
    const left = Math.max(PAD, (width - pageW * 2) / 2);
    return { pageW, pageH, scale, spreads, rowH: pageH + GAP + 18, left };
  }, [book, width]);

  // Página em que começa o capítulo da cena aberta.
  const chapterPage = useMemo(() => {
    if (!book) return null;
    const ci = session.project.chapters.findIndex((c) => c.scenes.some((s) => s.id === sceneId));
    return ci < 0 ? null : (book.layout.partStart[ci + 1] ?? null);
  }, [book, session.project.chapters, sceneId]);

  // Ao abrir (ou trocar de cena), leva até a abertura do capítulo.
  useEffect(() => {
    const el = box.current;
    if (!el || !geom || chapterPage === null) return;
    const key = `${sceneId}:${full ? "full" : "side"}`;
    if (followed.current === key) return;
    followed.current = key;
    const spread = Math.floor((chapterPage + 1) / 2);
    el.scrollTo({ top: Math.max(0, spread * geom.rowH - 12) });
  }, [geom, chapterPage, sceneId, full]);

  const visible = useMemo(() => {
    if (!geom) return [] as number[];
    const first = Math.max(0, Math.floor(scroll / geom.rowH) - 1);
    const last = Math.min(geom.spreads - 1, Math.ceil((scroll + viewH) / geom.rowH) + 1);
    const out: number[] = [];
    for (let s = first; s <= last; s++) out.push(s);
    return out;
  }, [geom, scroll, viewH]);

  const l = book?.mini.layout;
  const pages = book?.layout.pages ?? 0;
  const props =
    book && geom
      ? {
          book: book.mini,
          layout: book.layout,
          scale: geom.scale,
          width: geom.pageW,
          height: geom.pageH,
          pages,
        }
      : null;

  return (
    <aside className={"book-panel" + (full ? " full" : "")} aria-label="Livro diagramado">
      {book && <style>{book.mini.css}</style>}
      <header className="book-panel-head">
        <Icon name="book" size={15} />
        <div className="book-panel-title">
          <b>Livro diagramado</b>
          <small className="muted">
            {book
              ? `${pages} ${pages === 1 ? "página" : "páginas"} · ${l ? TRIM[l.trim].label : ""}`
              : "Diagramando…"}
            {book && busy && " · atualizando…"}
          </small>
        </div>
        <div className="segmented wide book-panel-mode" role="radiogroup" aria-label="Como mostrar">
          <button type="button" role="radio" aria-checked={!full} onClick={() => onFull(false)}>
            Ao lado do texto
          </button>
          <button type="button" role="radio" aria-checked={full} onClick={() => onFull(true)}>
            Só o livro
          </button>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          aria-label="Fechar o livro diagramado"
          title="Fechar"
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </button>
      </header>
      <div
        ref={box}
        className="book-panel-scroll"
        onScroll={(e) => setScroll((e.target as HTMLDivElement).scrollTop)}
      >
        {geom && props ? (
          <div className="book-panel-track" style={{ height: geom.spreads * geom.rowH }}>
            {visible.map((s) => {
              const left = s * 2 - 1;
              const right = s * 2;
              const here = chapterPage !== null && (left === chapterPage || right === chapterPage);
              return (
                <div
                  key={s}
                  className={"book-spread" + (here ? " here" : "")}
                  style={{
                    top: s * geom.rowH,
                    left: geom.left,
                    width: geom.pageW * 2,
                    height: geom.pageH,
                  }}
                >
                  <div className="book-slot" style={{ width: geom.pageW, height: geom.pageH }}>
                    {left >= 0 && <PageView index={left} {...props} />}
                  </div>
                  <div className="book-slot" style={{ width: geom.pageW, height: geom.pageH }}>
                    {right < pages && <PageView index={right} {...props} />}
                  </div>
                  <span className="book-spread-label">
                    {left < 0 ? "1" : right < pages ? `${left + 1}–${right + 1}` : `${left + 1}`}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted small book-panel-wait">Diagramando o livro…</p>
        )}
      </div>
      <p className="book-panel-foot muted small">
        Formato, fonte, margens e capitular vêm de Configurações → Diagramação.
      </p>
    </aside>
  );
}
