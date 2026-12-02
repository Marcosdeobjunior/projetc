import { describe, expect, it } from "vitest";
import { COLS, ROWS } from "./worldgen";
import { areaKm2, distanceKm, pathKm, travelTime } from "./measure";

const K = 111.32;
const pt = (lat: number, lon: number): [number, number] => [
  ((lon + 180) / 360) * COLS,
  ((90 - lat) / 180) * ROWS,
];

describe("régua do mapa", () => {
  it("mede 1° no equador como ~111 km e o meio planeta como ~20 000 km", () => {
    expect(distanceKm(pt(0, 0), pt(0, 1), K)).toBeCloseTo(111.32, 0);
    expect(distanceKm(pt(0, -90), pt(0, 90), K)).toBeCloseTo(20038, -2);
  });
  it("encurta a distância perto dos polos (círculo máximo)", () => {
    expect(distanceKm(pt(60, 0), pt(60, 10), K)).toBeLessThan(560);
    expect(pathKm([pt(0, 0), pt(0, 1), pt(0, 2)], K)).toBeCloseTo(222.6, 0);
  });
  it("calcula a área de um quadrado de 1° no equador (~12 400 km²)", () => {
    const a = areaKm2([pt(0, 0), pt(0, 1), pt(-1, 1), pt(-1, 0)], K);
    expect(a).toBeGreaterThan(12000);
    expect(a).toBeLessThan(12800);
  });
  it("dá o tempo de viagem por dia ou por hora", () => {
    expect(travelTime(300, { perDay: 30 })).toBe("10 dias");
    expect(travelTime(20, { perDay: 30 })).toBe("menos de 1 dia");
    expect(travelTime(120, { perHour: 80 })).toBe("1 h 30 min");
  });
});
