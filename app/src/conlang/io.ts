/* Leitura e gravação dos idiomas: um arquivo por nota de idioma. */
import type { VaultFs } from "../platform/types";
import { sanitizeLanguage, type Language } from "./language";

export const LANGUAGE_DIR = ".talia/idiomas";
export const languagePath = (noteId: string) => `${LANGUAGE_DIR}/${noteId}.json`;

export async function readLanguage(fs: VaultFs, noteId: string): Promise<Language | null> {
  const raw = await fs.readText(languagePath(noteId));
  if (!raw) return null;
  try {
    return sanitizeLanguage(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function writeLanguage(fs: VaultFs, noteId: string, lang: Language): Promise<void> {
  await fs.writeText(languagePath(noteId), JSON.stringify({ format: 1, ...lang }, null, 2) + "\n");
}
