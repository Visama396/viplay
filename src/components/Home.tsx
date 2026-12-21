import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getPublicUrl } from "../lib/supabase";
import {
  artistCredit,
  primaryArtistKey,
  songArtistKeys,
  type ArtistEntry,
} from "../lib/catalog";
import type { Account } from "../lib/auth";
import type { Album, PlaylistWithSongs, Song } from "../lib/types";
import { isPlaylistOwner } from "../lib/playlists";
import { Skeleton } from "./ui/skeleton";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "./ui/combobox";
import TiltedCard from "./TiltedCard.jsx";
import { SidebarTrigger } from "./ui/sidebar";
import { useI18n } from "../lib/i18n";
import { songTitle, songTitleMatchesQuery } from "../lib/titles";

/** Placeholder cards/rows shown in each section while the library loads. */
const SKELETON_COUNT = 5;

/** Rows rendered per batch in the all-songs list; more load on scroll. */
const SONG_PAGE_SIZE = 50;

export interface HomeProps {
  songs: Song[];
  albums: Album[];
  playlists: PlaylistWithSongs[];
  recentIds: string[];
  loading?: boolean;
  currentId: string | null;
  onPlay: (songs: Song[]) => void;
  account: Account | null;
  onUpload: () => void;
  onEdit: (song: Song) => void;
  onDelete: (songId: string) => void;
  onCreatePlaylist: () => void;
  onQuickAdd: (songId: string, playlist: PlaylistWithSongs) => void;
  /** Genre filter, owned by App so it survives switching to the song view. */
  genre: string | null;
  onGenreChange: (genre: string | null) => void;
  artistEntries: ArtistEntry[];
  artistKey: string | null;
  onSelectArtist: (key: string | null) => void;
}

export default function Home({
  songs,
  albums,
  playlists,
  recentIds = [],
  loading = false,
  currentId,
  onPlay,
  account,
  onUpload,
  onEdit,
  onDelete,
  onCreatePlaylist,
  onQuickAdd,
  genre,
  onGenreChange,
  artistEntries,
  artistKey,
  onSelectArtist,
}: HomeProps) {
  const { t, language } = useI18n();
  const [query, setQuery] = useState("");
  const [addMenuSongId, setAddMenuSongId] = useState<string | null>(null);
  const [albumKey, setAlbumKey] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(SONG_PAGE_SIZE);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const activeArtist = artistEntries.find((a) => a.key === artistKey) ?? null;

  // The album grid and its filter belong to one artist.
  useEffect(() => {
    setAlbumKey(null);
  }, [artistKey]);

  const { albums: artistAlbums, keyBySong: albumKeyBySong } = useMemo(
    () => groupArtistAlbums(songs, albums, artistKey),
    [songs, albums, artistKey],
  );
  const selectedAlbum =
    artistAlbums.find((album) => album.key === albumKey) ?? null;
  const activeAlbumKey = selectedAlbum?.key ?? null;

  // Page filters: genre, artist and album. The search box is intentionally not
  // part of this, so typing only narrows the dropdown and leaves the page as is.
  const catalog = songs.filter((s) => {
    if (
      genre &&
      !(s.genres ?? []).some((g) => g.toLowerCase() === genre.toLowerCase())
    ) {
      return false;
    }
    if (artistKey && !songArtistKeys(s).includes(artistKey)) return false;
    if (activeAlbumKey && albumKeyBySong.get(s.id) !== activeAlbumKey) {
      return false;
    }
    return true;
  });

  // Dropdown results search the current artist/genre scope (but not the album,
  // so searching reaches the artist's whole catalog).
  const searchResults = query
    ? songs.filter((s) => {
        if (
          genre &&
          !(s.genres ?? []).some((g) => g.toLowerCase() === genre.toLowerCase())
        ) {
          return false;
        }
        if (artistKey && !songArtistKeys(s).includes(artistKey)) return false;
        const q = query.toLowerCase();
        return (
          songTitleMatchesQuery(s, query) ||
          s.artist.toLowerCase().includes(q) ||
          (s.featured_artists ?? []).some((a) => a.toLowerCase().includes(q)) ||
          (s.album ?? "").toLowerCase().includes(q) ||
          (s.genres ?? []).some((g) => g.toLowerCase().includes(q))
        );
      })
    : catalog;

  const isBrowsing = !genre && !artistKey;

  // The all-songs list renders in batches. Any filter change starts over so
  // the first screen is not immediately followed by a huge scrolled list.
  useEffect(() => {
    setVisibleCount(SONG_PAGE_SIZE);
    listRef.current?.scrollTo({ top: 0 });
  }, [genre, artistKey, activeAlbumKey]);

  const visibleSongs = catalog.slice(0, visibleCount);

  // Append the next batch when the end of the list scrolls into view. The
  // list scrolls inside its own container, so that is the observer root.
  useEffect(() => {
    const root = listRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || visibleCount >= catalog.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((count) =>
            Math.min(count + SONG_PAGE_SIZE, catalog.length),
          );
        }
      },
      { root, rootMargin: "0px 0px 200px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleCount, catalog.length]);

  const lastAdded = [...songs]
    .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))
    .slice(0, 10);

  // Most listened (server-side counts; empty until the first play, in which
  // case the rail falls back to Last Added).
  const mostListened = [...songs]
    .filter((s) => (s.play_count ?? 0) > 0)
    .sort(
      (a, b) =>
        (b.play_count ?? 0) - (a.play_count ?? 0) ||
        +new Date(b.created_at) - +new Date(a.created_at),
    )
    .slice(0, 10);

  const songById = new Map(songs.map((s) => [s.id, s]));
  const recentSongs = recentIds
    .map((id) => songById.get(id))
    .filter((s): s is Song => Boolean(s));

  const myPlaylists = playlists.filter((pl) => isPlaylistOwner(pl, account));

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 p-4 sm:flex-nowrap sm:gap-4 sm:p-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <SidebarTrigger className="shrink-0 text-zinc-400 hover:bg-zinc-800 hover:text-white" />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-white">ViPlay</h1>
            <p className="text-sm text-zinc-400">{t("home.subtitle")}</p>
          </div>
        </div>
        {account && (
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              onClick={onUpload}
              className="shrink-0 rounded-full bg-rose-500 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-rose-400"
            >
              {t("home.upload")}
            </button>
          </div>
        )}
      </div>

      <div className="px-6 pb-3">
        <Combobox<Song>
          items={searchResults}
          filter={null}
          inputValue={query}
          onInputValueChange={(value) => setQuery(value)}
          onValueChange={(song) => {
            if (song) onPlay([song]);
          }}
          itemToStringLabel={(song) => songTitle(song, language)}
          isItemEqualToValue={(a, b) => a.id === b.id}
          autoHighlight
          limit={8}
        >
          <ComboboxInput
            aria-label={t("home.searchPlaceholder")}
            placeholder={t("home.searchPlaceholder")}
            showTrigger={false}
            showClear={query !== ""}
            className="h-10 w-full rounded-full border-zinc-700 bg-zinc-900 text-sm text-zinc-200 shadow-none transition-colors focus-within:border-rose-500 sm:max-w-md [&_button]:text-zinc-400 [&_button:hover]:bg-zinc-800 [&_button:hover]:text-white [&_input]:px-4 [&_input]:text-zinc-200 [&_input]:placeholder:text-zinc-500"
          />
          <ComboboxContent className="rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-xl ring-0">
            <ComboboxEmpty className="py-3 text-zinc-500">
              {t("home.noSongsFound")}
            </ComboboxEmpty>
            <ComboboxList>
              {(song) => {
                const title = songTitle(song, language);
                return (
                  <ComboboxItem
                    key={song.id}
                    value={song}
                    className="cursor-pointer gap-3 rounded-lg px-2 py-2 text-zinc-200 data-[highlighted]:bg-zinc-800 data-[highlighted]:text-white"
                  >
                    {song.artwork_path ? (
                      <img
                        src={getPublicUrl("artwork", song.artwork_path)}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-800 text-xs font-bold text-zinc-500">
                        {title.trim().charAt(0).toUpperCase() || "♪"}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {title}
                      </div>
                      <div className="truncate text-xs text-zinc-400">
                        {artistCredit(song)}
                      </div>
                    </div>
                  </ComboboxItem>
                );
              }}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>

      {activeArtist && (
        <div className="flex flex-wrap items-center gap-2 px-6 pb-3">
          <span className="flex items-center gap-1.5 rounded-full bg-rose-500/15 py-1 pl-3 pr-1.5 text-xs font-medium text-rose-300">
            {activeArtist.name}
            <button
              onClick={() => onSelectArtist(null)}
              className="rounded-full p-0.5 text-rose-300/70 transition hover:text-white"
              aria-label={t("home.clearArtistFilter")}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
              </svg>
            </button>
          </span>
          <span className="text-[11px] text-zinc-500">
            {t("home.songCount", { count: catalog.length })}
          </span>
        </div>
      )}

      <div className="px-6 pb-6">
        {activeArtist && artistAlbums.length > 0 && (
          <div className="mb-7">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                {t("home.albums")}
              </h2>
              {selectedAlbum && (
                <button
                  onClick={() => setAlbumKey(null)}
                  className="text-xs font-medium text-rose-400 transition hover:text-rose-300"
                >
                  {t("home.allSongs")}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
              {artistAlbums.map((album) => {
                const isSelected = album.key === activeAlbumKey;
                return (
                  <button
                    key={album.key}
                    type="button"
                    onClick={() => setAlbumKey(isSelected ? null : album.key)}
                    aria-pressed={isSelected}
                    className={`group flex flex-col rounded-xl p-3 text-left transition ${
                      isSelected
                        ? "bg-rose-500/15 ring-1 ring-rose-500/60"
                        : "bg-zinc-900 hover:bg-zinc-800"
                    }`}
                  >
                    <div className="aspect-square w-full overflow-hidden rounded-lg bg-zinc-800">
                      {album.artworkPath ? (
                        <img
                          src={getPublicUrl("artwork", album.artworkPath)}
                          alt={t("common.artworkAlt", { title: album.title })}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-3xl font-bold text-zinc-600">
                          {album.title.trim().charAt(0).toUpperCase() || "♪"}
                        </div>
                      )}
                    </div>
                    <div className="mt-2 truncate text-sm font-semibold text-zinc-100">
                      {album.title}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-zinc-500">
                      {album.year != null ? `${album.year} · ` : ""}
                      {t("common.songsCount", { count: album.songs.length })}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {loading && isBrowsing && (
          <>
            <Section title={t("home.recentlyListened")} padded>
              <RailSkeletons />
            </Section>
            <Section title={t("home.mostListened")} padded>
              <RailSkeletons />
            </Section>
          </>
        )}
        {!loading && isBrowsing && recentSongs.length > 0 && (
          <Section title={t("home.recentlyListened")} padded>
            {recentSongs.map((song) => (
              <RailCard key={song.id} song={song} onPlay={onPlay} tilt />
            ))}
          </Section>
        )}
        {isBrowsing && !loading && mostListened.length > 0 && (
          <Section title={t("home.mostListened")} padded>
            {mostListened.map((song) => (
              <RailCard
                key={song.id}
                song={song}
                plays={song.play_count}
                onPlay={onPlay}
                tilt
              />
            ))}
          </Section>
        )}
        {isBrowsing && !loading && mostListened.length === 0 && lastAdded.length > 0 && (
          <Section title={t("home.lastAdded")}>
            {lastAdded.map((song) => (
              <RailCard key={song.id} song={song} onPlay={onPlay} />
            ))}
          </Section>
        )}
        {isBrowsing ? (
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">
            {t("home.allSongs")}
          </h2>
        ) : activeArtist ? (
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">
            {selectedAlbum
              ? selectedAlbum.title
              : t("common.songsCount", { count: catalog.length })}
          </h2>
        ) : null}
        <div
          ref={listRef}
          className="flex max-h-[35rem] flex-col overflow-y-auto pr-1"
        >
          {loading
            ? <SongRowSkeletons />
            : visibleSongs.map((song) => {
            const isCurrent = song.id === currentId;
            const isAdmin = account?.username === "visama396";
            const isOwner = account != null && song.uploaded_by === account.id;
            const canEdit = isAdmin || isOwner;
            const menuOpen = addMenuSongId === song.id;
            const title = songTitle(song, language);
            return (
              <div
                key={song.id}
                onClick={() => onPlay([song])}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onPlay([song]);
                }}
                role="button"
                tabIndex={0}
                className={`group relative flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-zinc-800/60 ${isCurrent ? "bg-zinc-800/60" : ""}`}
              >
                {song.artwork_path ? (
                  <img
                    src={getPublicUrl("artwork", song.artwork_path)}
                    alt={t("common.artworkAlt", { title })}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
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
                  <div className="truncate text-xs text-zinc-400">{artistCredit(song)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {isAdmin && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(song.id);
                      }}
                      className="rounded-full bg-zinc-900/90 p-1.5 text-zinc-300 opacity-0 transition hover:bg-red-600 hover:text-white group-hover:opacity-100"
                      aria-label={t("player.deleteSongTitle")}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18M8 6V4h8v2m1 0v14a2 2 0 01-2 2H9a2 2 0 01-2-2V6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  )}
                  {canEdit && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit(song);
                      }}
                      className="rounded-full bg-zinc-900/90 p-1.5 text-zinc-300 opacity-0 transition hover:bg-zinc-700 hover:text-white group-hover:opacity-100"
                      aria-label={t("player.editSongTitle")}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlay([song]);
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-zinc-200 transition hover:bg-rose-500 hover:text-white"
                    aria-label={t("common.play")}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                  {account && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setAddMenuSongId(menuOpen ? null : song.id);
                      }}
                      className="rounded-full border border-zinc-700 px-3 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                      aria-label={t("home.addSongToPlaylist", { title })}
                      title={t("home.addToPlaylist")}
                    >
                      +
                    </button>
                  )}
                  {menuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAddMenuSongId(null);
                        }}
                      />
                      <div
                        className="absolute bottom-8 left-0 z-30 w-52 overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 shadow-xl"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="border-b border-zinc-800 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          {t("home.addToPlaylist")}
                        </div>
                        <div className="max-h-48 overflow-y-auto py-1">
                          {myPlaylists.length === 0 && (
                            <p className="px-3 py-2 text-xs text-zinc-500">
                              {t("home.noPlaylistsYet")}
                            </p>
                          )}
                          {myPlaylists.map((pl) => (
                            <button
                              key={pl.id}
                              onClick={() => {
                                onQuickAdd(song.id, pl);
                                setAddMenuSongId(null);
                              }}
                              className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-zinc-800"
                            >
                              <span className="truncate">{pl.name}</span>
                              <span className="shrink-0 text-[11px] text-zinc-500">
                                {pl.songs.length}
                              </span>
                            </button>
                          ))}
                        </div>
                        <button
                          onClick={() => {
                            setAddMenuSongId(null);
                            onCreatePlaylist();
                          }}
                          className="w-full border-t border-zinc-800 px-3 py-2 text-left text-xs font-medium text-rose-400 transition hover:bg-zinc-800"
                        >
                          {t("home.newPlaylist")}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {!loading && visibleCount < catalog.length && (
            <div
              ref={sentinelRef}
              aria-hidden="true"
              className="h-10 shrink-0"
            />
          )}
          {!loading && catalog.length === 0 && (
            <p className="py-16 text-center text-zinc-500">
              {t("home.noSongsFound")}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}


interface ArtistAlbum {
  key: string;
  title: string;
  year: number | null;
  artworkPath: string | null;
  songs: Song[];
}

/**
 * Groups an artist's own (non-featured) songs into albums for the artist view.
 * Catalog album rows provide canonical titles and years; older songs without
 * an album link fall back to the free-text album column so they still get a
 * card.
 */
function groupArtistAlbums(
  songs: Song[],
  albums: Album[],
  artistKey: string | null,
): { albums: ArtistAlbum[]; keyBySong: Map<string, string> } {
  const keyBySong = new Map<string, string>();
  if (!artistKey) return { albums: [], keyBySong };

  const albumById = new Map(albums.map((album) => [album.id, album]));
  const groups = new Map<string, ArtistAlbum>();

  for (const song of songs) {
    if (primaryArtistKey(song) !== artistKey) continue;

    const catalogAlbum = song.album_id
      ? albumById.get(song.album_id)
      : undefined;
    const title = catalogAlbum?.title ?? song.album?.trim();
    if (!title) continue;

    const key = catalogAlbum
      ? `id:${catalogAlbum.id}`
      : `text:${title.toLowerCase()}`;
    keyBySong.set(song.id, key);

    const existing = groups.get(key);
    if (existing) {
      existing.songs.push(song);
      if (!existing.artworkPath && song.artwork_path) {
        existing.artworkPath = song.artwork_path;
      }
      if (existing.year == null && catalogAlbum?.year != null) {
        existing.year = catalogAlbum.year;
      }
    } else {
      groups.set(key, {
        key,
        title,
        year: catalogAlbum?.year ?? null,
        artworkPath: song.artwork_path,
        songs: [song],
      });
    }
  }

  const newest = (album: ArtistAlbum) =>
    Math.max(...album.songs.map((song) => +new Date(song.created_at)));
  const list = [...groups.values()].sort(
    (a, b) => newest(b) - newest(a) || a.title.localeCompare(b.title),
  );
  return { albums: list, keyBySong };
}

/** Five placeholder cards for the recently/most listened rails. */
function RailSkeletons({ count = SKELETON_COUNT }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="w-36 shrink-0 rounded-xl bg-zinc-900 p-3 sm:w-44"
        >
          <Skeleton className="aspect-square w-full rounded-lg" />
          <Skeleton className="mt-2 h-4 w-3/4" />
          <Skeleton className="mt-1.5 h-3 w-1/2" />
        </div>
      ))}
    </>
  );
}

/** Five placeholder rows for the all-songs list. */
function SongRowSkeletons({ count = SKELETON_COUNT }: { count?: number }) {
  const { t } = useI18n();
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-lg px-2 py-2"
          aria-label={t("home.loadingSong")}
        >
          <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="mt-1.5 h-3 w-1/2" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-16 rounded-full" />
            <Skeleton className="h-6 w-8 rounded-full" />
          </div>
        </div>
      ))}
    </>
  );
}

function HorizontalRail({
  children,
  className = "",
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const { t } = useI18n();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const sync = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanLeft(el.scrollLeft > 1);
    setCanRight(el.scrollLeft < max - 1);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [sync]);

  // Cards can change (data loaded, images sized) without the rail resizing,
  // so re-check the arrow state after every render.
  useEffect(() => {
    sync();
  });

  // A vertical mouse wheel scrolls the rail horizontally. Once the rail is at
  // either end the event is left alone, so the page keeps scrolling instead
  // of trapping the user inside the rail. React's wheel handler is passive,
  // hence the native listener.
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const el = scrollerRef.current;
    if (!wrapper || !el) return;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // pinch-zoom
      // Leave native horizontal gestures (trackpads, tilt wheels) alone.
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;

      const delta = event.deltaY;
      if (delta === 0) return;

      const max = el.scrollWidth - el.clientWidth;
      if (max <= 1) return;

      const atStart = el.scrollLeft <= 1;
      const atEnd = el.scrollLeft >= max - 1;
      if ((delta < 0 && atStart) || (delta > 0 && atEnd)) return;

      event.preventDefault();
      el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + delta));
    };

    wrapper.addEventListener("wheel", onWheel, { passive: false });
    return () => wrapper.removeEventListener("wheel", onWheel);
  }, []);

  const nudge = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const arrowClasses = (visible: boolean, side: "left" | "right") =>
    [
      "absolute top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-700",
      "bg-zinc-900/90 text-zinc-200 shadow-lg backdrop-blur transition hover:bg-zinc-800 hover:text-white",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500",
      side === "left" ? "left-1" : "right-1",
      visible
        ? "opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        : "pointer-events-none opacity-0",
    ].join(" ");

  return (
    <div ref={wrapperRef} className="group/rail relative">
      <div
        ref={scrollerRef}
        onScroll={sync}
        aria-label={label}
        className={`overflow-x-auto ${className}`}
      >
        {children}
      </div>
      <button
        type="button"
        onClick={() => nudge(-1)}
        disabled={!canLeft}
        aria-label={t("common.scrollLeft")}
        className={arrowClasses(canLeft, "left")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button
        type="button"
        onClick={() => nudge(1)}
        disabled={!canRight}
        aria-label={t("common.scrollRight")}
        className={arrowClasses(canRight, "right")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

function Section({
  title,
  children,
  padded = false,
}: {
  title: string;
  children: ReactNode;
  /** Extra horizontal gutter so tilted rail cards are not clipped. */
  padded?: boolean;
}) {
  return (
    <div className="mb-6">
      <h2
        className={`mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400 ${
          padded ? "px-4" : ""
        }`}
      >
        {title}
      </h2>
      <HorizontalRail
        className={`flex gap-4 pt-2 pb-3 ${padded ? "px-4" : ""}`}
      >
        {children}
      </HorizontalRail>
    </div>
  );
}

function RailCard({
  song,
  plays,
  onPlay,
  tilt = false,
}: {
  song: Song;
  plays?: number;
  onPlay: (songs: Song[]) => void;
  /** Enables the React Bits tilt + glare effect (Recently / Most listened). */
  tilt?: boolean;
}) {
  const { t, language } = useI18n();
  const title = songTitle(song, language);
  const content = (
    <>
      {song.artwork_path ? (
        <img
          src={getPublicUrl("artwork", song.artwork_path)}
          alt={t("common.artworkAlt", { title })}
          className="aspect-square w-full rounded-lg object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex aspect-square w-full items-center justify-center rounded-lg bg-zinc-800 text-2xl font-bold text-zinc-600">
          {title.trim().charAt(0).toUpperCase() || "♪"}
        </div>
      )}
      <div className="mt-2 truncate text-sm font-semibold text-zinc-100">
        {title}
      </div>
      <div className="truncate text-xs text-zinc-400">{artistCredit(song)}</div>
      {plays != null && plays > 0 && (
        <div className="truncate text-[11px] text-zinc-500">
          {t("home.plays", { count: plays })}
        </div>
      )}
    </>
  );

  if (!tilt) {
    return (
      <div
        onClick={() => onPlay([song])}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onPlay([song]);
        }}
        role="button"
        tabIndex={0}
        className="w-36 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-zinc-900 p-3 transition hover:bg-zinc-800 sm:w-44"
      >
        {content}
      </div>
    );
  }

  return (
    <div className="w-36 shrink-0 sm:w-44">
      <TiltedCard
        className="tilted-card--auto-height"
        containerWidth="100%"
        containerHeight="auto"
        imageWidth="100%"
        imageHeight="auto"
        rotateAmplitude={9}
        scaleOnHover={1.03}
        glare={0.45}
        shadow={0}
        radius={12}
        intro={false}
        gyroscope={false}
        showTooltip={false}
        altText={`${title} — ${artistCredit(song)}`}
        onClick={() => onPlay([song])}
      >
        <div className="w-full cursor-pointer rounded-xl bg-zinc-900 p-3 text-left">
          {content}
        </div>
      </TiltedCard>
    </div>
  );
}
