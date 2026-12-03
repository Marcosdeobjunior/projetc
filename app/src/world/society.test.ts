import { describe, expect, it } from "vitest";
import {
  cellOf,
  COLS,
  DEFAULT_OPTIONS,
  deriveWorld,
  generateWorld,
  parseWorld,
  serializeWorld,
} from "./worldgen";
import { deriveSociety } from "./society";
import { generateVillage } from "./village";
import { insidePoly } from "./geom";

describe("hidrologia", () => {
  it("lagos ficam em depressões, têm saída ou são salgados, e nenhuma cidade fica dentro", () => {
    let lakes = 0;
    for (const seed of [11, 12]) {
      const m = generateWorld({ ...DEFAULT_OPTIONS, seed });
      const d = deriveWorld(m);
      lakes += d.lakes.length;
      for (const lk of d.lakes) {
        expect(lk.name).toMatch(/^Lago /);
        for (const c of lk.cells) {
          expect(d.land[c]).toBe(0);
          expect(d.lake[c]).toBe(d.lakes.indexOf(lk));
        }
        // Lago com saída deságua num rio ou noutra água; o salgado não transborda.
        if (lk.salty) expect(lk.name).toMatch(/Salgado/);
      }
      for (const b of m.burgs) expect(d.land[cellOf(b.x, b.y)]).toBe(1);
      // A água quase nunca sobe: o rio desce (só atravessa, raramente, uma
      // depressão rasa ou uma que não virou lago por ter cidade dentro).
      let steps = 0;
      let up = 0;
      for (const r of d.rivers)
        for (let k = 1; k < r.cells.length; k++) {
          steps++;
          if (d.eff[r.cells[k]!]! > d.eff[r.cells[k - 1]!]! + 2) up++;
        }
      expect(up / Math.max(1, steps)).toBeLessThan(0.01);
    }
    expect(lakes).toBeGreaterThan(3);
  }, 60000);

  it("na prévia da vila o rio termina dentro da água (sem atravessar o mar)", () => {
    for (const [coast, river] of [
      [0, 0.3],
      [Math.PI / 2, 1.2],
      [Math.PI, Math.PI - 0.4],
    ] as const) {
      const m = generateVillage({
        seed: 5,
        size: "vila",
        road: true,
        river: true,
        fields: true,
        geo: { seed: 9, coast, river, roads: [2] },
      });
      const pts = m.river!.points;
      expect(insidePoly(pts[0]!, m.sea!.poly)).toBe(false);
      expect(insidePoly(pts[pts.length - 1]!, m.sea!.poly)).toBe(true);
      // Só a ponta final entra na água.
      expect(pts.slice(0, -1).filter((p) => insidePoly(p, m.sea!.poly)).length).toBeLessThan(2);
    }
  });
});

describe("sociedade", () => {
  it("províncias dentro dos estados, religiões e marcadores", () => {
    const m = generateWorld({ ...DEFAULT_OPTIONS, seed: 21 });
    const d = deriveWorld(m);
    const s = deriveSociety(m, d);
    expect(s.provinces.length).toBeGreaterThanOrEqual(m.states.length);
    for (let i = 0; i < COLS * 180; i++) {
      const p = s.province[i]!;
      if (p >= 0) expect(s.provinces[p]!.state).toBe(d.owner[i]);
      else expect(d.owner[i]).toBe(-1);
    }
    // Cada estado tem uma província real, sediada na capital.
    for (const st of m.states)
      if (s.provinces.some((p) => m.states[p.state] === st))
        expect(s.provinces.some((p) => p.seat === st.capital)).toBe(true);
    expect(s.religions.some((r) => r.type === "Folclórica")).toBe(true);
    expect(s.religions.some((r) => r.type === "Organizada")).toBe(true);
    expect(s.markers.length).toBeGreaterThan(10);
    for (const mk of s.markers) expect(mk.name && mk.legend).toBeTruthy();
    // Determinístico.
    expect(deriveSociety(m, d).markers.map((x) => x.name)).toEqual(s.markers.map((x) => x.name));
  }, 60000);
});

describe("nomes trocados pelo autor", () => {
  it("formações, rios, lagos, províncias e religiões usam o nome escolhido e ele é salvo", () => {
    const m = generateWorld({ ...DEFAULT_OPTIONS, seed: 21 });
    const d = deriveWorld(m);
    const s0 = deriveSociety(m, d);
    const feat = s0.names.find((t) => t.kind === "Península" || t.kind === "Golfo")!;
    const river = s0.names.find((t) => t.kind === "Rio")!;
    const prov = s0.names.find((t) => t.kind === "Província")!;
    expect(feat && river && prov).toBeTruthy();
    const names = {
      [feat.generated]: "Ponta do Autor",
      [river.generated]: "Rio do Autor",
      [prov.generated]: "Província do Autor",
    };
    const s1 = deriveSociety({ ...m, names }, d);
    expect(s1.geography.features.some((f) => f.name === "Ponta do Autor")).toBe(true);
    expect([...s1.geography.riverNames.values()]).toContain("Rio do Autor");
    expect(s1.provinces.some((p) => p.name === "Província do Autor")).toBe(true);
    // A lista guarda o nome gerado, para poder voltar a ele.
    expect(s1.names.find((t) => t.name === "Rio do Autor")?.generated).toBe(river.generated);
    // Sem os nomes, volta tudo ao gerado (o cache das formações não foi alterado).
    expect(deriveSociety(m, d).geography.features.some((f) => f.name === "Ponta do Autor")).toBe(
      false,
    );
    expect(parseWorld(serializeWorld({ ...m, names }))?.names).toEqual(names);
  });
});
