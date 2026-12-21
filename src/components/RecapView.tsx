import { useMemo } from "react";
import { getPublicUrl } from "../lib/supabase";
import { artistCredit } from "../lib/catalog";
import { useI18n } from "../lib/i18n";
import { songTitle } from "../lib/titles";
import type { YearRecap } from "../lib/recap";

interface RecapViewProps {
  recap: YearRecap;
  onClose: () => void;
}

/**
 * Full-screen yearly listening recap. Rendered in the main view slot (like the
 * browse/player views) during the first days of January.
 */
export default function RecapView({ recap, onClose }: RecapViewProps) {
  const { t, language } = useI18n();
  const numberFormat = useMemo(() => new Intl.NumberFormat(language), [language]);
  const monthFormat = useMemo(
    () => new Intl.DateTimeFormat(language, { month: "short" }),
    [language],
  );

  const formatTime = (seconds: number) => {
    const totalMinutes = Math.max(0, Math.round(seconds / 60));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0) return t("recap.hoursMinutes", { hours, minutes });
    return t("recap.minutesOnly", { count: totalMinutes });
  };

  const topSong = recap.topSongs[0];
  const topArtistSeconds = recap.topArtists[0]?.seconds ?? 0;
  const topGenreSeconds = recap.topGenres[0]?.seconds ?? 0;
  const maxMonthSeconds = Math.max(...recap.months.map((m) => m.seconds), 0);

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[radial-gradient(circle_at_top,_rgba(244,63,94,0.16),_transparent_55%)]">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-5 sm:px-6 sm:py-7">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {t("recap.backToBrowse")}
          </button>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-300/80">
            ViPlay Recap
          </span>
        </div>

        <header className="rounded-3xl border border-rose-500/20 bg-zinc-900/70 p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-rose-400">
            {recap.year}
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-5xl">
            {t("recap.title", { year: recap.year })}
          </h1>
          <p className="mt-2 text-sm text-zinc-400 sm:text-base">
            {t("recap.subtitle")}
          </p>
        </header>

        {!recap.hasData ? (
          <p className="rounded-2xl border border-zinc-800 bg-zinc-900/60 px-6 py-12 text-center text-sm text-zinc-400">
            {t("recap.noData", { year: recap.year })}
          </p>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-3xl border border-zinc-800 bg-gradient-to-br from-rose-500/20 to-zinc-900 p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("recap.totalTime")}
                </p>
                <p className="mt-2 text-3xl font-black text-white sm:text-4xl">
                  {formatTime(recap.totalSeconds)}
                </p>
                <p className="mt-3 text-sm text-zinc-300">
                  {t("recap.totalPlays")}:{" "}
                  <span className="font-semibold text-white">
                    {numberFormat.format(recap.totalPlays)}
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <StatCard
                  label={t("recap.uniqueSongs")}
                  value={numberFormat.format(recap.uniqueSongs)}
                />
                <StatCard
                  label={t("recap.uniqueArtists")}
                  value={numberFormat.format(recap.uniqueArtists)}
                />
                <StatCard
                  label={t("recap.activeDays")}
                  value={numberFormat.format(recap.activeDays)}
                />
                <StatCard
                  label={t("recap.longestStreak")}
                  value={t("recap.daysCount", {
                    count: recap.longestStreak,
                  })}
                />
              </div>
            </section>

            {topSong && (
              <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  {t("recap.topSong")}
                </p>
                <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
                  {topSong.song.artwork_path ? (
                    <img
                      src={getPublicUrl("artwork", topSong.song.artwork_path)}
                      alt={t("common.artworkAlt", {
                        title: songTitle(topSong.song, language),
                      })}
                      className="h-40 w-40 shrink-0 rounded-2xl object-cover shadow-2xl"
                    />
                  ) : (
                    <div className="flex h-40 w-40 shrink-0 items-center justify-center rounded-2xl bg-zinc-800 text-5xl font-black text-zinc-600">
                      {songTitle(topSong.song, language).trim().charAt(0).toUpperCase() || "♪"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-2xl font-bold text-white">
                      {songTitle(topSong.song, language)}
                    </h2>
                    <p className="mt-1 truncate text-sm text-zinc-400">
                      {artistCredit(topSong.song)}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                      <span className="rounded-full bg-rose-500/15 px-3 py-1 font-medium text-rose-300">
                        {t("recap.playsCount", {
                          count: topSong.plays,
                        })}
                      </span>
                      <span className="rounded-full bg-zinc-800 px-3 py-1">
                        {formatTime(topSong.seconds)}
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  {t("recap.topSongs")}
                </h2>
                <ol className="mt-4 space-y-2">
                  {recap.topSongs.map((entry, index) => {
                    const title = songTitle(entry.song, language);
                    return (
                      <li
                        key={entry.song.id}
                        className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-zinc-800/60"
                      >
                        <span className="w-5 shrink-0 text-center text-sm font-bold text-zinc-500">
                          {index + 1}
                        </span>
                        {entry.song.artwork_path ? (
                          <img
                            src={getPublicUrl("artwork", entry.song.artwork_path)}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-sm font-bold text-zinc-600">
                            {title.trim().charAt(0).toUpperCase() || "♪"}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-zinc-100">
                            {title}
                          </div>
                          <div className="truncate text-xs text-zinc-400">
                            {artistCredit(entry.song)}
                          </div>
                        </div>
                        <div className="shrink-0 text-right text-[11px] tabular-nums text-zinc-400">
                          <div>{formatTime(entry.seconds)}</div>
                          <div className="text-zinc-500">
                            {t("recap.playsCount", {
                              count: entry.plays,
                            })}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>

              <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  {t("recap.topArtists")}
                </h2>
                <ol className="mt-4 space-y-3">
                  {recap.topArtists.map((artist, index) => (
                    <li key={artist.name}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate font-medium text-zinc-100">
                          <span className="mr-2 text-xs font-bold text-zinc-500">
                            {index + 1}
                          </span>
                          {artist.name}
                        </span>
                        <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">
                          {formatTime(artist.seconds)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-rose-500"
                          style={{
                            width: `${
                              topArtistSeconds > 0
                                ? Math.max(4, (artist.seconds / topArtistSeconds) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  {t("recap.topGenres")}
                </h2>
                <ol className="mt-4 space-y-3">
                  {recap.topGenres.map((genre) => {
                    const share =
                      recap.totalSeconds > 0
                        ? Math.round((genre.seconds / recap.totalSeconds) * 100)
                        : 0;
                    return (
                      <li key={genre.name}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate font-medium text-zinc-100">
                            {genre.name}
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">
                            {share}% · {formatTime(genre.seconds)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400"
                            style={{
                              width: `${
                                topGenreSeconds > 0
                                  ? Math.max(4, (genre.seconds / topGenreSeconds) * 100)
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>

              <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  {t("recap.byMonth")}
                </h2>
                <div className="mt-5 flex h-44 items-end gap-1.5 sm:gap-2">
                  {recap.months.map((month) => {
                    const monthName = monthFormat.format(
                      new Date(2020, month.month, 1),
                    );
                    const height =
                      maxMonthSeconds > 0
                        ? Math.max(3, (month.seconds / maxMonthSeconds) * 100)
                        : 0;
                    return (
                      <div
                        key={month.month}
                        className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                        title={`${monthName}: ${formatTime(month.seconds)}`}
                      >
                        <div className="flex h-full w-full items-end">
                          <div
                            className="w-full rounded-t-md bg-gradient-to-t from-rose-600/70 to-rose-400"
                            style={{ height: `${height}%` }}
                          />
                        </div>
                        <span className="max-w-full truncate text-[10px] text-zinc-500">
                          {monthName}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        {label}
      </p>
      <p className="mt-1.5 truncate text-xl font-bold text-white sm:text-2xl">
        {value}
      </p>
    </div>
  );
}
