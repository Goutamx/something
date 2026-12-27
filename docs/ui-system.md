# StudyLeague UI — "Ledger"

Black paper, yellow ink. A register, not a dashboard.

This document describes the visual language the app ships in build **10.1**.
It replaced the 9.0 matte-glass system wholesale: nothing from that language
survives — not a blur, not a gradient, not a specular rim. The design was chosen
from seven concept renders (`design-options/`); the one picked is
`design-options/05-instrument-ledger.jpg`, recoloured black-and-yellow, at comfortable density.

---

## 1. The six rules

1. **No glass.** Not one `backdrop-filter`. Depth comes from hairlines and
   spacing, the way a printed register gets depth from ruled lines.
2. **One accent: yellow.** It marks the current thing and fills progress. On the
   black paper it may also be *text*; on paper (light mode) it is only ever a
   **fill behind black ink** — yellow words on cream are forbidden.
3. **Numbers are monospaced and tabular.** Labels are small, uppercase, tracked.
   Body text is the system sans.
4. **Corners are near-square** (2–4px). Nothing is a pill except status chips and
   circular dials.
5. **Rows are ruled, not boxed. Panels are outlined, not shadowed.** Only a
   dialog leaves the paper, and it may carry one soft shadow.
6. **The paper has a grain.** One blueprint — 64px, heavier every 256px — sits
   under the page chrome and under nothing else. See *The paper grid* below.

---

## 2. Files, in cascade order

`index.html` links exactly these, in this order. Order *is* the design: each
layer may only compose what the ones above it declared.

| Layer | Owns | May not contain |
|---|---|---|
| `ui/tokens.css` | every colour, size, rule, radius, shadow, duration; both themes; the compatibility aliases; `prefers-contrast` overrides | selectors for app structure |
| `ui/app-layout.css` | geometry of the app shell (grid, flex, padding, breakpoints) | **any** colour, background, shadow, font-weight, or `!important` |
| `ui/surfaces.css` | page, panel, inset, the dock bar, dialogs, tables, scrollbars, focus ring, motion/contrast/forced-colour fallbacks | per-screen composition |
| `ui/components.css` | fields, buttons, checkboxes, chips, segmented tabs, progress, cards, menu items | page-level layout |
| `ui/screens.css` | per-route composition: hero band, subject cards, to-do registers, focus timer, exams planner, settings document, modals | new raw colours |

`ui/app-layout.css` is the app's own historical geometry, machine-stripped of
material. It carries **zero** `!important` — this was the single biggest source
of "the new sheet does not apply" bugs in 9.0. If a ledger rule loses the
cascade, raise its specificity; never re-add `!important` there.

---

## 3. Tokens

### Palette

| Role | Dark | Light |
|---|---|---|
| paper | `#0c0c0b` | `#f3f0e4` |
| panel | `#131312` | `#fbf9f0` |
| inset (fields) | `#0a0a09` | `#eeeade` |
| ink | `#f4f2e9` | `#15140f` |
| ink-2 / ink-3 / ink-4 | `#bdb9ac` / `#928e81` / `#7d7a6e` | `#4a4838` / `#6b6853` / `#6f6c57` |
| rule / soft / strong | ink at .16 / .085 / .30 | ink at .30 / .14 / .52 |
| yellow | `#f2c319` | `#f5c518` |
| on-yellow ink | `#14130b` | `#14130b` |
| danger | `#ef8070` | `#a83224` |

Yellow is never `#000`-adjacent text on cream. `--lz-accent-fill` and
`--lz-accent-text` let a component pick the right knob without branching:
fill is yellow in both themes, text is yellow only in dark.

### Type

System sans for prose; mono for every figure, label, stamp and timestamp.

```
label 10.5px +0.14em uppercase · xs 12 · sm 13 · body 14.5 · lead 16
h3 19 · h2 24 · figure 34 · hero figure 42
```

### Space, rows, edges

`4 / 8 / 12 / 16 / 24 / 32 / 44 / 64`. Row height **52px** (56px on phones) —
comfortable, deliberately not the 34px terminal row. Gutter 40px (24px ≤1179,
16px ≤700). Radii 2 / 3 / 4px. Hairline = 1px.

### The paper grid

Every screen sits on one blueprint: **64px** lines with a heavier line every
**256px**, drawn as four `linear-gradient` layers on `#main` and nothing else.

| Token | Dark | Light |
| --- | --- | --- |
| `--lz-grid-minor` | `rgba(244,242,233,.062)` | `rgba(21,20,15,.10)` |
| `--lz-grid-major` | `rgba(244,242,233,.13)` | `rgba(21,20,15,.19)` |
| `--lz-grid-step` | `64px` | `64px` |
| `--lz-grid-major-step` | `256px` | `256px` |

Three rules make it safe:

1. **It is page chrome, never surface.** The layers live on `#main` only, and
   every panel is opaque — so a grid line can never cross a row of text. If a
   future surface is made translucent, the grid will show through it: don't.
2. **`background-attachment: local`.** The grid is on the column that scrolls,
   so it travels with the paper instead of standing still behind it.
3. **Print drops it** (`@media print { #main { background: none } }`), and
   `forced-colors: active` discards background images for free. Under
   `prefers-contrast: more` the two tokens step up to `.11/.20` (dark) and
   `.16/.28` (light).

The step values are the whole pattern: change `--lz-grid-step` and the sheet
re-rules itself. Anything denser than 32px shimmers on a scaled display.

---

## 4. Structure

**The hero band.** Every route opens with one ruled band of four cells: the lead
cell (label, hero figure, 3px yellow progress rule, one counting note) and three
mono statistics. `.l5c-hero-stats` is `display: contents`, so the three stats are
band cells rather than a nested block; their `<b>`/`<span>` pairs are re-ordered
with flex `order` so the label sits above the figure without touching markup.

**The dock.** A full-width 64px bar pinned to the bottom edge — no floating pill,
no radius, one hairline on top. Brand stamp (a yellow "SL" tile), underline-active
route tabs, then the community trigger and the right-side actions. At ≤1179 the
bar becomes the phone/tablet tab row, with Community ordered last.

**Registers.** To-do cards are two columns of ruled rows: 52px tall, checkbox,
title, dotted leader, mono stamp. The capture field sits *below* the rows
(`order: 3`) because that is how a register is filled in. The delete stamp only
appears on hover or focus, and always on touch.

**Panels** are outlined, never shadowed. **Dialogs and menus** use opaque
`--lz-panel` over a `--lz-scrim`; they are the only elements that cast a shadow.

**Forms** all resolve to one field: inset fill, hairline, 40px, 2px radius, yellow
focus ring plus a 3px `--lz-yellow-dim` halo. Custom triggers (`.cselect-btn`,
`.cdate-btn`) are styled to match the native fields because the app draws its own
dropdowns.

---

## 5. Accessibility

- **Contrast** is measured against the *composited* surface, not the token's
  nominal value. `--lz-ink-4` is the placeholder floor in both themes.
- **Focus**: `:focus-visible { outline: 2px solid var(--lz-focus); outline-offset: 2px }`
  on every interactive element. The ring is never removed without replacement.
- **`prefers-reduced-motion: reduce`** collapses every transition and animation to
  0.001ms; nothing else changes.
- **`prefers-contrast: more`** restates the rule and muted-ink tokens in
  `tokens.css` (darker rules on paper, brighter on charcoal).
- **`forced-colors: active`** gives panels and buttons a `CanvasText` border so
  hairlines survive.
- **`@media print`** drops the dock and buttons and prints black on white.
- Status is never carried by colour alone (chips carry a mark or a word).

---

## 6. Compatibility aliases

`index.html` and the historical geometry still name 9.0 tokens (`--primary`,
`--bg-input`, `--text-main`, `--sl-glass-*`, `--l5c-indigo`, …). They are mapped
**once** in `tokens.css` onto the ledger palette, so no legacy colour survives
anywhere else. Do not reintroduce them in new rules.

---

## 7. Extending it

Add a route by composing the layers in order:

1. Geometry for the new shell region → `app-layout.css` (no colour).
2. Any new surface or state → `surfaces.css` using existing tokens.
3. Reusable control → `components.css`.
4. Route composition → `screens.css`, using the hero band, ruled lists and
   outlined panels that already exist.

Then run:

```
node tests/design-system.test.js      # cascade, palette, no glass, fallbacks, offline shell
node tests/navigation-layout.test.js  # dock geometry, community menu, breakpoints
node tests/sw-runtime.test.js         # offline shell behaviour
node tests/privacy-sync.test.js       # data contracts
```

`tests/design-system.test.js` fails the build if a blur reappears, if a raw
colour lands in `surfaces/components/screens`, if `!important` returns to
`app-layout.css`, if a corner exceeds 8px, or if the service-worker cache name
drifts from `version.json`.

## 8. Not verifiable in this sandbox

Material Symbols (the icon font) does not load offline here, so icon glyphs render
as tofu boxes in local captures — they are real on a device with the font. The
same applies to Firebase-backed league data, the PWA install prompt, and
Safari/Firefox rendering.
