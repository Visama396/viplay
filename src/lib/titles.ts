import type { Language } from "./language";
import type { Song } from "./types";

/** Localized song titles keyed by language code. */
export type TitleTranslations = Record<string, string>;

type TitleSource = Pick<Song, "title" | "title_translations">;

/** Trims entries and drops empty translations (they fall back to the default). */
export function normalizeTitleTranslations(
  input: Record<string, string> | null | undefined,
): TitleTranslations {
  const result: TitleTranslations = {};
  for (const [language, raw] of Object.entries(input ?? {})) {
    const value = typeof raw === "string" ? raw.trim() : "";
    if (value) result[language] = value;
  }
  return result;
}

/**
 * The title to show in the given UI language: the localized title when the
 * song has one, otherwise the default `song.title`.
 */
export function songTitle(song: TitleSource, language: Language): string {
  return song.title_translations?.[language]?.trim() || song.title;
}

/** Every title a song can be found by (default + all translations). */
export function songTitles(song: TitleSource): string[] {
  const titles = [song.title];
  for (const value of Object.values(song.title_translations ?? {})) {
    if (value?.trim()) titles.push(value);
  }
  return titles;
}

/** True when any of the song's titles (default or localized) matches. */
export function songTitleMatchesQuery(song: TitleSource, query: string): boolean {
  const q = query.toLowerCase();
  return songTitles(song).some((title) => title.toLowerCase().includes(q));
}
