import { describe, expect, it } from "vitest";
import {
  DEFAULT_OPTIONS,
  deriveWorld,
  generateWorld,
  parseWorld,
  serializeWorld,
} from "./worldgen";
import { bakeKey } from "./hiCache";
import { excluded } from "../sync/engine";
import type { BakeInput } from "./bakeAsync";

describe("fundo nítido guardado", () => {
  const map = generateWorld({ ...DEFAULT_OPTIONS, seed: 3 });
  const d = deriveWorld(map);
  const input = (o: Partial<BakeInput> = {}): BakeInput => ({
    map,
    d,
    mode: "satelite",
    states: true,
    texture: 1,
    ...o,
  });

  it("a chave é a mesma para o mesmo mapa e muda com o que muda a imagem", () => {
    const k = bakeKey(input());
    expect(bakeKey(input())).toBe(k);
    expect(bakeKey(input({ d: deriveWorld(map) }))).toBe(k);
    expect(bakeKey(input({ mode: "relevo" }))).not.toBe(k);
    expect(bakeKey(input({ texture: 2 }))).not.toBe(k);
    expect(bakeKey(input({ states: false }))).not.toBe(k);
    const h = new Uint8Array(map.heights);
    h[90 * 360 + 10] = (h[90 * 360 + 10]! + 40) % 255;
    expect(bakeKey(input({ d: deriveWorld({ ...map, heights: h }) }))).not.toBe(k);
    const recolored = {
      ...map,
      states: map.states.map((s, i) => (i ? s : { ...s, color: "#123456" })),
    };
    // No satélite a cor dos estados não aparece: a chave não muda; no político, muda.
    expect(bakeKey(input({ map: recolored }))).toBe(k);
    expect(bakeKey(input({ map: recolored, mode: "politico" }))).not.toBe(
      bakeKey(input({ mode: "politico" })),
    );
  });

  it("a pasta de cache não vai para o Drive", () => {
    expect(excluded(".talia/cache/mapa-nitido-satelite.img")).toBe(true);
    expect(excluded(".talia/mapa-mundi.json")).toBe(false);
  });
});

describe("vistas salvas", () => {
  it("vão e voltam no arquivo do mapa, e o que é inválido fica de fora", () => {
    const map = generateWorld({ ...DEFAULT_OPTIONS, seed: 4 });
    const views = [
      { name: "Político limpo", mode: "politico", layers: { rios: false, grade: true } },
    ];
    const back = parseWorld(serializeWorld({ ...map, views }));
    expect(back?.views).toEqual(views);
    const raw = JSON.parse(serializeWorld(map)) as Record<string, unknown>;
    raw.views = [
      { name: "", mode: "x" },
      { name: "Ok", mode: "relevo", layers: { rios: "sim" } },
      7,
    ];
    expect(parseWorld(JSON.stringify(raw))?.views).toEqual([
      { name: "Ok", mode: "relevo", layers: {} },
    ]);
  });
});
