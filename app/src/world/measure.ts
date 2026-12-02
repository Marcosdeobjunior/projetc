/*
 * Régua do mapa: distância por círculo máximo (o caminho mais curto sobre a
 * esfera), área de um polígono na esfera e tempo de viagem por meio de
 * transporte. Pontos em células do mapa (x de 0 a COLS, y de 0 a ROWS).
 */
import { COLS, ROWS, type Era } from "./worldgen";

type Pt = [number, number];
const RAD = Math.PI / 180;

/** Latitude e longitude (radianos) de um ponto do mapa. */
function latLon([x, y]: Pt): [number, number] {
  return [(90 - (y / ROWS) * 180) * RAD, ((x / COLS) * 360 - 180) * RAD];
}

/** Raio do planeta (km), a partir de quantos km vale uma célula no equador. */
export const planetRadius = (kmCell: number) => (kmCell * COLS) / (2 * Math.PI);

/** Distância (km) pelo círculo máximo entre dois pontos. */
export function distanceKm(a: Pt, b: Pt, kmCell: number): number {
  const [la1, lo1] = latLon(a);
  const [la2, lo2] = latLon(b);
  const h =
    Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 2 * planetRadius(kmCell) * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Comprimento (km) de uma linha com vários pontos. */
export function pathKm(pts: Pt[], kmCell: number): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += distanceKm(pts[i - 1]!, pts[i]!, kmCell);
  return d;
}

/** Área (km²) do polígono fechado pelos pontos, sobre a esfera. */
export function areaKm2(pts: Pt[], kmCell: number): number {
  if (pts.length < 3) return 0;
  const R = planetRadius(kmCell);
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [la1, lo1] = latLon(pts[i]!);
    const [la2, lo2] = latLon(pts[(i + 1) % pts.length]!);
    sum += (lo2 - lo1) * (2 + Math.sin(la1) + Math.sin(la2));
  }
  return Math.abs((sum * R * R) / 2);
}

/** Meios de transporte (por época): velocidade em km por dia de viagem ou por hora. */
export const TRAVEL: Record<Era, { label: string; perDay?: number; perHour?: number }[]> = {
  fantasia: [
    { label: "A pé", perDay: 30 },
    { label: "A cavalo", perDay: 60 },
    { label: "De carroça", perDay: 35 },
    { label: "Navio a vela", perDay: 150 },
  ],
  atual: [
    { label: "A pé", perDay: 30 },
    { label: "De carro", perHour: 80 },
    { label: "De navio", perHour: 35 },
    { label: "De avião", perHour: 800 },
  ],
};

/** Tempo de viagem legível ("3 dias", "5 h 20 min", "~2 meses"). */
export function travelTime(km: number, mode: { perDay?: number; perHour?: number }): string {
  if (mode.perHour) {
    const h = km / mode.perHour;
    if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
    if (h < 48) {
      const m = Math.round((h % 1) * 60);
      return `${Math.floor(h)} h${m ? ` ${m} min` : ""}`;
    }
    return `${Math.round(h / 24)} dias`;
  }
  const d = km / mode.perDay!;
  if (d < 1) return "menos de 1 dia";
  if (d < 1.5) return "1 dia";
  if (d < 60) return `${Math.round(d)} dias`;
  return `~${Math.round(d / 30)} meses`;
}

/** Número com separador de milhar e unidade (km ou km²). */
export const fmtKm = (v: number, unit = "km") =>
  `${(v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString("pt-BR")} ${unit}`;
