import { useEffect, useMemo, useRef, useState } from "react";
import { useApp, type Session } from "../state/store";
import type { Project } from "../manuscript/types";
import { buildGraph, type NodeType } from "../links/links";
import { KIND_LABEL } from "../links/context";
import { isDarkColor, mountGraph, NODE_STYLE, type View } from "./graphCanvas";
import { Icon } from "./Icon";

const TYPES: { type: NodeType; label: string }[] = [
  { type: "scene", label: "Cenas" },
  { type: "personagens", label: KIND_LABEL.personagens.many },
  { type: "lugares", label: KIND_LABEL.lugares.many },
  { type: "ideias", label: KIND_LABEL.ideias.many },
  { type: "calendarios", label: KIND_LABEL.calendarios.many },
  { type: "idiomas", label: KIND_LABEL.idiomas.many },
  { type: "organizacoes", label: KIND_LABEL.organizacoes.many },
];

/** Elo: grafo de conexões entre cenas e notas, cada texto é um ponto. */
export function GraphView({ session }: { session: Session }) {
  const openDoc = useApp((s) => s.openDoc);
  return (
    <Elo
      project={session.project}
      texts={session.texts}
      activeId={session.activeDocId}
      onOpen={openDoc}
    />
  );
}

/** O Elo de um projeto qualquer (também usado fora do espaço de trabalho). */
export function Elo({
  project,
  texts,
  activeId,
  onOpen: openDoc,
}: {
  project: Project;
  texts: Record<string, string>;
  activeId: string | null;
  onOpen(id: string): void;
}) {
  const [mentions, setMentions] = useState(true);
  const [hidden, setHidden] = useState<Set<NodeType>>(new Set());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  /** Posições anteriores, para o grafo não "pular" quando os filtros mudam. */
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const recenter = useRef<() => void>(() => undefined);

  const graph = useMemo(() => {
    const g = buildGraph(project, texts, { mentions });
    const nodes = g.nodes.filter((n) => !hidden.has(n.type));
    const ids = new Set(nodes.map((n) => n.id));
    return { nodes, edges: g.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) };
  }, [project, texts, mentions, hidden]);

  useEffect(() => {
    const g = mountGraph(canvasRef.current!, boxRef.current!, graph, {
      activeId,
      onOpen: openDoc,
      positions: positions.current,
      view: view.current,
    });
    recenter.current = g.recenter;
    return g.destroy;
  }, [graph, openDoc, activeId]);

  /** Quantos textos de cada tipo existem (antes dos filtros). */
  const counts = useMemo(() => {
    const m = new Map<NodeType, number>();
    for (const n of buildGraph(project, texts, { mentions: false }).nodes)
      m.set(n.type, (m.get(n.type) ?? 0) + 1);
    return m;
  }, [project, texts]);
  /** Tema escuro? (as cores da legenda acompanham as do Elo) */
  const [dark, setDark] = useState(true);
  useEffect(() => {
    const read = () =>
      setDark(
        isDarkColor(
          getComputedStyle(boxRef.current ?? document.body).backgroundColor ||
            getComputedStyle(document.body).backgroundColor,
        ),
      );
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette"],
    });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", read);
    return () => {
      mo.disconnect();
      mq.removeEventListener("change", read);
    };
  }, []);

  const toggle = (t: NodeType) =>
    setHidden((s) => {
      const n = new Set(s);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });

  return (
    <div className="graph">
      <div className="graph-tools" role="toolbar" aria-label="Filtros do Elo">
        {TYPES.map((t) => {
          const st = NODE_STYLE[t.type];
          return (
            <button
              key={t.type}
              type="button"
              className={"chip" + (counts.get(t.type) ? "" : " empty")}
              aria-pressed={!hidden.has(t.type)}
              title={
                hidden.has(t.type)
                  ? `Mostrar ${t.label.toLowerCase()}`
                  : `Esconder ${t.label.toLowerCase()}`
              }
              onClick={() => toggle(t.type)}
            >
              <i
                className={`elo-shape ${st.shape}`}
                style={{ background: dark ? st.dark : st.light }}
                aria-hidden="true"
              />
              {t.label}
              <small className="chip-count">{counts.get(t.type) ?? 0}</small>
            </button>
          );
        })}
        <label className="chip check">
          <input
            type="checkbox"
            checked={mentions}
            onChange={(e) => setMentions(e.target.checked)}
          />
          Menções automáticas
        </label>
        <button type="button" className="chip graph-center" onClick={() => recenter.current()}>
          <Icon name="graph" size={14} /> Centralizar
        </button>
      </div>

      <div ref={boxRef} className="graph-canvas">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Elo com ${graph.nodes.length} textos e ${graph.edges.length} conexões`}
        />
        {graph.edges.length === 0 && (
          <div className="graph-empty">
            <p>Ainda não há conexões.</p>
            <p className="muted">
              Escreva <b>[[Nome]]</b> em uma cena para ligar a outro texto, ou crie uma nota com um
              nome que aparece nas cenas (um personagem, um lugar).
            </p>
          </div>
        )}
      </div>

      <p className="graph-hint">
        Clique em um ponto para abrir · arraste para mover · role para dar zoom · linhas tracejadas
        são menções automáticas
      </p>

      {/* Alternativa em texto para leitores de tela. */}
      <ul className="sr-only">
        {graph.nodes.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => openDoc(n.id)}>
              {n.title}: {n.degree} {n.degree === 1 ? "conexão" : "conexões"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
