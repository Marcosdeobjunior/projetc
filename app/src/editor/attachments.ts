import { validAlign, validWidth } from "../markdown/imageMark";
import { Node, mergeAttributes, type Editor } from "@tiptap/core";
import type { VaultFs } from "../platform/types";
import { ATTACHMENTS_DIR, slugify, uniqueName } from "../vault/paths";

/*
 * Anexos: imagens, vídeos, áudios e outros arquivos copiados para a pasta
 * `anexos/` do projeto. No texto ficam como um bloco que, no .md, vira
 * `![nome](anexos/arquivo.ext)`.
 */

export { ATTACHMENTS_DIR };

export type AttachmentKind = "image" | "video" | "audio" | "file";

const TYPES: Record<string, [AttachmentKind, string]> = {
  png: ["image", "image/png"],
  jpg: ["image", "image/jpeg"],
  jpeg: ["image", "image/jpeg"],
  gif: ["image", "image/gif"],
  webp: ["image", "image/webp"],
  avif: ["image", "image/avif"],
  bmp: ["image", "image/bmp"],
  svg: ["image", "image/svg+xml"],
  mp4: ["video", "video/mp4"],
  m4v: ["video", "video/mp4"],
  webm: ["video", "video/webm"],
  mov: ["video", "video/quicktime"],
  ogv: ["video", "video/ogg"],
  mp3: ["audio", "audio/mpeg"],
  wav: ["audio", "audio/wav"],
  ogg: ["audio", "audio/ogg"],
  oga: ["audio", "audio/ogg"],
  opus: ["audio", "audio/ogg"],
  m4a: ["audio", "audio/mp4"],
  aac: ["audio", "audio/aac"],
  flac: ["audio", "audio/flac"],
};

const ext = (name: string) => name.split(".").pop()!.toLowerCase();

export function attachmentKind(name: string): AttachmentKind {
  return TYPES[ext(name)]?.[0] ?? "file";
}

export const KIND_ICON: Record<AttachmentKind, string> = {
  image: "image",
  video: "video",
  audio: "audio",
  file: "file",
};

/** Nome seguro e único dentro de `anexos/`, mantendo a extensão. */
export function attachmentName(original: string, taken: Set<string>): string {
  const dot = original.lastIndexOf(".");
  const base = slugify(dot > 0 ? original.slice(0, dot) : original);
  const extension = dot > 0 ? "." + slugify(original.slice(dot + 1)).slice(0, 10) : "";
  return uniqueName(base, taken, extension);
}

/** Copia arquivos para `anexos/`. Devolve os atributos dos blocos a inserir no texto. */
export async function importFiles(fs: VaultFs, files: File[]) {
  // Sem diferenciar maiúsculas: no Windows e no macOS "Mapa.png" e "mapa.png" são o mesmo arquivo.
  const taken = new Set((await fs.list(ATTACHMENTS_DIR)).map((n) => n.toLowerCase()));
  const out: { src: string; name: string }[] = [];
  for (const file of files) {
    const name = attachmentName(file.name || "colado.png", taken);
    taken.add(name);
    const src = `${ATTACHMENTS_DIR}/${name}`;
    await fs.writeBytes(src, new Uint8Array(await file.arrayBuffer()));
    out.push({ src, name: file.name || name });
  }
  return out;
}

export function insertAttachments(
  editor: Editor,
  items: { src: string; name: string }[],
  at?: number,
) {
  const content = items.map((attrs) => ({ type: "attachment", attrs }));
  const chain = editor.chain().focus();
  (at === undefined ? chain.insertContent(content) : chain.insertContentAt(at, content)).run();
}

/* ---------- Arquivos para mostrar no editor ---------- */

interface Source {
  fs: VaultFs;
  /** Abre o arquivo no programa padrão do computador (ou baixa, no navegador). */
  open(path: string): void;
}

let source: Source | null = null;
const urls = new Map<string, Promise<string | null>>();

/** Define de onde os anexos são lidos (o projeto aberto). */
export function setAttachmentSource(next: Source | null) {
  for (const p of urls.values()) void p.then((u) => u && URL.revokeObjectURL(u));
  urls.clear();
  source = next;
}

/** Esquece um arquivo lido antes (ele foi trocado ou apagado). */
export function forgetAttachment(src: string) {
  void urls.get(src)?.then((u) => u && URL.revokeObjectURL(u));
  urls.delete(src);
}

/** Endereço `blob:` com o conteúdo do anexo, ou null se o arquivo não existe. */
export function attachmentUrl(src: string): Promise<string | null> {
  let p = urls.get(src);
  if (!p) {
    const fs = source?.fs;
    p = fs
      ? fs.readBytes(src).then((bytes) =>
          bytes
            ? URL.createObjectURL(
                new Blob([bytes as Uint8Array<ArrayBuffer>], {
                  type: TYPES[ext(src)]?.[1] ?? "",
                }),
              )
            : null,
        )
      : Promise.resolve(null);
    urls.set(src, p);
  }
  return p;
}

export const openAttachment = (src: string) => source?.open(src);

/* ---------- Bloco do editor ---------- */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

export const Attachment = Node.create({
  name: "attachment",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: "" },
      name: { default: "" },
      // Só imagens: largura no livro ("" automático, "10".."100" % do texto, "page" página
      // inteira), posição ("" centro, "left", "right") e legenda.
      width: { default: "" },
      align: { default: "" },
      caption: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure[data-attachment]",
        getAttrs: (dom) => ({
          src: dom.getAttribute("data-src") ?? "",
          name: dom.getAttribute("data-name") ?? "",
          width: validWidth(dom.getAttribute("data-width")),
          align: validAlign(dom.getAttribute("data-align")),
          caption: dom.getAttribute("data-caption") ?? "",
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "figure",
      mergeAttributes(HTMLAttributes, {
        "data-attachment": "",
        "data-src": node.attrs.src,
        "data-name": node.attrs.name,
        "data-width": node.attrs.width,
        "data-align": node.attrs.align,
        "data-caption": node.attrs.caption,
      }),
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const src = String(node.attrs.src);
      const name = String(node.attrs.name || src.split("/").pop());
      const kind = attachmentKind(src);
      const dom = el("figure", `attachment kind-${kind}`);
      dom.contentEditable = "false";
      dom.title = `${name} · clique duas vezes para abrir`;

      let media: HTMLImageElement | HTMLVideoElement | HTMLAudioElement | null = null;
      if (kind === "image") {
        const img = el("img");
        img.alt = name;
        img.draggable = false;
        media = img;
      } else if (kind === "video" || kind === "audio") {
        const m = el(kind);
        m.controls = true;
        m.preload = "metadata";
        media = m;
      } else {
        const card = el("div", "attachment-file");
        card.innerHTML =
          '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4"/></svg>';
        const label = el("span");
        label.textContent = name;
        const ext = el("small");
        ext.textContent = src.split(".").pop()!.toUpperCase();
        card.append(label, ext);
        dom.append(card);
      }
      if (media) dom.append(media);

      const caption = el("figcaption");
      const captionText = String(node.attrs.caption ?? "");
      caption.textContent = kind === "image" && captionText ? captionText : name;
      if (kind === "image" && captionText) caption.classList.add("has-caption");
      if (kind !== "file") dom.append(caption);

      // Imagem: tamanho no livro, posição, página inteira e legenda.
      if (kind === "image") {
        const width = validWidth(node.attrs.width);
        const align = validAlign(node.attrs.align);
        if (width === "page") dom.classList.add("img-page");
        else if (width) dom.style.width = `${width}%`;
        if (align) dom.classList.add(`img-${align}`);
        const set = (attrs: Record<string, unknown>) => {
          const pos = typeof getPos === "function" ? getPos() : undefined;
          if (typeof pos !== "number") return;
          const { state, dispatch } = editor.view;
          dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }));
        };
        if (editor.isEditable) dom.append(imageTools(width, align, captionText, set, dom));
      }

      void attachmentUrl(src).then((url) => {
        if (!url) {
          dom.classList.add("missing");
          caption.textContent = `Arquivo não encontrado: ${src}`;
          if (kind === "file") dom.append(caption);
        } else if (media) {
          media.src = url;
        }
      });
      dom.addEventListener("dblclick", () => openAttachment(src));

      return {
        dom,
        // Os players tratam os próprios cliques (play, volume); a barra da imagem também.
        stopEvent: (e) =>
          e.target instanceof HTMLMediaElement ||
          (e.target instanceof Element && !!e.target.closest(".img-tools, .img-resize")),
        ignoreMutation: () => true,
      };
    };
  },
});

/** Barra da imagem (aparece ao passar o mouse): tamanhos, posição, legenda e a alça de redimensionar. */
function imageTools(
  width: string,
  align: string,
  caption: string,
  set: (attrs: Record<string, unknown>) => void,
  figure: HTMLElement,
): DocumentFragment {
  const frag = document.createDocumentFragment();
  const bar = el("div", "img-tools");
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Imagem no livro");
  const button = (label: string, title: string, on: boolean, click: () => void) => {
    const b = el("button", "img-tool" + (on ? " on" : ""));
    b.type = "button";
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", (e) => {
      e.preventDefault();
      click();
    });
    return b;
  };
  for (const w of ["25", "50", "75", "100"])
    bar.append(
      button(`${w}%`, `Largura: ${w}% da linha de texto`, width === w, () =>
        set({ width: width === w ? "" : w }),
      ),
    );
  bar.append(
    button(
      "Página",
      "Página inteira: a imagem ocupa a página toda, sem margens",
      width === "page",
      () => set({ width: width === "page" ? "" : "page", align: "" }),
    ),
  );
  if (width !== "page") {
    bar.append(el("span", "img-sep"));
    for (const [a, label, title] of [
      ["left", "⇤", "Encostada à esquerda"],
      ["", "↔", "No centro"],
      ["right", "⇥", "Encostada à direita"],
    ] as const)
      bar.append(button(label, title, align === a, () => set({ align: a })));
  }
  bar.append(el("span", "img-sep"));
  bar.append(
    button(
      caption ? "Legenda ✓" : "Legenda",
      "Texto embaixo da imagem, no livro",
      !!caption,
      () => {
        // Um campo dentro da própria barra (sem janelas do sistema).
        const input = el("input", "img-caption-input");
        input.value = caption;
        input.placeholder = "Legenda (Enter confirma, vazio tira)";
        input.maxLength = 300;
        let done = false;
        const commit = (save: boolean) => {
          if (done) return;
          done = true;
          if (save && input.value.trim() !== caption) set({ caption: input.value.trim() });
          else input.remove();
        };
        input.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit(true);
          else if (e.key === "Escape") commit(false);
        });
        input.addEventListener("blur", () => commit(true));
        bar.append(input);
        input.focus();
      },
    ),
  );
  frag.append(bar);

  // Alça no canto: arraste para redimensionar (em % da largura da linha de texto).
  if (width !== "page") {
    const handle = el("span", "img-resize");
    handle.title = "Arraste para redimensionar";
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const host = figure.parentElement;
      if (!host) return;
      const full = host.getBoundingClientRect().width;
      const start = figure.getBoundingClientRect();
      const fromRight = figure.classList.contains("img-right");
      handle.setPointerCapture(e.pointerId);
      let pct = (start.width / full) * 100;
      const move = (ev: PointerEvent) => {
        const w = fromRight ? start.right - ev.clientX : ev.clientX - start.left;
        pct = Math.max(10, Math.min(100, (w / full) * 100));
        figure.style.width = `${pct}%`;
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        set({ width: String(Math.round(pct / 5) * 5 || 10) });
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up, { once: true });
      handle.addEventListener("pointercancel", up, { once: true });
    });
    frag.append(handle);
  }
  return frag;
}
