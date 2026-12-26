/*
 * Design-system contract test (9.0).
 * Run with: node tests/design-system.test.js
 *
 * This is NOT a visual test. Appearance was verified separately in headless
 * Chromium captures across every route, both themes and three viewports (see
 * docs/ui-audit.md). What this file protects is the *architecture* that makes
 * the visual layer maintainable, because that is what drifts:
 *
 *   1. one ordered cascade exists, and the six stacked legacy sheets are gone
 *   2. the structural stylesheet contains geometry only — no material
 *   3. material is defined once, in tokens.css, per theme
 *   4. blur is used with restraint and never nested
 *   5. accessibility fallbacks exist for transparency, contrast and colour
 *   6. the offline shell precaches exactly the files that exist
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const exists = (name) => fs.existsSync(path.join(root, name));

const html = read('index.html');
const tokens = read('ui/tokens.css');
const layout = read('ui/app-layout.css');
const surfaces = read('ui/surfaces.css');
const components = read('ui/components.css');
const screens = read('ui/screens.css');
const sw = read('sw.js');
const version = JSON.parse(read('version.json'));

// ---------------------------------------------------------------- 1. cascade
const LAYERS = ['ui/tokens.css', 'ui/app-layout.css', 'ui/surfaces.css',
                'ui/components.css', 'ui/screens.css'];

let cursor = -1;
for (const layer of LAYERS) {
  const at = html.indexOf(`href="${layer}"`);
  assert.ok(at !== -1, `${layer} is linked from index.html`);
  assert.ok(at > cursor, `${layer} loads after the previous layer (order is the design)`);
  cursor = at;
}

// The framing of the old problem: six sheets re-skinning each other.
for (const legacy of ['ios.css', 'desktop-glass.css', 'navigation.css',
                      'targeted-glass.css', 'sitewide-glass.css', 'liquid-glass.css',
                      'liquidglass-init.js']) {
  assert.ok(!html.includes(legacy), `${legacy} is no longer referenced`);
  assert.ok(!exists(legacy), `${legacy} has been deleted`);
}
assert.ok(!exists('vendor/ybouane-liquidglass-1.0.3.js'), 'the unused WebGL bundle is gone');
assert.ok(!/type="module"/.test(html), 'no module script remains (the glass initialiser was the only one)');

// No inline <style> blocks: material must not creep back into index.html.
assert.ok(!/<style[\s>]/.test(html), 'index.html carries no inline stylesheets');
// ...and no inline style="" that hard-codes a surface colour. Avatar and
// accent-swatch gradients carry *data* (a member's own colour, the user's accent
// choice), so the surrounding markup is inspected too, not just the value.
const inlineStyles = [...html.matchAll(/style="([^"]*)"/g)].map((m) => ({
  value: m[1],
  context: html.slice(Math.max(0, m.index - 90), m.index + m[0].length)
}));
const PAINT = /(^|;)\s*(background|background-color|box-shadow|backdrop-filter)\s*:/i;
const NEUTRAL = /(^|;)\s*(background|background-color|box-shadow|backdrop-filter)\s*:\s*(none|transparent|inherit|0)\b/i;
const DATA = /data-accent|slMonoBg|slAvatar|slAvatarColor|slAvatarColourFor|sl-cav|escapeHtml|_bg|class="sl-/;
for (const { value, context } of inlineStyles) {
  if (!PAINT.test(value) || NEUTRAL.test(value) || DATA.test(context)) continue;
  assert.fail(`inline style is material, not data: ${value.slice(0, 60)}`);
}

// ------------------------------------------------------ 2. structure vs material
// ui/app-layout.css is generated from the old sheets with every material
// declaration stripped. If material leaks back in, the separation is a fiction.
// Anchored to a declaration position (`{` or `;` or a line start), so that
// `@supports (backdrop-filter: …)` preludes are not mistaken for declarations.
const DECL = (prop) => new RegExp(`(^|[;{])\\s*${prop}\\s*:[^;}]`, 'im');
const MATERIAL = [
  ['background', DECL('background(-color|-image|-repeat|-size|-position)?')],
  ['text colour', DECL('color')],
  ['box-shadow', DECL('box-shadow')],
  ['backdrop-filter', DECL('(-webkit-)?backdrop-filter')],
  ['font-weight', DECL('font-weight')],
  ['numeric radius', /(^|[;{])\s*border-radius\s*:\s*[\d.]+(px|rem|em)/im]
];
for (const [label, re] of MATERIAL) {
  assert.ok(!re.test(layout), `app-layout.css contains no ${label} declaration`);
}
// Geometry, on the other hand, must still be there or the app collapses.
assert.ok(/display\s*:\s*grid/.test(layout), 'layout keeps its grid definitions');
assert.ok(/@media\s*\(max-width:\s*700px\)/.test(layout), 'layout keeps the phone breakpoint');
assert.ok(/border-width\s*:/.test(layout), 'borders keep their width (box size is geometry)');

// ----------------------------------------------------------- 3. one palette
for (const token of ['--sl-bg', '--sl-ink', '--sl-panel-bg', '--sl-quiet-bg',
                     '--sl-control-bg', '--sl-float-bg', '--sl-dialog-bg',
                     '--sl-line', '--sl-accent', '--sl-focus',
                     '--sl-primary-bg', '--sl-primary-ink',
                     '--sl-success', '--sl-danger']) {
  assert.ok(tokens.includes(`${token}:`), `tokens.css defines ${token}`);
}

// Both themes are declared, and the dark theme is not an afterthought: it must
// re-state every role background rather than inherit the light one.
const darkBlock = tokens.slice(tokens.indexOf("[data-theme='dark'] {"));
for (const role of ['--sl-bg', '--sl-panel-bg', '--sl-quiet-bg', '--sl-control-bg',
                    '--sl-float-bg', '--sl-dialog-bg', '--sl-ink']) {
  assert.ok(darkBlock.includes(`${role}:`), `dark theme re-states ${role}`);
}

// The established preferences, asserted so they cannot silently regress:
// no pure black page, no pure-white cards, no purple/pink field.
assert.ok(!/#000000\b|#000\b/i.test(tokens), 'no pure black');
// "Soft off-white, not glaring white" applies to the surfaces a student looks
// at all day — not to an icon colour drawn on top of the accent track.
const lightRoot = tokens.slice(0, tokens.indexOf("[data-theme='dark'] {"));
for (const surface of ['--sl-bg', '--sl-panel-bg', '--sl-quiet-bg',
                       '--sl-control-bg', '--sl-float-bg', '--sl-dialog-bg']) {
  const decl = lightRoot.match(new RegExp(`${surface}\\s*:\\s*([^;]+);`));
  assert.ok(decl, `${surface} is defined for the light theme`);
  assert.ok(!/^\s*#fff(fff)?\s*$|^\s*white\s*$/i.test(decl[1]),
    `light ${surface} is off-white, not pure white (got ${decl[1].trim()})`);
}
assert.ok(!/purple|magenta|#a855f7|#9333ea|#ec4899|rgba\(\s*168,\s*85,\s*247/i.test(tokens),
  'no purple/pink gradient');
// Primary actions are monochrome, not blue.
assert.ok(/--sl-primary-bg:\s*#1c1d21/.test(tokens), 'light primary is near-black');
assert.ok(/\[data-theme='dark'\]\s*\{[\s\S]*--sl-primary-bg:\s*#e8e9ec/.test(tokens),
  'dark primary is a light neutral with dark ink');
assert.ok(!/\.btn[^{]*\{[^}]*background(-color)?:\s*var\(--sl-accent\)/s.test(components),
  'no accent-filled button');

// ------------------------------------------------------------ 4. blur restraint
const blurCount = (surfaces.match(/backdrop-filter:\s*saturate/g) || []).length;
assert.ok(blurCount >= 2, 'blur is defined per role, not as one global value');
assert.ok(blurCount <= 6, 'only a handful of surfaces are actually filtered');

// Dialogs and menus must never stack a second filter inside an already
// filtered ancestor (Chromium renders that as a washed-out panel).
const floatBlock = surfaces.slice(surfaces.indexOf('Dialogs, sheets and popovers'));
const floatRules = floatBlock.slice(0, floatBlock.indexOf('/* A dialog is the primary object'));
assert.ok(floatRules.includes('backdrop-filter: none'), 'dialogs and menus opt out of blur');
assert.ok(!/backdrop-filter:\s*blur/.test(floatRules), 'no blur on nested floating surfaces');

// Dense content gets a stable backing.
assert.ok(/--sl-quiet-blur:\s*0px/.test(tokens), 'the quiet role has no independent blur');
assert.ok(/\.league-table-wrap[\s\S]{0,240}backdrop-filter:\s*none/.test(surfaces),
  'dense tables are not filtered');

// Specular highlights are not a material choice we make.
assert.ok(!/inset 0 1px 0 rgba\(255,\s*255,\s*255,\s*\.(6|7|8|9)/.test(tokens),
  'no bright specular rim line');
assert.ok(!/linear-gradient\([^)]*#fff[^)]*0%[^)]*#fff/i.test(surfaces), 'no chrome-like gradient');

// ------------------------------------------------------------- 5. access fallbacks
for (const feature of ['prefers-reduced-transparency: reduce', 'prefers-contrast: more',
                       'forced-colors: active', 'prefers-reduced-motion: reduce']) {
  assert.ok(tokens.includes(feature) || surfaces.includes(feature) || components.includes(feature),
    `handles ${feature}`);
}
assert.ok(/@supports not \(backdrop-filter: blur\(1px\)\)/.test(tokens),
  'survives a browser without backdrop-filter');
assert.ok(tokens.includes("[data-glass='off']"),
  'in-app switch for browsers that expose no transparency preference');
assert.ok(/[data-glass='off'][\s\S]{0,400}backdrop-filter:\s*none/.test(surfaces),
  'the in-app switch actually removes the blur');

// Focus is visible everywhere and never removed without a replacement.
assert.ok(/:focus-visible/.test(components), 'visible focus ring');
assert.ok(/outline:\s*2px solid var\(--sl-focus\)/.test(components), 'focus ring is a token');
// Reduced motion must not be treated as reduced transparency.
const motion = components.slice(components.indexOf('@media (prefers-reduced-motion: reduce)'));
assert.ok(!/backdrop-filter:\s*none/.test(motion.slice(0, 1200)),
  'reduced motion keeps the material');

// Status is never conveyed by colour alone.
assert.ok(/\.league-status\.err::before/.test(components), 'error status carries a non-colour mark');
assert.ok(/input\[type='checkbox'\],[\s\S]{0,120}accent-color/.test(components),
  'native checkbox affordance preserved');

// ------------------------------------------------------- 6. offline shell truth
const assetList = sw.slice(sw.indexOf('const ASSETS = ['), sw.indexOf('];', sw.indexOf('const ASSETS = [')));
for (const layer of LAYERS) {
  assert.ok(assetList.includes(layer.replace('index.html', '')), `service worker precaches ${layer}`);
  assert.ok(exists(layer), `${layer} exists on disk`);
}
for (const missing of ['ios.css', 'liquid-glass.css', 'liquidglass-init.js', 'vendor/']) {
  assert.ok(!assetList.includes(missing), `service worker does not precache removed ${missing}`);
}
assert.ok(sw.includes(`const CACHE = '${version.sw}'`), 'cache name matches version.json');
assert.ok(html.includes(`data-sl-build="${version.build}"`), 'build marker matches version.json');
assert.equal(version.build, '9.0');

assert.ok(exists('ui/README.md'), 'the layer documents how to extend it');

// ------------------------------------------------------------- 7. token discipline
// glossaries: components/screens must not introduce raw colours of their own.
// color-mix() is a derivation from an existing token, not a new raw colour.
const stripMix = (css) => css.replace(/color-mix\(in [a-z]+,[^()]*(\([^()]*\))?[^()]*\)/gi, '');
const rawColour = /#[0-9a-f]{6}\b|rgba?\(\s*\d/gi;
const surfaceLiterals = (stripMix(surfaces).match(rawColour) || [])
  .filter((c) => !/^rgba\(255,\s*255,\s*255|^rgba\(0,\s*0,\s*0/.test(c));
assert.ok(surfaceLiterals.length === 0,
  `surfaces.css uses tokens, not literals (found ${surfaceLiterals.slice(0, 4).join(', ')})`);
assert.ok((stripMix(components).match(rawColour) || []).length === 0,
  'components.css uses tokens, not literals');
assert.ok((stripMix(screens).match(rawColour) || []).length === 0,
  'screens.css uses tokens, not literals');

console.log('PASS: one ordered cascade, structure separated from material, single palette, '
  + 'restrained non-nested blur, accessible fallbacks, and an honest offline shell.');
