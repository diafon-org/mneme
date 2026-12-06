# Mnẹ́mẹ́: plan

Offline lyrics prompter for a band's singer. Status: plan agreed 2026-12-06. Build steps 1 to 3 done (parser, timing model, lyrics view with autoscroll and persistence, song picker, Edit tonight). Step 2 runs on the real iPad; step 3 is not tried there yet. Steps 4 and 6 are in (icons, manifest, service worker, Pages deploy); installing on the iPad from the https address and the offline start are not tried on the device yet. The custom domain waits for DNS. Launch images are not made.
Design mockups (layout B, icon 1): https://claude.ai/artifact/WyTQEr2Wf3kcYBJpopDx7F

## Name

- Display name: **Mnẹ́mẹ́** (Diafon spelling of Attic μνήμη /mnɛ̌ːmɛː/, "memory"; Mneme is the Muse of memory).
- Repo, URLs, ids: `mneme`. Never put the diacritics in paths.
- Public site: https://mneme.diafon.io (GitHub Pages, deployed by the workflow on every push to `main`). Until the DNS record exists (`CNAME` `mneme` to `diafon-org.github.io`) the site is at https://diafon-org.github.io/mneme/; the build uses relative paths and runs at both.

## Target device

- iPad Air 1st gen (A1474), **iOS 12.5 max**, landscape only, 1024×768 pt.
- Installed as a home-screen web app (PWA). Service worker caches the app shell; all features work offline.
- Consequences of iOS 12 / Safari 12:
  - Build target ES2017. No optional chaining, nullish coalescing, private fields (transpile them).
  - No flexbox `gap` (Safari 14.1): use margins. CSS grid `gap` is fine.
  - No Pointer Events (Safari 13): use touch events for drag-and-drop.
  - No ResizeObserver, no `prefers-color-scheme`, no Wake Lock: the setup guide tells the user to set Auto-Lock to Never.
  - Standalone apps reload when switched away: persist current song, scroll position, speed and size continuously and restore on load.
- Keep the bundle small (old A7 CPU, 1 GB RAM). Vanilla TypeScript, no framework. Vite with a legacy-friendly target.

## Content: songs in Google Docs

- One Google Doc per song in one Drive folder. The folder stays private; no "anyone with the link" sharing.
- No API key and no secret in the repo or the build: everything shipped by a web app is readable by every visitor, whether the repo is public or not.
- Sync goes through a small Google Apps Script web app in the folder owner's account (source in `tools/`, set up once: paste, deploy as web app, access "Anyone"). It lists the folder and returns each song as plain text. Its URL is the only secret; it is pasted once into Settings on the iPad and stored there only. Whoever has the URL can read the lyrics, so it is not shared.
- **Update songs** button (needs Wi-Fi) calls that URL:
  - First the list with `id`, `name`, `modifiedTime`; then only the songs whose `modifiedTime` changed. Strip the BOM.
  - Validate each song; a song with errors keeps its previous stored version and is listed in an update report.
  - Songs deleted from the folder are removed only after confirmation.
- To verify at the start of build step 5: a cross-origin `fetch` to the Apps Script URL works in iOS 12 Safari, in the home screen app too. If it does not, the fallback is the Drive API with a key typed into Settings on the device.
- Fallback: manual import of `.txt` files or a `.zip` via `<input type="file">` (iOS 12 picker may not allow multi-select: test early; zip covers it).
- Storage: IndexedDB (localStorage for small settings). Demo songs ship with the app.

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

- Header: `title` (defaults to the Doc name), `lang` (`hu` default, `en`; drives Diafon), `key`, `duration` (`m:ss` or seconds). Unknown keys are kept and ignored.
- `[Name]` starts a section. Any name, any language.
- `{m:ss}` after a section name (or on its own line) marks an instrumental placeholder with a fixed time; a section with only a time renders as a dashed block with a countdown.
- `{m:ss}` on a section header that has lyric lines overrides that section's time budget. On its own line among the lyrics it is a pause inside the section (dashed block), not an override; its time is added on top of the header time.
- `x2`, `×2`, `X2` after the section name: repeat. Shown as a badge, never duplicated text; the section gets double time. A time on the header is per pass: `[Chorus] x2 {0:40}` takes 80 s.
- A section with no lines reuses the most recent section with the same name (case-insensitive). The content and a header time are reused; the repeat count comes from its own header. A bare header with a time is an instrumental block and reuses nothing.
- Blank lines inside a section are kept as a visual gap, at most one in a row; leading and trailing ones are dropped. Gaps get no time.
- Tolerate Google Docs autocorrect: curly quotes, `×`, non-breaking spaces, trailing whitespace, blank lines, `---` turned into a dash.
- Errors carry line numbers: bad time, unclosed bracket or brace, header without `---`, header line without a colon, text after a section name that is neither a repeat nor a time, empty song. A song with errors is not stored.
- Warnings carry line numbers and do not block the song: missing `duration`, instrumental time reaching the duration, unknown `lang`, empty section with nothing to reuse, text before the first section.

## Timing and autoscroll

- Song time = `duration`. Instrumental time = sum of `{}` blocks (× repeats). Remaining time is spread over lyric lines (× repeats) in proportion to line count; a section header may override with its own `{m:ss}`.
- Without a `duration`, or when the instrumental time leaves nothing for the lyrics, (under 1 s per line) lines get 4 s each and the song runs longer than declared (warning).
- Scroll position is piecewise linear over the section time budgets, so each section scrolls at its own pace.
- Speed: 0 to 200 % of nominal, 5 % steps. 0 = paused.
- Reading line: a faint amber guide at about 20 % from the top; the line under it is the current line.
- Manual drag pauses autoscroll; tap the middle resumes from the new position.
- Per-song memory of size and speed, with global defaults (42 px, 100 %). Changing either in a song stores it for that song only; the defaults themselves become editable in Settings.
- The song maps to the screen through anchor points: at a segment's start time the top of its line (or dashed block) is on the reading line. Lines already passed are dimmed.
- After a reload the app comes back on the same song and position, paused. The position is saved every second while playing and on every pause, drag and switch away.

## UI (layout B, see mockups)

- Full-screen lyrics on black, side rail on the right (104 pt), all targets ≥ 56 pt.
- Rail top to bottom: Songs, Prev, Next, A+, size readout, A−, Faster, speed readout, Slower, **Diafon toggle**, Play/Pause (large, amber).
- Header: position in tonight's list (3 / 8), title, elapsed / total. Progress bar with section ticks.
- Text sizes: 6 steps, 28, 34, 42, 50, 56, 64 px. Wrap at word boundaries only (`hyphens: none`, `overflow-wrap: normal`); wrapped continuation lines get a hanging indent.
- Section labels small caps grey; repeat badge amber; instrumental blocks dashed with a countdown.
- Song picker overlay: tonight's songs as numbered tiles (count, total time), all songs A-Z with search and a letter index, **Edit** button.
- Edit tonight: left = tonight's list (drag handle, remove ×, total time), right = all songs with + / check, Clear all, Done. Stored on the device only. Clear all needs a second tap within 3 s.
- Prev and Next walk tonight's list. A song picked from outside the list shows no position; Next then goes to the first song of the list. On first run tonight's list is the demo songs.
- Opening the picker pauses the song. Sorting and search ignore case and accents; titles that do not start with a letter go under #.
- Settings screen: sync URL, Update songs, Import file, About (version, song count, last update).
- Disable pinch zoom, text selection and the iOS callout on lyrics. Landscape lock via manifest `orientation`.
- Language of UI chrome: English.

## Diafon reading mode

- A rail toggle renders the lyrics in Diafon script instead of standard spelling.
- Conversion uses the Diafon alphabet spec (`diafon-org/diafon`, `alphabet-spec.json`: points, stage tables, lexicons), vendored at build time with version and sha recorded.
- `lang: hu`: orthography-to-phoneme stage rules. `lang: en`: lexicon lookup; words not found stay in standard spelling (visually marked).
- Section names, badges and times are not converted.
- Fonts: the Diafon web font subset from the alphabet repo, self-hosted and cached by the service worker. Check that combining marks (dot below plus acute, e.g. ẹ́) render on iOS 12.
- Phase 2: ship the app without it first, keep the toggle hidden behind a flag until conversion is tested on real lyrics.

## Icon

- Concept 1 "Olvasósor": three rounded bars on near-black #0E0F11; middle bar amber #F5A524 full width, grey #3A3F46 bars above (shorter) and below. Master: `assets/icon.svg`.
- Square, opaque (iOS rounds the corners). Export apple-touch-icon 152, 167, 180; manifest 192, 512, maskable 512; favicon 32; launch images 2048×1536 and 1536×2048.

## Palette

Background #000 (lyrics) / #0E0F11 (chrome) / #121417 (overlays); text #F2F2F0; secondary #A7ADB4; muted #6E757D; lines #24272C / #2B2F35; accent #F5A524 (selected tint #2A2310). Font: system UI (San Francisco on iOS); Inter only if bundled.

## Repo layout (proposed)

```
mneme/
  PLAN.md
  src/            app (TypeScript)
    song/         parser, timing model, validation
    store/        IndexedDB, settings, tonight list
    drive/        song sync (Apps Script endpoint)
    diafon/       conversion (phase 2)
    ui/           views: lyrics, rail, picker, edit tonight, settings
  public/         manifest, icons, CNAME, demo songs
  songs/          demo songs (source of the shipped demos)
  assets/         icon master
  tests/          parser and timing unit tests (fixtures from songs/)
  .github/workflows/pages.yml
```

## Build order

1. Parser + timing model + tests (with the demo songs as fixtures).
2. Lyrics view with autoscroll, size, speed, persistence. Test on the real iPad over the LAN with `npm run ipad` (build + `vite preview --host`): the Vite dev server cannot be used on iOS 12, its own client code uses newer syntax.
3. Picker, Edit tonight.
4. PWA: manifest, service worker, icons, install on the iPad, verify offline and reload-restore.
5. Drive sync + manual import.
6. GitHub Pages deploy to mneme.diafon.io.
7. Diafon mode (phase 2).
