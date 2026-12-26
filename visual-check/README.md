# Matte Liquid Glass — visual evidence

Build `8.47` / service-worker cache `studyleague-v66`.
Captured 2026-12-26 in **headless Chromium 131.0.6778.0** (`puppeteer-core`), served from the
repository root over `http://127.0.0.1:8123/`. Captures were taken after the final stylesheet edit; the folder was pruned so that no image here
predates `liquid-glass.css` at `14:54 UTC`.

`before/` is the same app at the branch base
commit `71a0342` (the previous, glossier liquid-glass layer) served on `:8124`.

Every capture in `after/`, `states/`, `sheets/` and `preferences/` comes from the **final CSS in
this branch** — no shot here predates the last stylesheet edit. Page errors observed across all
runs: **0**. Horizontal overflow at 90 / 100 / 120 %: **none** (`scrollWidth === clientWidth`, no
element measured outside the viewport).

## Known limitation of these images

`index.html` loads Material Symbols from `fonts.googleapis.com`, which is not reachable from this
sandbox, so `<html>` gets the app's own `v2-noiconfont` class and glyphs render as small square
chips. Icon shapes in these shots are **not** representative; layout, material, colour and
typography are.

## Folder contents

| Folder | Shots | What it proves |
| --- | --- | --- |
| `before/` | 6 | The prior glossy material: `saturate(1.38) blur(24px)` panels, white `rgba(255,255,255,.7)` rim lines, corner radial sheen, WebGL on (`webgl:true`, 7 canvases, 3 shader surfaces). |
| `after/` | 18 | Every major route, dark and light, on the matte system. |
| `states/` | 16 | Hover (dark + light), pressed, disabled (dark + light), the custom select popover, keyboard focus ring, placeholder crops, phone 390×844 dark/light, zoom 90/100/120. |
| `sheets/` | 1 | Light Settings sheet body — the ghosting regression case. |
| `preferences/` | 5 | `prefers-contrast: more` (dark + light), `prefers-reduced-transparency`, `prefers-reduced-motion`, `forced-colors: active`. |

## Measured before → after (computed style, dark, 1440×900)

| Property | Before (`71a0342`) | After (this branch) |
| --- | --- | --- |
| panel `backdrop-filter` | `saturate(1.38) blur(24px)` | `saturate(1.06) blur(28px)` |
| panel border | `rgba(211,222,245,.22)` | `rgba(216,224,242,.157)` |
| panel shadow | `rgba(0,0,0,.3) 0 22px 48px` | `rgba(0,0,0,.26) 0 1px 2px, rgba(0,0,0,.58) 0 18px 38px` |
| panel `background-image` | corner radial specular sheen | satin grain + broad low-intensity sheen + tint |
| dock | `rgba(0,0,0,0)` + white rim | `rgba(0,0,0,0)` over the wash, soft lens edge |
| active dock item | solid accent pill | `linear-gradient(170deg, …)` tinted matte |
| WebGL surfaces / canvases | 3 / 7 | **0 / 0** (`webgl:false`) |

## Text contrast measured from these PNGs

Decode is pure Python (`zlib`+`struct`), luminance per sRGB; surface = 60th-percentile pixel of
the region, extremes = the 5th/95th percentile so antialiasing cannot fake the number.

| Region | Dark | Light | AA |
| --- | --- | --- | --- |
| Hero headline | 7.76:1 | 14.65:1 | pass |
| Hero secondary | 5.58:1 | 5.29:1 | pass |
| Quick-action label | 11.16:1 | 14.41:1 | pass |
| Card body text | 6.42:1 | 5.06:1 | pass |
| Dock label | 7.91:1 | 5.94:1 | pass |
| Input placeholder (worst backdrop) | 4.59:1 | 5.54:1 | pass |

Placeholder numbers are the computed `::placeholder` colour measured against the darkest 5 % of
rendered pixels inside that exact field — i.e. where the translucent field overlaps the darkest
page content it can land on, not an idealised fill.

## Preference fallbacks (computed, dark 1440×900)

| Media feature | dock | panel | `backdrop-filter` | grain |
| --- | --- | --- | --- | --- |
| *(default)* | `rgba(0,0,0,0)` | translucent matte | `saturate(1.06) blur(28px)` | on |
| `prefers-reduced-transparency: reduce` | `rgb(23,26,33)` | `rgb(21,23,30)` | `none` | off |
| `prefers-contrast: more` | opaque + stronger border | near-opaque | `saturate(1.08) blur(32px)` | off |
| `forced-colors: active` | `rgb(255,255,255)` | `rgb(255,255,255)` | `none` | off |
| `prefers-reduced-motion: reduce` | unchanged | unchanged | `saturate(1.08) blur(32px)` | on, transitions off |

## Reproducing

```
python3 -m http.server 8123            # this branch
git archive 71a0342 | tar -x -C /tmp/baseline && (cd /tmp/baseline && python3 -m http.server 8124)
node tests/liquid-glass.test.js        # material contract (no browser needed)
```
The Puppeteer harness that produced these files lived in `/tmp/vcheck` (ephemeral, not part of
the repo); the checks that *are* in the repo are the four files under `tests/`.
