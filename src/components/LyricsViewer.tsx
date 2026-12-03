import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { getActiveLyrics, parseLrc } from "../lib/lrc";
import { hasRuby } from "../lib/ruby";
import { hasJapanese } from "../lib/language";
import { useI18n } from "../lib/i18n";
import RubyText from "./RubyText";

const LYRIC_SIZES = {
  sm: { active: "text-2xl sm:text-3xl", inactive: "text-xl" },
  md: { active: "text-3xl sm:text-4xl", inactive: "text-2xl" },
  lg: { active: "text-4xl sm:text-5xl", inactive: "text-3xl" },
} as const;
type LyricSize = keyof typeof LYRIC_SIZES;
const SIZE_ORDER: LyricSize[] = ["sm", "md", "lg"];
const DEFAULT_LYRIC_SIZE: LyricSize = "md";
const LYRIC_SIZE_STORAGE_KEY = "viplay.lyricsSize";

interface LyricsViewerProps {
  content: string | null;
  /** Optional second LRC track (e.g. romanized lyrics). Shown via toggle. */
  secondaryContent?: string | null;
  /** Label for the secondary track toggle, e.g. "Romanized". */
  secondaryLabel?: string | null;
  /** Coarse time from the player (seek bar). Used as fallback. */
  currentTime: number;
  /** When provided, the viewer reads time via rAF at 60fps for smooth karaoke. */
  audioRef?: RefObject<HTMLAudioElement | null>;
  /** Seek handler (click a line to jump). */
  onSeek?: (time: number) => void;
}

export default function LyricsViewer({
  content,
  secondaryContent,
  secondaryLabel,
  currentTime,
  audioRef,
  onSeek,
}: LyricsViewerProps) {
  const { t } = useI18n();
  const hasSecondary = Boolean(secondaryContent?.trim());
  // Text size preference, remembered across songs and sessions.
  const [lyricSize, setLyricSize] = useState<LyricSize>(DEFAULT_LYRIC_SIZE);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LYRIC_SIZE_STORAGE_KEY);
      if (raw === "sm" || raw === "md" || raw === "lg") setLyricSize(raw);
    } catch {
      // Storage can be unavailable (private mode); keep the default.
    }
  }, []);
  const size = LYRIC_SIZES[lyricSize];
  const changeSize = (delta: number) => {
    const index = SIZE_ORDER.indexOf(lyricSize);
    const next =
      SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, Math.max(0, index + delta))];
    if (next === lyricSize) return;
    setLyricSize(next);
    try {
      window.localStorage.setItem(LYRIC_SIZE_STORAGE_KEY, next);
    } catch {
      // Non-fatal: the size still applies for this session.
    }
  };
  const [mode, setMode] = useState<"primary" | "secondary">("primary");
  // Karaoke wipe on/off. Defaults on; only applies when word timings exist.
  const [karaoke, setKaraoke] = useState(true);
  // Furigana annotations on/off. Defaults on; only shown when they exist.
  const [furigana, setFurigana] = useState(true);
  // Reset to the original track when the song (or either track) changes.
  useEffect(() => {
    setMode("primary");
    setKaraoke(true);
    setFurigana(true);
  }, [content, secondaryContent]);

  const activeContent =
    mode === "secondary" && hasSecondary ? secondaryContent ?? null : content;
  const label = secondaryLabel?.trim() || t("lyrics.defaultSecondary");

  const parsed = useMemo(() => {
    if (!activeContent) return null;
    try {
      const p = parseLrc(activeContent);
      return p.lines.length > 0 ? p : null;
    } catch {
      return null;
    }
  }, [activeContent]);

  const showKaraoke = (parsed?.hasWordTiming ?? false) && karaoke;

  // Japanese lines render in Noto Sans JP so kana/kanji get their intended
  // glyphs, while Latin lines stay in Noto Sans.
  const japaneseLines = useMemo(
    () => (parsed ? parsed.lines.map((line) => hasJapanese(line.text)) : []),
    [parsed],
  );

  const hasFurigana = useMemo(
    () => (activeContent ? hasRuby(activeContent) : false),
    [activeContent],
  );

  // Smooth clock: rAF reading the audio element directly. Falls back to the
  // coarse currentTime prop when no ref is available (or element unmounted).
  const [smoothTime, setSmoothTime] = useState(currentTime);
  useEffect(() => {
    setSmoothTime(currentTime);
  }, [activeContent]);

  // A seek can finish without another animated frame being delivered (paused
  // tab, backgrounded audio, some browsers), leaving the karaoke wipe on the
  // pre-seek line. Sync immediately on the audio element's seek events.
  useEffect(() => {
    const el = audioRef?.current;
    if (!el) return;
    const sync = () => setSmoothTime(el.currentTime);
    el.addEventListener("seeking", sync);
    el.addEventListener("seeked", sync);
    el.addEventListener("loadedmetadata", sync);
    return () => {
      el.removeEventListener("seeking", sync);
      el.removeEventListener("seeked", sync);
      el.removeEventListener("loadedmetadata", sync);
    };
  }, [audioRef, activeContent]);

  useEffect(() => {
    const el = audioRef?.current;
    if (!el) {
      setSmoothTime(currentTime);
      return;
    }
    let raf = 0;
    let last = -1;
    const tick = () => {
      const t = el.currentTime ?? currentTime;
      // Only skip when the clock truly hasn't moved, so seeks (including
      // small backwards jumps) always reach the karaoke state.
      if (t !== last) {
        last = t;
        setSmoothTime(t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioRef, activeContent]);

  // Keep coarse prop in sync for seeks while paused (rAF still covers the
  // playing case, this covers unmounted/short-circuit cases).
  useEffect(() => {
    if (!audioRef?.current) setSmoothTime(currentTime);
  }, [currentTime, audioRef]);

  const active = useMemo(
    () => (parsed ? getActiveLyrics(parsed.lines, smoothTime) : null),
    [parsed, smoothTime],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef(new Map<number, HTMLDivElement>());
  const [followActive, setFollowActive] = useState(true);
  const lastAutoScrollAt = useRef(0);

  // Cushion so the first/last line can also reach the vertical center.
  // When the lyrics overflow the pane, pad top/bottom by ~half the pane
  // height; short lyrics stay centered via min-h-full + justify-center.
  const [edgePad, setEdgePad] = useState(0);
  useEffect(() => {
    const container = containerRef.current;
    const inner = innerRef.current;
    if (!container || !inner) return;
    const update = () => {
      const overflow = inner.scrollHeight > container.clientHeight + 1;
      setEdgePad(overflow ? Math.max(0, container.clientHeight / 2 - 24) : 0);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(container);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [activeContent]);

  // Reset follow mode and scroll position when the song/lyrics change.
  useEffect(() => {
    setFollowActive(true);
    // This programmatic scroll also emits a scroll event; mark it so the
    // handler below doesn't mistake it for a manual scroll and disable
    // follow mode right after switching songs.
    lastAutoScrollAt.current = Date.now();
    containerRef.current?.scrollTo({ top: 0 });
  }, [activeContent]);

  useEffect(() => {
    if (!followActive) return;
    const container = containerRef.current;
    if (!container) return;
    lastAutoScrollAt.current = Date.now();
    // Before the first lyric (or after seeking into an intro) there is no
    // active line; bring the pane back to the start so it doesn't stay at
    // the pre-seek position.
    if (active == null) {
      container.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const el = lineRefs.current.get(active.lineIndex);
    if (!el) return;
    // Center the highlighted line in the pane. scrollIntoView can scroll
    // outer ancestors instead and is imprecise here, so compute it manually.
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const top =
      container.scrollTop +
      (eRect.top - cRect.top) -
      container.clientHeight / 2 +
      eRect.height / 2;
    container.scrollTo({ top, behavior: "smooth" });
  }, [active?.lineIndex, followActive]);

  const handleManualScroll = () => {
    // Ignore scroll events caused by our own auto-scroll so follow mode
    // isn't disabled by the smooth scroll above. Long jumps (e.g. seeking
    // backwards across the whole song) can keep emitting scroll events for
    // a while, so the window is generous.
    if (Date.now() - lastAutoScrollAt.current < 1200) return;
    setFollowActive(false);
  };

  // Explicit gestures are the reliable signal for "the user scrolled".
  // Programmatic smooth scrolling emits `scroll` but never wheel/touch.
  const handleUserScrollIntent = () => setFollowActive(false);

  if (!activeContent) {
    return (
      <div className="flex h-full items-center justify-center text-zinc-500">
        {t("lyrics.none")}
      </div>
    );
  }

  if (!parsed || parsed.lines.length === 0) {
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col px-6">
        {hasSecondary && (
          <LyricsToggle
            mode={mode}
            onChange={setMode}
            secondaryLabel={label}
          />
        )}
        <div className="min-h-0 w-full flex-1 overflow-y-auto overscroll-contain py-4">
          <div
            className={`whitespace-pre-wrap break-words ${size.inactive} text-zinc-300 ${
              hasJapanese(activeContent) ? "font-jp" : ""
            } ${furigana ? "" : "viplay-ruby-off"}`}
          >
            <RubyText text={activeContent} />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 pb-2 text-xs text-zinc-500">
          <LyricsSizeControl size={lyricSize} onChange={changeSize} />
          {hasFurigana && (
            <FuriganaToggle
              on={furigana}
              onToggle={() => setFurigana((on) => !on)}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col items-center px-4">
      {hasSecondary && (
        <LyricsToggle mode={mode} onChange={setMode} secondaryLabel={label} />
      )}
      <div
        ref={containerRef}
        onScroll={handleManualScroll}
        onWheel={handleUserScrollIntent}
        onTouchMove={handleUserScrollIntent}
        className="min-h-0 w-full min-w-0 flex-1 overflow-x-clip overflow-y-auto overscroll-contain"
      >
        <div
          ref={innerRef}
          style={{ paddingTop: 16 + edgePad, paddingBottom: 32 + edgePad }}
          className={`m-auto flex min-h-full w-full min-w-0 max-w-full flex-col justify-center gap-2 text-center ${
            furigana ? "" : "viplay-ruby-off"
          }`}
        >
          {parsed.lines.map((line, i) => {
          const isActive = active?.lineIndex === i;
          const isPast = line.time <= smoothTime && !isActive;
          return (
            <div
              key={`${line.time}-${i}`}
              ref={(el) => {
                if (el) lineRefs.current.set(i, el);
                else lineRefs.current.delete(i);
              }}
              onClick={onSeek ? () => onSeek(line.time + 0.01) : undefined}
              className={`min-w-0 max-w-full break-words px-1 leading-snug transition-colors duration-300 ${
                japaneseLines[i] ? "font-jp" : ""
              } ${!isActive && !isPast ? "opacity-40" : ""} ${
                onSeek ? "cursor-pointer rounded-lg hover:bg-zinc-800/40" : ""
              }`}
            >
              {showKaraoke && line.words.length > 1 ? (
                <p
                  className={
                    isActive
                      ? `${size.active} font-semibold`
                      : isPast
                        ? `${size.inactive} text-zinc-300`
                        : `${size.inactive} text-zinc-600`
                  }
                >
                  {line.words.map((w, j) => {
                    const sung = w.time <= smoothTime;
                    const isActiveWord = isActive && active?.wordIndex === j;
                    if (!isActive) {
                      return (
                        <span
                          key={j}
                          className={isPast ? "text-zinc-300" : "text-zinc-600"}
                        >
                          <RubyText text={w.text} />
                          {j < line.words.length - 1 ? " " : ""}
                        </span>
                      );
                    }
                    // Uniform structure for every word in the active line:
                    // each word is always base + absolute overlay, only the
                    // overlay width changes per frame. Switching element
                    // types (inline <-> inline-block) on the active word
                    // caused layout shift / trembling at 60fps.
                    // Overlay is left-anchored + text-left + nowrap so the
                    // inherited text-center doesn't recenter the clipped
                    // text inside the narrow wipe box (drift right bug).
                    const overlayWidth =
                      sung && !isActiveWord
                        ? 100
                        : isActiveWord
                          ? (active?.wordProgress ?? 0) * 100
                          : 0;
                    return (
                      <span key={j}>
                        <span className="relative inline-block align-baseline">
                          <span className="text-zinc-600">
                            <RubyText text={w.text} />
                            {j < line.words.length - 1 ? "\u00A0" : ""}
                          </span>
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-0 h-full overflow-hidden bg-gradient-to-r from-rose-500 to-pink-400 bg-clip-text text-left whitespace-nowrap text-transparent"
                            style={{ width: `${overlayWidth}%` }}
                          >
                            <RubyText text={w.text} />
                            {j < line.words.length - 1 ? "\u00A0" : ""}
                          </span>
                        </span>
                        {j < line.words.length - 1 ? " " : ""}
                      </span>
                    );
                  })}
                </p>
              ) : showKaraoke ? (
                <div className="max-w-full break-words">
                  {(() => {
                    if (!isActive) {
                      return (
                        <span
                          className={
                            isPast
                              ? `${size.inactive} text-zinc-300`
                              : `${size.inactive} text-zinc-600`
                          }
                        >
                          <RubyText text={line.text} />
                        </span>
                      );
                    }
                    // Wrap-safe highlight: color token by token instead of an
                    // absolute overlay wipe. The overlay used
                    // `absolute inset-0` + background-size %, which paints a
                    // vertical stripe across the whole block — when a long
                    // line wraps (common on narrow phones), the second visual
                    // line got highlighted before those words were sung.
                    // Every token keeps the same DOM shape (base + absolute
                    // overlay); only the overlay width changes per frame, so
                    // there is no inline <-> inline-block swap to tremble.
                    // Overlay is left-anchored + text-left + nowrap so the
                    // inherited text-center doesn't recenter the clipped
                    // text inside the narrow wipe box (drift right bug).
                    const tokens = line.text.split(" ");
                    const floatIdx =
                      (active?.lineProgress ?? 0) * tokens.length;
                    const fullCount = Math.floor(floatIdx);
                    const frac = floatIdx - fullCount;
                    return (
                      <span className={`${size.active} font-semibold`}>
                        {tokens.map((tok, j) => {
                          const overlayWidth =
                            j < fullCount ? 100 : j === fullCount ? frac * 100 : 0;
                          return (
                            <span key={j}>
                              <span className="relative inline-block align-baseline">
                                <span className="text-zinc-600">
                                  <RubyText text={tok} />
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="absolute left-0 top-0 h-full overflow-hidden bg-gradient-to-r from-rose-500 to-pink-400 bg-clip-text text-left whitespace-nowrap text-transparent"
                                  style={{ width: `${overlayWidth}%` }}
                                >
                                  <RubyText text={tok} />
                                </span>
                              </span>
                              {j < tokens.length - 1 ? " " : ""}
                            </span>
                          );
                        })}
                      </span>
                    );
                  })()}
                </div>
              ) : (
                <p
                  className={
                    isActive
                      ? `${size.active} font-semibold text-rose-500`
                      : isPast
                        ? `${size.inactive} text-zinc-300`
                        : `${size.inactive} text-zinc-600`
                  }
                >
                  <RubyText text={line.text} />
                </p>
              )}
            </div>
          );
        })}
          {parsed.untimed.length > 0 && (
            <div className="mt-4 border-t border-zinc-800/60 pt-4">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                {t("lyrics.unsynced")}
              </div>
              {parsed.untimed.map((t, idx) => (
                <div
                  key={`untimed-${idx}`}
                  className={`break-words px-1 ${size.inactive} leading-snug text-zinc-400 ${
                    hasJapanese(t) ? "font-jp" : ""
                  }`}
                >
                  <RubyText text={t} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 pb-2 text-xs tabular-nums text-zinc-500">
        {!followActive && (
          <button
            onClick={() => setFollowActive(true)}
            className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
          >
            {t("lyrics.follow")}
          </button>
        )}
        <span>{secondsToTime(smoothTime)}</span>
        <LyricsSizeControl size={lyricSize} onChange={changeSize} />
        {hasFurigana && (
          <FuriganaToggle
            on={furigana}
            onToggle={() => setFurigana((on) => !on)}
          />
        )}
        {parsed.hasWordTiming ? (
          <div className="flex items-center gap-1 rounded-full bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => setKaraoke(true)}
              aria-pressed={karaoke}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                karaoke ? "bg-rose-500 text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              {t("lyrics.karaoke")}
            </button>
            <button
              type="button"
              onClick={() => setKaraoke(false)}
              aria-pressed={!karaoke}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                !karaoke ? "bg-rose-500 text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              {t("lyrics.synced")}
            </button>
          </div>
        ) : (
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
            {t("lyrics.synced")}
          </span>
        )}
      </div>
    </div>
  );
}

function secondsToTime(t: number): string {
  if (Number.isNaN(t) || t < 0) return "0:00";
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function LyricsSizeControl({
  size,
  onChange,
}: {
  size: LyricSize;
  onChange: (delta: number) => void;
}) {
  const { t } = useI18n();
  const btn =
    "rounded-full px-2 py-0.5 text-[10px] font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-30";
  return (
    <div
      className="flex items-center gap-1 rounded-full bg-zinc-900 p-1"
      role="group"
      aria-label={t("lyrics.textSize")}
    >
      <button
        type="button"
        onClick={() => onChange(-1)}
        disabled={size === "sm"}
        aria-label={t("lyrics.sizeSmaller")}
        title={t("lyrics.sizeSmaller")}
        className={btn}
      >
        A−
      </button>
      <button
        type="button"
        onClick={() => onChange(1)}
        disabled={size === "lg"}
        aria-label={t("lyrics.sizeLarger")}
        title={t("lyrics.sizeLarger")}
        className={btn}
      >
        A+
      </button>
    </div>
  );
}

function FuriganaToggle({
  on,
  onToggle,
}: {
  on: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
        on
          ? "bg-rose-500 text-white"
          : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white"
      }`}
    >
      {t("lyrics.furigana")}
    </button>
  );
}

function LyricsToggle({
  mode,
  onChange,
  secondaryLabel,
}: {
  mode: "primary" | "secondary";
  onChange: (m: "primary" | "secondary") => void;
  secondaryLabel: string;
}) {
  const { t } = useI18n();
  const btn = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-medium transition ${
      active ? "bg-rose-500 text-white" : "text-zinc-400 hover:text-white"
    }`;
  return (
    <div className="flex shrink-0 items-center gap-1 rounded-full bg-zinc-900 p-1">
      <button
        type="button"
        onClick={() => onChange("primary")}
        className={btn(mode === "primary")}
        aria-pressed={mode === "primary"}
      >
        {t("lyrics.original")}
      </button>
      <button
        type="button"
        onClick={() => onChange("secondary")}
        className={btn(mode === "secondary")}
        aria-pressed={mode === "secondary"}
      >
        {secondaryLabel}
      </button>
    </div>
  );
}
