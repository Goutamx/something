# Visual check — build 9.0 (matte glass)

Captures taken 2026-12-26 in **headless Chromium 131.0.6778.0** (`@sparticuz/chromium` +
`puppeteer-core`), served from the repository root over `http://127.0.0.1:8123/`.
`before/` is the same app at branch base `3ebdf6d` served on `:8124`, captured with the identical
seed, routes, viewports and settle time.

Every image here comes from the final stylesheets on this branch. The design rationale, token
tables and measured contrast live in [`docs/ui-system.md`](../docs/ui-system.md); this file is the
capture log.

## What was captured

| Folder | Shots | Why |
| --- | --- | --- |
| `before/` | 8 | the six-stacked-sheet material at `3ebdf6d`: milky panels, white rim lines, accent-pill dock item, per-control glass |
| `after/` | 9 | the same routes on the matte system, both themes, laptop / tablet / phone |
| `states/` | 1 | the dark Settings sheet — the case that used to render as a washed-out *light* panel |
| `preferences/` | 2 | `prefers-reduced-transparency: reduce` and `forced-colors: active` |

Pairs are named identically in `before/` and `after/` so they can be diffed one-to-one
(`dark-laptop-overview`, `light-laptop-overview`, `dark-laptop-focus`, `dark-laptop-league`,
`light-laptop-notes`, `light-laptop-subjects`, `light-tablet-focus`, `dark-phone-overview`).
`after/light-laptop-overview-scroll.jpg` shows the scroll column's bottom edge dissolving under the
floating dock rather than being sliced.

## Run summary

| Check | Result |
| --- | --- |
| Routes × viewports × themes | 8 × 3 × 2 = **48** captures |
| Page errors | **0** across all 48 |
| Page-level overflow (`scrollWidth !== clientWidth`) | **none** at 1518 / 1366 / 1138 / 768 / 390 |
| Scroll column vs dock overlap | **none** (column ends 18–20 px above the dock) |
| State captures | 12 (focus ring, hover, settings, community menu, notes upload, onboarding × 2 themes) |
| Preference captures | 10 (reduced transparency, increased contrast, forced colours, reduced motion, solid surfaces × 2 themes) |
| Focus stops without a visible ring | **0 of 26** per theme |
| Unnamed controls / fields | **0 / 0** |

## Measured text contrast

Decoded from the rendered PNGs (pure Python `zlib`+`struct`; surface = the modal pixel of the
element's own box, text = the computed colour). Cross-checked against composited token maths.

| Region | Dark | Light |
| --- | --- | --- |
| Page title | 15.6 | 14.1 |
| Page subtitle / eyebrow | 6.7 | 5.1 |
| Hero figure | 15.6 | 14.1 |
| Card title | 15.6 | 14.1 |
| Card secondary | 6.7 | 5.1 |
| Task counter | 9.0 | 6.5 |
| Dock label | 10.3 | 5.9 |
| Brand sub-label | 6.7 | 5.1 |
| Placeholder (computed, on the field) | 4.8 | 5.5 |

The placeholder row is computed rather than sampled: a placeholder's own box includes the glyph
pixels, which makes a modal-pixel estimate unreliable. `--sl-ink-4` is set so that it clears AA on
the page, on a panel *and* inside a field.

## Preference fallbacks (computed)

| Media feature | panel background | `backdrop-filter` |
| --- | --- | --- |
| *(default)* | `rgba(31,33,39,.56)` / `rgba(255,255,255,.44)` | `saturate(1.06) blur(16px)` |
| `prefers-reduced-transparency: reduce` | `rgb(29,31,37)` / `rgb(247,245,240)` | `none` |
| `prefers-contrast: more` | `rgb(27,29,34)` / `rgb(251,250,247)` | `none` |
| `forced-colors: active` | `rgb(255,255,255)` (system) | `none` |
| `prefers-reduced-motion: reduce` | unchanged | unchanged (material is not motion) |
| in-app Solid surfaces | opaque, before first paint | `none` |

## Known limitation of these images

`index.html` loads Material Symbols from `fonts.googleapis.com`, which is unreachable from this
sandbox, so `<html>` gets the app's own `v2-noiconfont` class and glyphs render as small square
chips. **Icon shapes are not representative.** Firebase is likewise unreachable, so the league
stays on its "No members yet / couldn't reach the league" state and messages stay on "Opening your
league chat…". Layout, material, colour, typography and states are representative; icon artwork and
live league content are not.

## Reproducing

```
python3 -m http.server 8123                        # this branch
git archive 3ebdf6d | tar -x -C /tmp/before        # the previous material
(cd /tmp/before && python3 -m http.server 8124)
node tests/design-system.test.js                   # architecture contract, no browser needed
node tests/navigation-layout.test.js
node tests/sw-runtime.test.js
node tests/privacy-sync.test.js
```

The Puppeteer harness that produced these images lived in `/tmp/vqa` (ephemeral, not part of the
repository): a seeded `localStorage`, 8 routes driven through the real dock buttons, a 3 s settle
after `load` so the boot loader has faded, then a screenshot plus an overflow and page-error
report per route.
