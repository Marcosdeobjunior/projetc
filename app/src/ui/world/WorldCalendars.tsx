import { useState } from "react";
import { useApp, type Session } from "../../state/store";
import { useTimeline } from "../../state/timeline";
import { addNote, renameNote } from "../../manuscript/tree";
import { calendarSummary, dayToDate, formatDate, type CalendarDef } from "../../timeline/calendar";
import { CalendarEditor, PresetPicker } from "./CalendarEditor";
import { Icon } from "../common/Icon";

/*
 * Painel do calendário do mundo, ao lado da grade na vista Calendário da Linha
 * do tempo: configurar e ver ficam no mesmo lugar. Sem calendário, modelos
 * prontos (um clique); com calendários, escolher o que está em uso, renomear e
 * editar meses, semana, ano, feriados e estações. A ficha completa da nota
 * (imagens, anotações) continua a um clique.
 */
export function CalendarPanel({
  session,
  onOpenNote,
  startPicking = false,
}: {
  session: Session;
  /** Abre a ficha completa da nota do calendário. */
  onOpenNote(id: string): void;
  /** Abre já nos modelos (ex.: "Criar calendário…" na lista de datas). */
  startPicking?: boolean;
}) {
  const change = useApp((s) => s.change);
  const data = useTimeline((s) => s.data);
  const { setCalendar, setActiveCalendar } = useTimeline.getState();
  const notes = session.project.notes
    .filter((n) => n.kind === "calendarios")
    .sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
  const [chosen, setChosen] = useState<string | null>(null);
  const [picking, setPicking] = useState(startPicking);
  const [editing, setEditing] = useState(false);
  const current =
    notes.find((n) => n.id === chosen) ??
    notes.find((n) => n.id === data.activeCalendar) ??
    notes.find((n) => data.calendars[n.id]) ??
    notes[0];

  /** Cria a nota do calendário já com o modelo, e põe em uso. */
  const create = (def: CalendarDef, title: string) => {
    let id: string | null = null;
    void change(
      (p) => {
        const r = addNote(p, "calendarios", title);
        id = r.note.id;
        return r;
      },
      async () => {
        if (!id) return;
        await setCalendar(id, def);
        await setActiveCalendar(id);
        setChosen(id);
        setPicking(false);
      },
    );
  };
  const rename = (id: string, title: string) => {
    const t = title.trim();
    if (t) void change((p) => renameNote(p, id, t));
  };

  const def = current ? data.calendars[current.id] : undefined;
  const inUse = !!current && data.activeCalendar === current.id;
  const day1 = def ? dayToDate(def, 1) : null;

  return (
    <aside className="tl-cal-panel" aria-label="Calendário do mundo">
      <div className="tl-cal-panel-head">
        <h3>
          <Icon name="calendar" size={16} /> Calendário do mundo
        </h3>
        {notes.length > 0 && !picking && (
          <button
            type="button"
            className="link-btn"
            title="Criar outro calendário a partir de um modelo"
            onClick={() => setPicking(true)}
          >
            + Novo
          </button>
        )}
      </div>

      {notes.length === 0 || picking ? (
        <>
          <p className="muted small">
            {notes.length
              ? "Escolha um modelo para o novo calendário."
              : "Seu mundo conta os dias de outro jeito? Escolha um modelo; nomes, meses, semana e ano mudam à vontade depois."}
          </p>
          <PresetPicker onPick={create} />
          {picking && notes.length > 0 && (
            <button type="button" className="link-btn" onClick={() => setPicking(false)}>
              Cancelar
            </button>
          )}
        </>
      ) : (
        current && (
          <>
            <label className="tl-cal-field">
              <span>Datas da linha do tempo</span>
              <select
                className="tool-select"
                value={inUse ? current.id : ""}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v) setChosen(v);
                  void setActiveCalendar(v || null);
                }}
              >
                <option value="">Dia 1, Dia 2… (sem calendário)</option>
                {notes
                  .filter((n) => data.calendars[n.id])
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
              </select>
            </label>

            {notes.length > 1 && (
              <label className="tl-cal-field">
                <span>Editar</span>
                <select
                  className="tool-select"
                  value={current.id}
                  onChange={(e) => setChosen(e.target.value)}
                >
                  {notes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                      {data.calendars[n.id] ? "" : " (sem meses)"}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="tl-cal-card">
              <input
                key={current.id + current.title}
                className="wcal-name"
                aria-label="Nome do calendário"
                title="Clique para renomear"
                defaultValue={current.title}
                onBlur={(e) =>
                  e.target.value !== current.title && rename(current.id, e.target.value)
                }
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
              {def && day1 ? (
                <>
                  <p className="muted small">
                    {calendarSummary(def)}
                    {inUse && (
                      <span className="wcal-badge">
                        <Icon name="check" size={11} /> Em uso
                      </span>
                    )}
                  </p>
                  <p className="small">
                    O dia 1 da história é{" "}
                    <b>{(day1.weekday ? `${day1.weekday}, ` : "") + formatDate(def, day1)}</b>.
                  </p>
                  <div className="tl-cal-actions">
                    {!inUse && (
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => void setActiveCalendar(current.id)}
                      >
                        Usar na linha do tempo
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn ghost sm"
                      aria-expanded={editing}
                      onClick={() => setEditing((v) => !v)}
                    >
                      <Icon name="edit" size={13} />{" "}
                      {editing ? "Fechar edição" : "Meses, semana e feriados"}
                    </button>
                    <button
                      type="button"
                      className="link-btn"
                      title="Imagens, anotações e onde o calendário aparece no texto"
                      onClick={() => onOpenNote(current.id)}
                    >
                      Abrir ficha
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted small">
                    Este calendário ainda não tem meses. Escolha um modelo:
                  </p>
                  <PresetPicker onPick={(d) => void setCalendar(current.id, d)} />
                </>
              )}
            </div>

            {def && editing && <CalendarEditor noteId={current.id} embedded />}
          </>
        )
      )}
    </aside>
  );
}
