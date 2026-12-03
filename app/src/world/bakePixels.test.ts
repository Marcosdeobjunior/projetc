import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS, deriveWorld, generateWorld } from "./worldgen";
import { bakePixels } from "./worldRender";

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
