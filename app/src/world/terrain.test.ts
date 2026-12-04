import { describe, expect, it } from "vitest";
import { cellOf, COLS, DEFAULT_OPTIONS, deriveWorld, generateWorld, ROWS, SEA } from "./worldgen";
import { applyGlobal, paintTerrain, settleOnLand } from "./terrain";

/** Maior pedaço de terra com uma célula dada. */
function landAt(h: Uint8Array, start: number) {
  const seen = new Uint8Array(h.length);
  const q = [start];
  seen[start] = 1;
  for (let k = 0; k < q.length; k++) {
    const i = q[k]!;
    const x = i % COLS;
    const y = Math.floor(i / COLS);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ny = y + dy;
      if (ny < 0 || ny >= ROWS) continue;
      const j = ny * COLS + ((x + dx + COLS) % COLS);
      if (!seen[j] && h[j]! >= SEA) {
        seen[j] = 1;
        q.push(j);
      }
    }
  }
  return seen;
}

describe("editar terreno", () => {
  it("terra cria ilha, mar separa, montanha sobe, neve gela e lago forma lago", () => {
    const m = generateWorld({ ...DEFAULT_OPTIONS, seed: 61 });
    // Ilha no meio do oceano.
    const sea = m.heights.findIndex(
      (v, i) => v < SEA - 20 && Math.abs(Math.floor(i / COLS) - 90) < 20,
    );
    const sx = (sea % COLS) + 0.5;
    const sy = Math.floor(sea / COLS) + 0.5;
    let h = m.heights;
    for (let k = 0; k < 12; k++) h = paintTerrain(h, sx, sy, 4, "terra", 3);
    expect(h[sea]!).toBeGreaterThanOrEqual(SEA);
    // Um canal de mar corta a terra: as duas pontas deixam de estar ligadas.
    const b = m.burgs[0]!;
    const c = cellOf(b.x, b.y);
    let cut = m.heights;
    for (let y = 0; y < ROWS; y++)
      for (let k = 0; k < 6; k++) cut = paintTerrain(cut, b.x + 3, y + 0.5, 2, "mar", 3);
    const left = landAt(cut, c);
    const right = cellOf(b.x + 6, b.y);
    if (cut[right]! >= SEA) expect(left[right]).toBe(0);
    // Montanha e neve sobem; neve vira gelo no bioma.
    let mt = m.heights;
    for (let k = 0; k < 20; k++) mt = paintTerrain(mt, b.x, b.y, 3, "neve", 3);
    expect(mt[c]!).toBeGreaterThan(m.heights[c]!);
    const d = deriveWorld({ ...m, heights: mt });
    expect([11, 13]).toContain(d.biome[c]);
    // Lago: bacia fechada (em terra, longe das cidades) vira lago no deriveWorld.
    const spot = m.heights.findIndex((v, i) => {
      const x = (i % COLS) + 0.5;
      const y = Math.floor(i / COLS) + 0.5;
      return (
        v > SEA + 20 &&
        // longe do mar (uma bacia colada à costa vira enseada, não lago)
        [-5, 0, 5].every((dy) =>
          [-5, 0, 5].every(
            (dx) =>
              m.heights[(Math.floor(y) + dy) * COLS + ((Math.floor(x) + dx + COLS) % COLS)]! >= SEA,
          ),
        ) &&
        y > 40 &&
        y < 140 &&
        m.burgs.every((q) => Math.hypot(q.x - x, q.y - y) > 6)
      );
    });
    const lx = (spot % COLS) + 0.5;
    const ly = Math.floor(spot / COLS) + 0.5;
    let lk = m.heights;
    for (let k = 0; k < 8; k++) lk = paintTerrain(lk, lx, ly, 3, "lago", 3);
    const d2 = deriveWorld({ ...m, heights: lk });
    expect(d2.lake[spot]!).toBeGreaterThanOrEqual(0);
  }, 60000);

  it("cidades que ficaram no mar vão para a terra mais perto", () => {
    const m = generateWorld({ ...DEFAULT_OPTIONS, seed: 62 });
    const b = m.burgs[1]!;
    let h = m.heights;
    for (let k = 0; k < 10; k++) h = paintTerrain(h, b.x, b.y, 1.5, "mar", 3);
    const next = settleOnLand(m, h);
    const moved = next.burgs.find((x) => x.id === b.id);
    if (moved) expect(h[cellOf(moved.x, moved.y)]!).toBeGreaterThanOrEqual(SEA);
    for (const x of next.burgs) expect(h[cellOf(x.x, x.y)]!).toBeGreaterThanOrEqual(SEA);
  }, 60000);
});

describe("ferramentas novas de terreno", () => {
  const flat = () => {
    const h = new Uint8Array(COLS * ROWS).fill(SEA + 10);
    return h;
  };
  it("vulcão: cone com cratera no meio", () => {
    const h = paintTerrain(flat(), 100.5, 90.5, 8, "vulcao", 3);
    const center = h[90 * COLS + 100]!;
    const ring = h[90 * COLS + 103]!;
    expect(ring).toBeGreaterThan(SEA + 30);
    expect(center).toBeLessThan(ring);
  });
  it("ilha: terra nova no mar", () => {
    const sea = new Uint8Array(COLS * ROWS).fill(SEA - 20);
    const h = paintTerrain(sea, 100.5, 90.5, 6, "ilha", 3);
    expect(h[90 * COLS + 100]!).toBeGreaterThanOrEqual(SEA);
  });
  it("erosão gasta o pico e não afunda abaixo do mar", () => {
    const h = flat();
    h[90 * COLS + 100] = 240;
    const out = paintTerrain(h, 100.5, 90.5, 5, "erosao", 3);
    expect(out[90 * COLS + 100]!).toBeLessThan(240);
    for (let i = 0; i < out.length; i++)
      if (h[i]! >= SEA) expect(out[i]!).toBeGreaterThanOrEqual(SEA);
  });
  it("mar sobe e desce mudam a fração de terra", () => {
    const h = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < h.length; i++) h[i] = SEA - 20 + (i % 40);
    const land = (a: Uint8Array) => a.filter((v) => v >= SEA).length;
    expect(land(applyGlobal(h, "mar-sobe"))).toBeLessThan(land(h));
    expect(land(applyGlobal(h, "mar-desce"))).toBeGreaterThan(land(h));
  });
});

describe("pincel no globo (esfera)", () => {
  it("perto do polo pinta um círculo na superfície, também do outro lado do polo", () => {
    const h = new Uint8Array(COLS * ROWS).fill(SEA - 30);
    // Centro a 87°N, longitude 0 (coluna 180); raio de 6° passa por cima do polo.
    const out = paintTerrain(h, 180, 3, 6, "terra", 3, SEA + 8, true);
    const changed = (cx: number, cy: number) => out[cy * COLS + cx] !== h[cy * COLS + cx];
    expect(changed(180, 3)).toBe(true);
    // Mesma latitude, 40° de longitude de distância: ~2° de arco, dentro do pincel.
    expect(changed(220, 3)).toBe(true);
    // Do outro lado do polo (longitude 180°, a 88°N): ~5° de arco, ainda dentro.
    expect(changed(0, 2)).toBe(true);
    // Longe (80°N, mesmo meridiano): ~7° de arco, fora.
    expect(changed(180, 10)).toBe(false);
  });

  it("no plano o pincel continua um círculo na grade", () => {
    const h = new Uint8Array(COLS * ROWS).fill(SEA - 30);
    const out = paintTerrain(h, 180, 3, 6, "terra", 3);
    expect(out[3 * COLS + 220]).toBe(h[3 * COLS + 220]);
  });
});

describe("borda do pincel", () => {
  it("borda dura sobe mais perto da borda do que a suave", () => {
    const h = new Uint8Array(COLS * ROWS).fill(SEA + 20);
    const soft = paintTerrain(h, 100, 90, 10, "elevar", 2, undefined, false, 0);
    const hard = paintTerrain(h, 100, 90, 10, "elevar", 2, undefined, false, 1);
    const at = (a: Uint8Array, x: number) => a[90 * COLS + x]! - (SEA + 20);
    // No centro, os dois sobem o mesmo.
    expect(at(hard, 100)).toBe(at(soft, 100));
    // A 70% do raio, a dura ainda está com força cheia; a suave já caiu.
    expect(at(hard, 107)).toBe(at(hard, 100));
    expect(at(soft, 107)).toBeLessThan(at(hard, 107));
    // Fora do raio, nada muda.
    expect(at(hard, 111)).toBe(0);
  });
});
