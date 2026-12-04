import { useState } from "react";
import { dateToDay, dayToDate, formatDate, type CalendarDef } from "../../timeline/calendar";

/** "15 de Brumal de 412" com o calendário do mundo, ou "Dia 12" sem ele. */
export function formatStoryDay(day: number, calendar?: CalendarDef) {
  return calendar ? formatDate(calendar, dayToDate(calendar, day)) : `Dia ${day}`;
}

/**
 * Escolhe um dia da história: dia, mês e ano no calendário do mundo (o que a linha do
 * tempo usa) ou, sem calendário, o número do dia. Grava ao sair do campo.
 */
export function StoryDateInput({
  day,
  calendar,
  onChange,
  canClear = true,
}: {
  day: number | null;
  calendar?: CalendarDef;
  onChange(day: number | null): void;
  canClear?: boolean;
}) {
  if (day === null)
    return (
      <button type="button" className="btn ghost sm" onClick={() => onChange(1)}>
        Definir data
      </button>
    );
  return (
    <div className="plot-date">
      {calendar ? (
        <CalendarFields key={day} day={day} calendar={calendar} onChange={onChange} />
      ) : (
        <span className="plot-date-row">
          Dia
          <NumberField key={day} value={day} label="Dia da história" onCommit={onChange} />
        </span>
      )}
      {canClear && (
        <button type="button" className="btn ghost sm" onClick={() => onChange(null)}>
          Sem data
        </button>
      )}
    </div>
  );
}

function CalendarFields({
  day,
  calendar,
  onChange,
}: {
  day: number;
  calendar: CalendarDef;
  onChange(day: number): void;
}) {
  const [d, setD] = useState(() => dayToDate(calendar, day));
  const commit = (next: { year: number; month: number; day: number }) => {
    const max = calendar.months[next.month]!.days;
    const fixed = { ...next, day: Math.min(max, Math.max(1, next.day)) };
    setD({ ...d, ...fixed });
    const n = dateToDay(calendar, fixed);
    if (n !== day) onChange(n);
  };
  return (
    <span className="plot-date-row">
      <NumberField
        value={d.day}
        label="Dia do mês"
        onCommit={(v) => v !== null && commit({ ...d, day: v })}
      />
      de
      <select
        value={d.month}
        aria-label="Mês"
        onChange={(e) => commit({ ...d, month: Number(e.target.value) })}
      >
        {calendar.months.map((m, i) => (
          <option key={i} value={i}>
            {m.name}
          </option>
        ))}
      </select>
      de
      <NumberField
        value={d.year}
        label="Ano"
        wide
        onCommit={(v) => v !== null && commit({ ...d, year: v })}
      />
      {calendar.yearSuffix.trim() && <small>{calendar.yearSuffix.trim()}</small>}
    </span>
  );
}

function NumberField({
  value,
  label,
  wide,
  onCommit,
}: {
  value: number;
  label: string;
  wide?: boolean;
  onCommit(v: number | null): void;
}) {
  return (
    <input
      className={"plot-date-num" + (wide ? " wide" : "")}
      inputMode="numeric"
      aria-label={label}
      title={label}
      defaultValue={value}
      onBlur={(e) => {
        const n = Number(e.target.value.trim());
        if (!e.target.value.trim() || !Number.isInteger(n) || Math.abs(n) > 1e9) {
          e.target.value = String(value);
          return;
        }
        if (n !== value) onCommit(n);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}
