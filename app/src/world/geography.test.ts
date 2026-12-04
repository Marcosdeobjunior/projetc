import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS, deriveWorld, generateWorld, SEA } from "./worldgen";
import { deriveGeography, FEATURE_KINDS } from "./geography";
import { deriveSociety } from "./society";

describe("formações geográficas", () => {
  const m = generateWorld({ ...DEFAULT_OPTIONS, seed: 3 });
  const d = deriveWorld(m);
  let k = 0;
  const g = deriveGeography(m, d, () => `N${k++}`);

  it("acha relevo, desertos e formas do litoral", () => {
    const kinds = new Set(g.features.map((f) => f.kind));
    for (const kind of [
      "cordilheira",
      "deserto",
      "peninsula",
      "golfo",
      "baia",
      "estreito",
    ] as const)
      expect(kinds.has(kind)).toBe(true);
    for (const f of g.features) {
      expect(f.name).toMatch(/\S/);
      expect(f.legend.length).toBeGreaterThan(20);
      expect(f.kind in FEATURE_KINDS).toBe(true);
    }
  });

  it("água é água e terra é terra", () => {
    g.featureAt.forEach((fi, c) => {
      if (fi < 0) return;
      const f = g.features[fi]!;
      expect(!!d.land[c]).toBe(!FEATURE_KINDS[f.kind].water);
    });
  });

  it("vulcões em terra, nos arcos junto ao mar ou em ilhas no oceano", () => {
    expect(g.volcanoes.length).toBeGreaterThan(0);
    for (const v of g.volcanoes) expect(m.heights[v.cell]!).toBeGreaterThanOrEqual(SEA);
    const s = deriveSociety(m, d);
    expect(s.markers.some((mk) => mk.type === "vulcao")).toBe(true);
    // Os nomes das formações não mexem nos nomes dos marcadores (calculados de novo).
    expect(deriveSociety(m, d).markers.map((x) => x.name)).toEqual(s.markers.map((x) => x.name));
  });
});
