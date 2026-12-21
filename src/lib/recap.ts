import { supabase } from "./supabase";
import type { Song } from "./types";

/** Number of days at the start of January the recap stays available. */
export const RECAP_DAYS = 7;

const FETCH_PAGE_SIZE = 1000;
const MAX_ROWS = 200_000;

export interface ListeningRow {
  songId: string;
  localDate: string;
  seconds: number;
  plays: number;
}

export interface RecapTopSong {
  song: Song;
  seconds: number;
  plays: number;
}

export interface RecapNamedStat {
  name: string;
  seconds: number;
  plays: number;
}

export interface RecapMonth {
  /** 0 = January … 11 = December. */
  month: number;
  seconds: number;
  plays: number;
}

export interface YearRecap {
  year: number;
  totalSeconds: number;
  totalPlays: number;
  uniqueSongs: number;
  uniqueArtists: number;
  activeDays: number;
  longestStreak: number;
  topSongs: RecapTopSong[];
  topArtists: RecapNamedStat[];
  topGenres: RecapNamedStat[];
  months: RecapMonth[];
  hasData: boolean;
}

/**
 * Returns the year whose recap is currently available, or null outside the
 * first few days of January. Uses the device's local clock.
 */
export function getRecapYear(now = new Date()): number | null {
  if (now.getMonth() === 0 && now.getDate() <= RECAP_DAYS) {
    return now.getFullYear() - 1;
  }
  return null;
}

/**
 * Loads the signed-in account's listening rows for a calendar year.
 * Returns null if the table/network is unavailable; paginates because
 * PostgREST caps each response at 1000 rows.
 */
export async function fetchListeningRows(
  accountId: string,
  year: number,
): Promise<ListeningRow[] | null> {
  try {
    const rows: ListeningRow[] = [];
    let from = 0;
    while (rows.length < MAX_ROWS) {
      const { data, error } = await supabase
        .from("listening_sessions")
        .select("id, song_id, local_date, seconds, plays")
        .eq("account_id", accountId)
        .gte("local_date", `${year}-01-01`)
        .lte("local_date", `${year}-12-31`)
        .order("local_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + FETCH_PAGE_SIZE - 1);
      if (error) return null;
      const batch = (data ?? []) as Array<{
        song_id: string;
        local_date: string;
        seconds: number;
        plays: number;
      }>;
      for (const row of batch) {
        rows.push({
          songId: row.song_id,
          localDate: row.local_date,
          seconds: Math.max(0, Number(row.seconds) || 0),
          plays: Math.max(0, Number(row.plays) || 0),
        });
      }
      if (batch.length < FETCH_PAGE_SIZE) break;
      from += FETCH_PAGE_SIZE;
    }
    return rows;
  } catch {
    return null;
  }
}

function dayNumber(localDate: string): number {
  return Math.floor(Date.parse(`${localDate}T00:00:00Z`) / 86_400_000);
}

/** Aggregates a year of listening rows into the stats shown on the recap page. */
export function buildYearRecap(
  rows: ListeningRow[],
  songs: Song[],
  year: number,
): YearRecap {
  const songById = new Map(songs.map((song) => [song.id, song]));

  const perSong = new Map<string, { seconds: number; plays: number }>();
  const perArtist = new Map<string, RecapNamedStat>();
  const perGenre = new Map<string, RecapNamedStat>();
  const months: RecapMonth[] = Array.from({ length: 12 }, (_, month) => ({
    month,
    seconds: 0,
    plays: 0,
  }));
  const activeDaySet = new Set<number>();

  let totalSeconds = 0;
  let totalPlays = 0;

  for (const row of rows) {
    const song = songById.get(row.songId);
    if (!song) continue;
    if (row.seconds <= 0 && row.plays <= 0) continue;

    totalSeconds += row.seconds;
    totalPlays += row.plays;

    const songEntry = perSong.get(song.id) ?? { seconds: 0, plays: 0 };
    songEntry.seconds += row.seconds;
    songEntry.plays += row.plays;
    perSong.set(song.id, songEntry);

    const artistName = song.artist.trim() || "?";
    const artistKey = song.artist_id
      ? `id:${song.artist_id}`
      : `text:${artistName.toLowerCase()}`;
    const artistEntry = perArtist.get(artistKey) ?? {
      name: artistName,
      seconds: 0,
      plays: 0,
    };
    artistEntry.seconds += row.seconds;
    artistEntry.plays += row.plays;
    perArtist.set(artistKey, artistEntry);

    // Split the song's time evenly across its genres so genre shares add up
    // instead of double-counting multi-genre songs.
    const genres = (song.genres ?? [])
      .map((genre) => genre.trim())
      .filter(Boolean);
    if (genres.length > 0) {
      const uniqueGenres = new Map<string, string>();
      for (const genre of genres) {
        const key = genre.toLowerCase();
        if (!uniqueGenres.has(key)) uniqueGenres.set(key, genre);
      }
      const shareSeconds = row.seconds / uniqueGenres.size;
      const sharePlays = row.plays / uniqueGenres.size;
      for (const [key, name] of uniqueGenres) {
        const genreEntry = perGenre.get(key) ?? {
          name,
          seconds: 0,
          plays: 0,
        };
        genreEntry.seconds += shareSeconds;
        genreEntry.plays += sharePlays;
        perGenre.set(key, genreEntry);
      }
    }

    const datePart = row.localDate.slice(0, 10);
    const monthIndex = Number(datePart.slice(5, 7)) - 1;
    if (monthIndex >= 0 && monthIndex < 12) {
      months[monthIndex].seconds += row.seconds;
      months[monthIndex].plays += row.plays;
    }
    if (row.seconds > 0 || row.plays > 0) {
      const day = dayNumber(datePart);
      if (Number.isFinite(day)) activeDaySet.add(day);
    }
  }

  const topSongs: RecapTopSong[] = [...perSong.entries()]
    .map(([songId, stats]) => {
      const song = songById.get(songId);
      return song ? { song, ...stats } : null;
    })
    .filter((entry): entry is RecapTopSong => entry !== null)
    .sort(
      (a, b) =>
        b.seconds - a.seconds ||
        b.plays - a.plays ||
        a.song.title.localeCompare(b.song.title),
    )
    .slice(0, 5);

  const bySecondsThenPlays = (a: RecapNamedStat, b: RecapNamedStat) =>
    b.seconds - a.seconds || b.plays - a.plays || a.name.localeCompare(b.name);

  const topArtists = [...perArtist.values()]
    .sort(bySecondsThenPlays)
    .slice(0, 5);
  const topGenres = [...perGenre.values()]
    .sort(bySecondsThenPlays)
    .slice(0, 5);

  let longestStreak = 0;
  let currentStreak = 0;
  let previousDay: number | null = null;
  for (const day of [...activeDaySet].sort((a, b) => a - b)) {
    if (previousDay != null && day === previousDay + 1) {
      currentStreak += 1;
    } else {
      currentStreak = 1;
    }
    if (currentStreak > longestStreak) longestStreak = currentStreak;
    previousDay = day;
  }

  return {
    year,
    totalSeconds,
    totalPlays,
    uniqueSongs: perSong.size,
    uniqueArtists: perArtist.size,
    activeDays: activeDaySet.size,
    longestStreak,
    topSongs,
    topArtists,
    topGenres,
    months,
    hasData: rows.length > 0 && (totalSeconds > 0 || totalPlays > 0),
  };
}
