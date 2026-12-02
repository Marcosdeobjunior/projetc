import { strToU8, zipSync, type Zippable } from "fflate";
import type { Book, ExportOptions } from "./book";
import {
  acknowledgmentsHtml,
  bookCss,
  chapterHtml,
  colophonHtml,
  creditsHtml,
  dedicationPageHtml,
  epigraphPageHtml,
  esc,
  titlePageHtml,
  tocHtml,
} from "./html";
import { colophonText, type LayoutDesign } from "../book/design";
import { chapterLabelText, ebookCss } from "../book/interior";
import { normalizeIsbn } from "../book/isbn";

/** Uma fonte embutida no e-book (arquivo e a regra @font-face que aponta para ele). */
export interface EpubFont {
  file: string;
  bytes: Uint8Array;
  mime: string;
  /** Regra @font-face com `src: url("fonts/<file>")`. */
  rule: string;
}

/** O projeto gráfico da aba Diagramação, quando existe. */
export interface EpubDesign {
  layout: LayoutDesign;
  fonts: EpubFont[];
}

/*
 * EPUB 3 (com o sumário antigo toc.ncx para leitores mais velhos). O
 * arquivo "mimetype" precisa ser o primeiro do zip e sem compressão.
 */

const xhtml = (title: string, body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="pt-BR" xml:lang="pt-BR">
<head><meta charset="utf-8"/><title>${esc(title)}</title><link rel="stylesheet" href="style.css"/></head>
<body>${body}</body>
</html>`;

/** `cover` é a imagem PNG da capa (do projeto gráfico), se houver. */
export function epub(
  book: Book,
  opts: ExportOptions,
  id: string,
  cover?: Uint8Array,
  now = new Date(),
  design?: EpubDesign,
): Uint8Array {
  const l = design?.layout;
  // Com ISBN, ele é o identificador do e-book (como pedem as lojas).
  const isbn = l ? normalizeIsbn(l.isbn) : null;
  const uid = isbn ? `urn:isbn:${isbn}` : `urn:talia:${esc(id)}`;
  const image = (src: string) => `images/${book.images.get(src)?.name ?? ""}`;
  const pages: { id: string; file: string; title: string; html: string }[] = [];
  if (cover) {
    pages.push({
      id: "capa",
      file: "capa.xhtml",
      title: book.title,
      html: '<div class="cover"><img src="images/capa.png" alt="Capa"/></div>',
    });
  }
  const add = (id: string, title: string, html: string) =>
    html && pages.push({ id, file: `${id}.xhtml`, title, html });
  if (opts.titlePage) {
    add("titulo", book.title, titlePageHtml(book));
    // Com o projeto gráfico: créditos, dedicatória e epígrafe, como no livro impresso.
    if (l) {
      add("creditos", "Créditos", creditsHtml(book, l));
      add("dedicatoria", "Dedicatória", dedicationPageHtml(l));
      add("epigrafe", "Epígrafe", epigraphPageHtml(l));
    }
  }
  const front = pages.length;
  for (const c of book.chapters) {
    let html = chapterHtml(c, l ? { ...opts, chapterNumbers: true } : opts, image);
    // O rótulo do capítulo vai escrito (leitores de e-book não têm contadores de CSS).
    if (l) {
      const label = chapterLabelText(l, c.number);
      html = html.replace(
        /<p class="ch-label">[^<]*<\/p>/,
        label ? `<p class="ch-label">${esc(label)}</p>` : "",
      );
    }
    pages.push({ id: `cap${c.number}`, file: `cap${c.number}.xhtml`, title: c.title, html });
  }
  if (l && opts.titlePage) {
    add("agradecimentos", "Agradecimentos", acknowledgmentsHtml(l));
    add("colofao", "Colofão", colophonHtml(l, colophonText(l)));
  }

  const nav = xhtml(
    "Sumário",
    `<nav epub:type="toc" id="toc">${tocHtml(book, opts, (c) => `cap${c.number}.xhtml`)
      .replace('<section class="toc">', "")
      .replace("</section>", "")}</nav>`,
  );
  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${uid}"/></head>
<docTitle><text>${esc(book.title)}</text></docTitle>
<navMap>${book.chapters
    .map(
      (c, i) =>
        `<navPoint id="n${c.number}" playOrder="${i + 1}"><navLabel><text>${esc(c.title)}</text></navLabel><content src="cap${c.number}.xhtml"/></navPoint>`,
    )
    .join("")}</navMap>
</ncx>`;

  const images = [...book.images.values()];
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
    ...pages.map((p) => `<item id="${p.id}" href="${p.file}" media-type="application/xhtml+xml"/>`),
    ...images.map(
      (img, i) => `<item id="img${i + 1}" href="images/${img.name}" media-type="${img.mime}"/>`,
    ),
    ...(cover
      ? [
          '<item id="cover-img" href="images/capa.png" media-type="image/png" properties="cover-image"/>',
        ]
      : []),
    ...(design?.fonts ?? []).map(
      (f, i) => `<item id="font${i + 1}" href="fonts/${esc(f.file)}" media-type="${f.mime}"/>`,
    ),
  ];
  // Ordem de leitura: capa e pré-texto, sumário, capítulos e pós-texto.
  const spine = [
    ...pages.slice(0, front).map((p) => `<itemref idref="${p.id}"/>`),
    ...(opts.toc ? ['<itemref idref="nav"/>'] : []),
    ...pages.slice(front).map((p) => `<itemref idref="${p.id}"/>`),
  ];
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="pt-BR">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">${uid}</dc:identifier>
${l?.publisher.trim() ? `<dc:publisher>${esc(l.publisher.trim())}</dc:publisher>` : ""}
<dc:title>${esc(book.title)}</dc:title>
${book.author ? `<dc:creator>${esc(book.author)}</dc:creator>` : ""}
<dc:language>pt-BR</dc:language>
${cover ? '<meta name="cover" content="cover-img"/>' : ""}
<meta property="dcterms:modified">${now.toISOString().replace(/\.\d+Z$/, "Z")}</meta>
</metadata>
<manifest>
${manifest.join("\n")}
</manifest>
<spine toc="ncx">
${spine.join("\n")}
</spine>
</package>`;

  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/nav.xhtml": strToU8(nav),
    "OEBPS/toc.ncx": strToU8(ncx),
    "OEBPS/style.css": strToU8(
      bookCss(book, { ...opts, style: "book" }, false) +
        (l ? ebookCss(l, (design?.fonts ?? []).map((f) => f.rule).join("\n")) : "") +
        ".cover { text-align: center; margin: 0; } .cover img { max-width: 100%; max-height: 100vh; }",
    ),
  };
  for (const f of design?.fonts ?? []) files[`OEBPS/fonts/${f.file}`] = [f.bytes, { level: 0 }];
  for (const p of pages) files[`OEBPS/${p.file}`] = strToU8(xhtml(p.title, p.html));
  for (const img of images) files[`OEBPS/images/${img.name}`] = [img.bytes, { level: 0 }];
  if (cover) files["OEBPS/images/capa.png"] = [cover, { level: 0 }];
  return zipSync(files, { level: 6 });
}
