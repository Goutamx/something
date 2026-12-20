# Restore point — before the Laya UI port

**Date:** 2026-12-20
**Branch:** `arena/8765e61b-something`
**Base commit:** `0ed788eccd5d7c19961de35f27f66998ab1fbd5f` (`main`)

This folder is a byte-for-byte copy of every project file as it stood **before**
the Laya interface layer was added to `index.html`.

| File | SHA-256 |
| --- | --- |
| `index.html` | `2a3b5830e1ba223ac5c9e544a9422c3f609d193ed8e37c98e41f188efc5f87ce` |

`SHA256SUMS.txt` in this folder holds the same value, so you can verify a copy
has not drifted.

## How to restore

### Option 1 — put the old files back (keeps the new work in git history)

```bash
cd /home/user/something
cp -a backups/2026-12-20-pre-laya-ui/index.html ./index.html
# repeat for any other file you want back, e.g.
# cp -a backups/2026-12-20-pre-laya-ui/sw.js ./sw.js
```

### Option 2 — roll the whole project back to the base commit

```bash
cd /home/user/something
git stash                 # if you have anything you want to keep
git checkout 0ed788eccd5d7c19961de35f27f66998ab1fbd5f -- .
```

### Option 3 — undo just the Laya commit

```bash
cd /home/user/something
git revert --no-edit <commit-that-added-laya-ui>
```

## What was changed (so you can undo piece by piece)

All of the Laya work lives in **one place**: a `<style id="laya-ui">` block at
the end of `<head>` in `index.html`, plus **one** extra accent swatch
(`#FA2D48` "Laya Red") in the settings modal.

* To drop the whole look: delete the `<style id="laya-ui"> … </style>` block.
* To drop just the red swatch: delete the `<button … data-accent="#FA2D48" …>`
  line.

Nothing else in the file was touched — no markup, no JavaScript, no other CSS.
The layer only re-draws controls that already existed; it changes no layout.

### What the layer ported from Laya

| Laya detail | Where it came from |
| --- | --- |
| Capsule filled buttons (Material 3's default shape) | `OnboardingScreen.PillButton`, Material 3 `Button` |
| Circular icon buttons on a translucent tint disc (18% / 34%) | `PlayerControls.CircleGlyph` |
| 3% press on a fast spring, no lift on hover | `PillButton` `spring(stiffness = 900f)` + `animateFloatAsState` |
| Heavy, tight type (W700–W800, negative tracking) | `ui/theme/Theme.kt` `LayaScale` |
| Flat fill + 11px radius text fields, no outline | `Common.kt` `PillTextField` |
| Frosted glass chrome | `LiquidGlass.kt` / Haze materials |
| Monochrome primary, accent reserved for progress | `Theme.kt` `DarkColors` / `LightColors` |
| `#FA2D48` accent | `ui/theme/Theme.kt` `AccentRed` |
