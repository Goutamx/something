/*
 * Design-system contract test — "Ledger" (10.0).
 * Run with: node tests/design-system.test.js
 *
 * This is NOT a visual test. Appearance was verified separately in headless
 * Chromium captures across every route, both themes and five viewports. What
 * this file protects is the architecture that keeps the visual layer honest,
 * because that is what drifts between builds:
 *
 *   1. one ordered cascade exists, and the stacked legacy sheets are gone
 *   2. the structural stylesheet stays geometry only — and carries no
 *      !important, so the new sheets can actually win
 *   3. one palette, declared once per theme; no pure black, no purple/pink
 *   4. NO GLASS: not one backdrop-filter declaration anywhere in the UI
 *   5. edges are near-square and rows are comfortable
 *   6. accessibility fallbacks exist for motion, contrast and forced colours
 *   7. the offline shell precaches exactly the files that exist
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

const SHEETS = ['ui/tokens.css', 'ui/app-layout.css', 'ui/surfaces.css',
                'ui/components.css', 'ui/screens.css'];
// Comments explain the rules; only declarations are asserted on.
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const ALL_CSS = SHEETS.map((f) => stripComments(read(f))).join('\n');
// Paper printing is allowed its black ink on white stock; the screen language is not.
const SCREEN_CSS = ALL_CSS.replace(/@media print\s*\{[\s\S]*?\n\}\n/g, '');

// ---------------------------------------------------------------- 1. cascade
let cursor = -1;
for (const layer of SHEETS) {
  const at = html.indexOf(`href="${layer}"`);
  assert.ok(at !== -1, `${layer} is linked from index.html`);
  assert.ok(at > cursor, `${layer} loads after the previous layer (order is the design)`);
  cursor = at;
}

for (const legacy of ['ios.css', 'desktop-glass.css', 'navigation.css',
                      'targeted-glass.css', 'sitewide-glass.css', 'liquid-glass.css',
                      'liquidglass-init.js']) {
  assert.ok(!html.includes(legacy), `${legacy} is no longer referenced`);
  assert.ok(!exists(legacy), `${legacy} has been deleted`);
}
assert.ok(!exists('vendor/ybouane-liquidglass-1.0.3.js'), 'the unused WebGL bundle is gone');
assert.ok(!/type="module"/.test(html), 'no module script remains');
assert.ok(!/<style[\s>]/.test(html), 'index.html carries no inline stylesheets');

// --------------------------------------------- 2. structure vs material split
// ui/app-layout.css is the app's own geometry, stripped of every material
// declaration. If colour creeps back in, the separation is a fiction.
const DECL = (prop) => new RegExp(`(^|[;{])\\s*${prop}\\s*:[^;}]`, 'im');
for (const prop of ['background(-color|-image)?', 'color', 'box-shadow', 'font-weight']) {
  assert.ok(!DECL(prop).test(layout), `app-layout.css declares no ${prop}`);
}
assert.ok(!/!important/.test(layout),
  'app-layout.css carries no !important, so the ledger sheets can win the cascade');
assert.ok(/display\s*:\s*grid/.test(layout), 'layout keeps its grid definitions');
assert.ok(/@media\s*\(max-width:\s*700px\)/.test(layout), 'layout keeps the phone breakpoint');
assert.ok(/border-width\s*:/.test(layout), 'borders keep their width (box size is geometry)');

// ------------------------------------------------------------- 3. one palette
for (const token of ['--lz-bg', '--lz-panel', '--lz-inset', '--lz-ink', '--lz-ink-2',
                     '--lz-ink-3', '--lz-rule', '--lz-rule-strong',
                     '--lz-yellow', '--lz-yellow-ink', '--lz-focus',
                     '--lz-danger', '--lz-font', '--lz-mono',
                     '--lz-fs-label', '--lz-fs-fig', '--lz-row']) {
  assert.ok(tokens.includes(`${token}:`), `tokens.css defines ${token}`);
}

const darkBlock = tokens.slice(tokens.indexOf("[data-theme='dark'] {"),
                               tokens.indexOf("[data-theme='light'] {"));
const lightBlock = tokens.slice(tokens.indexOf("[data-theme='light'] {"));
for (const role of ['--lz-bg', '--lz-panel', '--lz-inset', '--lz-ink', '--lz-rule',
                    '--lz-yellow', '--lz-dark-ink']) {
  if (role === '--lz-dark-ink') continue; // guard against a typo'd role name
  assert.ok(darkBlock.includes(`${role}:`), `dark theme states ${role}`);
  assert.ok(lightBlock.includes(`${role}:`), `light theme states ${role}`);
}

assert.ok(!/#000000\b|#000\b/i.test(SCREEN_CSS), 'no pure black anywhere on screen');
assert.ok(!/purple|magenta|#a855f7|#9333ea|#ec4899|rgba\(\s*168,\s*85,\s*247/i.test(ALL_CSS),
  'no purple/pink anywhere in the UI');

// Yellow is a highlighter: ink sits on it, and light mode never sets yellow text.
assert.ok(/--lz-yellow-ink:\s*#14130b/.test(tokens), 'on-yellow ink is near-black');
assert.ok(/--lz-accent-fill:\s*var\(--lz-yellow\)/.test(tokens), 'accent fill is the yellow');
assert.ok(/\[data-theme='dark'\]\s*\{\s*--lz-accent-text:\s*var\(--lz-yellow\)/.test(tokens),
  'yellow is only used as text on the black paper');

// --------------------------------------------------------------- 4. no glass
// A `@supports (backdrop-filter: blur(1px))` prelude is a feature test, not a
// declaration; only real declarations count.
const blurDecls = ALL_CSS.match(/(^|[;{])\s*(?:-webkit-)?backdrop-filter\s*:/gm) || [];
assert.equal(blurDecls.length, 0,
  `no backdrop-filter declarations anywhere (found ${blurDecls.length})`);
assert.ok(!/(^|[;{])\s*(-webkit-)?filter\s*:\s*blur\(/m.test(ALL_CSS), 'no blur filter');
assert.ok(!/rgba\(\s*255,\s*255,\s*255,\s*0?\.\d+\s*\)\s*\);?\s*$/m.test(tokens),
  'no white translucency tokens');
assert.ok(!/linear-gradient\([^)]*#fff[^)]*0%[^)]*#fff/i.test(surfaces), 'no chrome-like gradient');

// --------------------------------------------------- 5. edges and row rhythm
assert.ok(/--lz-r-sm:\s*2px/.test(tokens), 'small radius is 2px');
assert.ok(/--lz-r-md:\s*4px/.test(tokens), 'largest corner is 4px');
const radii = (components + screens).match(/border-radius:\s*([\d.]+)(px|rem|%)/g) || [];
for (const decl of radii) {
  const value = parseFloat(decl.replace(/[^\d.]/g, ''));
  if (decl.includes('%')) {
    // 50% is a circle (dots, dials, loader) — never a pill row.
    assert.ok(decl.includes('50%'), `only 50% relative radii are allowed, saw ${decl}`);
    continue;
  }
  assert.ok(value <= 8, `corner radius stays near-square (saw ${decl})`);
}
assert.ok(/--lz-row:\s*52px/.test(tokens), 'list rows are comfortable (52px), not 34px terminal rows');
assert.ok(/--lz-gutter:\s*40px/.test(tokens), 'laptop gutter is 40px');
assert.ok(/#[0-9a-f]{6}\b|rgba?\(\s*\d/i.test(tokens), 'the palette is tokens, not literals elsewhere');

// components/screens may not invent colours of their own.
const stripMix = (css) => css.replace(/color-mix\(in [a-z]+,[^()]*(\ ([^()]*)\)?)?[^()]*\)/gi, '');
const rawColour = /#[0-9a-f]{6}\b|rgba?\(\s*\d/gi;
assert.equal((stripMix(surfaces).match(rawColour) || []).length, 0,
  'surfaces.css uses tokens, not literals');
assert.equal((stripMix(components).match(rawColour) || []).length, 0,
  'components.css uses tokens, not literals');
assert.equal((stripMix(screens).match(rawColour) || []).length, 0,
  'screens.css uses tokens, not literals');

// ------------------------------------------------------------- 6. fallbacks
assert.ok(/@media \(prefers-reduced-motion: reduce\)/.test(surfaces), 'handles reduced motion');
assert.ok(/@media \(prefers-contrast: more\)/.test(tokens), 'handles higher contrast');
assert.ok(/@media \(forced-colors: active\)/.test(surfaces), 'handles forced colours');
assert.ok(/transition-duration:\s*0\.001ms/.test(surfaces), 'reduced motion stops transitions');
assert.ok(/:focus-visible/.test(surfaces) && /outline:\s*2px solid var\(--lz-focus\)/.test(surfaces),
  'a visible focus ring is a token');
assert.ok(/outline-offset:\s*2px/.test(surfaces), 'the ring clears the control edge');
assert.ok(/\.l5c-ring|\.progress-container/.test(screens), 'progress is drawn, not implied');

// --------------------------------------------------------- 7. the paper grid
// One blueprint behind everything: 64 px lines with a heavier line every 256 px.
// It has to be tokenised, it has to live on the scrolling column, and print has
// to drop it — a grid that survives a print job is a screenshot, not a design.
const SURFACES = stripComments(read('ui/surfaces.css'));
const TOKENS = stripComments(read('ui/tokens.css'));

assert.match(TOKENS, /--lz-grid-minor:\s*\S+/, 'minor grid line is a token');
assert.match(TOKENS, /--lz-grid-major:\s*\S+/, 'major grid line is a token');
assert.match(TOKENS, /--lz-grid-step:\s*64px/, 'the minor step is 64 px');
assert.match(TOKENS, /--lz-grid-major-step:\s*256px/, 'the major step is 256 px');

const darkTokens = TOKENS.slice(TOKENS.indexOf("[data-theme='dark']"), TOKENS.indexOf("[data-theme='light']"));
const lightTokens = TOKENS.slice(TOKENS.indexOf("[data-theme='light']"));
for (const [name, block] of [['dark', darkTokens], ['light', lightTokens]]) {
  assert.match(block, /--lz-grid-minor:\s*rgba\(/, `${name} defines the minor grid as ink at alpha`);
  assert.match(block, /--lz-grid-major:\s*rgba\(/, `${name} defines the major grid as ink at alpha`);
}

const mainRule = SURFACES.slice(SURFACES.indexOf('#main {'), SURFACES.indexOf('}', SURFACES.indexOf('#main {')));
assert.match(mainRule, /background-image:[^;]*var\(--lz-grid-major\)/, 'the sheet draws the major grid');
assert.match(mainRule, /background-size:[^;]*var\(--lz-grid-step\)/, 'the sheet uses the step tokens');
assert.match(mainRule, /background-attachment:\s*local/, 'the grid scrolls with the paper, not behind it');
assert.ok(!/#[0-9a-f]{3,8}|rgba?\(/i.test(mainRule), 'the grid rule holds no raw colour');

assert.match(stripComments(read('ui/screens.css')),
  /@media print \{[\s\S]*#main \{\s*background: none;?\s*\}/,
  'print drops the grid');

console.log('grid: 64/256 blueprint on the scrolling column, tokenised per theme, print-safe.');

// ------------------------------------------------------- 8. offline shell truth
const assetList = sw.slice(sw.indexOf('const ASSETS = ['), sw.indexOf('];', sw.indexOf('const ASSETS = [')));
for (const layer of SHEETS) {
  assert.ok(assetList.includes(layer.replace('index.html', '')), `service worker precaches ${layer}`);
  assert.ok(exists(layer), `${layer} exists on disk`);
}
for (const missing of ['ios.css', 'liquid-glass.css', 'liquidglass-init.js', 'vendor/']) {
  assert.ok(!assetList.includes(missing), `service worker does not precache removed ${missing}`);
}
assert.ok(sw.includes(`const CACHE = '${version.sw}'`), 'cache name matches version.json');
assert.ok(html.includes(`data-sl-build="${version.build}"`), 'build marker matches version.json');
assert.equal(version.build, '10.1');

assert.ok(exists('docs/ui-system.md'), 'the layer documents how to extend it');

console.log('PASS: one ordered cascade, geometry separated from material, a single '
  + 'black-and-yellow palette, zero glass, near-square edges, accessible fallbacks '
  + 'and an honest offline shell.');
