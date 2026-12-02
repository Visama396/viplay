import { Fragment, useMemo } from "react";
import { parseRuby } from "../lib/ruby";

/**
 * Renders lyric text with optional furigana annotations. Plain text is
 * returned unchanged (no wrapper element) so line wrapping and karaoke
 * overlays behave exactly as before.
 */
export default function RubyText({ text }: { text: string }) {
  const segments = useMemo(() => parseRuby(text), [text]);

  if (segments.length === 1 && !segments[0].reading) {
    return <>{text}</>;
  }

  return (
    <>
      {segments.map((segment, i) =>
        segment.reading ? (
          <ruby key={i} className="viplay-ruby">
            {segment.text}
            <rt>{segment.reading}</rt>
          </ruby>
        ) : (
          <Fragment key={i}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}
