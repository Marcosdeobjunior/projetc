import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS, deriveWorld, generateWorld } from "./worldgen";
import { bakePixels, polarCell } from "./worldRender";

describe("bakePixels em faixas", () => {
  it("as faixas juntas dão a mesma imagem do trecho inteiro", () => {
    const map = generateWorld({ ...DEFAULT_OPTIONS, seed: 11 });
    const d = deriveWorld(map);
    const res = 12;
    const region = { x: 350, y: 40, w: 20, h: 3 };
    const whole = bakePixels(map, d, "satelite", true, res, undefined, region);
    expect(whole.W).toBe(240);
    expect(whole.H).toBe(36);
    // Como o `bakeAsync` divide: faixas de linhas, a mesma largura.
    const parts: Uint8ClampedArray[] = [];
    for (let y0 = 0; y0 < whole.H; y0 += 7) {
      const bh = Math.min(7, whole.H - y0);
      const band = bakePixels(map, d, "satelite", true, res, undefined, {
        ...region,
        y: region.y + y0 / res,
        h: bh / res,
      });
      expect(band.W).toBe(whole.W);
      expect(band.H).toBe(bh);
      parts.push(band.data);
    }
    const joined = new Uint8ClampedArray(whole.data.length);
    let at = 0;
    for (const p of parts) {
      joined.set(p, at);
      at += p.length;
    }
    expect(joined).toEqual(whole.data);
  });
});

describe("disco polar", () => {
  it("o centro da imagem é o polo e a borda fica a `rad` dele", () => {
    const cell = polarCell({ pole: 1, rad: (10 * Math.PI) / 180, n: 100 });
    const [, yc] = cell(49.5, 49.5);
    expect(yc).toBeCloseTo(0, 3);
    // Borda direita (u = 1): 10° do polo norte, longitude 0 (x = 180).
    const [xe, ye] = cell(99.5, 49.5);
    expect(ye).toBeCloseTo(10, 1);
    expect(xe).toBeCloseTo(180, 1);
    const south = polarCell({ pole: -1, rad: (10 * Math.PI) / 180, n: 100 });
    expect(south(99.5, 49.5)[1]).toBeCloseTo(170, 1);
  });
  it("as faixas do disco juntas dão a imagem inteira", () => {
    const map = generateWorld({ ...DEFAULT_OPTIONS, seed: 5 });
    const d = deriveWorld(map);
    const spec = { pole: -1 as const, rad: 0.2, n: 24 };
    const whole = bakePixels(map, d, "satelite", true, 30, undefined, undefined, {
      ...spec,
      row0: 0,
      rows: 24,
    });
    const top = bakePixels(map, d, "satelite", true, 30, undefined, undefined, {
      ...spec,
      row0: 0,
      rows: 10,
    });
    const rest = bakePixels(map, d, "satelite", true, 30, undefined, undefined, {
      ...spec,
      row0: 10,
      rows: 14,
    });
    expect(whole.W).toBe(24);
    expect(whole.H).toBe(24);
    const joined = new Uint8ClampedArray(whole.data.length);
    joined.set(top.data, 0);
    joined.set(rest.data, top.data.length);
    expect(joined).toEqual(whole.data);
  });
});
