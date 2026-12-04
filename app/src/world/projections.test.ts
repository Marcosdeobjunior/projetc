import { describe, expect, it } from "vitest";
import { extent, forward, makeInverse, project, PROJECTIONS } from "./projections";

describe("projeções de atlas", () => {
  for (const { value: p } of PROJECTIONS) {
    it(`${p}: ida e volta da latitude e da longitude`, () => {
      const inv = makeInverse(p);
      for (const lat of [-75, -40, -5, 0, 12, 33, 61, 80]) {
        const [x, y] = project(p, lat, 120);
        const r = inv(y)!;
        expect(r.lat).toBeCloseTo(lat, 1);
        expect(x / r.k / (Math.PI / 180)).toBeCloseTo(120, 0);
      }
    });
    it(`${p}: mapa mais largo que alto, polos dentro`, () => {
      const e = extent(p);
      expect(e.w / e.h).toBeGreaterThan(1.6);
      expect(e.w / e.h).toBeLessThan(2.2);
      expect(makeInverse(p)(e.h * 1.01)).toBeNull();
      expect(forward(p, 90).k).toBeLessThan(forward(p, 0).k);
    });
  }
  it("Mollweide é uma elipse 2:1", () => {
    const e = extent("mollweide");
    expect(e.w / e.h).toBeCloseTo(2, 3);
  });
});
