# Mnẹ́mẹ́: instructions for Claude

Read `PLAN.md` first. It holds every decision made so far; treat it as the spec. If something there is wrong or blocks you, say so and propose a change to PLAN.md before coding around it.

## Context

- Offline lyrics prompter (PWA) for a band's singer. Target: iPad Air 1st gen, **iOS 12.5 Safari**, landscape. Every feature must work there; modern-browser-only code is a bug.
- Design mockups (layout B, song picker, Edit tonight, icon 1): https://claude.ai/artifact/WyTQEr2Wf3kcYBJpopDx7F
- Demo songs in `songs/` are the format reference and the first test fixtures.
- Diafon alphabet repo is checked out at `../diafon` (needed for the Diafon reading mode, phase 2). Do not edit it from here.
- Public site: https://mneme.diafon.io (GitHub Pages, repo `diafon-org/mneme`).

## Working style

- Plan before executing: for each build step in PLAN.md, state the plan in a few lines, then build.
- Be concise. No em-dashes in docs, comments or messages. Decisions stated plainly; include the main argument against a recommendation.
- Code, comments, docs and commit messages in English. The user may write in Hungarian; reply in the language of his message.
- Ask before: pushing, creating the GitHub repo or Pages settings, adding a dependency larger than a few KB, or changing the song format.

## Engineering rules

- Vanilla TypeScript, no UI framework. Vite. Output must run on Safari 12: target ES2017, no flexbox `gap`, no Pointer Events (use touch events), no ResizeObserver, no optional chaining in output.
- Keep the shipped bundle small; the device has an A7 CPU and 1 GB RAM. Avoid per-frame layout reads during autoscroll; use `requestAnimationFrame` and transforms.
- Persist state continuously (current song, scroll position, speed, size): iOS 12 reloads standalone apps when they are switched away.
- Song parser and timing model are pure functions with unit tests. Errors carry line numbers.
- No lyrics other than the demo songs in the repo. Real songs live in the private repo `diafon-org/mneme-songs` and reach the app at runtime.

## First steps

1. `git init`, add remote `https://github.com/diafon-org/mneme.git`, first commit with PLAN.md, CLAUDE.md, songs, assets.
2. Scaffold Vite + TypeScript + test runner. Verify the build output parses on Safari 12 (check the syntax target).
3. Build order from PLAN.md, starting with the parser and timing model.
4. Test on the real iPad early: `npm run ipad` (build + preview on the LAN; the Vite dev server does not run on iOS 12), or the deployed site.
