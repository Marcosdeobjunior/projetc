import { describe, expect, it } from "vitest";
import { DEFAULT_DESIGN, type BookDesign } from "./design";
import { interiorDpi, minInnerMargin, preflight, type PreflightInput } from "./preflight";

const base = (patch: Partial<PreflightInput> = {}, d: Partial<BookDesign["layout"]> = {}) =>
  preflight({
    design: {
      ...DEFAULT_DESIGN,
      layout: { ...DEFAULT_DESIGN.layout, ...d },
      cover: { ...DEFAULT_DESIGN.cover, synopsis: "Uma história.", barcode: false },
    },
    pages: 240,
    counted: 240,
    spineMm: 16,
    author: "Ana",
    coverImages: {},
    interiorImages: [],
    ...patch,
  });

describe("preflight", () => {
  it("não reclama de um projeto comum", () => {
    expect(base().filter((i) => i.level === "problema")).toEqual([]);
  });

  it("aponta margem interna pequena para o número de páginas", () => {
    expect(minInnerMargin(400)).toBe(19);
    const issues = base({ pages: 400, counted: 400 }, { marginInner: 14 });
    expect(issues.some((i) => i.text.includes("medianiz"))).toBe(true);
  });

  it("aponta imagem de capa com resolução baixa", () => {
    const d = {
      ...DEFAULT_DESIGN,
      cover: { ...DEFAULT_DESIGN.cover, image: "anexos/c.jpg", synopsis: "x" },
    };
    const issues = preflight({
      design: d,
      pages: 240,
      counted: 240,
      spineMm: 16,
      author: "Ana",
      coverImages: { image: { name: "c.jpg", w: 800, h: 1200 } },
      interiorImages: [],
    });
    expect(issues[0]?.text).toContain("resolução baixa");
  });

  it("calcula a resolução de uma imagem do miolo no tamanho em que entra", () => {
    // 3000 px reduzidos para 100 mm: ~762 dpi; 300 px em tamanho natural: 96 dpi.
    expect(interiorDpi({ name: "a", w: 3000, h: 2000 }, 100, 150)).toBe(762);
    expect(interiorDpi({ name: "b", w: 300, h: 200 }, 100, 150)).toBe(96);
    // Escolhida a 100% (100 mm), 1200 px: ~305 dpi; página inteira 14×21 com 1000×1500 px: ~181 dpi.
    expect(interiorDpi({ name: "c", w: 1200, h: 800, width: "100" }, 100, 150)).toBe(305);
    expect(
      interiorDpi({ name: "d", w: 1000, h: 1500, width: "page" }, 100, 150, { w: 140, h: 210 }),
    ).toBe(181);
  });

  it("avisa quando o número de páginas informado não bate com o miolo", () => {
    const issues = base({ pages: 100, counted: 180 }, { pages: 100 });
    expect(issues.some((i) => i.text.includes("diferente do miolo"))).toBe(true);
  });

  it("confere o ISBN", () => {
    const bad = base({}, { isbn: "978-85-359-0277-7" });
    expect(bad.some((i) => i.text.includes("não é válido"))).toBe(true);
    expect(base({}, { isbn: "978-85-359-0277-8" }).filter((i) => i.level === "problema")).toEqual(
      [],
    );
  });
});
