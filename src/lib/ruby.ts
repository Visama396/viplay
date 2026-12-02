export interface RubySegment {
  /** Text as it should be displayed (furigana markup removed). */
  text: string;
  /** Optional reading shown above `text` as a ruby annotation. */
  reading?: string;
}

// Kanji-ish base characters for the shorthand forms. Keeping the base to a
// kanji run avoids swallowing the preceding okurigana: の名前[なまえ] annotates
// 名前, not の名前.
const KANJI = "\\u3005\\u3006\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff";
// Hiragana/katakana readings (plus the usual marks) for the bracket form.
const KANA =
  "\\u3041-\\u3096\\u309d-\\u309e\\u30a1-\\u30fa\\u30fc\\u30fd-\\u30fe";

/**
 * Matches the supported furigana forms, in order:
 *
 *   <ruby>漢字<rt>かんじ</rt></ruby>  (HTML ruby, explicit base)
 *   {食べる|たべる}                  (explicit base and reading)
 *   漢字《かんじ》                   (Japanese double angle brackets)
 *   漢字[かんじ]                     (bracket shorthand, kanji word base)
 */
const RUBY_SOURCE = [
  String.raw`<ruby\b[^>]*>(?<htmlBase>[\s\S]*?)<rt\b[^>]*>(?<htmlReading>[\s\S]*?)<\/rt>\s*<\/ruby>`,
  String.raw`\{(?<braceBase>[^{}|｜\r\n]+)[|｜](?<braceReading>[^{}\r\n]+)\}`,
  String.raw`(?<angleBase>[${KANJI}]+[${KANA}]*)《(?<angleReading>[^《》\r\n]+)》`,
  String.raw`(?<bracketBase>[${KANJI}]+[${KANA}]*)\[(?<bracketReading>[${KANA}]+)\]`,
].join("|");

const RUBY_PATTERN = new RegExp(RUBY_SOURCE, "gi");

/** True when the text contains at least one supported furigana annotation. */
export function hasRuby(text: string): boolean {
  return parseRuby(text).some((segment) => segment.reading != null);
}

/**
 * Splits lyric text into plain and ruby-annotated segments. Text without any
 * annotation comes back as a single plain segment, so the renderer can skip
 * ruby markup entirely.
 */
export function parseRuby(text: string): RubySegment[] {
  if (!text) return [];

  const segments: RubySegment[] = [];
  let last = 0;

  for (const match of text.matchAll(RUBY_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ text: text.slice(last, index) });

    const groups = match.groups ?? {};
    const base =
      groups.htmlBase ??
      groups.braceBase ??
      groups.angleBase ??
      groups.bracketBase ??
      "";
    const rawReading =
      groups.htmlReading ??
      groups.braceReading ??
      groups.angleReading ??
      groups.bracketReading ??
      "";
    const reading = rawReading.trim();

    // A malformed/empty annotation is left as literal text rather than
    // silently dropped.
    segments.push(reading ? { text: base, reading } : { text: match[0] });
    last = index + match[0].length;
  }

  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments.length > 0 ? segments : [{ text }];
}
