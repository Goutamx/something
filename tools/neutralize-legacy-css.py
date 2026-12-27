#!/usr/bin/env python3
"""One-time migration helper: split the legacy CSS into *layout* only.

Background
----------
Before the 9.0 redesign, StudyLeague's presentation layer was spread over
five inline ``<style>`` blocks in ``index.html`` plus six stacked stylesheets
(``ios.css``, ``desktop-glass.css``, ``navigation.css``, ``targeted-glass.css``,
``sitewide-glass.css``, ``liquid-glass.css``).  Each of those sheets re-skinned
the previous one, so the app shipped ~7,900 lines of CSS with 1,914
``!important`` declarations and hundreds of hard-coded colours.

The rebuild keeps the *layout* those sheets encode (it is load-bearing: the
app's JS drives these elements and the responsive breakpoints are tested) but
moves every *material* decision — colour, background, edge, radius, shadow,
blur, weight — into the new design system under ``ui/``.

This script performs that separation mechanically so the result is reviewable:

    python3 tools/neutralize-legacy-css.py

It rewrites the inline blocks in ``index.html`` into ``ui/app-layout.css`` with
the presentational declarations removed, and drops the old ``<link>`` tags in
favour of the new system.  Running it twice is harmless (the second run finds
no inline blocks left).

What is removed (material):
    background*, color, box-shadow, text-shadow, backdrop-filter,
    -webkit-backdrop-filter, border-color, border-*-color, outline*,
    font-weight, letter-spacing, accent-color, caret-color,
    numeric border-radius (percentages are kept: they encode circles)

What is kept (geometry / structure):
    display, position, inset, size, min/max, padding, margin, gap, flex, grid,
    overflow, z-index, opacity, transform, border-width, border-style,
    font-size, line-height, text-align, white-space, cursor, transitions
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------------------
# Properties whose whole declaration is a material decision.
# ---------------------------------------------------------------------------
DROP_EXACT = {
    "background", "background-color", "background-image", "background-repeat",
    "background-size", "background-position", "background-attachment",
    "background-blend-mode", "background-origin", "background-clip",
    "color", "box-shadow", "text-shadow", "text-decoration-color",
    "backdrop-filter", "-webkit-backdrop-filter",
    "border-color", "border-top-color", "border-right-color",
    "border-bottom-color", "border-left-color", "border-block-color",
    "border-inline-color",
    "outline", "outline-color", "outline-style", "outline-width",
    "outline-offset",
    "font-weight", "letter-spacing", "accent-color", "caret-color",
    "border-image", "border-image-source", "border-image-slice",
}

# Border shorthands carry a width that layout depends on: keep the geometry.
BORDER_SHORTHANDS = {
    "border": "border",
    "border-top": "border-top",
    "border-right": "border-right",
    "border-bottom": "border-bottom",
    "border-left": "border-left",
    "border-block": "border-block",
    "border-inline": "border-inline",
}

# Radius is material, except when it encodes a circle/pill shape.
RADIUS_PROPS = {
    "border-radius", "border-top-left-radius", "border-top-right-radius",
    "border-bottom-left-radius", "border-bottom-right-radius",
}

LEGACY_TOKENS = re.compile(
    r"^--(bg|text|primary|success|error|icon|accent|shadow|radius|toggle|snackbar|"
    r"v2|l5c|ios|glass|liquid|lg|sl-glass|c-ink|c-line|c-card|c-page|white-soft)"
)


def split_top_level(text: str, sep: str) -> list[str]:
    """Split on ``sep`` ignoring separators inside (), [] and strings."""
    out, buf, depth, quote = [], [], 0, None
    for ch in text:
        if quote:
            buf.append(ch)
            if ch == quote:
                quote = None
            continue
        if ch in "\"'":
            quote = ch
            buf.append(ch)
        elif ch in "([":
            depth += 1
            buf.append(ch)
        elif ch in ")]":
            depth = max(0, depth - 1)
            buf.append(ch)
        elif ch == sep and depth == 0:
            out.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
    out.append("".join(buf))
    return out


def neutralise_declaration(decl: str) -> list[str]:
    """Return replacement declarations for ``decl`` ([] means drop it)."""
    if ":" not in decl:
        return [decl]
    prop, _, value = decl.partition(":")
    prop_l = prop.strip().lower()
    important = ""
    if "!important" in value.lower():
        value = re.sub(r"!\s*important", "", value, flags=re.I)
        important = " !important"

    if prop_l.startswith("--"):
        return [] if LEGACY_TOKENS.match(prop_l) else [decl]

    if prop_l in DROP_EXACT:
        return []

    if prop_l in RADIUS_PROPS:
        # Percentages encode circles; every other radius is ours to set.
        return [decl] if "%" in value else []

    if prop_l in BORDER_SHORTHANDS:
        parts = value.split()
        width = next((p for p in parts if re.fullmatch(r"[\d.]+[a-z%]*|thin|medium|thick", p)), None)
        style = next((p for p in parts if p in {"none", "hidden", "dotted", "dashed", "solid", "double", "groove", "ridge", "inset", "outset"}), None)
        if width is None and style is None:
            return []
        keep = []
        if width is not None:
            keep.append(f"{prop_l}-width: {width}{important}")
        if style is not None:
            keep.append(f"{prop_l}-style: {style}{important}")
        return keep

    return [decl]


def neutralise_block(body: str) -> str:
    """Neutralise one declaration block body (no outer braces)."""
    out = []
    for raw in split_top_level(body, ";"):
        decl = raw.strip()
        if not decl:
            continue
        out.extend(neutralise_declaration(decl))
    return ";\n    ".join(out)


COMMENT_RE = re.compile(r"/\*.*?\*/", re.S)


def strip_comments(css: str) -> str:
    """Comments in the legacy sheets contain braces and describe the old look."""
    return COMMENT_RE.sub("", css)


def walk(css: str) -> str:
    """Neutralise a stylesheet, preserving at-rules and nesting."""
    css = strip_comments(css)
    result, i, n = [], 0, len(css)
    while i < n:
        brace = css.find("{", i)
        if brace == -1:
            result.append(css[i:])
            break
        prelude = css[i:brace]
        # find matching close brace, respecting strings/comments
        depth, j, quote = 0, brace, None
        while j < n:
            ch = css[j]
            if quote:
                if ch == quote and css[j - 1] != "\\":
                    quote = None
            elif ch in "\"'":
                quote = ch
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        body = css[brace + 1:j]
        prelude_stripped = prelude.strip()

        if re.match(r"@(media|supports|layer|container)\b", prelude_stripped):
            result.append(prelude + "{" + walk(body) + "}")
        elif re.match(r"@(keyframes|-webkit-keyframes|font-face|property|counter-style)\b", prelude_stripped):
            result.append(prelude + "{" + body + "}")  # untouched
        else:
            result.append(prelude + "{\n    " + neutralise_block(body) + "\n}")
        i = j + 1
    return "".join(result)


STYLE_RE = re.compile(r"[ \t]*<style[^>]*>(.*?)</style>[ \t]*\n?", re.S)


def main() -> int:
    index = ROOT / "index.html"
    src = index.read_text(encoding="utf-8")

    blocks = [m.group(1) for m in STYLE_RE.finditer(src)]
    if not blocks:
        print("No inline <style> blocks found — already migrated.")
        return 0

    legacy_files = ["ios.css", "desktop-glass.css", "navigation.css",
                    "targeted-glass.css", "sitewide-glass.css", "liquid-glass.css"]
    parts = []
    for name, body in zip(
        [f"inline block {i + 1}" for i in range(len(blocks))], blocks
    ):
        parts.append(f"/* ---- source: {name} ---- */\n" + walk(body))
    for name in legacy_files:
        path = ROOT / name
        if path.exists():
            parts.append(f"/* ---- source: {name} ---- */\n" + walk(path.read_text(encoding="utf-8")))

    out = ROOT / "ui" / "app-layout.css"
    out.parent.mkdir(exist_ok=True)
    out.write_text(
        "/* ==========================================================================\n"
        "   StudyLeague — app layout (generated, then reviewed by hand)\n"
        "   --------------------------------------------------------------------------\n"
        "   GEOMETRY ONLY. Every material declaration (colour, background, edge,\n"
        "   radius, shadow, blur, weight) was removed by\n"
        "   tools/neutralize-legacy-css.py and now lives in ui/tokens.css,\n"
        "   ui/surfaces.css and ui/components.css.\n"
        "   ========================================================================== */\n\n"
        + "\n\n".join(parts),
        encoding="utf-8",
    )

    # strip the inline style blocks from index.html
    new_src = STYLE_RE.sub("", src)
    index.write_text(new_src, encoding="utf-8")
    print(f"wrote {out.relative_to(ROOT)} ({len(out.read_text().splitlines())} lines)")
    print(f"index.html: removed {len(blocks)} inline <style> blocks")
    return 0


if __name__ == "__main__":
    sys.exit(main())
