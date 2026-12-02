import * as Y from "yjs";
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from "@tiptap/y-tiptap";
import type { VaultFs } from "../platform/types";
import { NOTE_KINDS, type FsOp, type Project } from "../manuscript/types";
import { allDocs, chapterDirPath, createProject, findDoc, scenePath } from "../manuscript/tree";
import { parseMarkdown, splitFrontmatter } from "../markdown/parse";
import { toMarkdown, toPlainText } from "../markdown/serialize";
import type { PMNode } from "../markdown/types";
import { countWords } from "../manuscript/wordCount";
import { textSchema, YDOC_FIELD } from "../editor/extensions";
import { renameLinksInText } from "../links/links";
import { PROJECT_FILE, ydocPath } from "./paths";
import { sanitizeFields } from "../manuscript/fields";
import { moveToTrash } from "./trash";

/*
 * Leitura e gravação de um vault. Cada cena é guardada em dois formatos:
 *  - manuscrito/<capítulo>/<cena>.md  → texto legível, a fonte da verdade para o usuário
 *  - .talia/ydoc/<id>.yjs           → estado do editor, usado para mesclar edições no sync
 */

export class VaultError extends Error {}

/**
 * Cria um projeto na raiz do vault. A pasta pode já ter outros arquivos:
 * nada que já existe é sobrescrito.
 */
export async function createVault(fs: VaultFs, title: string): Promise<Project> {
  if (await fs.exists(PROJECT_FILE)) throw new VaultError("Essa pasta já é um projeto da Tália.");
  const project = createProject(title);
  const writeNew = async (path: string, text: string) => {
    if (!(await fs.exists(path))) await fs.writeText(path, text);
  };
  for (const chapter of project.chapters) {
    for (const scene of chapter.scenes) {
      await writeNew(scenePath(chapter, scene), sceneFile(scene, ""));
    }
  }
  await writeNew(
    "LEIA-ME.md",
    `# ${project.title}\n\nEste é um projeto da Tália.\n\n` +
      "- `manuscrito/` guarda os capítulos e as cenas em Markdown, legíveis em qualquer editor de texto.\n" +
      "- `notas/` guarda os personagens, lugares e ideias.\n" +
      "- `anexos/` guarda as imagens, vídeos, áudios e outros arquivos usados nos textos.\n" +
      "- `.talia/` guarda a ordem dos capítulos, o histórico e os dados do app. Não apague essa pasta.\n",
  );
  await saveProject(fs, project);
  return project;
}

export async function loadProject(fs: VaultFs): Promise<Project> {
  const raw = await fs.readText(PROJECT_FILE);
  if (raw === null) throw new VaultError("Essa pasta não é um projeto da Tália.");
  let data: Project;
  try {
    data = JSON.parse(raw) as Project;
  } catch {
    throw new VaultError("O arquivo .talia/project.json está corrompido.");
  }
  if (data.format !== 1) {
    throw new VaultError("Este projeto foi criado por uma versão mais nova da Tália.");
  }
  // Projetos criados antes das notas existirem. Imagem de ficha só se apontar
  // para um arquivo de anexos/ (o project.json pode ter sido editado por fora).
  const project = {
    ...data,
    // Parte do livro (opcional): só texto curto.
    chapters: Array.isArray(data.chapters)
      ? data.chapters.map((c) => {
          if (!c || typeof c !== "object" || c.part === undefined) return c;
          const rest = { ...c };
          if (typeof c.part === "string") rest.part = c.part.slice(0, 200);
          else delete rest.part;
          return rest;
        })
      : data.chapters,
    notes: (data.notes ?? []).map((n) => {
      const rest = { ...n };
      if (n.image !== undefined && !validNoteImage(n.image)) delete rest.image;
      const images = Array.isArray(n.images)
        ? [...new Set(n.images.filter(validNoteImage))]
            .filter((s) => s !== rest.image)
            .slice(0, 100)
        : [];
      if (images.length) rest.images = images;
      else delete rest.images;
      const fields = sanitizeFields(n.fields);
      if (fields) rest.fields = fields;
      else delete rest.fields;
      return rest;
    }),
  };
  validateProject(project);
  return project;
}

/** Imagem de ficha válida: `anexos/<arquivo>`, sem subir de pasta. */
export function validNoteImage(v: unknown): v is string {
  return typeof v === "string" && v.startsWith("anexos/") && safeName(v.slice("anexos/".length));
}

/** Nome de pasta ou arquivo que não sai do lugar (sem "/", "\\", ":", "..", controle). */
const safeName = (n: unknown) =>
  // eslint-disable-next-line no-control-regex -- caracteres de controle não podem estar em nomes
  typeof n === "string" && n !== "" && n !== "." && n !== ".." && !/[/\\:\u0000-\u001f]/.test(n);

/**
 * Confere a estrutura de um project.json (editado fora do app ou vindo do
 * Drive): nomes de pasta e de arquivo seguros, ids e listas no lugar.
 */
export function validateProject(p: Project): void {
  const bad = (what: string) => {
    throw new VaultError(
      `Não foi possível abrir o projeto: a lista de capítulos e notas está danificada (${what}). Restaure uma cópia da pasta .talia ou fale com o suporte.`,
    );
  };
  if (!p || typeof p !== "object" || !Array.isArray(p.chapters) || !Array.isArray(p.notes ?? []))
    bad("estrutura");
  if (typeof p.title !== "string") bad("título");
  for (const c of p.chapters) {
    if (
      typeof c.id !== "string" ||
      typeof c.title !== "string" ||
      !safeName(c.dir) ||
      !Array.isArray(c.scenes)
    )
      bad("capítulo");
    for (const s of c.scenes) {
      if (
        typeof s.id !== "string" ||
        typeof s.title !== "string" ||
        !safeName(s.file) ||
        !s.file.endsWith(".md")
      )
        bad("cena");
    }
  }
  for (const n of p.notes ?? []) {
    if (
      typeof n.id !== "string" ||
      typeof n.title !== "string" ||
      !safeName(n.file) ||
      !(NOTE_KINDS as readonly string[]).includes(n.kind)
    )
      bad("nota");
  }
}

export async function saveProject(fs: VaultFs, project: Project): Promise<void> {
  await fs.writeText(PROJECT_FILE, JSON.stringify(project, null, 2) + "\n");
}

/** Aplica no disco as operações geradas por uma mudança na estrutura. */
export async function applyOps(fs: VaultFs, ops: FsOp[]): Promise<void> {
  for (const op of ops) {
    if (op.kind === "move") {
      if (await fs.exists(op.from)) await fs.rename(op.from, op.to);
    } else {
      await moveToTrash(fs, op.path, op.item, op.sceneIds);
    }
  }
}

export async function ensureChapterDirs(fs: VaultFs, project: Project) {
  for (const c of project.chapters) {
    if (c.scenes.length === 0 && !(await fs.exists(chapterDirPath(c)))) {
      await fs.writeText(`${chapterDirPath(c)}/.keep`, "");
    }
  }
}

export function sceneFile(doc: { id: string; title: string }, markdown: string) {
  return `---\nid: ${doc.id}\ntitle: ${JSON.stringify(doc.title)}\n---\n\n${markdown}`;
}

function requireDoc(project: Project, id: string) {
  const doc = findDoc(project, id);
  if (!doc) throw new VaultError("Texto não encontrado no projeto.");
  return doc;
}

/** Atualiza o título no cabeçalho do .md depois de renomear a cena ou nota. */
export async function rewriteSceneHeader(fs: VaultFs, project: Project, id: string) {
  const doc = findDoc(project, id);
  if (!doc) return;
  const md = await fs.readText(doc.path);
  if (md === null) return;
  await fs.writeText(doc.path, sceneFile(doc, splitFrontmatter(md).body.replace(/^\n/, "")));
}

/** Grava o texto de uma cena a partir de Markdown (usado no projeto de exemplo). */
export async function writeSceneMarkdown(
  fs: VaultFs,
  project: Project,
  sceneId: string,
  markdown: string,
) {
  const doc = findDoc(project, sceneId);
  if (doc) await fs.writeText(doc.path, sceneFile(doc, markdown));
}

/** O texto (Markdown, sem o cabeçalho) de uma cena ou nota, para a edição rápida. */
export async function readDocBody(fs: VaultFs, project: Project, id: string): Promise<string> {
  const doc = requireDoc(project, id);
  const md = await fs.readText(doc.path);
  return md ? splitFrontmatter(md).body.replace(/\r\n?/g, "\n").replace(/^\n/, "") : "";
}

/** O .md da cena mudou no disco desde a última vez que o app leu ou gravou. */
export class ExternalChangeError extends Error {
  constructor(readonly diskText: string) {
    super("A cena foi alterada fora da Tália.");
  }
}

/**
 * Compara só o texto, sem o cabeçalho. O cabeçalho muda quando a cena é
 * renomeada e isso não é uma edição de texto.
 */
export function sameText(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  // Arquivos salvos no Windows (Bloco de Notas, git) podem ter \r\n: não é uma edição.
  const body = (s: string) => splitFrontmatter(s).body.replace(/\r\n?/g, "\n").trim();
  return body(a) === body(b);
}

export async function readSceneFile(
  fs: VaultFs,
  project: Project,
  sceneId: string,
): Promise<string | null> {
  const doc = findDoc(project, sceneId);
  return doc ? fs.readText(doc.path) : null;
}

export interface LoadedScene {
  doc: Y.Doc;
  /** Conteúdo do .md quando a cena foi carregada (null se não existia). */
  diskText: string | null;
  /**
   * Texto do .md quando ele foi alterado fora do app. O editor aplica esse
   * texto como uma edição, para o histórico Yjs (e o futuro sync) continuar.
   */
  external: PMNode | null;
}

export async function loadSceneDoc(
  fs: VaultFs,
  project: Project,
  sceneId: string,
): Promise<LoadedScene> {
  const ref = requireDoc(project, sceneId);
  const [bytes, md] = await Promise.all([fs.readBytes(ydocPath(sceneId)), fs.readText(ref.path)]);

  if (bytes) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, bytes);
    const fromDoc = toMarkdown(yDocToProsemirrorJSON(doc, YDOC_FIELD) as PMNode);
    const external = md !== null && !sameText(fromDoc, md) ? parseMarkdown(md) : null;
    return { doc, diskText: md, external };
  }
  return {
    doc: prosemirrorJSONToYDoc(textSchema, parseMarkdown(md ?? ""), YDOC_FIELD),
    diskText: md,
    external: null,
  };
}

/**
 * Grava a cena. `expected` é o conteúdo que o app sabe que está no disco; se
 * o .md tiver outro texto, alguém mudou o arquivo por fora e nada é gravado
 * (ExternalChangeError), para não apagar essa mudança.
 */
export async function saveScene(
  fs: VaultFs,
  project: Project,
  sceneId: string,
  doc: Y.Doc,
  expected: string | null,
): Promise<{ words: number; text: string; written: string }> {
  const ref = requireDoc(project, sceneId);
  const path = ref.path;
  const current = await fs.readText(path);
  // Arquivo apagado por fora não é conflito: nenhum texto se perde ao recriá-lo.
  if (current !== null && !sameText(current, expected)) throw new ExternalChangeError(current);

  const json = yDocToProsemirrorJSON(doc, YDOC_FIELD) as PMNode;
  const written = sceneFile(ref, toMarkdown(json));
  await fs.writeBytes(ydocPath(sceneId), Y.encodeStateAsUpdate(doc));
  await fs.writeText(path, written);
  const text = toPlainText(json);
  return { words: countWords(text), text, written };
}

/**
 * Lê o texto de todas as cenas e notas: contagem de palavras e texto puro
 * (usado para encontrar os links e menções do grafo).
 */
export async function readProjectTexts(
  fs: VaultFs,
  project: Project,
): Promise<{ words: Record<string, number>; texts: Record<string, string> }> {
  const words: Record<string, number> = {};
  const texts: Record<string, string> = {};
  await Promise.all(
    allDocs(project).map(async (d) => {
      const md = await fs.readText(d.path);
      const text = md ? toPlainText(parseMarkdown(md)) : "";
      texts[d.id] = text;
      words[d.id] = countWords(text);
    }),
  );
  return { words, texts };
}

/**
 * Depois de renomear uma cena ou nota, troca [[Antigo]] por [[Novo]] nos
 * arquivos dos outros textos. `skip` são os textos abertos no editor, que
 * fazem a troca por conta própria.
 *
 * O estado Yjs desses textos não é tocado: ao abrir, o app percebe que o .md
 * mudou e aplica a diferença como uma edição (veja loadSceneDoc).
 */
export async function renameLinksInFiles(
  fs: VaultFs,
  project: Project,
  oldTitle: string,
  newTitle: string,
  skip: Set<string>,
): Promise<{ id: string; text: string; count: number }[]> {
  const changed: { id: string; text: string; count: number }[] = [];
  for (const d of allDocs(project)) {
    if (skip.has(d.id)) continue;
    const md = await fs.readText(d.path);
    if (!md || !md.includes("[[")) continue;
    // Troca direto no texto do .md (sem reconverter o Markdown, que poderia mudar outras coisas).
    const { body } = splitFrontmatter(md);
    const r = renameLinksInText(body, oldTitle, newTitle);
    if (r.count === 0) continue;
    await fs.writeText(d.path, md.slice(0, md.length - body.length) + r.text);
    changed.push({ id: d.id, text: toPlainText(parseMarkdown(r.text)), count: r.count });
  }
  return changed;
}
