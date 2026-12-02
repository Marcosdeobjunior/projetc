import { describe, expect, it } from "vitest";
import { DEFAULT_DESIGN, sanitizeDesign } from "./design";
import { applyTemplate, currentTemplate, TEMPLATES } from "./templates";

describe("modelos de miolo", () => {
  it("o padrão é o Clássico", () => {
    expect(currentTemplate(DEFAULT_DESIGN.layout)?.id).toBe("classico");
  });

  it("aplicar troca o desenho e guarda os textos, o formato e o papel", () => {
    const l = { ...DEFAULT_DESIGN.layout, dedication: "Para A.", trim: "16x23" as const };
    const out = applyTemplate(l, TEMPLATES[3]!);
    expect(currentTemplate(out)?.id).toBe("infantil");
    expect(out.dedication).toBe("Para A.");
    expect(out.trim).toBe("16x23");
  });

  it("todo modelo passa pela validação do livro.json", () => {
    for (const t of TEMPLATES) {
      const layout = applyTemplate(DEFAULT_DESIGN.layout, t);
      expect(sanitizeDesign({ ...DEFAULT_DESIGN, layout }).layout).toEqual(layout);
    }
  });
});
