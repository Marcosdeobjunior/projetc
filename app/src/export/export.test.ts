import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { KeyValueFs, MemoryStore } from "../platform/kvFs";
import { addChapter, addScene } from "../manuscript/tree";
import { createVault, saveProject, writeSceneMarkdown } from "../vault/vault";
import { buildBook, clean, unlink, type ExportOptions } from "./book";
import { epub } from "./epub";
import { textExport } from "./text";
import { bookHtml } from "./pdf";
import { DEFAULT_DESIGN } from "../book/design";

const options = (o: Partial<ExportOptions> = {}): ExportOptions => ({
  format: "epub",
  title: "",
  author: "Ana Souza",
  chapterIds: [],
  style: "book",
  titlePage: true,
  toc: true,
  sceneTitles: false,
  chapterNumbers: true,
  pageSize: "14x21",
  images: true,
  ...o,
});

async function sample() {
  const fs = new KeyValueFs(new MemoryStore(), "v");
  let p = await createVault(fs, "A Casa das Marés");
  const c1 = p.chapters[0]!;
  const s2 = addScene(p, c1.id, "Na padaria");
  const c2 = addChapter(s2.project, "A cidade");
  const s3 = addScene(c2.project, c2.chapter.id, "Chegada");
  p = s3.project;
  await saveProject(fs, p);
  await writeSceneMarkdown(
    fs,
    p,
    c1.scenes[0]!.id,
    "O vento soprava. [[Lucas|Ele]] saiu.\n\n![mapa](anexos/mapa.png)\n\n![som](anexos/tema.mp3)\n",
  );
  await writeSceneMarkdown(fs, p, s2.scene.id, "Na esquina, ==Helena== esperava.\n");
  await writeSceneMarkdown(fs, p, s3.scene.id, "A estação de [[Vila Serena]].\n");
  await fs.writeBytes("anexos/mapa.png", new Uint8Array([137, 80, 78, 71]));
  return { fs, p, chapters: [c1.id, c2.chapter.id] };
}

describe("exportação", () => {
  it("tira os colchetes dos links e o marca-texto", () => {
    expect(unlink("ver [[Helena]] e [[Vila Serena|a vila]]")).toBe("ver Helena e a vila");
    expect(
      clean({ type: "text", text: "x", marks: [{ type: "highlight" }, { type: "italic" }] }, true),
    ).toEqual({ type: "text", text: "x", marks: [{ type: "italic" }] });
  });

  it("monta o livro só com os capítulos escolhidos e só com imagens", async () => {
    const { fs, p, chapters } = await sample();
    const book = await buildBook(fs, p, options({ chapterIds: [chapters[0]!] }));
    expect(book.title).toBe("A Casa das Marés");
    expect(book.chapters.map((c) => c.title)).toEqual(["Capítulo 1"]);
    expect(book.chapters[0]!.scenes.map((s) => s.blocks.map((b) => b.type))).toEqual([
      ["paragraph", "attachment"],
      ["paragraph"],
    ]);
    expect([...book.images.keys()]).toEqual(["anexos/mapa.png"]);
  });

  it("leva imagens AVIF e BMP para o livro (o EPUB só leva o que consegue converter)", async () => {
    const { fs, p, chapters } = await sample();
    await writeSceneMarkdown(
      fs,
      p,
      p.chapters[0]!.scenes[0]!.id,
      "![a](anexos/a.avif)\n\n![b](anexos/b.bmp)\n",
    );
    await fs.writeBytes("anexos/a.avif", new Uint8Array([1]));
    await fs.writeBytes("anexos/b.bmp", new Uint8Array([2]));
    const pdf = await buildBook(fs, p, options({ chapterIds: [chapters[0]!], format: "pdf" }));
    expect([...pdf.images.values()].map((i) => i.mime)).toEqual(["image/avif", "image/bmp"]);
    // Sem navegador para converter em PNG, o EPUB fica sem elas (em vez de um tipo que o leitor recusa).
    const epub = await buildBook(fs, p, options({ chapterIds: [chapters[0]!], format: "epub" }));
    expect(epub.images.size).toBe(0);
    expect(epub.chapters[0]!.scenes[0]!.blocks).toEqual([]);
  });

  it("gera um EPUB válido", async () => {
    const { fs, p, chapters } = await sample();
    const opts = options({ chapterIds: chapters });
    const zip = epub(await buildBook(fs, p, opts), opts, p.id);
    // "mimetype" tem que ser o primeiro arquivo e sem compressão.
    expect(strFromU8(zip.subarray(30, 38))).toBe("mimetype");
    expect(zip[8]).toBe(0);
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        "META-INF/container.xml",
        "OEBPS/content.opf",
        "OEBPS/nav.xhtml",
        "OEBPS/titulo.xhtml",
        "OEBPS/cap1.xhtml",
        "OEBPS/cap2.xhtml",
        "OEBPS/images/img1.png",
      ]),
    );
    const cap1 = strFromU8(files["OEBPS/cap1.xhtml"]!);
    expect(cap1).toContain('<p class="first">O vento soprava. Ele saiu.</p>');
    expect(cap1).toContain('<p class="sep">* * *</p>');
    expect(cap1).toContain('src="images/img1.png"');
    const opf = strFromU8(files["OEBPS/content.opf"]!);
    expect(opf).toContain("<dc:creator>Ana Souza</dc:creator>");
  });

  it("põe a capa do projeto gráfico no EPUB", async () => {
    const { fs, p, chapters } = await sample();
    const opts = options({ chapterIds: chapters });
    const files = unzipSync(
      epub(await buildBook(fs, p, opts), opts, p.id, new Uint8Array([1, 2, 3])),
    );
    expect(files["OEBPS/images/capa.png"]).toEqual(new Uint8Array([1, 2, 3]));
    const opf = strFromU8(files["OEBPS/content.opf"]!);
    expect(opf).toContain('properties="cover-image"');
    expect(opf).toContain('<meta name="cover" content="cover-img"/>');
    // A capa é a primeira página.
    expect(opf.indexOf('idref="capa"')).toBeLessThan(opf.indexOf('idref="titulo"'));
  });

  it("gera Markdown, texto e o HTML de impressão", async () => {
    const { fs, p, chapters } = await sample();
    const opts = options({ chapterIds: chapters, sceneTitles: true });
    const book = await buildBook(fs, p, opts);
    const md = textExport(book, opts, true);
    expect(md).toContain("# A Casa das Marés");
    expect(md).toContain("## Capítulo 1: Capítulo 1");
    expect(md).toContain("### Na padaria");
    expect(md).toContain("Na esquina, Helena esperava.");
    const txt = textExport(book, opts, false);
    expect(txt).not.toContain("![");
    expect(txt).toContain("A estação de Vila Serena.");
    const html = bookHtml(book, { ...opts, style: "manuscript" }, () => "blob:x");
    expect(html).toContain("Souza / A CASA DAS MARÉS / ");
    expect(html).toContain('<h3 class="scene">Na padaria</h3>');
  });
});

describe("casos difíceis da exportação", () => {
  it("imagem dentro de citação e caracteres de controle", async () => {
    const fs = new KeyValueFs(new MemoryStore(), "v");
    const p = await createVault(fs, "Livro");
    const sc = p.chapters[0]!.scenes[0]!;
    await writeSceneMarkdown(
      fs,
      p,
      sc.id,
      "> ![foto](anexos/f.png)\n\nLinha\u000Bcolada do Word.\n\n— Fala com travessão.\n",
    );
    await fs.writeBytes("anexos/f.png", new Uint8Array([137, 80, 78, 71]));
    const opts = options({ chapterIds: [p.chapters[0]!.id] });
    const files = unzipSync(epub(await buildBook(fs, p, opts), opts, p.id));
    const cap = strFromU8(files["OEBPS/cap1.xhtml"]!);
    expect(cap).toContain('src="images/img1.png"');
    expect(files["OEBPS/images/img1.png"]).toBeDefined();
    expect(cap.includes("\u000B")).toBe(false);
    expect(cap).toContain('class="dialogue"');
  });

  it("o EPUB usa o projeto gráfico: páginas do livro, rótulo do capítulo, fonte e ISBN", async () => {
    const { fs, p, chapters } = await sample();
    const opts = options({ chapterIds: chapters });
    const layout = {
      ...DEFAULT_DESIGN.layout,
      chapterLabel: "Capítulo",
      chapterNumber: "words" as const,
      dedication: "Para Lia.",
      epigraph: "Tudo passa.",
      acknowledgments: "Obrigada.",
      colophon: true,
      isbn: "978-85-359-0277-8",
      publisher: "Selo Maré",
    };
    const font = {
      file: "g.woff2",
      bytes: new Uint8Array([1]),
      mime: "font/woff2",
      rule: '@font-face { font-family: "G"; src: url("fonts/g.woff2"); }',
    };
    const files = unzipSync(
      epub(await buildBook(fs, p, opts), opts, p.id, undefined, new Date(0), {
        layout,
        fonts: [font],
      }),
    );
    const opf = strFromU8(files["OEBPS/content.opf"]!);
    const order = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual([
      "titulo",
      "creditos",
      "dedicatoria",
      "epigrafe",
      "nav",
      "cap1",
      "cap2",
      "agradecimentos",
      "colofao",
    ]);
    expect(opf).toContain("urn:isbn:9788535902778");
    expect(opf).toContain("<dc:publisher>Selo Maré</dc:publisher>");
    expect(opf).toContain('href="fonts/g.woff2" media-type="font/woff2"');
    expect(files["OEBPS/fonts/g.woff2"]).toBeDefined();
    expect(strFromU8(files["OEBPS/cap2.xhtml"]!)).toContain(
      '<p class="ch-label">Capítulo dois</p>',
    );
    const css = strFromU8(files["OEBPS/style.css"]!);
    expect(css).toContain('src: url("fonts/g.woff2")');
    expect(css).toContain("::first-letter");
    expect(strFromU8(files["OEBPS/creditos.xhtml"]!)).toContain("ISBN 978-85-359-0277-8");
  });

  it("partes do livro: página de abertura, sumário e parte que pula para o próximo capítulo escolhido", async () => {
    const { fs, p, chapters } = await sample();
    const withParts = {
      ...p,
      chapters: p.chapters.map((c, i) => (i === 0 ? { ...c, part: "A partida" } : c)),
    };
    const book = await buildBook(fs, withParts, options({ chapterIds: chapters }));
    expect(book.chapters.map((c) => c.part)).toEqual([
      { number: 1, title: "A partida" },
      undefined,
    ]);
    const html = bookHtml(book, options({ format: "pdf" }), () => "");
    expect(html).toContain(
      '<section class="part-page"><p class="part-label">Parte I</p><h2>A partida</h2>',
    );
    expect(html).toContain('<li class="toc-part"><a href="#cap-1">Parte I – A partida</a></li>');
    // Só o 2º capítulo escolhido: a parte abre nele.
    const only2 = await buildBook(fs, withParts, options({ chapterIds: [chapters[1]!] }));
    expect(only2.chapters[0]!.part).toEqual({ number: 1, title: "A partida" });
  });
});
