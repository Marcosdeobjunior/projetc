import { ALT_STOPS, RAIN_STOPS, TEMP_STOPS, type MapMode } from "../../world/worldRender";

const css = (stops: [number, [number, number, number]][], lo: number, hi: number) =>
  `linear-gradient(90deg, ${stops
    .map(([v, [r, g, b]]) => `rgb(${r} ${g} ${b}) ${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`)
    .join(", ")})`;

const LEGENDS: Partial<Record<MapMode, { title: string; bg: string; ticks: string[] }>> = {
  temperatura: {
    title: "Temperatura média",
    bg: css(TEMP_STOPS, -40, 36),
    ticks: ["−40 °C", "−10", "0", "10", "20", "36 °C"],
  },
  chuva: { title: "Chuva", bg: css(RAIN_STOPS, 0, 1), ticks: ["seco", "médio", "muito úmido"] },
  altitude: {
    title: "Altitude",
    bg: css(ALT_STOPS, 0, 1),
    ticks: ["nível do mar", "planaltos", "montanhas"],
  },
};

/** Legenda dos estilos de dados (temperatura, chuva, altitude). */
export function MapLegend({ mode }: { mode: MapMode }) {
  const l = LEGENDS[mode];
  if (!l) return null;
  return (
    <div className="wm-datalegend" aria-label={`Legenda: ${l.title}`}>
      <b>{l.title}</b>
      <span className="wm-datalegend-bar" style={{ background: l.bg }} />
      <span className="wm-datalegend-ticks">
        {l.ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </span>
    </div>
  );
}
