import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useApp, type Session } from "../../state/store";
import { flushAll, registerFlush, serial } from "../../state/writes";
import {
  coverSpread,
  colophonText,
  DEFAULT_DESIGN,
  estimatePages,
  FONTS,
  loadDesign,
  PAPER,
  pageCount,
  saveDesign,
  spineWidth,
  TRIM,
  type BookDesign,
  type CoverDesign,
  type FontId,
  type LayoutDesign,
} from "../../book/design";
import { imageSize, renderPart, renderSpread, toPng, type BookInfo } from "../../book/cover";
import { normalizeIsbn } from "../../book/isbn";
import { applyTemplate, currentTemplate, TEMPLATES, type BookTemplate } from "../../book/templates";
import { preflight, type CoverImageField, type ImageSize, type Issue } from "../../book/preflight";
import { printImage } from "../../book/print";
import { buildBook, type ExportOptions } from "../../export/book";
import { printPdf } from "../../export/pdf";
import { attachmentKind, ATTACHMENTS_DIR } from "../../editor/attachments";
import { formatCount } from "../../manuscript/wordCount";
import { folderName } from "../../vault/paths";
import { Book3D } from "./Book3D";
import { InteriorSpreads, useInterior } from "./InteriorSpreads";
import { Icon } from "../common/Icon";

type Tab = "capa" | "quarta" | "lombada" | "miolo";
type Preview = "3d" | "aberta" | "pagina";

const COVER_IMAGES: CoverImageField[] = ["image", "backImage", "frontArt", "backArt", "spineArt"];

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "capa", label: "Capa", icon: "image" },
  { id: "quarta", label: "Quarta capa", icon: "file" },
  { id: "lombada", label: "Lombada e orelhas", icon: "book" },
  { id: "miolo", label: "Miolo", icon: "type" },
];

const ORNAMENTS = ["❦", "✦", "⁂", "* * *", "~", "◆"];

const interiorOptions = (
  book: { title: string; author: string },
  ids: string[],
): ExportOptions => ({
  format: "pdf",
  title: book.title,
  author: book.author,
  chapterIds: ids,
  style: "book",
  titlePage: true,
  toc: true,
  sceneTitles: false,
  chapterNumbers: true,
  pageSize: "14x21",
  images: true,
});

/** Diagramação: capa, quarta capa, lombada, orelhas e miolo, com o livro em 3D. */
export function BookDesignView({ session }: { session: Session }) {
  const { project, fs } = session;
  const change = useApp((s) => s.change);
  const addAttachments = useApp((s) => s.addAttachments);
  const platform = useApp((s) => s.platform);
  const showMessage = useApp((s) => s.showMessage);
  const [design, setDesign] = useState<BookDesign | null>(null);
  // Desfazer e refazer: o projeto gráfico antes e depois de cada mudança. Mudanças
  // seguidas no mesmo campo (digitar, arrastar) contam como uma só.
  const [history, setHistory] = useState<{ past: BookDesign[]; future: BookDesign[] }>({
    past: [],
    future: [],
  });
  const lastEdit = useRef({ key: "", at: 0 });
  const [tab, setTab] = useState<Tab>("capa");
  const [preview, setPreview] = useState<Preview>("3d");
  const [faces, setFaces] = useState<{ front: string; back: string; spine: string } | null>(null);
  const [spread, setSpread] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [author, setAuthor] = useState(project.author ?? "");

  const info: BookInfo = useMemo(() => ({ title: project.title, author }), [project.title, author]);
  const words = project.chapters.reduce(
    (n, c) => n + c.scenes.reduce((m, s) => m + (session.words[s.id] ?? 0), 0),
    0,
  );

  useEffect(() => {
    void serial(() => loadDesign(fs)).then(setDesign);
  }, [fs]);

  // Gravações pendentes (projeto gráfico e autor). Gravam pouco depois de cada
  // mudança, ao sair desta tela e antes de exportar ou sincronizar (flushAll).
  const pending = useRef<{ design?: () => Promise<unknown>; author?: () => Promise<unknown> }>({});
  useEffect(() => {
    const holder = pending;
    const flush = async () => {
      const { design: d, author: a } = holder.current;
      holder.current = {};
      await Promise.all([d?.(), a?.()]);
    };
    const unregister = registerFlush(flush);
    return () => {
      unregister();
      void flush();
    };
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (!design) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const save = () => serial(() => saveDesign(fs, design));
    pending.current.design = save;
    const t = window.setTimeout(() => {
      if (pending.current.design === save) pending.current.design = undefined;
      void save();
    }, 500);
    return () => window.clearTimeout(t);
  }, [design, fs]);

  // O autor fica no projeto (usado também na exportação).
  useEffect(() => {
    if ((project.author ?? "") === author.trim()) return;
    const save = () => change((p) => ({ project: { ...p, author: author.trim() }, ops: [] }));
    pending.current.author = save;
    const t = window.setTimeout(() => {
      if (pending.current.author === save) pending.current.author = undefined;
      void save();
    }, 600);
    return () => window.clearTimeout(t);
  }, [author, project.author, change]);

  // O miolo paginado de verdade: dá o número real de páginas para a lombada.
  const interior = useInterior(session, design?.layout ?? DEFAULT_DESIGN.layout);
  const ready = !!design && interior.book?.mini.layout === design.layout;
  const counted = ready ? interior.book!.layout.pages + (interior.book!.layout.pages % 2) : 0;
  const pages = design
    ? design.layout.pages > 0 || !counted
      ? pageCount(design.layout, words, project.chapters.length)
      : counted
    : 0;
  const spine = design ? spineWidth(design.layout, pages) : 0;

  // Tamanho das imagens da capa (para a verificação da gráfica).
  const [coverImages, setCoverImages] = useState<Partial<Record<CoverImageField, ImageSize>>>({});
  const imageKey = design ? COVER_IMAGES.map((f) => design.cover[f]).join("\n") : "";
  useEffect(() => {
    let dead = false;
    const srcs = imageKey.split("\n");
    void Promise.all(
      COVER_IMAGES.map(async (f, i) => {
        const src = srcs[i] ?? "";
        const size = src ? await imageSize(src) : null;
        return [f, size && { name: src.split("/").pop() ?? src, ...size }] as const;
      }),
    ).then((list) => {
      if (dead) return;
      const out: Partial<Record<CoverImageField, ImageSize>> = {};
      for (const [f, s] of list) if (s) out[f] = s;
      setCoverImages(out);
    });
    return () => {
      dead = true;
    };
  }, [imageKey]);

  const issues: Issue[] = design
    ? preflight({
        design,
        pages,
        counted,
        spineMm: spine,
        author,
        coverImages,
        interiorImages: interior.images,
      })
    : [];

  // Desenha capa, quarta capa e lombada para a prévia.
  useEffect(() => {
    if (!design) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const dpi = 110;
      const [f, b, s] = (await Promise.all(
        (["front", "back", "spine"] as const).map((p) => renderPart(p, design, info, dpi, spine)),
      )) as [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
      const open = await renderSpread(design, info, pages, 50, true);
      if (cancelled) return;
      setFaces({ front: f.toDataURL(), back: b.toDataURL(), spine: s.toDataURL() });
      setSpread(open.canvas.toDataURL());
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [design, info, pages, spine]);

  const commit = (next: BookDesign, key: string) => {
    if (!design) return;
    const now = Date.now();
    const merge = key === lastEdit.current.key && now - lastEdit.current.at < 1000;
    lastEdit.current = { key, at: now };
    const prev = design;
    setHistory((h) =>
      merge ? { past: h.past, future: [] } : { past: [...h.past.slice(-99), prev], future: [] },
    );
    setDesign(next);
  };
  const undo = () => {
    const prev = history.past.at(-1);
    if (!prev || !design) return;
    lastEdit.current = { key: "", at: 0 };
    setHistory({ past: history.past.slice(0, -1), future: [design, ...history.future] });
    setDesign(prev);
  };
  const redo = () => {
    const next = history.future[0];
    if (!next || !design) return;
    lastEdit.current = { key: "", at: 0 };
    setHistory({ past: [...history.past, design], future: history.future.slice(1) });
    setDesign(next);
  };
  // Ctrl+Z / Ctrl+Shift+Z (ou Ctrl+Y). Dentro de um campo de texto, vale o desfazer do próprio campo.
  const keys = useRef({ undo, redo });
  useEffect(() => {
    keys.current = { undo, redo };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t?.closest(
          "input:not([type=checkbox]):not([type=range]):not([type=color]), textarea, select, [contenteditable]",
        )
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) keys.current.undo();
      else if ((k === "z" && e.shiftKey) || k === "y") keys.current.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!design) return <div className="editor-state" aria-busy="true" />;
  const cover = design.cover;
  const layout = design.layout;
  const setCover = (patch: Partial<CoverDesign>) =>
    commit({ ...design, cover: { ...cover, ...patch } }, "c:" + Object.keys(patch).join());
  const setLayout = (patch: Partial<LayoutDesign>) =>
    commit({ ...design, layout: { ...layout, ...patch } }, "l:" + Object.keys(patch).join());
  const imageFiles = session.attachments.filter((a) => attachmentKind(a) === "image");

  const run = async (what: string, task: () => Promise<void>) => {
    setBusy(what);
    try {
      await flushAll();
      await task();
    } catch (err) {
      console.error(err);
      showMessage("Não foi possível gerar o arquivo. Tente de novo.");
    } finally {
      setBusy(null);
    }
  };

  const printInterior = () =>
    run("miolo", async () => {
      const opts = interiorOptions(
        info,
        project.chapters.map((c) => c.id),
      );
      await printPdf(await buildBook(fs, project, opts), opts, layout);
      showMessage(
        "Na janela de impressão, escolha “Salvar como PDF”. Margens: “Nenhuma” ou “Padrão”.",
        "info",
      );
    });
  const printCover = () =>
    run("capa", async () => {
      const r = await renderSpread(design, info, pages, 300);
      await printImage(r.canvas, r.widthMm, r.heightMm);
      showMessage("Na janela de impressão, escolha “Salvar como PDF” e margens “Nenhuma”.", "info");
    });
  const saveEbookCover = () =>
    run("png", async () => {
      const canvas = await renderPart("front", design, info, (1600 / TRIM[layout.trim].w) * 25.4);
      const done = await platform?.saveFile(
        `${folderName(project.title)} - capa.png`,
        await toPng(canvas),
        {
          name: "Imagem PNG",
          extensions: ["png"],
        },
      );
      if (done) showMessage("Capa salva.", "info");
    });

  return (
    <div className="design">
      <div className="design-form">
        <div className="design-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                if (t.id === "miolo") setPreview("pagina");
                else if (preview === "pagina") setPreview("3d");
              }}
            >
              <Icon name={t.icon} size={16} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="design-fields">
          {tab === "capa" && (
            <>
              <Group title="Título e autor" hint="O que aparece escrito na capa">
                <Field label="Título" hint="Vem do nome do projeto.">
                  <input value={project.title} readOnly />
                </Field>
                <Field label="Subtítulo">
                  <input
                    value={cover.subtitle}
                    onChange={(e) => setCover({ subtitle: e.target.value })}
                  />
                </Field>
                <Field label="Autor">
                  <input
                    value={author}
                    placeholder="Seu nome ou pseudônimo"
                    onChange={(e) => setAuthor(e.target.value)}
                  />
                </Field>
              </Group>
              <details
                className="design-art"
                open={!!(cover.frontArt || cover.backArt || cover.spineArt)}
              >
                <summary>Já tenho a capa pronta</summary>
                <p className="hint">
                  Se a capa foi feita por um capista (ou enviada pelo cliente), use as imagens
                  prontas: elas aparecem como estão na estante, no livro 3D, na impressão e no
                  e-book, sem textos da Tália por cima. O que ficar vazio usa o desenho abaixo.
                </p>
                {(
                  [
                    ["frontArt", "Capa pronta", TRIM[layout.trim].w],
                    ["spineArt", "Lombada pronta", spine],
                    ["backArt", "Quarta capa pronta", TRIM[layout.trim].w],
                  ] as const
                ).map(([key, label, widthMm]) => (
                  <ImagePicker
                    key={key}
                    trim={layout.trim}
                    widthMm={widthMm}
                    label={label}
                    empty="Sem arte pronta (usar o desenho)"
                    value={cover[key]}
                    images={imageFiles}
                    onChange={(v) => setCover({ [key]: v })}
                    onUpload={async (file) => {
                      const [added] = await addAttachments([file]);
                      if (added) setCover({ [key]: added.src });
                    }}
                  />
                ))}
              </details>
              <Group title="Imagem" hint="Foto ou ilustração da capa">
                <ImagePicker
                  trim={layout.trim}
                  label="Imagem da capa"
                  value={cover.image}
                  images={imageFiles}
                  onChange={(image) => setCover({ image })}
                  onUpload={async (file) => {
                    const [added] = await addAttachments([file]);
                    if (added) setCover({ image: added.src });
                  }}
                />
                {cover.image && (
                  <Field label={`Escurecer a imagem: ${Math.round(cover.shade * 100)}%`}>
                    <input
                      type="range"
                      min={0}
                      max={0.8}
                      step={0.05}
                      value={cover.shade}
                      onChange={(e) => setCover({ shade: Number(e.target.value) })}
                    />
                  </Field>
                )}
              </Group>
              <Group title="Cores e tipografia" hint="Fundo, texto, destaque, fonte e posição">
                <CoverColors cover={cover} onChange={setCover} />
                <Field label="Fonte do título">
                  <FontSelect
                    value={cover.titleFont}
                    onChange={(titleFont) => setCover({ titleFont })}
                  />
                </Field>
                <Field label="Posição do título" group>
                  <div className="segmented wide" role="radiogroup">
                    {(
                      [
                        ["top", "Em cima"],
                        ["center", "No meio"],
                        ["bottom", "Embaixo"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={cover.placement === id}
                        onClick={() => setCover({ placement: id })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </Field>
              </Group>
            </>
          )}

          {tab === "quarta" && (
            <>
              <Group title="Textos" hint="Frase de destaque, sinopse e sobre o autor">
                <Field
                  label="Frase de destaque"
                  hint="Uma linha que chama a atenção, no alto da quarta capa."
                >
                  <input
                    value={cover.tagline}
                    onChange={(e) => setCover({ tagline: e.target.value })}
                  />
                </Field>
                <Field
                  label="Sinopse"
                  hint="Entre 100 e 200 palavras costuma caber bem. Com orelhas, ela vai também na orelha da frente."
                >
                  <textarea
                    rows={9}
                    value={cover.synopsis}
                    onChange={(e) => setCover({ synopsis: e.target.value })}
                  />
                </Field>
                <Field
                  label="Sobre o autor"
                  hint={cover.flaps ? "Vai na orelha de trás." : "Vai embaixo da sinopse."}
                >
                  <textarea
                    rows={4}
                    value={cover.authorBio}
                    onChange={(e) => setCover({ authorBio: e.target.value })}
                  />
                </Field>
              </Group>
              <Group title="Imagem e código de barras">
                <ImagePicker
                  trim={layout.trim}
                  label="Imagem de fundo da quarta capa"
                  value={cover.backImage}
                  images={imageFiles}
                  onChange={(backImage) => setCover({ backImage })}
                  onUpload={async (file) => {
                    const [added] = await addAttachments([file]);
                    if (added) setCover({ backImage: added.src });
                  }}
                />
                <Check
                  label="Código de barras do ISBN"
                  checked={cover.barcode}
                  onChange={(barcode) => setCover({ barcode })}
                />
                {cover.barcode && (
                  <IsbnField value={layout.isbn} onChange={(isbn) => setLayout({ isbn })} />
                )}
              </Group>
            </>
          )}

          {tab === "lombada" && (
            <>
              <Group title="Lombada e orelhas" hint="Papel, número de páginas e orelhas">
                <Field label="Papel do miolo">
                  <select
                    className="tool-select"
                    value={layout.paper}
                    onChange={(e) => setLayout({ paper: e.target.value as LayoutDesign["paper"] })}
                  >
                    {Object.entries(PAPER).map(([id, p]) => (
                      <option key={id} value={id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Número de páginas"
                  hint={
                    counted
                      ? `Contado no miolo paginado: ${counted} páginas, com o projeto gráfico atual. ${layout.pages > 0 ? "Apague o número para usar a contagem." : "Muda sozinho quando o texto ou a diagramação mudam."}`
                      : `Contando as páginas do miolo… (estimativa pelo texto, ${formatCount(words)} palavras: ${estimatePages(layout, words, project.chapters.length)} páginas)`
                  }
                >
                  <input
                    type="number"
                    min={0}
                    step={2}
                    value={layout.pages || ""}
                    placeholder={
                      counted
                        ? `${counted} (contado)`
                        : `${estimatePages(layout, words, project.chapters.length)} (estimado)`
                    }
                    onChange={(e) => setLayout({ pages: Number(e.target.value) || 0 })}
                  />
                </Field>
                <p className="design-measure">
                  Lombada: <b>{spine.toLocaleString("pt-BR")} mm</b>
                  {spine < 6 && " — fina demais para ter texto"}
                  <br />
                  Capa aberta (com 3 mm de sangria):{" "}
                  <b>
                    {coverSpread(design, pages).width.toLocaleString("pt-BR", {
                      maximumFractionDigits: 1,
                    })}{" "}
                    × {coverSpread(design, pages).height} mm
                  </b>
                </p>
                <Check
                  label="Orelhas"
                  checked={cover.flaps}
                  onChange={(flaps) => setCover({ flaps })}
                />
                {cover.flaps && (
                  <Field label="Largura de cada orelha (mm)">
                    <input
                      type="number"
                      min={40}
                      max={120}
                      value={cover.flapWidth}
                      onChange={(e) => setCover({ flapWidth: Number(e.target.value) || 80 })}
                    />
                  </Field>
                )}
              </Group>
            </>
          )}

          {tab === "miolo" && (
            <>
              <Group title="Modelos" hint="Um ponto de partida; tudo continua editável">
                <div className="tpl-grid" role="radiogroup" aria-label="Modelo do miolo">
                  {TEMPLATES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      className="tpl"
                      aria-checked={currentTemplate(layout)?.id === t.id}
                      title={t.hint}
                      onClick={() => commit({ ...design, layout: applyTemplate(layout, t) }, "tpl")}
                    >
                      <TemplateThumb t={t} />
                      <b>{t.name}</b>
                    </button>
                  ))}
                </div>
                <small className="hint">
                  {currentTemplate(layout)?.hint ??
                    "Personalizado. Escolha um modelo para recomeçar dele (Ctrl+Z desfaz)."}
                </small>
              </Group>
              <Group title="Formato e fonte" hint="Tamanho do livro, fonte, corpo e entrelinha">
                <Field label="Tamanho do livro">
                  <select
                    className="tool-select"
                    value={layout.trim}
                    onChange={(e) => setLayout({ trim: e.target.value as LayoutDesign["trim"] })}
                  >
                    {Object.entries(TRIM).map(([id, t]) => (
                      <option key={id} value={id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Fonte do texto">
                  <FontSelect value={layout.font} onChange={(font) => setLayout({ font })} />
                </Field>
                <div className="design-row">
                  <Num
                    label="Corpo (pt)"
                    value={layout.size}
                    step={0.5}
                    onChange={(size) => setLayout({ size })}
                  />
                  <Num
                    label="Entrelinha (× corpo)"
                    value={layout.leading}
                    step={0.05}
                    onChange={(leading) => setLayout({ leading })}
                  />
                </div>
              </Group>
              <Group title="Margens" hint="Espelhadas: a medianiz fica do lado da costura">
                <div className="design-row two">
                  <Num
                    label="Superior"
                    value={layout.marginTop}
                    onChange={(marginTop) => setLayout({ marginTop })}
                  />
                  <Num
                    label="Inferior"
                    value={layout.marginBottom}
                    onChange={(marginBottom) => setLayout({ marginBottom })}
                  />
                  <Num
                    label="Medianiz"
                    value={layout.marginInner}
                    onChange={(marginInner) => setLayout({ marginInner })}
                  />
                  <Num
                    label="Externa"
                    value={layout.marginOuter}
                    onChange={(marginOuter) => setLayout({ marginOuter })}
                  />
                </div>
              </Group>
              <Group title="Cenas e capítulos" hint="Ornamento e página de abertura">
                <Field label="Ornamento entre cenas (opcional)" group>
                  <div className="segmented wide ornaments" role="radiogroup">
                    {ORNAMENTS.map((o) => (
                      <button
                        key={o}
                        type="button"
                        role="radio"
                        aria-checked={layout.ornament === o}
                        onClick={() => setLayout({ ornament: o })}
                      >
                        {o}
                      </button>
                    ))}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={layout.ornament === ""}
                      title="Sem ornamento: só uma linha em branco entre as cenas"
                      onClick={() => setLayout({ ornament: "" })}
                    >
                      Sem
                    </button>
                  </div>
                </Field>
                <Check
                  label="Capítulo sempre começa na página da direita"
                  checked={layout.chapterOnRight}
                  onChange={(chapterOnRight) => setLayout({ chapterOnRight })}
                />
              </Group>
              <Group title="Texto" hint="Alinhamento, recuo, espaços e hifenização">
                <Field label="Alinhamento" group>
                  <Seg
                    value={layout.align}
                    options={[
                      ["justify", "Justificado"],
                      ["left", "À esquerda"],
                    ]}
                    onChange={(align) => setLayout({ align })}
                  />
                </Field>
                <div className="design-row">
                  <Num
                    label="Recuo do parágrafo (em)"
                    value={layout.indent}
                    step={0.1}
                    onChange={(indent) => setLayout({ indent })}
                  />
                  <Num
                    label="Espaço entre parágrafos (em)"
                    value={layout.paraSpace}
                    step={0.1}
                    onChange={(paraSpace) => setLayout({ paraSpace })}
                  />
                  <Num
                    label="Viúvas e órfãs (linhas)"
                    value={layout.widows}
                    onChange={(widows) => setLayout({ widows: Math.max(1, Math.min(5, widows)) })}
                  />
                  <Num
                    label="Espaço do ornamento (em)"
                    value={layout.sceneSpace}
                    step={0.1}
                    onChange={(sceneSpace) => setLayout({ sceneSpace })}
                  />
                </div>
                <Check
                  label="Divisão silábica no fim da linha (hifenização)"
                  checked={layout.hyphenate}
                  onChange={(hyphenate) => setLayout({ hyphenate })}
                />
              </Group>
              <Group title="Abertura de capítulo" hint="Rótulo, número, título e capitular">
                <div className="design-row">
                  <Field label="Rótulo">
                    <input
                      className="text-input"
                      value={layout.chapterLabel}
                      placeholder="(sem rótulo)"
                      maxLength={30}
                      onChange={(e) => setLayout({ chapterLabel: e.target.value })}
                    />
                  </Field>
                  <Field label="Número">
                    <select
                      className="tool-select"
                      value={layout.chapterNumber}
                      onChange={(e) =>
                        setLayout({
                          chapterNumber: e.target.value as LayoutDesign["chapterNumber"],
                        })
                      }
                    >
                      <option value="arabic">1, 2, 3</option>
                      <option value="roman">I, II, III</option>
                      <option value="words">um, dois, três</option>
                      <option value="none">sem número</option>
                    </select>
                  </Field>
                </div>
                <div className="design-row">
                  <Num
                    label="Afundamento (% da página)"
                    value={layout.chapterSink}
                    onChange={(chapterSink) =>
                      setLayout({ chapterSink: Math.min(60, chapterSink) })
                    }
                  />
                  <Num
                    label="Tamanho do título (× corpo)"
                    value={layout.chapterTitleSize}
                    step={0.05}
                    onChange={(chapterTitleSize) => setLayout({ chapterTitleSize })}
                  />
                </div>
                <Field label="Título do capítulo" group>
                  <Seg
                    value={layout.chapterTitleCase}
                    options={[
                      ["normal", "Normal"],
                      ["upper", "CAIXA ALTA"],
                      ["smallcaps", "Versalete"],
                    ]}
                    onChange={(chapterTitleCase) => setLayout({ chapterTitleCase })}
                  />
                </Field>
                <Field label="Capitular" group>
                  <Seg
                    value={layout.dropCap ? String(layout.dropLines) : "0"}
                    options={[
                      ["0", "Sem"],
                      ["2", "2 linhas"],
                      ["3", "3 linhas"],
                    ]}
                    onChange={(v) =>
                      setLayout(
                        v === "0" ? { dropCap: false } : { dropCap: true, dropLines: Number(v) },
                      )
                    }
                  />
                </Field>
                <Check
                  label="Primeira linha do capítulo em versalete"
                  checked={layout.smallCapsLead}
                  onChange={(smallCapsLead) => setLayout({ smallCapsLead })}
                />
              </Group>
              <Group title="Página" hint="Número da página e cabeço">
                <Field label="Número da página (fólio)">
                  <select
                    className="tool-select"
                    value={layout.folio}
                    onChange={(e) => setLayout({ folio: e.target.value as LayoutDesign["folio"] })}
                  >
                    <option value="outer-bottom">Embaixo, no canto de fora</option>
                    <option value="center-bottom">Embaixo, no meio</option>
                    <option value="outer-top">Em cima, no canto de fora</option>
                    <option value="none">Sem número</option>
                  </select>
                </Field>
                <Field label="Cabeço (título corrente)">
                  <select
                    className="tool-select"
                    value={layout.runningHeads ? layout.heads : "none"}
                    onChange={(e) =>
                      setLayout(
                        e.target.value === "none"
                          ? { runningHeads: false }
                          : { runningHeads: true, heads: e.target.value as LayoutDesign["heads"] },
                      )
                    }
                  >
                    <option value="author-title">Autor nas pares, título nas ímpares</option>
                    <option value="title-title">Título nas duas páginas</option>
                    <option value="none">Sem cabeço</option>
                  </select>
                </Field>
              </Group>
              <Group
                title="Créditos e ISBN"
                hint="Verso da folha de rosto: edição, editora, ISBN e ficha"
                open={!!(layout.edition || layout.publisher || layout.isbn || layout.catalog)}
              >
                <div className="design-row two">
                  <Field label="Edição">
                    <input
                      value={layout.edition}
                      placeholder={`1ª edição, ${new Date().getFullYear()}`}
                      onChange={(e) => setLayout({ edition: e.target.value })}
                    />
                  </Field>
                  <Field label="Editora ou selo">
                    <input
                      value={layout.publisher}
                      placeholder="Edição do autor"
                      onChange={(e) => setLayout({ publisher: e.target.value })}
                    />
                  </Field>
                </div>
                <IsbnField value={layout.isbn} onChange={(isbn) => setLayout({ isbn })} />
                <Field
                  label="Ficha catalográfica (CIP)"
                  hint="Feita por um bibliotecário (exigência para livros com ISBN). Cole como recebeu; sai num quadro, no pé da página de créditos."
                >
                  <textarea
                    rows={4}
                    className="mono-area"
                    value={layout.catalog}
                    onChange={(e) => setLayout({ catalog: e.target.value })}
                  />
                </Field>
              </Group>
              <Group
                title="Dedicatória e epígrafe"
                hint="Páginas antes do sumário (vazio = não entra)"
                open={!!(layout.dedication || layout.epigraph)}
              >
                <Field label="Dedicatória" hint="Numa página só, alinhada à direita, em itálico.">
                  <textarea
                    rows={2}
                    value={layout.dedication}
                    placeholder="Para…"
                    onChange={(e) => setLayout({ dedication: e.target.value })}
                  />
                </Field>
                <Field label="Epígrafe" hint="Uma citação que abre o livro.">
                  <textarea
                    rows={3}
                    value={layout.epigraph}
                    onChange={(e) => setLayout({ epigraph: e.target.value })}
                  />
                </Field>
                {layout.epigraph.trim() && (
                  <Field label="Autor da epígrafe">
                    <input
                      value={layout.epigraphSource}
                      placeholder="Ex.: Fernando Pessoa"
                      onChange={(e) => setLayout({ epigraphSource: e.target.value })}
                    />
                  </Field>
                )}
              </Group>
              <Group
                title="Agradecimentos e colofão"
                hint="Páginas depois do último capítulo"
                open={!!(layout.acknowledgments || layout.colophon)}
              >
                <Field
                  label="Agradecimentos"
                  hint="Vazio = não entra. Uma linha em branco separa os parágrafos."
                >
                  <textarea
                    rows={4}
                    value={layout.acknowledgments}
                    onChange={(e) => setLayout({ acknowledgments: e.target.value })}
                  />
                </Field>
                <Check
                  label="Colofão na última página"
                  checked={layout.colophon}
                  onChange={(colophon) => setLayout({ colophon })}
                />
                {layout.colophon && <p className="design-measure">{colophonText(layout)}</p>}
              </Group>
              <button
                type="button"
                className="link-btn design-reset"
                onClick={() =>
                  commit(
                    {
                      ...design,
                      // Volta o desenho do miolo, mas guarda os textos (dedicatória, ISBN…).
                      layout: { ...DEFAULT_DESIGN.layout, ...pickMatter(layout) },
                    },
                    "reset",
                  )
                }
              >
                Voltar ao padrão
              </button>
            </>
          )}
        </div>

        <Preflight issues={issues} checking={!counted && !layout.pages} onGo={setTab} />
        <div className="design-actions">
          <span className="muted">Arquivos para a gráfica e as lojas:</span>
          <button
            type="button"
            className="btn ghost sm"
            disabled={!!busy}
            onClick={() => void printInterior()}
          >
            <Icon name="print" size={15} /> {busy === "miolo" ? "Gerando…" : "PDF do miolo"}
          </button>
          <button
            type="button"
            className="btn ghost sm"
            disabled={!!busy}
            onClick={() => void printCover()}
          >
            <Icon name="print" size={15} /> {busy === "capa" ? "Gerando…" : "PDF da capa aberta"}
          </button>
          <button
            type="button"
            className="btn ghost sm"
            disabled={!!busy}
            onClick={() => void saveEbookCover()}
          >
            <Icon name="image" size={15} /> {busy === "png" ? "Gerando…" : "Capa para e-book (PNG)"}
          </button>
        </div>
      </div>

      <section className="design-preview" aria-label="Prévia">
        <div className="design-history">
          <button
            type="button"
            className="icon-btn"
            aria-label="Desfazer"
            title="Desfazer (Ctrl+Z)"
            disabled={!history.past.length}
            onClick={undo}
          >
            <Icon name="undo" size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Refazer"
            title="Refazer (Ctrl+Shift+Z)"
            disabled={!history.future.length}
            onClick={redo}
          >
            <Icon name="redo" size={16} />
          </button>
        </div>
        <div className="design-preview-tabs segmented" role="radiogroup" aria-label="Prévia">
          {(
            [
              ["3d", "Livro 3D"],
              ["aberta", "Capa aberta"],
              ["pagina", "Miolo paginado"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={preview === id}
              onClick={() => setPreview(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {preview === "3d" &&
          (faces ? (
            <Book3D
              front={faces.front}
              back={faces.back}
              spine={faces.spine}
              widthMm={TRIM[layout.trim].w}
              heightMm={TRIM[layout.trim].h}
              spineMm={spine}
            />
          ) : (
            <div className="editor-state" aria-busy="true" />
          ))}
        {preview === "aberta" && spread && (
          <div className="design-spread">
            <img src={spread} alt="Capa aberta: quarta capa, lombada e capa" />
            <p className="muted">
              Da esquerda para a direita: {cover.flaps && "orelha, "}quarta capa, lombada, capa
              {cover.flaps && ", orelha"}. A borda de 3 mm (sangria) é cortada pela gráfica.
            </p>
          </div>
        )}
        {preview === "pagina" && (
          <InteriorSpreads
            book={ready ? interior.book : null}
            chapterTitles={project.chapters.map((c) => c.title)}
          />
        )}
      </section>
    </div>
  );
}

/**
 * Campo com título. `group`: para grupos de botões, que não podem ficar dentro
 * de um <label> (clicar no título acionaria o primeiro botão).
 */
function Field({
  label,
  hint,
  group,
  children,
}: {
  label: string;
  hint?: string;
  group?: boolean;
  children: ReactNode;
}) {
  if (group) {
    return (
      <div className="design-field" role="group" aria-label={label}>
        <span>{label}</span>
        {children}
        {hint && <small className="hint">{hint}</small>}
      </div>
    );
  }
  return (
    <label className="design-field">
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

/** Botões de escolha única (segmentado). */
function Seg<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange(v: T): void;
}) {
  return (
    <div className="segmented wide" role="radiogroup">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <label className="design-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/**
 * Número com − e + dos lados e a unidade ao lado (tirada do fim do rótulo,
 * entre parênteses: "Corpo (pt)" mostra "pt").
 */
function Num({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange(v: number): void;
}) {
  const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(label);
  const name = m ? m[1]! : label;
  const unit = m ? m[2]! : "mm";
  const digits = String(step).split(".")[1]?.length ?? 0;
  const bump = (d: number) => onChange(Math.max(0, +(value + d * step).toFixed(digits)));
  return (
    <div className="design-field design-num">
      <span>{name}</span>
      <div className="num-box">
        <button
          type="button"
          aria-label={`Diminuir ${name.toLowerCase()}`}
          onClick={() => bump(-1)}
        >
          −
        </button>
        <input
          type="number"
          step={step}
          value={value}
          aria-label={name}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (e.target.value !== "" && v >= 0) onChange(v);
          }}
        />
        <small aria-hidden="true">{unit.replace("× corpo", "×").replace("% da página", "%")}</small>
        <button type="button" aria-label={`Aumentar ${name.toLowerCase()}`} onClick={() => bump(1)}>
          +
        </button>
      </div>
    </div>
  );
}

/** Seção recolhível do formulário (um cartão com título e descrição curta). */
function Group({
  title,
  hint,
  open = true,
  children,
}: {
  title: string;
  hint?: string;
  /** Começa aberto (padrão) ou fechado. */
  open?: boolean;
  children: ReactNode;
}) {
  // Só o estado inicial: depois quem abre e fecha é a pessoa (apagar o texto de
  // um grupo não pode fechá-lo no meio da digitação).
  const [initial] = useState(open);
  return (
    <details className="design-group" open={initial}>
      <summary>
        <span>
          <b>{title}</b>
          {hint && <small>{hint}</small>}
        </span>
        <Icon name="down" size={14} />
      </summary>
      <div className="design-group-body">{children}</div>
    </details>
  );
}

/** Miniatura de uma página de abertura no modelo (título, capitular e linhas de texto). */
function TemplateThumb({ t }: { t: BookTemplate }) {
  const l = t.layout;
  const title =
    l.chapterTitleCase === "upper"
      ? "O COMEÇO"
      : l.chapterTitleCase === "smallcaps"
        ? "o começo"
        : "O começo";
  const num = { arabic: "1", roman: "I", words: "Um", none: "" }[l.chapterNumber];
  const label = [l.chapterLabel, num].filter(Boolean).join(" ");
  const lines = [100, 96, 100, 92, 100, 70];
  return (
    <span
      className={"tpl-page" + (l.align === "left" ? " left" : "")}
      style={{ fontFamily: FONTS[l.font].css, paddingTop: `${8 + l.chapterSink * 0.5}%` }}
      aria-hidden="true"
    >
      {label && <i className="tpl-label">{label}</i>}
      <span
        className="tpl-title"
        style={{
          fontSize: `${Math.min(l.chapterTitleSize * 5, 10)}px`,
          fontVariant: l.chapterTitleCase === "smallcaps" ? "small-caps" : undefined,
        }}
      >
        {title}
      </span>
      <span className="tpl-text" style={{ gap: `${2 + l.leading + l.paraSpace * 3}px` }}>
        {l.dropCap && <b className={"tpl-drop d" + l.dropLines}>E</b>}
        {lines.map((w, i) => (
          <i
            key={i}
            style={{
              width: `${l.align === "left" ? w - (i % 3) * 9 : w}%`,
              marginLeft: i > 0 && l.indent && i % 3 === 0 ? `${l.indent * 6}px` : undefined,
              height: `${Math.max(1.5, l.size / 6)}px`,
            }}
          />
        ))}
      </span>
    </span>
  );
}

/** Os textos do pré e pós-texto (o "Voltar ao padrão" não apaga). */
const pickMatter = (l: LayoutDesign) => ({
  dedication: l.dedication,
  epigraph: l.epigraph,
  epigraphSource: l.epigraphSource,
  acknowledgments: l.acknowledgments,
  colophon: l.colophon,
  publisher: l.publisher,
  edition: l.edition,
  isbn: l.isbn,
  catalog: l.catalog,
  pages: l.pages,
  paper: l.paper,
});

function IsbnField({ value, onChange }: { value: string; onChange(v: string): void }) {
  const ok = normalizeIsbn(value);
  return (
    <Field
      label="ISBN"
      hint={
        !value.trim()
          ? "Pedido à Câmara Brasileira do Livro (CBL). Com ele, o código de barras da quarta capa é gerado sozinho."
          : ok
            ? `Válido: ${ok.slice(0, 3)}-${ok.slice(3, 12)}-${ok[12]}. O código de barras é gerado sozinho.`
            : "Não confere: verifique os dígitos (o último é o verificador)."
      }
    >
      <input
        value={value}
        inputMode="numeric"
        placeholder="978-65-…"
        aria-invalid={!!value.trim() && !ok}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

/** Verificação antes da gráfica: o que pode sair errado na impressão. */
function Preflight({
  issues,
  checking,
  onGo,
}: {
  issues: Issue[];
  checking: boolean;
  onGo(tab: Tab): void;
}) {
  const problems = issues.filter((i) => i.level === "problema").length;
  const tips = issues.length - problems;
  const summary = checking
    ? "Verificando…"
    : problems
      ? `${problems} ${problems === 1 ? "problema" : "problemas"} para a gráfica`
      : "Pronto para a gráfica";
  return (
    <details className={"preflight" + (problems ? " bad" : " ok")}>
      <summary>
        <span className="pf-dot" aria-hidden="true">
          {problems ? "!" : "✓"}
        </span>
        <b>{summary}</b>
        {tips > 0 && (
          <span className="muted">
            {tips} {tips === 1 ? "dica" : "dicas"}
          </span>
        )}
      </summary>
      {issues.length ? (
        <ul>
          {issues.map((i) => (
            <li key={i.text} className={i.level}>
              <span>{i.text}</span>
              <button type="button" className="link-btn" onClick={() => onGo(i.tab)}>
                {TABS.find((t) => t.id === i.tab)?.label ?? "Ver"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">
          Imagens, margens, texto, lombada e páginas conferidos. Nada a corrigir.
        </p>
      )}
    </details>
  );
}

/** Combinações prontas: fundo, degradê, texto e destaque. */
const PALETTES: { name: string; c: [string, string, string, string] }[] = [
  { name: "Noite", c: ["#1c2a4a", "#0b1020", "#f5efe3", "#e7c27d"] },
  { name: "Vinho", c: ["#5a1626", "#2a0a12", "#f6eadf", "#d9a35b"] },
  { name: "Floresta", c: ["#1f3b2f", "#0d1d16", "#eef0e4", "#c9b46a"] },
  { name: "Areia", c: ["#efe4cf", "#d9c6a3", "#2b2118", "#9a3d22"] },
  { name: "Névoa", c: ["#dfe5ea", "#b9c4cf", "#1d2733", "#b0553a"] },
  { name: "Carvão", c: ["#2a2a2a", "#111111", "#f2f2f2", "#e05a3a"] },
];

/** As cores da capa: amostra viva, combinações prontas e as quatro cores. */
function CoverColors({
  cover,
  onChange,
}: {
  cover: BookDesign["cover"];
  onChange(p: Partial<BookDesign["cover"]>): void;
}) {
  const bg = (b: string, b2: string) => (b2 ? `linear-gradient(160deg, ${b}, ${b2})` : b);
  const same = (c: string[]) =>
    c[0] === cover.background &&
    c[1] === cover.background2 &&
    c[2] === cover.textColor &&
    c[3] === cover.accent;
  return (
    <div className="cover-colors">
      <div className="cc-top">
        <div
          className="cc-sample"
          style={{ background: bg(cover.background, cover.background2), color: cover.textColor }}
          aria-hidden="true"
        >
          <b>Aa</b>
          <i style={{ background: cover.accent }} />
        </div>
        <div className="cc-palettes" role="group" aria-label="Combinações prontas">
          {PALETTES.map((p) => (
            <button
              key={p.name}
              type="button"
              className="cc-palette"
              title={p.name}
              aria-label={p.name}
              aria-pressed={same(p.c)}
              style={{ background: bg(p.c[0], p.c[1]), color: p.c[2] }}
              onClick={() =>
                onChange({
                  background: p.c[0],
                  background2: p.c[1],
                  textColor: p.c[2],
                  accent: p.c[3],
                })
              }
            >
              <span>Aa</span>
              <i style={{ background: p.c[3] }} />
            </button>
          ))}
        </div>
      </div>
      <div className="cc-list">
        <Color
          label="Fundo"
          value={cover.background}
          onChange={(background) => onChange({ background })}
        />
        <Color
          label="Degradê"
          value={cover.background2}
          optional
          onChange={(background2) => onChange({ background2 })}
        />
        <Color
          label="Texto"
          value={cover.textColor}
          onChange={(textColor) => onChange({ textColor })}
        />
        <Color label="Destaque" value={cover.accent} onChange={(accent) => onChange({ accent })} />
      </div>
    </div>
  );
}

function Color({
  label,
  value,
  optional,
  onChange,
}: {
  label: string;
  value: string;
  optional?: boolean;
  onChange(v: string): void;
}) {
  return (
    <div className={"design-color" + (value ? "" : " empty")}>
      <label>
        <span className="dc-dot" style={value ? { background: value } : undefined}>
          <input
            type="color"
            value={value || "#000000"}
            onChange={(e) => onChange(e.target.value)}
            aria-label={label}
          />
        </span>
        <span className="dc-name">{label}</span>
        <span className="dc-hex">{value ? value.toUpperCase() : "sem"}</span>
      </label>
      {optional && value && (
        <button
          type="button"
          className="dc-clear"
          aria-label={`Remover ${label.toLowerCase()}`}
          title="Remover"
          onClick={() => onChange("")}
        >
          ×
        </button>
      )}
    </div>
  );
}

function FontSelect({ value, onChange }: { value: FontId; onChange(v: FontId): void }) {
  return (
    <select
      className="tool-select"
      value={value}
      onChange={(e) => onChange(e.target.value as FontId)}
    >
      {Object.entries(FONTS).map(([id, f]) => (
        <option key={id} value={id} style={{ fontFamily: f.css }}>
          {f.label}
        </option>
      ))}
    </select>
  );
}

/** Pixels para imprimir uma medida (mm, com a sangria) a 300 dpi. */
const printPx = (mm: number) => Math.ceil(((mm + 6) / 25.4) * 300);

function ImagePicker({
  label,
  value,
  images,
  trim,
  widthMm,
  empty = "Sem imagem (só cor)",
  onChange,
  onUpload,
}: {
  trim: LayoutDesign["trim"];
  /** Largura da parte (mm), quando não é a da página (a lombada). */
  widthMm?: number;
  /** Texto da opção "nenhuma imagem". */
  empty?: string;
  label: string;
  value: string;
  images: string[];
  onChange(src: string): void;
  onUpload(file: File): Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="design-field">
      <span>{label}</span>
      <div className="design-image">
        <select className="tool-select" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{empty}</option>
          {images.map((name) => (
            <option key={name} value={`${ATTACHMENTS_DIR}/${name}`}>
              {name}
            </option>
          ))}
        </select>
        <button type="button" className="btn ghost sm" onClick={() => input.current?.click()}>
          Escolher imagem…
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onUpload(f);
            e.target.value = "";
          }}
        />
      </div>
      <small className="hint">
        Para a impressão sair nítida, use uma imagem de pelo menos{" "}
        {printPx(widthMm ?? TRIM[trim].w)} × {printPx(TRIM[trim].h)} px.
      </small>
    </div>
  );
}
