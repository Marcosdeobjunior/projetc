import { describe, expect, it } from "vitest";
import { DEFAULT_DESIGN, colophonText } from "../book/design";
import { backMatterHtml, frontPages, titlePageHtml } from "./html";

const book = { title: "O Livro", author: "Ana", chapters: [], images: new Map(), words: 0 };

describe("pré e pós-texto", () => {
  it("créditos com edição, ISBN e ficha; dedicatória e epígrafe em páginas próprias", () => {
    const l = {
      ...DEFAULT_DESIGN.layout,
      edition: "1ª edição, 2026",
      isbn: "978-85-359-0277-8",
      catalog: "B869.3\nAna. O Livro <teste>",
      dedication: "Para minha mãe.",
      epigraph: "Navegar é preciso.",
      epigraphSource: "Fernando Pessoa",
    };
    const html = titlePageHtml(book, true, l);
    expect(html).toContain("1ª edição, 2026");
    expect(html).toContain("ISBN 978-85-359-0277-8");
    expect(html).toContain("&lt;teste&gt;");
    expect(html).toContain('<section class="dedication"><p>Para minha mãe.</p></section>');
    expect(html).toContain('<p class="source">Fernando Pessoa</p>');
    expect(frontPages(l, true)).toBe(5);
    expect(frontPages(DEFAULT_DESIGN.layout, true)).toBe(3);
  });

  it("agradecimentos e colofão só quando pedidos", () => {
    expect(backMatterHtml(DEFAULT_DESIGN.layout, "x")).toBe("");
    const l = { ...DEFAULT_DESIGN.layout, acknowledgments: "A todos.", colophon: true };
    const html = backMatterHtml(l, colophonText(l, 2026));
    expect(html).toContain("<h2>Agradecimentos</h2><p>A todos.</p>");
    expect(html).toContain(
      "composto em Garamond, corpo 11,5/16,7, e impresso em papel pólen 80 g em 2026",
    );
  });
});
