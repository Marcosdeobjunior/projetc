import { describe, expect, it } from "vitest";
import { ean13Modules, normalizeIsbn } from "./isbn";

describe("ISBN", () => {
  it("aceita ISBN-13 com hífens e confere o dígito", () => {
    expect(normalizeIsbn("978-85-359-0277-8")).toBe("9788535902778");
    expect(normalizeIsbn("978-85-359-0277-7")).toBeNull();
  });

  it("converte ISBN-10 para 13", () => {
    expect(normalizeIsbn("ISBN 85-359-0277-5")).toBe("9788535902778");
    expect(normalizeIsbn("0-306-40615-2")).toBe("9780306406157");
  });

  it("gera os 95 módulos do EAN-13", () => {
    const m = ean13Modules("9780306406157");
    expect(m).toHaveLength(95);
    expect(m.startsWith("101")).toBe(true);
    expect(m.slice(45, 50)).toBe("01010");
    // 1º dígito 9 → paridade LGGLGL; 2º dígito 7 em L.
    expect(m.slice(3, 10)).toBe("0111011");
  });
});
