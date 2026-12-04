/** Pasta interna do app dentro de cada vault. */
const META_DIR = ".talia";
export const PROJECT_FILE = `${META_DIR}/project.json`;
/** Estado Yjs de cada cena (usado para mesclar edições no sync). */
const YDOC_DIR = `${META_DIR}/ydoc`;
/** Versões guardadas do projeto (histórico). */
export const HISTORY_DIR = `${META_DIR}/versoes`;
/** Dados refeitos pelo app (ex.: o fundo nítido do mapa): só neste computador. */
export const CACHE_DIR = `${META_DIR}/cache`;
/** Cenas e capítulos excluídos vão para cá em vez de sumir. */
export const TRASH_DIR = `${META_DIR}/lixeira`;
/** Textos legíveis do livro. */
export const MANUSCRIPT_DIR = "manuscrito";
/** Imagens, vídeos, áudios e outros arquivos usados nos textos. */
export const ATTACHMENTS_DIR = "anexos";
/** Personagens, lugares e ideias. */
export const NOTES_DIR = "notas";

export const ydocPath = (sceneId: string) => `${YDOC_DIR}/${sceneId}.yjs`;
/** Comentários de cada cena (ancorados no texto por posições do Yjs). */
export const COMMENTS_DIR = `${META_DIR}/comentarios`;
export const commentsPath = (sceneId: string) => `${COMMENTS_DIR}/${sceneId}.json`;

/** Converte um título em nome de arquivo seguro em Windows, macOS e Linux. */
export function slugify(title: string): string {
  const s = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  // Nomes reservados no Windows (con, aux, nul...) não podem ser arquivo nem pasta.
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/.test(s)) return `${s}-1`;
  return s || "sem-titulo";
}

/** Devolve `base`, ou `base-2`, `base-3`... o primeiro que não estiver em uso. */
export function uniqueName(base: string, taken: Set<string>, ext = ""): string {
  let name = base + ext;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}${ext}`;
  return name;
}

/**
 * Nome de pasta legível para o projeto no desktop: mantém acentos e espaços,
 * tira só o que Windows, macOS e Linux não aceitam.
 */
export function folderName(title: string): string {
  const s = title
    // eslint-disable-next-line no-control-regex -- caracteres de controle são proibidos em nomes de arquivo
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 80)
    .trim();
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) || !s ? "Meu livro" : s;
}
