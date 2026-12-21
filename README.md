# ViPlay

ViPlay is a music player made with Astro, React and Tailwind.

It uses Supabase for authentication and storage. Songs, artwork and lyrics are
stored in Supabase Storage, with metadata kept in Postgres tables.

## Features

- Browse songs and playlists
- Artist view: picking an artist in the sidebar shows their albums as clickable
  cover cards; choosing one filters the song list to that album
- Home sections: Recently listened, Most listened, Songs by artist, All songs
  (Recently listened syncs across devices for logged-in users and stays
  per-device for guests; Most listened uses shared play counts and falls back
  to Last Added until songs have been played)
- Search across title, artist, album, and genre; genre filter chips; artist filter
- Artist / album autocomplete comboboxes when uploading or editing (existing
  entries are reused, new ones are created inline), plus album year, genres,
  and optional featured artists for collaborations (shown as
  "Artist feat. Guest")
- Reuse an already uploaded cover when adding or editing a song, so tracks
  from the same album can share one artwork file instead of duplicating it
- Play / pause, previous / next, and seek
- Queue management (play a single song within all songs, or a whole playlist)
- Shareable links: `?song=<id>` plays one song and `?playlist=<id>` starts a
  public playlist from the top; the share button uses the native share sheet
  on supported devices and copies the link everywhere else
- Karaoke-style synced lyrics (LRC format, line-level and word-level
  `<mm:ss.xx>` tags synced to playback)
- In-player lyrics timing editor: keep the audio controls while editing, jump
  back/forward, and stamp the current playback time onto the caret line
  (`Alt+T`) without opening the edit-song modal
- Username + password auth (no email) backed by **Supabase Auth** using a
  generated fake email (`${username}@app.local`) — the same trick used in the
  laregion project. Supabase Auth issues signed tokens, so RLS can trust
  `auth.uid()` and admin checks can't be spoofed.
  Login is optional — guests can browse and play; logging in lets you create
  playlists, copy them, and upload songs (in-app dialogs).
- UI translated into Spanish (default), English, German, Galician, Ukrainian
  and Japanese. Signed-in users pick their language in **Account**; the choice
  is stored on the account and applied automatically on any other device.
- Localized song titles: each song keeps its default title plus optional
  per-language titles (edited in the upload/edit dialogs). The player and
  lists show the title for the selected UI language, falling back to the
  default when a translation is missing; search matches all titles.
- Yearly listening recap for signed-in accounts, available during the first
  seven days of January for the previous year: total listening time and plays,
  top songs/artists/genres, active days, longest streak, and a monthly chart.
  Plays count once at least 10% of a song has been heard, including each
  repeat when a single song is looped. Listening time is tracked from actual
  playback and stored per account with the listener's local date; guests are
  not tracked and get no recap.

## Project Structure

```text
/
├── public/
├── scripts/
│   ├── migrate-accounts.mjs  # migrate pre-Auth accounts to Supabase Auth
│   └── relink-accounts.mjs   # link accounts to their Supabase Auth users
├── supabase/
│   └── migrations/
│       └── 0001_init.sql     # consolidated schema: tables, RLS, buckets, RPCs
└── src/
    ├── lib/
│   ├── supabase.ts       # Supabase client + public URL helpers
│   ├── auth.ts           # Supabase Auth (username + fake email), account link
│   ├── upload.ts         # in-app song/file upload (client-side)
│   ├── catalog.ts        # artists/albums/genres fetch + ensure, recent plays
│   ├── listening.ts      # per-account listening session logging
│   ├── recap.ts          # yearly recap window + aggregation
│   ├── titles.ts         # localized song titles + search fallback
│   ├── playlists.ts      # playlist CRUD, copy, add/remove songs
│   ├── share.ts          # song/playlist share links (native share or copy)
│   ├── types.ts          # Song / Playlist types
│   └── lrc.ts            # LRC parser + karaoke sync helpers
    ├── hooks/
    │   └── use-listening-tracker.ts # playback time + 10% play threshold
    ├── components/
    │   ├── App.tsx           # data loading + queue state + auth gate
    │   ├── AuthScreen.tsx    # login / register (username + password)
    │   ├── UploadDialog.tsx  # in-app song upload form (logged-in users)
    │   ├── PlaylistDialog.tsx # create / edit playlist (logged-in users)
    │   ├── Home.tsx          # browse songs & playlists
    │   ├── RecapView.tsx     # full-screen yearly recap
    │   ├── MetadataFields.tsx  # artist/album/year/genre inputs (upload + edit)
    │   ├── ArtworkField.tsx    # artwork upload or reuse an existing cover
    │   ├── ui/combobox.tsx     # autocomplete combobox (cmdk-powered)
    │   ├── ui/skeleton.tsx     # skeleton placeholder
    │   ├── Player.tsx        # audio element + controls
    │   ├── ShareButton.tsx   # share/copy link button with feedback
    │   ├── LyricsViewer.tsx  # synced karaoke lyrics
    │   └── LyricsEditor.tsx  # in-player LRC editing + timestamp stamping
    ├── layouts/
    └── pages/
        └── index.astro
```

## Setup

### 1. Configuration

Copy your Supabase URL and anon key into `.env`:

```
PUBLIC_SUPABASE_URL=https://<project>.supabase.co
PUBLIC_SUPABASE_ANON_KEY=<anon key>
```

### 2. Database

Run the files in `supabase/migrations/` in order (`0001_init.sql`, then
`0002_add_english_language.sql`, ...) in the Supabase SQL editor. They are
idempotent and create the tables, RLS policies, storage buckets and RPCs —
including the `accounts.language` column and the `set_account_language` RPC
used by the per-account language preference. Existing installs only need to
run the newer migration files. New tables added to `0001_init.sql` (such as
`song_titles` and `listening_sessions`) also require re-running that file,
which is safe because it is idempotent.

### In-app uploads

Logged-in users can also upload songs directly from the app via the **Upload**
button in the header (audio required; artwork and lyrics optional, as a file
or pasted LRC text). This runs client-side with the anon key. Songs uploaded
this way record the uploading account in `songs.uploaded_by`, and lyric edits
reuse the same storage object so no orphan files pile up. Artwork can also be
reused from any existing song: the new row points at the same storage object,
and replacing a cover only deletes the old file once no other song uses it.

### 3. Run

```bash
bun install
bun run dev
```

## Lyrics format (LRC)

Lyrics use standard LRC with per-line timestamps, e.g.:

```lrc
[00:12.34]First line of the song
[00:16.10]Second line here
[00:20.05]And a third line
```

Word-level karaoke uses inline tags:

```lrc
[00:12.34] <00:12.34>First <00:12.70>line <00:13.10>of the song
```

A `<mm:ss.xx>` tag with no text after it (before the next tag or end of
line) ends the previous word, leaving a pause gap. E.g.
`[00:09.00]phrase<00:13.00> <00:16.00>Ah` finishes `phrase` at 13s and
starts `Ah` at 16s.

Multiple timestamps on one line and `[offset:]` metadata are supported. Upcoming
lines are dimmed and centered; the active line is enlarged and filled with color
in time with the singer. Use the **A− / A+** buttons in the lyrics bar to change
the text size; the choice is remembered on the device.

### Furigana

Japanese lyrics can include ruby annotations. The bracket shorthand applies the
reading to the preceding kanji word (including trailing okurigana):

```lrc
[00:12.34]君[きみ]の名前[なまえ]
```

Other accepted forms:

```lrc
[00:12.34]{食べる|たべる}
[00:12.34]漢字《かんじ》
[00:12.34]<ruby>漢字<rt>かんじ</rt></ruby>
```

Use the explicit `{base|reading}` or `<ruby>` form when the base starts with
kana or contains non-kanji characters (e.g. `お茶`). Readings appear above the
lyrics and follow the karaoke highlight.

To fix or add timestamps while listening, use **Sync lyrics** in the player
(the song owner or admin): the editor replaces the lyrics pane but keeps the
audio controls available. Put the caret on a line and press **Stamp line**
(`Alt+T`) to rewrite that line's timestamp with the current playback time, or
**Insert word tag** (`Alt+W`) to drop a `<mm:ss.xx>` at the caret for word-level
karaoke; `Ctrl/Cmd+S` saves.
