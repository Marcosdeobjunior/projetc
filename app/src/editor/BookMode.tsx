import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Editor } from "@tiptap/react";
import type { Session } from "../state/store";
import { registerFlush, serial } from "../state/writes";
import {
  DEFAULT_DESIGN,
  FONTS,
  TRIM,
  loadDesign,
  saveDesign,
  type BookDesign,
  type FontId,
  type LayoutDesign,
  type TrimSize,
} from "../book/design";
import { Icon } from "../ui/Icon";

/*
 * Modo "Página do livro" do editor: o texto é escrito direto nas páginas do
 * livro, já diagramado com o projeto gráfico (formato, fonte, corpo,
 * entrelinha, margens, capitular). O texto corre em colunas do tamanho da
 * mancha, uma por página, e as páginas ficam duas a duas lado a lado. Os
 * ajustes de diagramação ficam num painel ao lado e valem na hora (são os
 * mesmos de Configurações → Diagramação, gravados no projeto).
 */

const PX_PER_MM = 96 / 25.4;

/** O projeto gráfico do livro, lido e gravado (com atraso curto) no projeto. */
export function useBookDesign(session: Session) {
  const [design, setDesign] = useState<BookDesign | null>(null);
  const pending = useRef<(() => Promise<unknown>) | null>(null);
  useEffect(() => {
    void serial(() => loadDesign(session.fs)).then(setDesign);
  }, [session.fs]);
  useEffect(() => {
    const unregister = registerFlush(async () => {
      const p = pending.current;
      pending.current = null;
      await p?.();
    });
    return () => {
      unregister();
      const p = pending.current;
      pending.current = null;
      void p?.();
    };
  }, []);
  const update = (patch: Partial<LayoutDesign>) =>
    setDesign((d) => {
      if (!d) return d;
      const next = { ...d, layout: { ...d.layout, ...patch } };
      const save = () => serial(() => saveDesign(session.fs, next));
      pending.current = save;
      window.setTimeout(() => {
        if (pending.current === save) {
          pending.current = null;
          void save();
        }
      }, 500);
      return next;
    });
  return { layout: design?.layout ?? DEFAULT_DESIGN.layout, ready: !!design, update };
}

/**
 * Zoom em que a abertura (duas páginas) cabe inteira na área do editor.
 * `setting` 0 = ajustar sozinho; outro valor = escolhido pelo escritor.
 */
export function useBookZoom(
  el: React.RefObject<HTMLElement | null>,
  l: LayoutDesign,
  setting: number,
  active: boolean,
) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const node = el.current;
    if (!node || !active) return;
    const ro = new ResizeObserver(() => setBox({ w: node.clientWidth, h: node.clientHeight }));
    ro.observe(node);
    return () => ro.disconnect();
  }, [el, active]);
  if (setting > 0) return setting;
  if (!box.w || !box.h) return 1;
  const t = TRIM[l.trim];
  const byH = (box.h - 64) / (t.h * PX_PER_MM);
  const byW = (box.w - 64) / (2 * t.w * PX_PER_MM);
  return Math.max(0.4, Math.min(1.6, byH, byW));
}

/** Medidas da página em pixels, com o zoom. */
export function bookGeometry(l: LayoutDesign, zoom: number) {
  const t = TRIM[l.trim];
  const mm = PX_PER_MM * zoom;
  // As margens de dentro e de fora viram uma média: assim as páginas se encostam
  // duas a duas como no livro aberto (o texto corre em colunas iguais).
  const side = ((l.marginInner + l.marginOuter) / 2) * mm;
  const textW = (t.w - l.marginInner - l.marginOuter) * mm;
  const textH = (t.h - l.marginTop - l.marginBottom) * mm;
  return {
    pageW: t.w * mm,
    pageH: t.h * mm,
    textW,
    textH,
    side,
    top: l.marginTop * mm,
    gap: side * 2,
    fontPx: l.size * (96 / 72) * zoom,
  };
}

/** Variáveis de estilo do texto e das colunas no modo livro. */
export function bookVars(l: LayoutDesign, zoom: number): CSSProperties {
  const g = bookGeometry(l, zoom);
  return {
    "--prose-font": FONTS[l.font].css,
    "--prose-size": `${g.fontPx}px`,
    "--prose-line": String(l.leading),
    "--prose-letter": "0em",
    "--prose-word": "0em",
    "--prose-indent": "1.4em",
    "--bk-textw": `${g.textW}px`,
    "--bk-texth": `${g.textH}px`,
    "--bk-gap": `${g.gap}px`,
    "--bk-side": `${g.side}px`,
    "--bk-top": `${g.top}px`,
    "--bk-pagew": `${g.textW + g.gap}px`,
    "--bk-pageh": `${g.pageH}px`,
  } as CSSProperties;
}

/**
 * As folhas atrás do texto: uma por coluna, duas a duas (com a sombra da
 * costura no meio da abertura), com o número da página embaixo. Conta as
 * colunas pela largura do texto e acompanha cada mudança.
 */
export function BookSheets({
  editor,
  layout,
  zoom,
  title,
}: {
  editor: Editor | null;
  layout: LayoutDesign;
  zoom: number;
  title: string;
}) {
  const [pages, setPages] = useState(1);
  const g = bookGeometry(layout, zoom);
  const step = g.textW + g.gap;
  useLayoutEffect(() => {
    const dom = editor?.view.dom as HTMLElement | undefined;
    if (!dom) return;
    const count = () => setPages(Math.max(1, Math.round((dom.scrollWidth + g.gap) / step)));
    count();
    const ro = new ResizeObserver(count);
    ro.observe(dom);
    editor!.on("update", count);
    return () => {
      ro.disconnect();
      editor!.off("update", count);
    };
  }, [editor, step, g.gap]);
  // Sempre um número par de páginas: a última abertura fica completa.
  const n = pages + (pages % 2);
  return (
    <div className="bk-sheets" aria-hidden="true" style={{ width: n * step }}>
      {Array.from({ length: n }, (_, i) => (
        <div
          key={i}
          className={"bk-sheet " + (i % 2 ? "right" : "left")}
          style={{ left: i * step, width: step, height: g.pageH }}
        >
          {layout.runningHeads && i > 0 && (
            <span className="bk-head" style={{ top: g.top / 2.6, fontSize: g.fontPx * 0.78 }}>
              {title}
            </span>
          )}
          {i < pages && (
            <span
              className="bk-folio"
              style={{
                bottom: (layout.marginBottom * PX_PER_MM * zoom) / 2.8,
                fontSize: g.fontPx * 0.8,
              }}
            >
              {i + 1}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Painel com os ajustes de diagramação, ao lado das páginas. */
export function BookLayoutPanel({
  layout,
  update,
  zoom,
  auto,
  onZoom,
  onClose,
}: {
  layout: LayoutDesign;
  update(patch: Partial<LayoutDesign>): void;
  zoom: number;
  /** Zoom automático (abertura inteira na tela)? */
  auto: boolean;
  onZoom(z: number): void;
  onClose(): void;
}) {
  const num = (
    label: string,
    key: "size" | "leading" | "marginTop" | "marginBottom" | "marginInner" | "marginOuter",
    min: number,
    max: number,
    step: number,
    unit: string,
  ) => (
    <label className="bk-field">
      <span>{label}</span>
      <span className="bk-stepper">
        <button
          type="button"
          aria-label={`Diminuir ${label.toLowerCase()}`}
          onClick={() => update({ [key]: Math.max(min, +(layout[key] - step).toFixed(2)) })}
        >
          −
        </button>
        <b>
          {String(layout[key]).replace(".", ",")} {unit}
        </b>
        <button
          type="button"
          aria-label={`Aumentar ${label.toLowerCase()}`}
          onClick={() => update({ [key]: Math.min(max, +(layout[key] + step).toFixed(2)) })}
        >
          +
        </button>
      </span>
    </label>
  );
  return (
    <aside className="bk-panel" aria-label="Diagramação">
      <header>
        <Icon name="book" size={15} />
        <b>Diagramação</b>
        <button
          type="button"
          className="icon-btn sm"
          aria-label="Esconder o painel de diagramação"
          title="Esconder o painel"
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </button>
      </header>
      <p className="muted small">
        Você escreve direto nas páginas do livro. Os ajustes valem na hora para o livro todo
        (exportação e impressão também).
      </p>
      <label className="bk-field">
        <span>Formato</span>
        <select
          className="tool-select"
          value={layout.trim}
          onChange={(e) => update({ trim: e.target.value as TrimSize })}
        >
          {(Object.keys(TRIM) as TrimSize[]).map((k) => (
            <option key={k} value={k}>
              {TRIM[k].label}
            </option>
          ))}
        </select>
      </label>
      <label className="bk-field">
        <span>Fonte</span>
        <select
          className="tool-select"
          value={layout.font}
          onChange={(e) => update({ font: e.target.value as FontId })}
        >
          {(Object.keys(FONTS) as FontId[]).map((k) => (
            <option key={k} value={k}>
              {FONTS[k].label}
            </option>
          ))}
        </select>
      </label>
      {num("Corpo", "size", 8, 16, 0.5, "pt")}
      {num("Entrelinha", "leading", 1, 2.2, 0.05, "×")}
      <h4>Margens</h4>
      {num("Superior", "marginTop", 5, 40, 1, "mm")}
      {num("Inferior", "marginBottom", 5, 40, 1, "mm")}
      {num("Interna", "marginInner", 5, 40, 1, "mm")}
      {num("Externa", "marginOuter", 5, 40, 1, "mm")}
      <label className="bk-check">
        <input
          type="checkbox"
          checked={layout.dropCap}
          onChange={(e) => update({ dropCap: e.target.checked })}
        />
        Capitular no começo
      </label>
      <label className="bk-check">
        <input
          type="checkbox"
          checked={layout.runningHeads}
          onChange={(e) => update({ runningHeads: e.target.checked })}
        />
        Título no alto das páginas
      </label>
      <h4>Tamanho na tela</h4>
      <label className="bk-check">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => onZoom(e.target.checked ? 0 : zoom)}
        />
        Ajustar à tela (abertura inteira)
      </label>
      <span className="bk-stepper wide">
        <button
          type="button"
          aria-label="Diminuir"
          onClick={() => onZoom(Math.max(0.5, zoom - 0.1))}
        >
          −
        </button>
        <b>{Math.round(zoom * 100)}%</b>
        <button type="button" aria-label="Aumentar" onClick={() => onZoom(Math.min(2, zoom + 0.1))}>
          +
        </button>
      </span>
    </aside>
  );
}
