# Mnẹ́mẹ́: plan

Offline lyrics prompter for a band's singer. Status: plan agreed 2026-12-06. Build steps 1 to 7 done (parser, timing model, lyrics view with autoscroll and persistence, song picker, Edit tonight, icons, manifest, service worker, song store, editor, Settings, GitHub sync, Pages deploy on the custom domain with HTTPS, Diafon reading mode). Step 2 runs on the real iPad; the picker, the editor, sync, the Diafon mode, installing from the https address and the offline start are not tried on the device yet. Launch images are not made.
Design mockups (layout B, icon 1): https://claude.ai/artifact/WyTQEr2Wf3kcYBJpopDx7F

## Name

- Display name: **Mnẹ́mẹ́** (Diafon spelling of Attic μνήμη /mnɛ̌ːmɛː/, "memory"; Mneme is the Muse of memory). The browser tab title is plain `Mneme`: the tab bar's system font misplaces the stacked marks however they are encoded, and a half-Diafon spelling is not wanted. The home screen name keeps the Diafon spelling, which iOS renders well.
- Repo, URLs, ids: `mneme`. Never put the diacritics in paths.
- Public site: https://mneme.diafon.io (GitHub Pages, deployed by the workflow on every push to `main`). DNS: `CNAME` `mneme` to `diafon-org.github.io`; HTTPS is enforced. The build uses relative paths. The home screen app must be added from this address: storage (songs, token) belongs to the address.

## Target device

- iPad Air 1st gen (A1474), **iOS 12.5 max**, landscape only, 1024×768 pt.
- Installed as a home-screen web app (PWA). Service worker caches the app shell; all features work offline.
- Version switch: the service worker keeps the previous version's files until the one after next, and looks up a missing file there before the network, so a page that began loading the old version still finds its files (their names change with every build). Lookups ignore `Vary`. If the app has not started 5 s after load, the page reloads once.
- Editing happens in the lyrics view and in its layout, so nothing moves when the mode changes (built 2026-12-14, tried in a desktop browser only). The header keeps its two rows: the title and the artist become fields (dashed underline), the time becomes the status (the running time, or what is still to fix; a tap goes to the first problem), the language is a drop-down. The language is shown by its code in both modes: hu, en-US, en-GB. The column keeps its place, face and text size: each section is its label as a field, the repeat badge and its own time after it, and its lines as free text, one row per line at the reading view's pitch; a section without lines stands as high as an instrumental block. The rail keeps its place and holds Close and Save (both at the top on the iPad, above the keyboard). The editor opens with the line being read on the reading line. What else a section has is in one bar that floats over the top of the column for the section last touched: repeat (− ×n +), time (− field +, 5 s steps; empty reads "auto": the section shares the rest of the song with the others, and no per-section figure is shown or asked for), delete, and a new section after it; "+ Section" also stands before the first section and after the last one. Typing a `[Header]` line in a section splits it there. Problems are written under the section they belong to. Closing asks only when something changed. At the foot, after the last section: the song length (with "Estimate from the lines", which marks the length as estimated until one is typed) and Delete. A new song opens with the cursor in the title and cannot be saved without title and artist; an older song may lack an artist. Edit is a long button with only a pencil on it, in the middle of the column. One stands in the middle of the room above the first section while the song is at its start; it scrolls with the lyrics and fades out as the song gets under way. A second one stands under the last line, with the same air above it and never less than 2 rem. The reading line is at 20 % of the view's height but never higher than 7.5 rem, and never so high that what stands above the first line (one section label, or several when the song opens with empty sections) leaves no room for the button under the fade, so a low, wide desktop window and a song that opens with an empty Intro both keep room for it; it is centred in the part of that room that the fade at the top does not cover. The E key opens the editor too. The guide songs cannot be edited.
- `duration` is required: a song without it is an error. The 4 s per line fallback remains only for a duration that the instrumental time leaves too little of.
- A sync that fails stops: files are fetched four at a time, and after the first failure no further file is started and the error is reported only when the fetches under way have ended. (Before, the others ran on behind the error message and the Sync button was live again.)
- One sync at a time (`src/sync/lock.ts`): Settings, the upload after a save and the picker's upload button share one turn. Settings can be closed while a sync runs; reopened, it shows the progress, the Sync button stays off until the end, and a sync that ended meanwhile shows its report once.
- Updates are offered, never taken: the build writes `version.json` (release time, commit), never cached. The app reads it on start, when it comes back to the front and every five minutes while open and not playing; if a newer release is out, a note appears at the foot of the screen (only while nothing plays and no sheet is open); its × closes it until a still newer release, and a tap on it drops the service worker and the stored app files and loads the new release. No network, no note, no reload. Settings has a button that only checks; a second tap on the same button, then labelled "Update now" (a newer release is out) or "Reload the app anyway" (nothing newer), does the reload. After that reload the app opens Settings again and says whether it updated or only reloaded. The service worker fetches its files past the browser cache.
- Consequences of iOS 12 / Safari 12:
  - Build target ES2017. No optional chaining, nullish coalescing, private fields (transpile them).
  - No flexbox `gap` (Safari 14.1): use margins. CSS grid `gap` is fine.
  - No Pointer Events (Safari 13): use touch events for drag-and-drop.
  - No ResizeObserver, no `prefers-color-scheme`, no Wake Lock: the setup guide tells the user to set Auto-Lock to Never.
  - Standalone apps reload when switched away: persist current song, scroll position, speed and size continuously and restore on load.
- Keep the bundle small (old A7 CPU, 1 GB RAM). Vanilla TypeScript, no framework. Vite with a legacy-friendly target.

## Content: songs in a private GitHub repository

Decided 2026-12-06, replacing Google Docs and Drive.

- Songs are plain `.txt` files in `songs/` of the private repository `diafon-org/mneme-songs`, one file per song. The file name is the song's id. Nothing from that repository is ever copied into this one.
- The app is also the editor (see UI): the header rows and the foot of the edit column are the song's header as a form (title, artist, language; duration at the foot; other header lines are kept untouched and not shown), the lyrics are edited section by section. The text stays the stored form: the cards are split from it and joined back (`src/song/blocks.ts`, pure, tested), and the parser checks the joined text on every change. Saving an edited song writes the lyrics in the editor's own layout (one blank line between sections, `[Name] x2 {m:ss}` headers); extra blank lines, pauses and anything the parser would reject are kept as typed. A whole song pasted into one card splits at its `[headers]`. A song with errors cannot be saved. New song starts from a template in the interface language. Delete asks, and for a song the repository has offers "From this device only" (it comes back with the next sync) or "Everywhere"; Settings can remove all songs from the device the same way, leaving the repository alone.
- On the device songs live in IndexedDB (localStorage for small settings), so everything works offline, editing included. Demo songs ship with the app and are shown only while the library is empty.
- **Sync** button (needs Wi-Fi) talks to the GitHub REST API, which allows cross-origin requests:
  - Pull: one tree listing with a hash per file; only files whose hash changed are fetched.
  - Push: each song edited on the device is written back as one commit, sent with the hash it was based on.
  - Conflict (the song changed both on this device and in the repository): the app asks once, with three answers that say what they do: keep this device's (the repository's is overwritten), take the repository's (the device's changes are lost), decide later (nothing is touched until the next sync). A tap beside the question decides nothing.
  - Saving or deleting a song uploads this device's changes at once when a token is set and there is a network (a push only: nothing else is fetched), and a line at the foot of the screen says how it went. Without a network the change waits; the song list then shows an upload button with the number of waiting changes.
  - Deletions are pushed only after confirmation; a song deleted in the repository is removed from the device only after confirmation.
  - A song with errors coming from the repository keeps its previous stored version and is listed in the sync report.
- Access: a fine-grained personal access token limited to that one repository (Contents: read and write), pasted once per device into Settings and stored only there. No token, key or secret in this repository or in the build: everything shipped by a web app is readable by every visitor.
- Tokens expire (one year at most). Sync then fails with a clear message; songs already on the device keep working. GitHub does not tell a browser the expiry date, so Settings has a field for it and warns 30 days ahead.
- Bulk work (first import, mass edits) is done on a computer with git, in any editor. One song at a time can be pasted into the app as plain text (see Import from pasted text).
- iOS 12 gives the home screen app its own storage, separate from Safari: the token is pasted inside the home screen app.
- Moving the setup to another device without typing: Settings shows repository, token and expiry as a QR picture (Show setup code); the other device reads it from a photo (Photograph setup code). A photo, not a live camera: the home screen app on iOS 12 has no camera stream. The token never enters a web address. Removing the app from the home screen deletes its storage, so the setup has to be given again after that. The reader and drawer (jsQR, qrcode-generator; 55 KB gzipped together) are a separate script, `qr.js`, loaded only when one of the two buttons is used.

## Song format

Header lines `key: value`, a `---` line, then the lyrics.

```
title: Slow River
lang: hu
key: Am
duration: 3:50
---
[Intro] {0:15}

[Verse 1]
first line
second line

[Chorus] x2
...

[Solo] {0:20}

[Chorus] x2
```

- Header: `title` (defaults to the Doc name), `lang` (`hu` default, `en` American English, `en-gb` British English; `en-us` is read as `en`; drives Diafon, the two English accents differ in nothing else), `key` (read and kept, shown nowhere), `duration` (`m:ss` or seconds, required). Optional, informational: `artist` (shown and searched in the picker), `cover` (an https address of a picture), `mbid` (MusicBrainz recording the metadata came from), `meta` (note on guessed or estimated metadata). Other unknown keys are kept and ignored.
- `[Name]` starts a section. Any name, any language.
- `{m:ss}` after a section name (or on its own line) marks an instrumental placeholder with a fixed time; a section with only a time renders as a dashed block with a countdown.
- `{m:ss}` on a section header that has lyric lines overrides that section's time budget. On its own line among the lyrics it is a pause inside the section (dashed block), not an override; its time is added on top of the header time.
- `x2`, `×2`, `X2` after the section name: repeat. Shown as a badge, never duplicated text; the section gets double time. A time on the header is per pass: `[Chorus] x2 {0:40}` takes 80 s.
- A section with no lines reuses the most recent section with the same name (case-insensitive). The content and a header time are reused; the repeat count comes from its own header. A bare header with a time is an instrumental block and reuses nothing.
- Blank lines inside a section are kept as visual gaps, one per blank line (at most six in a row); leading and trailing ones are dropped. Gaps get no time. On screen two lines stand about half a line apart, and every blank line adds half a line more; so does every blank line before a section header beyond the first.
- Tolerate Google Docs autocorrect: curly quotes, `×`, non-breaking spaces, trailing whitespace, blank lines, `---` turned into a dash.
- Errors carry line numbers: bad time, unclosed bracket or brace, header without `---`, header line without a colon, text after a section name that is neither a repeat nor a time, empty song. A song with errors is not stored.
- Warnings carry line numbers and do not block the song: instrumental time reaching the duration, unknown `lang`, empty section with nothing to reuse, text before the first section.

## Import from pasted text

Built 2026-12-18. The + button in the picker offers "From pasted text": a sheet with one large box, then Import. The result opens in the editor as a new, unsaved song with a one-line note on what was done; only Save stores it. No network and no language model: rules in `src/song/import.ts` (pure, tested in `tests/import.test.ts`), grown from `tools/legacy-convert.py`.

- A text already in the song format (header, `---`, at least one `[Section]`) is passed on untouched.
- Cleaned: non-breaking spaces, tabs, bullets, Windows line ends. A text with an empty line after every line is read as single spaced.
- Removed and counted: chord lines, `[Am]` marks inside lines, tablature, rules, and what lyric pages put around the text (credits, "Lyrics", "Embed", addresses). A line of chord names that are also words (A, Am, Go, Do) is a chord line only when the text has real chords.
- Title and artist: a single line above the first stanza, as "Artist - Title", "Title / Artist", "Title Lyrics" or a short line alone; also `Artist:`, `Title:`, `Előadó:`, `Cím:` lines above the lyrics. When nothing says so, both stay empty and the editor asks.
- Sections: marks in Hungarian and English ("Refr:", "R.", "Chorus", "2. versszak", "[Verse 1: Singer]", "(Bridge)", "Solo"), with text after the mark as its first line. Any other `[Name]` on a line of its own is a section of that name. Stanzas without a mark are verses, numbered. Section names follow the language of the lyrics.
- Repeats: a stanza that comes back word for word (case, accents and punctuation aside) is the chorus and is written once, later ones as a bare header. A bare "Refr." repeats the latest chorus; "First words…" on a line of its own points back to its stanza. "2x", "(x3)" on a line of its own or on the mark is a repeat count; the same stanza twice in a row is one section `x2`. Stanzas that only resemble each other stay apart.
- Instrumental marks become timed blocks with a guessed time (Intro and Outro 0:10, the others 0:15).
- Language: `hu` or `en` from accents and small words; the interface language when the text does not tell.
- Length: a time after the title ("(3:45)") or a `Length:` / `Hossz:` line; otherwise four seconds a line plus the timed blocks, marked `meta: duration estimated, check` as the editor's own estimate is.
- What it does not understand stays in the song as a lyric line. Nothing but the counted lines is left out.
- Not done: reading the clipboard (iOS 12 gives a page no access; the singer pastes by hand), near-identical stanzas, repeat counts at the end of a lyric line.

## Timing and autoscroll

- Song time = `duration`. Instrumental time = sum of `{}` blocks (× repeats). Remaining time is spread over lyric lines (× repeats) in proportion to line count; a section header may override with its own `{m:ss}`.
- A missing `duration` is an error. When the instrumental time leaves nothing for the lyrics, (under 1 s per line) lines get 4 s each and the song runs longer than declared (warning). When every section has a time of its own, the sections decide the running time; if their sum differs from the duration, a warning says both numbers.
- Scroll position is piecewise linear over the section time budgets, so each section scrolls at its own pace.
- Speed: 0 to 200 % of nominal, 5 % steps. 0 = paused.
- Reading line: a faint amber guide at about 20 % from the top; the line under it is the current line.
- A manual drag does not stop the song: the text is held while the finger is on it and autoscroll goes on from the new position when it lets go. A paused song stays paused; a tap in the middle starts or pauses.
- Per-song memory of size and speed, with global defaults (42 px, 100 %). Changing either in a song stores it for that song only; the defaults themselves become editable in Settings.
- The song maps to the screen through anchor points: at a segment's start time the top of its line (or dashed block) is on the reading line. Lines already passed are dimmed.
- After a reload the app comes back on the same song and position, paused. The position is saved every second while playing and on every pause, drag and switch away.

## UI (layout B, see mockups)

- Full-screen lyrics on black, side rail on the right (104 pt), all targets ≥ 56 pt.
- Rail top to bottom, in groups with equal empty gaps (no lines): Songs with the number of songs on the device under it; Prev, place in tonight's list, Next; A+, size readout, A−; Faster, speed readout, Slower; the Diafon switch; Play/Pause (amber, the same size as the other buttons) at the bottom. All ten buttons are 56 px high on the iPad (measured at 1024×748).
- Header: two rows that never scroll. First the song title (cut only when the row is full) with elapsed / total at the right edge; under it the artist with the lyrics language at the right edge. Title and artist are set like the lyrics (Diafon Serif, mixed case), the rest like the controls. The text size steps (A+ / A−) change the lyric lines in full and everything else that belongs to the song (title, artist, time, language, section labels, countdowns) by about a third of the change. Once the song is under way (playing, or not at its start) the progress bar with its section ticks takes the place of the second row. The app's name is not in the header: mark and name stand at the head of the song picker, and at the top of the phone's menu, and open the guide song there. The position in tonight's list (3 / 8) stands in the rail between Prev and Next, dim with a dash when the song is not in the list.
- Questions (delete, close without saving, sync conflict, songs gone from the repository) are asked in a dialog of the app's own (`src/ui/dialog.ts`), never in the browser's confirm box: the safe answer is amber, the one that loses something is red, a tap beside it is the safe answer.
- Interface language: Hungarian or English (`src/i18n.ts`; English is in the code, `src/i18n-hu.ts` holds the Hungarian, and a test fails when a sentence has no Hungarian form). The device's language is the default, Settings overrides it (the app reloads). It is also the language of the guide song and the `lang` a new song starts with; each song can say otherwise at the head of its edit column. Parser and timing messages stay English in the pure code and are translated where they are shown.
- Everything scales with the screen: all lengths are in rem and the root size is set from the viewport (the design fits 1024×768 both ways; 16 px there). Held upright, the screen is measured against the design turned upright (768×1024), so buttons and text keep their size and the lyrics simply wrap sooner; the layout itself is still the landscape one. The viewport is read again a few times after start, a turn and a return to the front, because iOS 12 can report a stale size once; Settings shows the screen size and the scale in its About line. Line widths, targets, labels and lyrics grow and shrink together.
- Phone (a screen with a side under 500 pt; built 2026-12-10, tried in a desktop browser at phone sizes only): nothing is scaled, 1 rem stays 16 px, so targets are as large as on the iPad. Before, the iPad design shrank to fit and the buttons came out at half size. The rail lies under the lyrics instead of beside them, one row of four: a menu button, Prev, the place in tonight's list, Next, Play. The menu rises from the row and holds the rest as named rows (Songs with the count, Text size, Speed, Diafon script); a tap beside it closes it, and it stays open while a size or the speed is stepped. All ten controls in two rows were tried first and were small and crowded. Held upright the header drops the app name. The lyric sizes are the same ten steps at 55 % (default about 23 px). Sheets take the whole screen; held upright the search box and the editor's error count get a row of their own under the buttons, and the two lists lie one above the other (tonight on top, at most 45 % of the height). Safe areas (notch, home bar) are padded. `src/ui/scale.ts` decides (`isCompact`), `main.ts` puts `compact` and `upright` on the root element, the rest is CSS at the end of `style.css`.
- Text sizes: 10 steps, 50, 60, 70, 85, 100, 120, 140, 160, 180 and 200 % of the default (42 px at 1024×768, so 21 to 84 px). The default is the base position; the rail shows the size against it (0.5× to 2.0×).
- On the main screen only the lyrics are in mixed case; the title, the labels and the rail are in capitals, one weight, grey where secondary, so the focus stays on the lyrics. The overlays (picker, editor, Settings) are in ordinary mixed case.
- Double tap and pinch zoom are blocked (touch events; fast repeated taps on a button still count). Wrap at word boundaries only (`hyphens: none`, `overflow-wrap: normal`); wrapped continuation lines get a hanging indent.
- Section labels small caps grey; repeat badge amber; instrumental blocks dashed with a countdown.
- Song picker overlay (no title: the app's mark, then the search box; the Songs button in the rail is a note, not three lines, so it does not look like the mark): tonight's songs as numbered tiles in one column, in the order they are sung (count, total time; two columns were tried first and were hard to read), all songs A-Z with search and a letter index, a pencil button to edit tonight's list (buttons in the picker are icons only). Also the way to New song (the + button asks: an empty song, or one from pasted text), Settings and the guide (a ? button that opens the demo song explaining the app, in the interface language; it stays reachable when real songs have replaced the demos in the list). A song's source opens from the lyrics view. the guide begins with what the app is and its address, mneme.diafon.io.
- Edit tonight: left = tonight's list (drag handle, remove ×, total time), right = all songs with + / check, Clear all, Done. Stored on the device only. Clear all needs a second tap within 3 s.
- Prev and Next walk tonight's list. If the song was playing, the next one starts playing from its beginning; only opening the song list pauses. A song picked from outside the list shows no position; Next then goes to the first song of the list. On first run tonight's list is the demo songs.
- Opening the picker pauses the song. Sorting and search ignore case and accents; titles that do not start with a letter go under #.
- Cover pictures are not shown anywhere (tried on tonight's tiles and in the lists, then dropped). The `cover` lines stay in the song files and are kept by the editor, so they can come back.
- Settings screen: repository and token, Sync with its report, About (version, release time in the device's local time, commit, song count, last sync).
- Disable pinch zoom, text selection and the iOS callout on lyrics. Landscape lock via manifest `orientation`.
- Language of UI chrome: English.

## Diafon reading mode

Built 2026-12-06. Works in a desktop browser; not tried on the iPad yet.

- The Diafon button in the rail shows the lyrics in Diafon script instead of standard spelling; it is solid amber while on. The choice is stored and survives a reload. Section names, badges and times are not converted.
- Conversion runs on the device with the alphabet's reference code, vendored from `diafon-org/diafon` by `scripts/vendor-diafon.mjs` into `src/diafon/vendor/` (commit and hashes in `VERSION.json`). The alphabet repo is only read.
- `lang: hu`: read by the Hungarian letter rules. No Hungarian or loan dictionary (3 MB, and they need regular expression lookbehind, which Safari 12 lacks). A word the letters cannot read is tried as English, then left as written.
- `lang: en`: dictionary lookup (American readings). The dictionary is cut to the common words and contractions, about 44 000 words, 0.96 MB (0.3 MB compressed), a separate file fetched on first use and kept by the service worker. Words not found stay in standard spelling, grey with a dotted underline.
- `lang: en-gb`: the British dictionary of the alphabet repo, whole (15 000 words, 0.31 MB, 95 KB compressed), a separate file fetched when a British song is first shown in Diafon script. A word it lacks is read the American way, not left plain. The editor's language choice is Magyar, American, British.
- If the converter cannot load or fails, the lyrics stay in standard spelling.
- Safari 12 notes: the core uses `String.prototype.matchAll` (polyfilled in `src/diafon/load.ts`) and Unicode classes in regular expressions (Safari 11.1+; the build turns the literals into `RegExp` calls). The build check refuses lookbehind anywhere in the output.
- Font: Diafon Sans, already the app font. Check on the iPad that combining marks (dot below plus acute, e.g. ẹ́) render.

## Icon

- Concept 1 "Olvasósor": three rounded bars on near-black #0E0F11, each 48 of 512 high with 44 between, the drawing 72 % of the icon's width; middle bar amber #F5A524 full width, grey #737A83 bars above (shorter) and below. The first drawing was smaller (59 %) with darker grey (#3A3F46) and did not read from a distance; the bars keep their proportions. Master: `assets/icon.svg`. The browser tab uses its own drawing, `assets/favicon.svg`: the three bars alone on a transparent ground, on a 16 px grid (bars 2, gaps 2), exported as `public/tab-16.png`, `tab-32.png` and `tab-48.png` so every size is on whole pixels. No dark tile: the owner tried it and did not want it. Browsers cache tab icons hard; a changed drawing gets a new file name.
- Square, opaque (iOS rounds the corners). Export apple-touch-icon 152, 167, 180; manifest 192, 512, maskable 512; favicon 32; launch images 2048×1536 and 1536×2048.

## Palette

Background #000 (lyrics) / #0E0F11 (chrome) / #121417 (overlays); text #F2F2F0; secondary #A7ADB4; muted #6E757D; lines #24272C / #2B2F35; accent #F5A524 (selected tint #2A2310). Font: the lyric lines in Diafon Serif by default, Diafon Sans by choice (Settings, Lyrics font; stored); Diafon Sans for everything else, Diafon Mono in the editor; web font subsets vendored in `src/fonts/` from the alphabet repo (regular weight only, OFL), cached by the service worker. System UI is the fallback.

## Repo layout (proposed)

```
mneme/
  PLAN.md
  src/            app (TypeScript)
    song/         parser, timing model, validation
    store/        IndexedDB, settings, tonight list
    sync/         GitHub sync
    diafon/       Diafon conversion; vendor/ is copied from the alphabet repo
    ui/           views: lyrics, rail, picker, edit tonight, settings
  public/         manifest, icons, CNAME, demo songs
  songs/          demo songs (source of the shipped demos)
  assets/         icon master
  tools/          one-off converter for the old lyric sheets; metadata lookup (MusicBrainz, Cover Art Archive)
  tests/          parser and timing unit tests (fixtures from songs/)
  .github/workflows/pages.yml
```

## Build order

1. Parser + timing model + tests (with the demo songs as fixtures).
2. Lyrics view with autoscroll, size, speed, persistence. Test on the real iPad over the LAN with `npm run ipad` (build + `vite preview --host`): the Vite dev server cannot be used on iOS 12, its own client code uses newer syntax.
3. Picker, Edit tonight.
4. PWA: manifest, service worker, icons, install on the iPad, verify offline and reload-restore.
5. Song store on the device, in-app editor, Settings, GitHub sync.
6. GitHub Pages deploy to mneme.diafon.io.
7. Diafon mode.
