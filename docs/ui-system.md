# StudyLeague UI 9.0 — matte glass design system

This branch replaces the app's visual layer. Nothing about how StudyLeague *works* changed: the
routes, syllabus data, progress model, focus timer, Firebase auth/Firestore, privacy logic and
storage keys are the same code. Only the material, spacing, typography and states were rebuilt.

Evidence for the claims below lives in [`visual-check/`](../visual-check/README.md) (screenshots),
[`tests/design-system.test.js`](../tests/design-system.test.js) (architecture contract) and
[`tests/sw-runtime.test.js`](../tests/sw-runtime.test.js) (offline shell).

---

## 1. Why a rebuild and not another stylesheet

The pre-9.0 cascade had grown to roughly 7,900 lines of CSS across six stacked sheets plus five
inline `<style>` blocks in `index.html`, with **1,914 `!important` declarations** and about 600
hard-coded colour literals. Each new visual idea was added as another sheet on top (`ios.css` →
`desktop-glass.css` → `navigation.css` → `targeted-glass.css` → `sitewide-glass.css` →
`liquid-glass.css`), so later rules existed mostly to fight earlier ones. Symptoms visible in the
app: milky panels, a white 1 px rim on every nested control, a dock whose active item was a solid
accent pill, and dialogs that rendered *light* in dark mode because a filtered sheet sat inside a
filtered scrim.

Rebuilding meant separating two kinds of declaration that had been mixed together:

| File | Contains | Rule |
| --- | --- | --- |
| `ui/app-layout.css` | geometry only — display, grid, flex, position, size, spacing, breakpoints | generated from the old sheets by `tools/neutralize-legacy-css.py`; keeps every layout contract, strips every colour, shadow, filter and numeric radius |
| `ui/tokens.css` | the palette, type scale, radii, motion and the fallback switches | the only place a colour literal may appear |
| `ui/surfaces.css` | which element is which *kind* of surface | one role per element, no per-page exceptions |
| `ui/components.css` | controls — buttons, inputs, selects, checkboxes, tabs, tables, chips, status, empty states | |
| `ui/screens.css` | per-route composition and the few genuine one-offs | |

Load order is the design, and `tests/design-system.test.js` fails if it changes. The tool is
one-shot: `index.html` no longer contains inline stylesheets, so re-running it would double-write
`ui/app-layout.css`.

The 2,829-line WebGL "liquid glass" bundle and its initialiser were removed outright. They
decorated three surfaces with a refraction effect that could not be verified in Safari or Firefox
here, cost a shader pass per surface, and had no meaningful fallback story. The matte material is
plain CSS.

---

## 2. The surface hierarchy

Five roles, applied by *kind of thing* rather than by page:

| Role | Token | Depth | Used for |
| --- | --- | --- | --- |
| page | `--sl-bg` + `--sl-wash` | base | the field everything sits on |
| panel | `--sl-panel-bg` / `--sl-panel-blur` | 16 px blur + tint + quiet inner sheen | the one or two primary blocks per route (hero, timer card, to-do columns) |
| quiet | `--sl-quiet-bg` / `--sl-quiet-blur: 0px` | no blur | dense or secondary content: list rows, table frames, inset groups, the hero ring's disc |
| control | `--sl-control-bg` | solid-ish, no blur | anything you can type in or press: inputs, selects, buttons, chips |
| float | `--sl-float-bg` / `--sl-float-blur` | 26 px blur, near-opaque | the dock only |
| dialog | `--sl-dialog-bg` / `--sl-menu-bg` | **no filter**, near-opaque | modal sheets, popovers, dropdown menus |

Two consequences worth stating plainly:

- **Glass is not applied to nested controls.** `.card .card`, `.modal .card`, table rows, list
  rows and anything inside a panel resolve to the quiet or control role. The test asserts that
  at most six surfaces carry a `backdrop-filter` and that the quiet role's blur is `0px`.
- **Dialogs and menus are deliberately flat.** A second `backdrop-filter` cannot see the page —
  Chromium composites it against the already-filtered ancestor and washes the panel out, which is
  why dark settings used to render light. They are now near-opaque with no filter, and the scrim
  behind them is filter-free too. This is a correctness fix, not a taste call; the test fails if
  blur is reintroduced there.

### Glass policy (from NN/g, applied — not copied)

- Translucency varies by depth: 0.44 / 0.80 / 0.74 / 0.80 / 1.0 alpha in light, 0.56 / 0.88 /
  0.74 / 0.72 / 1.0 in dark. Nothing is uniformly "70% white".
- Blur is chosen per context: 26 px for the floating dock (it moves over busy content), 16 px for
  panels, none for anything the eye must read line by line.
- Depth comes from a tonal step plus a hairline plus one broad soft shadow — not from a bright
  rim. The old `inset 0 1px 0 rgba(255,255,255,.7)` specular line is gone, and a test forbids it.
- Glass appears on 3 of ~40 surface types. The rest are matte.
- Every translucent surface has a stated opaque equivalent, reachable three ways (below).

---

## 3. Themes

Both themes are declared in full; dark is primary and does not inherit light values.

| | light | dark |
| --- | --- | --- |
| page | `#eeebe4` warm paper | `#121317` deep neutral |
| panel | `rgba(255,255,255,.44)` | `rgba(31,33,39,.56)` |
| quiet | `rgba(252,250,246,.80)` | `rgba(30,32,38,.88)` |
| control | `rgba(255,255,255,.74)` | `rgba(44,47,55,.72)` |
| float (dock) | `rgba(250,248,244,.80)` | `rgba(27,29,35,.74)` |
| dialog | `#f9f7f2` | `#1c1e24` |
| primary action | `#1c1d21` ink | `#e8e9ec` ink |
| accent (fills) | `#5e6ad2` | `#5e6ad2` |
| accent (text) | `color-mix(accent 72%, #101216)` | `color-mix(accent 62%, #fff)` |

Light avoids pure white; dark avoids pure black and never produces an unexpectedly white control.
Primary actions are monochrome-inverted and scoped to genuine CTAs (`.todo-add-btn`, `.sl-send`,
`.save-notes-btn`, `.sn-upload`, `#regSave`, `#startPauseBtn`, `.btn.primary`); every other button
is a quiet control. The accent is reserved for selection, progress and active route — never for a
primary button background.

There is one sweeping background field (`--sl-wash`): three very wide, very low-opacity radial
tints (warm grey and cool slate). No purple/pink gradient; a test asserts it stays gone.

### Why two accent tokens

The saturated accent is only **3.95:1 on paper** and **3.67:1 on a dark panel** — fine for a 6 px
progress bar or a selection tint (non-text minimum is 3:1), not fine for a label. Anything that is
*read* in accent uses `--sl-accent-ink` instead (6.0–7.7:1). That split is why the active dock
label is legible in both themes.

---

## 4. Typography, spacing, edges

- One UI face stack, one display weight per level. Page title 40/34/28 px by breakpoint with
  `-0.021em` tracking; eyebrow 11 px uppercase `0.075em`; body 15 px with 1.55 line-height;
  numerals use `font-variant-numeric: tabular-nums` wherever they change in place (timer, stats,
  counters) so nothing jitters.
- Spacing is a 4 px grid exposed as `--sl-space-1..8`; radii `--sl-r-sm..pill` (8/12/16/20/26/999).
- Edges: one hairline token family (`--sl-line`, `--sl-line-soft`, `--sl-line-strong`) at 1 px.
  `border-color` is set explicitly everywhere, because a `border` shorthand inherits `currentColor`
  and used to turn borders into text-coloured lines.

---

## 5. States and controls

Every control type was checked in both themes: buttons (quiet, primary, destructive, disabled,
pressed), text/tel/date inputs, textareas, native and custom selects, checkboxes, segmented tabs,
dropdown menus, popovers, the community menu, modals, toasts/status lines, empty and loading
states, and the offline banner.

Hover / focus / selected / pressed / disabled are related but not identical: hover changes surface
tone, focus adds a 2 px accent outline offset (3 px halo on fields), selected adds tint *and*
weight, pressed drops one tonal step, disabled drops opacity and blocks the pointer. Nothing is
communicated by colour alone — error/success/warning states carry a glyph or a text prefix, and the
league status line pairs its dot with words.

Two state bugs were real and are fixed:

- the league sort tabs rendered three identical buttons with no active state at all, because
  `renderBoard()` never wrote the current sort back to the DOM. `syncSortButtons()` now sets
  `.is-active` and `aria-pressed`, and the segmented control shows the chosen ranking with
  surface, weight and elevation.
- icon-only dock buttons (theme, notifications) had no accessible name; `proxy()` now takes a
  label and the theme button's label follows the theme.

---

## 6. Accessibility

Measured against the composited surface each element actually sits on
(`panel = panel over page`, `field = control over panel over page`):

| Ink | Light page / panel / field | Dark page / panel / field |
| --- | --- | --- |
| `--sl-ink` body | 14.3 / 15.5 / 16.6 | 15.5 / 14.3 / 12.1 |
| `--sl-ink-2` secondary | 6.6 / 7.1 / 7.6 | 9.8 / 9.1 / 7.6 |
| `--sl-ink-3` muted | 5.2 / 5.6 / 6.0 | 6.7 / 6.2 / 5.2 |
| `--sl-ink-4` placeholder | 4.7 / 5.1 / 5.5 | 6.1 / 5.7 / 4.8 |
| `--sl-accent-ink` | 6.0 / 6.5 / 7.0 | 7.7 / 7.2 / 6.0 |
| primary ink on primary bg | 16.0 (`#faf9f5` on `#1c1d21`) | 14.8 (`#16171b` on `#e8e9ec`) |

All ≥ 4.5:1. The same numbers were spot-checked by decoding the rendered PNGs (page title 15.6
dark / 14.1 light, subtitle 6.7 / 5.1), which is the check that matters — a token can be right and
a surface can still be wrong.

Fallbacks, all verified by emulating the media feature in Chromium:

| Condition | Result |
| --- | --- |
| no `backdrop-filter` support | `@supports` branch swaps every translucent role to its opaque equivalent |
| `prefers-reduced-transparency: reduce` | panels `rgb(29,31,37)` / `rgb(247,245,240)`, filter `none` |
| `prefers-contrast: more` | near-opaque surfaces, stronger borders, no filter |
| `forced-colors: active` | system colours, filters off, borders survive |
| `prefers-reduced-motion: reduce` | transitions and lifts removed, material kept |
| in-app **Settings → Solid surfaces** | sets `data-glass="off"` before first paint; survives reload |

The last row exists because Firefox and Safari expose no transparency preference; without it those
users would have no way out of the glass. It is a real checkbox in Settings → Appearance, stored in
`appSettings`, and applied by a pre-paint bootstrap so there is no translucent flash.

Keyboard: 26 focus stops across the home route, **0** without a visible 2 px accent outline, in both
themes. Decorative layers are `pointer-events: none` and never sit over text. Landmarks, headings
and labels are semantic; the two task inputs that relied on placeholder-only labels now carry
`aria-label`, and a scan of the rendered page reports 0 unnamed controls and 0 unnamed fields.

---

## 7. Performance

- Removed: the WebGL bundle, 3 shader surfaces, 7 canvases, per-row glass, and the 1,914
  `!important` declarations that forced constant specific-battle re-resolution.
- Remaining filters: 3 roles (panel 16 px, float 26 px, one inner quiet tint) — no filter is
  nested inside another, so the compositor never re-filters the same pixels.
- One mask on `#main` at ≥1180 px fades the scroll column's bottom edge (38 px) instead of drawing
  a per-row effect; it is a single composited layer on one element.
- Reduced-transparency and `data-glass="off"` both remove *all* filters, which is also the fastest
  path on a modest device.

---

## 8. Responsive behaviour

Checked at 1518 / 1366 / 1138 (i.e. a 1366 laptop at 90 / 100 / 120 % zoom), 768 and 390 px, both
themes: `scrollWidth === clientWidth` and `scrollHeight === clientHeight` everywhere (no page-level
horizontal or vertical overflow), the scroll column always ends 18–20 px above the dock, and no
title is clipped. The dock is a floating pill: brand + routes + actions at ≥1180 px, a compact top
bar plus a five-item dock at tablet, five items with labels at phone. Its height and label widths
are fixed so it cannot resize between routes.

---

## 9. Files

Added

- `ui/tokens.css` — palette, type, spacing, radii, motion, role tokens, 21 legacy aliases,
  `[data-glass="off"]`, and the four fallback blocks.
- `ui/app-layout.css` — 9,820 lines of geometry, generated; no material declarations.
- `ui/surfaces.css` — role definitions, page field, floating layer, near-opaque dialog layer,
  nested-filter suppression, dock fade, scroll-column mask.
- `ui/components.css` — controls, tabs, tables, chips, status, empty/skeleton, motion.
- `ui/screens.css` — per-route composition, hero ring, mini-bar chart, settings sizing, responsive
  and print rules.
- `ui/README.md` — how to extend the system without breaking the separation.
- `tools/neutralize-legacy-css.py` — the one-shot migration tool (idempotent, do not re-run).
- `tests/design-system.test.js` — cascade order, structure/material split, palette, blur restraint,
  fallbacks, offline shell honesty, token discipline.

Changed

- `index.html` — six legacy `<style>` blocks and six legacy `<link>`s removed, five ordered `ui/`
  sheets linked, `liquidglass-init.js` script dropped; hero ring track now reads a token and
  repaints on theme change; boot loader veil restored; league sort state written to the DOM; icon
  buttons labelled; `aria-label` on the task inputs; Settings → Solid surfaces; `data-sl-build="9.0"`.
- `sw.js` — 12-entry precache of the real files, cache `studyleague-v68`.
- `version.json` — `{"build":"9.0","sw":"studyleague-v68","slBelow":100}`.
- `tests/navigation-layout.test.js` — reads the new sheets; the behavioural assertions about the
  dock, the community menu and the breakpoints are unchanged.
- `tests/sw-runtime.test.js` — asserts the current asset list and derives the cache name from
  `version.json` instead of hard-coding it.

Deleted

- `ios.css`, `desktop-glass.css`, `navigation.css`, `targeted-glass.css`, `sitewide-glass.css`,
  `liquid-glass.css`, `liquidglass-init.js`, `vendor/` (2,829-line WebGL bundle, its licence and
  notices), `tests/liquid-glass.test.js` (it asserted the files above).

---

## 10. Verification performed

- `node tests/design-system.test.js`, `navigation-layout.test.js`, `privacy-sync.test.js`,
  `sw-runtime.test.js` — **4/4 pass**.
- 48 captures: 8 routes × 3 viewports × 2 themes, after a 3 s settle, at 1366×768 / 768×1024 /
  390×844. **0 page errors** and no page-level overflow.
- 12 state captures: focus ring, hover, settings sheet, community menu, notes upload, onboarding,
  in both themes.
- 10 preference captures: reduced transparency, increased contrast, forced colours, reduced motion,
  solid surfaces — both themes.
- Measured contrast from rendered pixels plus composited token maths (table above).
- Programmatic a11y scan: 0 unnamed controls, 0 unnamed fields, 0 inline handlers on
  non-interactive elements; 26/26 visible focus rings.
- Zoom equivalents 90/100/120 % on top of the three viewports.

## 11. Limitations — what this does not prove

- **No network in this environment.** Firebase and `fonts.googleapis.com` are unreachable, so the
  leaderboard stays in its "No members yet / couldn't reach the league" state and the messages
  route stays on "Opening your league chat…". Material Symbols render as placeholder squares in
  every screenshot: **icon shapes and league content are not validated.** Layout, material, colour,
  type and states are.
- Only Chromium was available. Safari and Firefox were **not** tested; their behaviour is covered
  only by the `@supports`/`@media` fallbacks, which is why the in-app solid-surfaces switch exists.
- Light/dark were checked in Chromium's emulated colour scheme, not on real hardware; no
  high-DPI or OLED calibration was possible.
- The messages composer, note voting and league sync were not exercised end-to-end because they
  require a live backend. Their styling was inspected, their behaviour was not.
- Reduced-motion and forced-colours were emulated through CDP, which is faithful for CSS but does
  not reproduce a real OS-level AT stack.
- Performance was not profiled on a low-end device; the claim is limited to "no nested filters,
  three filtered roles, one mask".
