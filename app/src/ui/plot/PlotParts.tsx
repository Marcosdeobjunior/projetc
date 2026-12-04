import { useEffect, useRef, useState } from "react";
import { NOTE_KINDS, type NoteKind } from "../../manuscript/types";
import { CARD_COLORS, type CardColor, type CardType, type LinkStyle } from "../../plot/board";
import { Icon } from "../common/Icon";
import { attachmentUrl } from "../../editor/attachments";

/*
 * Peças do Enredo fora do quadro: nomes e cores dos tipos, a imagem do cartão,
 * o menu do botão direito e o círculo de opções em volta do mouse.
 */
export const COLOR_LABEL: Record<CardColor, string> = {
  padrao: "Neutro",
  amarelo: "Amarelo",
  vermelho: "Vermelho",
  verde: "Verde",
  azul: "Azul",
  roxo: "Roxo",
};
export const STYLE_LABEL: Record<LinkStyle, string> = {
  seta: "Seta",
  linha: "Linha",
  dupla: "Seta dupla",
  tracejada: "Tracejada",
};
/** Nome de cada tipo de cartão. */
export const TYPE_LABEL: Record<CardType, string> = {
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
export const TYPE_COLOR: Record<CardType, CardColor> = {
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
export const QUICK_TYPES: CardType[] = [
  "livre",
  "personagens",
  "lugares",
  "organizacoes",
  "capitulo",
  "cena",
  "acontecimento",
  "ideias",
];
export const isNoteKind = (t: CardType): t is NoteKind =>
  (NOTE_KINDS as readonly string[]).includes(t);

/** Imagem de anexos/ carregada como blob: (ou nada, se o arquivo não existe). */
export function CardImage({ src }: { src: string }) {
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

export type Menu = {
  x: number;
  y: number;
  target: { kind: "card" | "link"; id: string } | { kind: "bg"; at: { x: number; y: number } };
};

/** Cor inicial do cartão de cada tipo de ficha. */
export const KIND_COLOR: Record<NoteKind, CardColor> = {
  personagens: "vermelho",
  lugares: "verde",
  organizacoes: "azul",
  ideias: "amarelo",
  calendarios: "roxo",
  idiomas: "roxo",
};

export interface MenuItem {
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

export const TYPE_ICON: Record<CardType, string> = {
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
export interface RadialItem {
  key: string;
  label: string;
  icon: string;
  color: CardColor;
}

/** Botões em círculo em volta do mouse: só ícones; o nome aparece ao passar o mouse. */
export function Radial({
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

export const TYPE_ITEMS: RadialItem[] = QUICK_TYPES.map((t) => ({
  key: t,
  label: TYPE_LABEL[t],
  icon: TYPE_ICON[t],
  color: TYPE_COLOR[t],
}));

/** Ações do botão direito no fundo do quadro. */
export const BG_ITEMS: RadialItem[] = [
  { key: "new", label: "Novo cartão aqui", icon: "plus", color: "azul" },
  { key: "picker", label: "Personagem, lugar, data…", icon: "person", color: "verde" },
  { key: "group", label: "Novo grupo aqui", icon: "folder", color: "padrao" },
  { key: "byDate", label: "Ordenar por data", icon: "calendar", color: "amarelo" },
  { key: "fit", label: "Ver tudo", icon: "expand", color: "roxo" },
];

/** Menu do botão direito do quadro (cartão, ligação ou fundo). */
export function PlotMenu({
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
