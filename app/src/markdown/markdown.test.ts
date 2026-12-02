import { describe, expect, it } from "vitest";
import { toMarkdown, toPlainText } from "./serialize";
import { parseMarkdown, splitFrontmatter } from "./parse";
import type { PMNode } from "./types";

const p = (...content: PMNode[]): PMNode => ({ type: "paragraph", content });
const t = (text: string, ...marks: string[]): PMNode =>
  marks.length
    ? { type: "text", text, marks: marks.map((type) => ({ type })) }
    : { type: "text", text };
const doc = (...content: PMNode[]): PMNode => ({ type: "doc", content });

describe("toMarkdown", () => {
  it("escreve parágrafos separados por linha em branco", () => {
    expect(toMarkdown(doc(p(t("Primeiro.")), p(t("Segundo."))))).toBe("Primeiro.\n\nSegundo.\n");
  });

  it("põe os espaços fora das marcações", () => {
    expect(toMarkdown(doc(p(t("Ela disse "), t("não ", "italic"), t("e saiu."))))).toBe(
      "Ela disse *não* e saiu.\n",
    );
  });

  it("guarda o alinhamento como comentário invisível antes do bloco", () => {
    const md =
      "<!-- alinhar: centro -->\n# Parte um\n\nTexto normal.\n\n<!-- alinhar: justificado -->\nTexto justificado.\n\n> <!-- alinhar: direita -->\n> Assinado, o pai.\n";
    const doc = parseMarkdown(md);
    const [h, p1, p2, q] = doc.content!;
    expect(h!.attrs).toMatchObject({ level: 1, textAlign: "center" });
    expect(p1!.attrs?.textAlign).toBeUndefined();
    expect(p2!.attrs?.textAlign).toBe("justify");
    expect(q!.content![0]!.attrs?.textAlign).toBe("right");
    expect(toMarkdown(doc)).toBe(md);
    // O comentário não vira texto.
    expect(toPlainText(doc)).not.toContain("alinhar");
  });

  it("mantém listas com itens recuados (aninhadas)", () => {
    const md = "- Personagens\n  - Helena\n  - Lucas\n- Lugares\n";
    const doc = parseMarkdown(md);
    const outer = doc.content![0]!;
    expect(outer.type).toBe("bulletList");
    const inner = outer.content![0]!.content!.find((n) => n.type === "bulletList");
    expect(inner?.content).toHaveLength(2);
    expect(toMarkdown(doc)).toBe(md);
  });

  it("mantém marcações aninhadas", () => {
    expect(toMarkdown(doc(p(t("a", "bold"), t("b", "bold", "italic"), t("c", "bold"))))).toBe(
      "**a*b*c**\n",
    );
  });

  it("escapa caracteres que virariam formatação", () => {
    expect(toMarkdown(doc(p(t("2 * 3 = 6 e _x_"))))).toBe("2 \\* 3 = 6 e \\_x\\_\n");
    expect(toMarkdown(doc(p(t("# não é título"))))).toBe("\\# não é título\n");
    expect(toMarkdown(doc(p(t("- não é lista"))))).toBe("\\- não é lista\n");
    expect(toMarkdown(doc(p(t("1. não é lista"))))).toBe("1\\. não é lista\n");
  });

  it("escreve títulos, citações, listas e separador de cena", () => {
    const md = toMarkdown(
      doc(
        { type: "heading", attrs: { level: 2 }, content: [t("Parte um")] },
        { type: "blockquote", content: [p(t("Citação"))] },
        { type: "bulletList", content: [{ type: "listItem", content: [p(t("item"))] }] },
        { type: "horizontalRule" },
      ),
    );
    expect(md).toBe("## Parte um\n\n> Citação\n\n- item\n\n* * *\n");
  });

  it("escreve tachado e destaque", () => {
    expect(toMarkdown(doc(p(t("riscado", "strike"), t(" e "), t("marcado", "highlight"))))).toBe(
      "~~riscado~~ e ==marcado==\n",
    );
  });

  it("só escapa sinais de igual que virariam destaque", () => {
    expect(toMarkdown(doc(p(t("a = b, c == d"))))).toBe("a = b, c \\== d\n");
  });

  it("escreve anexos como imagem do Markdown", () => {
    const a = (src: string, name: string): PMNode => ({ type: "attachment", attrs: { src, name } });
    expect(toMarkdown(doc(a("anexos/mapa.png", "Mapa [v2]"), a("anexos/a b.mp3", "")))).toBe(
      "![Mapa \\[v2\\]](anexos/mapa.png)\n\n![](<anexos/a b.mp3>)\n",
    );
    // Texto comum que parece um anexo não vira anexo.
    expect(toMarkdown(doc(p(t("![x](y)"))))).toBe("\\![x](y)\n");
  });

  it("documento vazio vira arquivo vazio", () => {
    expect(toMarkdown(doc())).toBe("");
    expect(toMarkdown({ type: "doc", content: [{ type: "paragraph" }] })).toBe("");
  });
});

describe("parseMarkdown", () => {
  it("ignora o cabeçalho (frontmatter)", () => {
    const md = '---\nid: sc_1\ntitle: "A carta"\n---\n\nTexto.\n';
    expect(splitFrontmatter(md).frontmatter).toEqual({ id: "sc_1", title: "A carta" });
    expect(parseMarkdown(md)).toEqual(doc(p(t("Texto."))));
  });

  it("lê itálico e negrito", () => {
    expect(parseMarkdown("um *dois* **três**")).toEqual(
      doc(p(t("um "), t("dois", "italic"), t(" "), t("três", "bold"))),
    );
  });

  it("não confunde asterisco solto com itálico", () => {
    expect(parseMarkdown("2 * 3")).toEqual(doc(p(t("2 * 3"))));
  });

  it("junta linhas do mesmo parágrafo", () => {
    expect(parseMarkdown("linha um\nlinha dois")).toEqual(doc(p(t("linha um linha dois"))));
  });
});

describe("ida e volta", () => {
  const samples: PMNode[] = [
    doc(p(t("O vento soprava frio naquela manhã."))),
    doc(p(t("Ela disse "), t("não", "italic"), t(" e "), t("saiu", "bold"), t("."))),
    doc(p(t("Fórmula: 2 * 3 e a_b, [nota] e `crase`"))),
    doc(
      { type: "heading", attrs: { level: 1 }, content: [t("Capítulo")] },
      p(t("— Diálogo com travessão, disse ela.")),
      { type: "horizontalRule" },
      { type: "blockquote", content: [p(t("Uma citação."))] },
      {
        type: "orderedList",
        attrs: { start: 1 },
        content: [
          { type: "listItem", content: [p(t("um"))] },
          { type: "listItem", content: [p(t("dois"))] },
        ],
      },
    ),
    doc(p(t("primeira linha"), { type: "hardBreak" }, t("segunda linha"))),
    doc(p(t("Um "), t("trecho", "highlight"), t(" e "), t("nome", "highlight", "bold"), t("."))),
    doc(p(t("riscado", "strike"), t(" a = b == c ="))),
    doc(p(t("x="), t("marcado", "highlight"))),
    doc(
      p(t("Antes.")),
      { type: "attachment", attrs: { src: "anexos/mapa.png", name: "Mapa [v2]" } },
      { type: "attachment", attrs: { src: "anexos/tema 1.mp3", name: "tema 1.mp3" } },
      p(t("![não é anexo](x.png)")),
    ),
  ];

  it.each(samples.map((s, i) => [i, s] as const))("amostra %i volta igual", (_, sample) => {
    expect(parseMarkdown(toMarkdown(sample))).toEqual(sample);
  });
});

describe("toPlainText", () => {
  it("separa blocos para a contagem de palavras", () => {
    expect(toPlainText(doc(p(t("um")), p(t("dois"))))).toBe("um\ndois");
  });
});

describe("Markdown que outros programas entendem", () => {
  it("fecha a marcação antes do espaço entre palavras formatadas", () => {
    const p = (...content: PMNode[]): PMNode => ({ type: "paragraph", content });
    const t = (text: string, ...marks: string[]): PMNode => ({
      type: "text",
      text,
      marks: marks.map((type) => ({ type })),
    });
    const md = toMarkdown({
      type: "doc",
      content: [p(t("A", "bold"), { type: "text", text: " " }, t("B", "italic"))],
    });
    expect(md).toBe("**A** *B*\n");
  });

  it("imagem: tamanho, posição e legenda vão e voltam", () => {
    const a = (attrs: Record<string, unknown>): PMNode => ({
      type: "attachment",
      attrs: { src: "anexos/m.png", name: "m", ...attrs },
    });
    const d = doc(
      a({ width: "60", align: "right", caption: 'O "vale", por Ana' }),
      a({ width: "page" }),
      a({}),
    );
    const md = toMarkdown(d);
    expect(md).toBe(
      '<!-- imagem: 60% direita -->\n![m](anexos/m.png "O \\"vale\\", por Ana")\n\n' +
        "<!-- imagem: página inteira -->\n![m](anexos/m.png)\n\n![m](anexos/m.png)\n",
    );
    const back = parseMarkdown(md).content!;
    expect(back.map((n) => n.attrs)).toEqual([
      { src: "anexos/m.png", name: "m", caption: 'O "vale", por Ana', width: "60", align: "right" },
      { src: "anexos/m.png", name: "m", width: "page", align: "" },
      { src: "anexos/m.png", name: "m" },
    ]);
    // Valores de fora são limitados.
    expect(parseMarkdown("<!-- imagem: 900% -->\n![x](anexos/x.png)").content![0]!.attrs).toEqual({
      src: "anexos/x.png",
      name: "x",
      width: "100",
      align: "",
    });
  });
});
