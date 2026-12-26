/*
 * Matte Liquid Glass system contract test.
 * Run with: node tests/liquid-glass.test.js
 *
 * This checks the *material contract* (tokens, role coverage, fallbacks,
 * legacy-token aliasing, WebGL guards, cache contract). It is not a visual
 * test — appearance was verified separately in headless Chromium screenshots.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const css = read('liquid-glass.css');
const sw = read('sw.js');
const init = read('liquidglass-init.js');
const version = JSON.parse(read('version.json'));

// Loaded last: one system owns the material for every earlier glass layer.
assert.ok(html.indexOf('sitewide-glass.css') < html.indexOf('liquid-glass.css'),
  'liquid-glass.css loads after sitewide-glass.css');
assert.ok(html.includes('data-sl-build="8.47"'), 'build marker bumped');
assert.equal(version.build, '8.47');
assert.ok(sw.includes('./liquid-glass.css'), 'service worker precaches liquid-glass.css');
assert.ok(sw.includes(`const CACHE = '${version.sw}'`), 'service worker cache matches version.json');

// --- matte character -------------------------------------------------------
// Satin grain exists once and is shared, and every role background stacks it.
assert.ok(/--lg-grain:\s*url\(/.test(css), 'satin grain tile defined');
assert.ok(css.includes('var(--lg-grain), var(--lg-panel-sheen)') ||
  css.includes('--lg-panel-bg: var(--lg-grain)'), 'panels stack the grain layer');
// Low gloss: no near-white 1px specular rim lines anywhere in the sheet.
assert.ok(!/inset 0 1px 0 rgba\(255,\s*255,\s*255,\s*\.[6-9]/.test(css),
  'no bright specular rim lines (matte, not polished)');
// Diffusion, not saturation boost: nothing above 130%.
const sats = [...css.matchAll(/--lg-[a-z-]*sat:\s*(\d+)%/g)].map((m) => Number(m[1]));
assert.ok(sats.length >= 4, 'saturation tokens tuned per role');
assert.ok(Math.max(...sats) <= 130, 'backdrop saturation kept low for a matte read');
const blurs = [...css.matchAll(/--lg-[a-z-]*blur:\s*(\d+)px/g)].map((m) => Number(m[1]));
assert.ok(Math.min(...blurs) >= 8, 'blurs diffuse the backdrop rather than skim it');
// Broad, low-intensity sheen instead of corner streaks.
assert.ok(/--lg-panel-sheen:\s*radial-gradient\(ellipse/.test(css), 'panels use a broad sheen');
assert.ok(/--lg-chrome-lens/.test(css), 'chrome keeps a soft lens edge');

// --- single source of truth ------------------------------------------------
for (const alias of ['--glass-fill: var(--lg-panel-bg)',
  '--liquid-dock-fill: var(--lg-chrome-bg)',
  '--sl-glass-panel-fill: var(--lg-panel-bg)',
  '--liquid-selected-fill: var(--lg-selected-fill)',
  '--snackbar-bg: var(--lg-toast-base)']) {
  assert.ok(css.includes(alias), `legacy token aliased: ${alias.split(':')[0]}`);
}

// --- role tuning: chrome / panels / quiet / rows / controls ----------------
const roles = ['2 · CHROME', '3 · PANELS', '4 · QUIET', '5 · ROWS', '6 · CONTROLS'];
for (const role of roles) assert.ok(css.includes(role), `role section present: ${role}`);
const rowsBlock = css.slice(css.indexOf('5 · ROWS'), css.indexOf('6 · CONTROLS'));
assert.ok(rowsBlock.includes('backdrop-filter: none'), 'rows never stack a second backdrop-filter');
assert.ok(!/backdrop-filter:\s*saturate/.test(rowsBlock), 'no independent blur on rows');
// Dense content keeps body: quiet role uses a flat fill, not a clear sheet.
assert.ok(/--lg-quiet-fill:/.test(css), 'text-heavy surfaces get a quieter matte fill');

// --- state coverage --------------------------------------------------------
for (const token of ['--lg-selected-fill', '--lg-pressed-fill', '--lg-disabled-opacity',
  '--lg-error', '--lg-success', '--lg-focus', '--lg-focus-halo', '--lg-track']) {
  assert.ok(css.includes(token), `state token present: ${token}`);
}
// Selected states are accent-tinted matte, not a solid blue pill.
assert.ok(/--lg-selected-fill:\s*\n?\s*linear-gradient\(170deg,\s*color-mix\(in srgb, var\(--lg-accent\)/.test(css),
  'selected fill is a tinted matte gradient');
assert.ok(!/background:\s*var\(--v2-accent\)\s*!important/.test(css),
  'no solid accent blocks in the matte layer');
// Selected state must not live on colour/transparency alone.
assert.ok(css.includes('input[type="checkbox"], input[type="radio"]'), 'native control affordances kept');
// Decorative canvases must not swallow input — and the guard must stay scoped.
assert.ok(/#sidebar canvas/.test(css) && css.includes('pointer-events: none !important'),
  'glass canvases are click-through');
assert.ok(!/\[class\*="liquidglass"\]\s*\{[^}]*pointer-events/.test(css),
  'no blanket pointer-events rule that could disable the page');

// --- themes ----------------------------------------------------------------
assert.ok(/\[data-theme="dark"\]\s*\{[^}]*--lg-panel-tint/s.test(css), 'dark theme retunes panel tint');
assert.ok(/\[data-theme="dark"\]\s*\{[^}]*--lg-wash/s.test(css), 'dark theme retunes backdrop wash');
// No pure-black page, no glaring-white card, no purple/pink field.
assert.ok(!/#000\b|#0B0C0F|#9333EA|#a855f7|#ec4899|rgba\(\s*168,\s*85,\s*247/i.test(css),
  'no pure black, purple or pink in the matte layer');
assert.ok(/--v2-card:\s*#f8f6f0/.test(css), 'light card base is off-white, not pure white');
assert.ok(/--lg-page:\s*#101217/.test(css), 'dark page base is a deep neutral, not black');

// --- route/component coverage ---------------------------------------------
for (const selector of ['.reg-subjects', '.reg-subject', '.sub-subject', '.sl-person',
  '.sl-feed', '.sl-exam-picker', '.sl-sheet', '.progress-container', '.score-bar',
  '.snackbar', '.modal-content', '.seg-group', '.toggle', '.sl-empty', '.cselect-menu',
  '.emoji-picker', '.league-table', '.activity-item', '.history-item', '.inbox-item',
  '.sl-bub', '.sl-composer', '.note-card', '.notes-head', '.ccal-day', '.v2-notice',
  '.skeleton', '.timer-card', '.insights-card', '.focus-card', '.exam-card']) {
  assert.ok(css.includes(selector), `covers ${selector}`);
}

// --- accessibility / fallbacks --------------------------------------------
assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'), 'reduced-motion handling');
assert.ok(css.includes('@media (prefers-reduced-transparency: reduce)'), 'reduced-transparency handling');
assert.ok(css.includes('@media (prefers-contrast: more)'), 'increased-contrast handling');
assert.ok(css.includes('@media (forced-colors: active)'), 'forced-colors handling');
assert.ok(css.includes('@supports not (backdrop-filter: blur(1px))'), 'no-backdrop-filter fallback');
assert.ok(css.includes(':focus-visible'), 'visible focus states');
// Reduced motion keeps the material: the block must not strip blur or fills.
const motionBlock = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'),
  css.indexOf('/* In-app equivalent'));
assert.ok(!motionBlock.includes('backdrop-filter: none'),
  'reduced motion suppresses movement, not translucency');
assert.ok(motionBlock.includes('transform: none'), 'reduced motion stops transform feedback');

// --- WebGL guard -----------------------------------------------------------
assert.ok(init.includes('prefers-reduced-transparency: reduce'), 'WebGL init honours reduced transparency');
assert.ok(init.includes('var ENABLE_PAGE_GROUPS = false;'),
  'page-group WebGL disabled (CSS matte carries panels)');
assert.ok(init.includes('if (!reducedMotion && ENABLE_PAGE_GROUPS) watchPageSurfaces()'),
  'reduced motion skips page-group captures only');
// The dock shader is tuned for diffusion, not gloss.
assert.ok(/specular:\s*0\.0[0-3]/.test(init) && /blurAmount:\s*0\.1[4-9]/.test(init),
  'dock shader params are matte-tuned');

// --- cascade defence (regression: text ghosted through the light sheet) ----
// sitewide-glass.css forces `background-color: transparent !important` on
// `:is(#settingsModal, …) .modal-content`; the matte rule must carry an
// id-qualified selector to survive that cascade at all.
assert.ok(/:is\(#settingsModal,[^)]*\.modal[^)]*\)\s*\.modal-content/.test(css),
  'sheet body rule is id-qualified so it beats the legacy transparent override');
assert.ok(/--lg-modal-base:/.test(css) && /background-color:\s*var\(--lg-modal-base\)/.test(css),
  'dialogs get an opaque-enough matte base per theme');
assert.ok(/--lg-modal-blur:/.test(css), 'dialog blur is a tuned token, not a leftover 30px');
// Text-heavy legibility floor: placeholders carry their own token.
assert.ok(/--lg-placeholder:\s*(var\(--v2-muted\)|color-mix)/.test(css),
  'placeholder colour is an explicit matte token (AA checked in screenshots)');
assert.ok(/\.input::placeholder[^}]*var\(--lg-placeholder\)/s.test(css),
  'placeholder rule uses that token instead of an alpha wash');
// Nested flatten must not repaint colour-bearing controls (accent swatches).
const nestedBlock = css.slice(css.indexOf('10b · NESTED SURFACES'), css.indexOf('11 · GLOBALS'));
assert.ok(nestedBlock.includes('.accent-dot') && nestedBlock.includes('[data-accent]') &&
  nestedBlock.includes('.btn'),
  'nested-flatten rule excludes accent swatches and primary buttons');
// Increased contrast must be a *different* material, not the default one.
const contrastBlock = css.slice(css.indexOf('@media (prefers-contrast: more)'));
assert.ok(/--lg-panel-tint:[^;]*rgba\((?:[^,]*,\s*)?(?:0\.[89]|[1-9])/.test(contrastBlock) ||
  /--lg-panel-tint:\s*color-mix\(in srgb,[^;]*\s(?:[89]\d|100)%/.test(contrastBlock),
  'prefers-contrast: more raises panel opacity');
assert.ok(contrastBlock.includes('--lg-grain: none'),
  'prefers-contrast: more drops the satin grain');
assert.ok(/--lg-[a-z-]*sheen:\s*none/.test(contrastBlock),
  'prefers-contrast: more drops the broad sheen');

// --- structure -------------------------------------------------------------
const open = (css.match(/{/g) || []).length;
const close = (css.match(/}/g) || []).length;
assert.equal(open, close, 'balanced CSS braces');

console.log('PASS: matte liquid glass system — tokens, role tuning, states, fallbacks, WebGL guards, cache contract.');
