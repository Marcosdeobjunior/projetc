import { create } from "zustand";
import { readLanguage, writeLanguage } from "../conlang/io";
import type { Language } from "../conlang/language";
import { useApp } from "./store";
import { serial } from "./writes";

/** Idiomas inventados do projeto aberto, por id da nota. Gravados na fila única. */
interface LanguagesState {
  root: string | null;
  /** undefined = ainda não lido; null = a nota ainda não tem idioma montado. */
  langs: Record<string, Language | null>;
  load(noteId: string): Promise<void>;
  save(noteId: string, lang: Language): Promise<void>;
}

export const useLanguages = create<LanguagesState>((set, get) => ({
  root: null,
  langs: {},
  async load(noteId) {
    const session = useApp.getState().session;
    if (!session) return;
    if (get().root !== session.root) set({ root: session.root, langs: {} });
    const lang = await serial(() => readLanguage(session.fs, noteId));
    if (useApp.getState().session?.root === session.root)
      set({ langs: { ...get().langs, [noteId]: lang } });
  },
  async save(noteId, lang) {
    set({ langs: { ...get().langs, [noteId]: lang } });
    const fs = useApp.getState().session?.fs;
    if (fs) await serial(() => writeLanguage(fs, noteId, lang));
  },
}));
