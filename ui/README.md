# `ui/` — the visual layer

Five files, loaded in this order from `index.html` (the order is part of the contract; the test
fails if it changes):

1. `tokens.css` — every colour, blur, shadow, radius, type size and duration. Light and dark are
   both declared in full.
2. `app-layout.css` — **geometry only**. Generated from the pre-9.0 sheets; do not hand-edit
   material into it.
3. `surfaces.css` — which element plays which surface role.
4. `components.css` — controls and their states.
5. `screens.css` — per-route composition and genuine one-offs.

## The one rule

**Colour, blur, shadow and radius are decided by *role*, not by page or by element whim.**

| Role | Token | Test |
| --- | --- | --- |
| page | `--sl-bg`, `--sl-wash` | the field everything sits on |
| panel | `--sl-panel-bg`, `--sl-panel-blur` | at most one or two per route, never nested |
| quiet | `--sl-quiet-bg`, `--sl-quiet-blur: 0px` | dense/secondary content, list rows, table frames |
| control | `--sl-control-bg` | anything you press or type into |
| float | `--sl-float-bg` | the dock only |
| dialog | `--sl-dialog-bg`, `--sl-menu-bg` | modal sheets, popovers, menus — **no filter, near-opaque** |

If you are about to write `background:` or `color:` outside `tokens.css`, the answer is usually a
token that already exists. `tests/design-system.test.js` fails on raw colour literals in
`surfaces.css`, `components.css` and `screens.css`, on any material declaration in
`app-layout.css`, and on blur inside the dialog layer.

## Adding a surface

1. Does it already have a role? Use the token. Do not invent a new alpha.
2. If it is genuinely new, add it to `tokens.css` in **both** themes, then to the matching role
   list in `surfaces.css`.
3. Never put `backdrop-filter` on an element inside a filtered ancestor. A second filter cannot
   see the page; Chromium composites it against the already-filtered parent and washes the panel
   out. That is the bug that made dark dialogs render light.
4. Check the text on it at the worst backdrop, not the intended one:
   `panel = panel over page`, `field = control over panel over page`.
5. Add the opaque equivalent to the `[data-glass='off']` block and to the
   `@media (prefers-reduced-transparency: reduce)` block, or the fallbacks silently miss it.

## Adding a control

Put it in `components.css` with all of: rest, hover, `:focus-visible`, `:active`, selected,
`[disabled]`, and a `forced-colors` consideration. Focus is a 2 px accent outline with offset (3 px
halo on fields); never remove it without a replacement. Status must not be colour-only — pair it
with a glyph or a word.

## Numbers that must not drift

- At most **six** filtered surfaces, and `--sl-quiet-blur` stays `0px`.
- Text ≥ 4.5:1 on every surface it can land on; non-text marks ≥ 3:1.
- `scrollWidth === clientWidth` at 1518 / 1366 / 1138 / 768 / 390 px.
- No pure white in the light palette's surface roles, no pure black, no purple/pink field.

Run `node tests/design-system.test.js` after touching any of this, then look at the app.
