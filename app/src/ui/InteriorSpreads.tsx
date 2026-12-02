import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Session } from "../state/store";
import { flushAll } from "../state/writes";
import type { LayoutDesign } from "../book/design";
import { pageBox, prepareMiniBook, withLayout, type MiniBook } from "../book/miniBook";
import type { ImageSize } from "../book/preflight";
import { PageView, paginate, type BookLayout } from "./BookScene";
import { Icon } from "./Icon";

/*
 * Prévia do miolo paginado de verdade, em páginas duplas (verso à esquerda,
 * frente à direita): folha de rosto, créditos, sumário, aberturas de
 * capítulo, cabeços e fólios com o projeto gráfico atual. Cada ajuste refaz a
 * paginação (o texto é lido uma vez; só o CSS muda).
 */

const PX_PER_MM = 96 / 25.4;

export interface Interior {
  mini: MiniBook;
  layout: BookLayout;
}

/**
 * O miolo paginado com o projeto gráfico atual: lê o texto (de novo só quando
 * o projeto ou os textos mudam) e refaz a paginação pouco depois de cada
 * ajuste. Dá o número real de páginas (para a lombada) e as imagens do miolo.
 */
export function useInterior(session: Session, layout: LayoutDesign) {
  const [base, setBase] = useState<MiniBook | null>(null);
  const [book, setBook] = useState<Interior | null>(null);
  const [images, setImages] = useState<ImageSize[]>([]);

  useEffect(() => {
    let dead = false;
    void flushAll()
      .then(() => prepareMiniBook(session.fs))
      .then(async (b) => {
        if (dead) return;
        setBase(b);
        // Tamanho real de cada imagem do miolo (para a verificação).
        const found = [
          ...b.html.matchAll(
            /<figure([^>]*)><img(?: width="\d+" height="\d+")? src="([^"]+)" alt="([^"]*)"/g,
          ),
        ];
        const sizes = await Promise.all(
          found.map(async ([, figure, src, alt]) => {
            const img = new Image();
            img.src = src!;
            const ok = await img.decode().then(
              () => true,
              () => false,
            );
            // O alt vem escapado do HTML do livro: volta ao texto (o React escapa de novo).
            const name = (alt ?? "")
              .replace(/&quot;/g, '"')
              .replace(/&lt;/g, "<")
              .replace(/&gt;/g, ">")
              .replace(/&amp;/g, "&");
            const width = /img-page/.test(figure ?? "")
              ? "page"
              : (/width:(\d+)%/.exec(figure ?? "")?.[1] ?? "");
            const size: ImageSize = {
              name: name || "imagem",
              w: img.naturalWidth,
              h: img.naturalHeight,
              width,
            };
            return ok ? size : null;
          }),
        );
        if (!dead) setImages(sizes.filter((x): x is ImageSize => !!x));
      });
    return () => {
      dead = true;
    };
  }, [session.fs, session.project, session.texts]);

  useEffect(() => {
    if (!base) return;
    let dead = false;
    const t = window.setTimeout(() => {
      void withLayout(base, layout).then((mini) => {
        if (!dead) setBook({ mini, layout: paginate(mini) });
      });
    }, 250);
    return () => {
      dead = true;
      window.clearTimeout(t);
    };
  }, [base, layout]);

  return { book, images };
}

export function InteriorSpreads({
  book,
  chapterTitles,
}: {
  book: Interior | null;
  chapterTitles: string[];
}) {
  const [spread, setSpread] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pages = book?.layout.pages ?? 0;
  const spreads = Math.ceil((pages + 1) / 2);
  const shown = Math.min(spread, Math.max(0, spreads - 1));

  const geom = useMemo(() => {
    if (!book || size.w < 50) return null;
    const b = pageBox(book.mini.layout);
    const scale = Math.min(
      (size.w - 32) / 2 / (b.w * PX_PER_MM),
      (size.h - 24) / (b.h * PX_PER_MM),
      1.6,
    );
    return { w: b.w * PX_PER_MM * scale, h: b.h * PX_PER_MM * scale, scale };
  }, [book, size]);

  // Aberturas de capítulo, para pular direto.
  const chapters = useMemo(() => {
    if (!book) return [];
    return book.layout.partStart.slice(1).map((p, i) => ({
      page: p,
      title: chapterTitles[i] ?? `Capítulo ${i + 1}`,
    }));
  }, [book, chapterTitles]);

  const left = shown * 2 - 1;
  const right = shown * 2;
  const props =
    book && geom
      ? {
          book: book.mini,
          layout: book.layout,
          scale: geom.scale,
          width: geom.w,
          height: geom.h,
          pages,
        }
      : null;

  return (
    <div className="interior-spreads">
      {book && <style>{book.mini.css}</style>}
      <div className="interior-stage" ref={box}>
        {props && geom ? (
          <div className="interior-spread" style={{ width: geom.w * 2, height: geom.h }}>
            <div className="interior-slot" style={{ width: geom.w, height: geom.h }}>
              {left >= 0 && <PageView index={left} {...props} />}
            </div>
            <div className="interior-slot" style={{ width: geom.w, height: geom.h }}>
              {right < pages && <PageView index={right} {...props} />}
            </div>
          </div>
        ) : (
          <p className="muted">Paginando o miolo…</p>
        )}
      </div>
      <div className="interior-nav">
        <button
          type="button"
          className="icon-btn"
          aria-label="Páginas anteriores"
          disabled={shown === 0}
          onClick={() => setSpread(Math.max(0, shown - 1))}
        >
          <Icon name="prev" size={14} />
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, spreads - 1)}
          value={shown}
          aria-label="Ir para as páginas"
          onChange={(e) => setSpread(Number(e.target.value))}
        />
        <button
          type="button"
          className="icon-btn"
          aria-label="Próximas páginas"
          disabled={shown >= spreads - 1}
          onClick={() => setSpread(Math.min(spreads - 1, shown + 1))}
        >
          <Icon name="next" size={14} />
        </button>
        <span className="interior-count">
          {pages
            ? `${left < 0 ? 1 : left + 1}${right < pages && left >= 0 ? `–${right + 1}` : ""} de ${pages}`
            : ""}
        </span>
        {chapters.length > 0 && (
          <select
            className="tool-select"
            aria-label="Ir para o capítulo"
            value=""
            onChange={(e) => setSpread(Math.floor((Number(e.target.value) + 1) / 2))}
          >
            <option value="">Ir para o capítulo…</option>
            {chapters.map((c) => (
              <option key={c.page} value={c.page}>
                {c.title} (p. {c.page + 1})
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
