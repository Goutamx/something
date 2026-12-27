# Visual check — build 10.1 (Ledger)

Captures taken 2026-12-26 in **headless Chromium 131.0.6778.0** (`@sparticuz/chromium` +
`puppeteer-core`), served from the repository root over `http://127.0.0.1:8123/`, with a
seeded class-12 humanities student (5 subjects, mixed chapter progress, 3 today + 2 week
to-dos, 2 focus sessions, a completed registration).

Every image comes from the final stylesheets on this branch, including the 64/256
blueprint grid that build 10.1 introduced. Design rationale, token tables
and measured contrast live in [`docs/ui-system.md`](../docs/ui-system.md); this file is the
capture log. Open [`index.html`](index.html) for the gallery.

## What was captured

| Folder | Shots | Why |
| --- | --- | --- |
| `after/` | 8 | every route in both themes at 1366 — the ledger in daily use |
| `responsive/` | 6 | home at 1518 / 1138 / 768 / 390, dark, plus 768 and 390 in light |
| `states/` | 3 | the settings document in both themes and the community menu |
| `patterns/` | 14 + 14 | the six grid candidates that were evaluated before the blueprint was chosen, full view and a 3× detail crop, both themes — see `patterns/index.html` |

The 9.0 `before/`, `preferences/` and old `states/` captures were deleted with the system
they documented: they showed milky panels, white rim lines and a floating accent pill, none
of which exist any more.

## What to look for

- **The paper grid**: 64 px lines with a heavier one every 256 px, only on the page
  chrome — never behind a row of text, never in print.
- **The band**: four ruled cells — hero figure with a 3px yellow progress rule, then three
  mono statistics. At ≤700 px it becomes a ruled list, one figure per line.
- **The registers**: to-do rows are 52 px, ruled, with dotted leaders and mono stamps. The
  capture field sits *below* the rows because that is how a register is filled in.
- **The dock**: a full-width 64 px bar with a yellow "SL" stamp, underline-active route tabs,
  and the community trigger at the right. No pill, no radius, no glass.
- **Light theme**: warm paper, black ink, and yellow used only as a fill behind black text
  (the ADD button, the checkbox, the active tab underline).
- **Settings**: one scrollable column — the old two-track grid used to push controls past the
  dialog's right edge.

## Not verifiable here

Material Symbols (icon glyphs) → empty boxes offline; Firebase league data → never loads;
the PWA install/offline flow → service worker is covered by `tests/sw-runtime.test.js`
instead; Safari/Firefox rendering → not available in this sandbox.
