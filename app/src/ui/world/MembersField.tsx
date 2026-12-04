import { useEffect, useRef, useState } from "react";
import type { Note, NoteKind, Project } from "../../manuscript/types";
import { noteImages } from "../../manuscript/tree";
import { refList } from "../../manuscript/fields";
import { attachmentUrl } from "../../editor/attachments";
import { DOC_ICON, KIND_LABEL } from "../../links/context";
import { Icon } from "../common/Icon";

/** Imagem principal de uma nota (URL blob:), ou null. */
function useNoteImage(note: Note): string | null {
  const src = noteImages(note)[0];
  const [loaded, setLoaded] = useState<{ src: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    void attachmentUrl(src).then((url) => alive && setLoaded({ src, url }));
    return () => {
      alive = false;
    };
  }, [src]);
  return src && loaded?.src === src ? loaded.url : null;
}

function Avatar({ note, size }: { note: Note; size: "sm" | "lg" }) {
  const url = useNoteImage(note);
  return (
    <span className={`mem-avatar ${size}`} aria-hidden>
      {url ? (
        <img src={url} alt="" />
      ) : (
        <Icon name={DOC_ICON[note.kind]} size={size === "sm" ? 13 : 30} />
      )}
    </span>
  );
}

/** Algumas linhas da ficha para o cartão que aparece ao passar o mouse. */
function facts(note: Note, project: Project): [string, string][] {
  const f = note.fields ?? {};
  const title = (id?: string) => (id ? project.notes.find((n) => n.id === id)?.title : undefined);
  const rows: [string, string | undefined][] = [
    ["Papel", f.papel],
    ["Nome completo", f.nomeCompleto],
    ["Idade", f.idade],
    ["Onde vive", title(f.local)],
    ["Ocupação", f.ocupacao],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]).slice(0, 4);
}

/**
 * Campo de várias referências (ex.: membros de uma organização): uma lista de
 * nomes, com um cartão de detalhes ao passar o mouse; "Adicionar" abre um
 * carrossel com todas as notas do tipo para marcar e desmarcar.
 */
export function MembersField({
  id,
  label,
  kind,
  value,
  project,
  self,
  onChange,
  onOpenNote,
}: {
  id: string;
  label: string;
  kind: NoteKind;
  value: string;
  project: Project;
  /** A própria nota (não entra na lista). */
  self: string;
  onChange(value: string): void;
  onOpenNote?(id: string): void;
}) {
  const [picking, setPicking] = useState(false);
  const ids = refList(value);
  const byId = new Map(project.notes.map((n) => [n.id, n]));
  const members = ids.map((i) => byId.get(i)).filter((n): n is Note => !!n && n.kind === kind);
  const all = project.notes
    .filter((n) => n.kind === kind && n.id !== self)
    .sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
  const save = (next: string[]) => onChange(next.join(","));
  const toggle = (nid: string) =>
    save(ids.includes(nid) ? ids.filter((x) => x !== nid) : [...ids, nid]);
  const many = KIND_LABEL[kind].many.toLowerCase();

  return (
    <div className="mem-field">
      {members.length === 0 ? (
        <p className="mem-empty">Nenhum ainda.</p>
      ) : (
        <ul className="mem-list" aria-label={label}>
          {members.map((m) => {
            const popId = `${id}-pop-${m.id}`;
            const rows = facts(m, project);
            return (
              <li key={m.id} className="mem-item">
                <button
                  type="button"
                  className="mem-name"
                  aria-describedby={popId}
                  title={onOpenNote ? `Abrir a ficha de ${m.title}` : undefined}
                  onClick={() => onOpenNote?.(m.id)}
                >
                  <Avatar note={m} size="sm" />
                  {m.title}
                </button>
                <button
                  type="button"
                  className="mem-remove"
                  aria-label={`Tirar ${m.title}`}
                  title={`Tirar ${m.title}`}
                  onClick={() => toggle(m.id)}
                >
                  <Icon name="close" size={12} />
                </button>
                <div id={popId} role="tooltip" className="mem-pop">
                  <Avatar note={m} size="lg" />
                  <div className="mem-pop-text">
                    <b>{m.title}</b>
                    {rows.length ? (
                      <dl>
                        {rows.map(([k, v]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <small>Ficha ainda sem detalhes.</small>
                    )}
                    {onOpenNote && (
                      <small className="mem-pop-hint">Clique para abrir a ficha</small>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <button
        id={id}
        type="button"
        className="btn ghost sm mem-add"
        aria-expanded={picking}
        onClick={() => setPicking((v) => !v)}
      >
        <Icon name={picking ? "close" : "plus"} size={13} /> {picking ? "Fechar" : "Adicionar"}
      </button>
      {picking && (
        <Carousel
          notes={all}
          chosen={ids}
          empty={`Crie ${many} no Mundo para escolher aqui.`}
          onToggle={toggle}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

function Carousel({
  notes,
  chosen,
  empty,
  onToggle,
  onClose,
}: {
  notes: Note[];
  chosen: string[];
  empty: string;
  onToggle(id: string): void;
  onClose(): void;
}) {
  const track = useRef<HTMLUListElement>(null);
  const scroll = (dir: number) =>
    track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div
      className="mem-carousel"
      role="group"
      aria-label="Escolher"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="mem-carousel-head">
        <span>Clique para marcar ou desmarcar ({chosen.length} escolhidos)</span>
        <div className="mem-carousel-nav">
          <button
            type="button"
            className="icon-btn"
            aria-label="Anteriores"
            onClick={() => scroll(-1)}
          >
            <Icon name="chevron-left" size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Próximos"
            onClick={() => scroll(1)}
          >
            <Icon name="chevron" size={16} />
          </button>
        </div>
      </div>
      {notes.length === 0 ? (
        <p className="mem-empty">{empty}</p>
      ) : (
        <ul ref={track} className="mem-track">
          {notes.map((n) => {
            const on = chosen.includes(n.id);
            return (
              <li key={n.id}>
                <button
                  type="button"
                  className="mem-card"
                  aria-pressed={on}
                  onClick={() => onToggle(n.id)}
                >
                  <Avatar note={n} size="lg" />
                  <b>{n.title}</b>
                  <small>{n.fields?.papel || " "}</small>
                  {on && (
                    <span className="mem-check" aria-hidden>
                      <Icon name="check" size={13} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
