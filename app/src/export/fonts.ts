import { FONTS, type FontId } from "../book/design";
import type { EpubFont } from "./epub";

/*
 * As fontes do app (as mesmas da diagramação), para embutir no e-book: acha as
 * regras @font-face da família na página, baixa cada arquivo e reescreve a
 * regra apontando para fonts/<arquivo> dentro do EPUB.
 */

const MIME: Record<string, string> = {
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
};

export async function ebookFonts(font: FontId): Promise<EpubFont[]> {
  if (typeof document === "undefined") return [];
  const family = /^\s*"?([^",]+)"?/.exec(FONTS[font].css)?.[1]?.trim();
  if (!family) return [];
  const rules: CSSFontFaceRule[] = [];
  for (const sheet of [...document.styleSheets]) {
    try {
      for (const r of [...sheet.cssRules])
        if (
          r instanceof CSSFontFaceRule &&
          r.style.getPropertyValue("font-family").replace(/["']/g, "").trim() === family
        )
          rules.push(r);
    } catch {
      // folha de outro domínio: ignora
    }
  }
  const out: EpubFont[] = [];
  for (const [i, r] of rules.entries()) {
    const url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(r.style.getPropertyValue("src"))?.[1];
    if (!url) continue;
    const bytes = await fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    if (!bytes) continue;
    const ext =
      /^data:font\/([a-z0-9]+)/i.exec(url)?.[1] ?? /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(url)?.[1];
    const kind = ext && ext.toLowerCase() in MIME ? ext.toLowerCase() : "woff2";
    const style = r.style.getPropertyValue("font-style") || "normal";
    const file = `${family.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${style}-${i + 1}.${kind}`;
    const props = ["font-style", "font-weight", "font-stretch", "unicode-range"]
      .map((p) => [p, r.style.getPropertyValue(p)] as const)
      .filter(([, v]) => v)
      .map(([p, v]) => `${p}: ${v};`)
      .join(" ");
    out.push({
      file,
      bytes: new Uint8Array(bytes),
      mime: MIME[kind]!,
      rule: `@font-face { font-family: "${family}"; ${props} src: url("fonts/${file}"); }`,
    });
  }
  return out;
}
