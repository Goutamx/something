/*
 * Single bottom-dock navigation contract test. Exercises the production menu
 * wiring at phone, tablet, and desktop widths; the original route buttons are
 * moved into the Community menu instead of being duplicated.
 * Run with: node tests/navigation-layout.test.js
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
// Geometry lives in ui/app-layout.css; the ledger dock and its material in
// ui/tokens.css + ui/surfaces.css + ui/screens.css.
const css = ['ui/tokens.css', 'ui/app-layout.css', 'ui/surfaces.css', 'ui/screens.css']
    .map(f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8')).join('\n');
const navSourceStart = html.indexOf("    var communityGroup = navHost && navHost.querySelector('");
const navSourceEnd = html.indexOf("    var brandActions = $('v2BrandActions');", navSourceStart);
assert.notEqual(navSourceStart, -1, 'Community navigation code exists');
assert.notEqual(navSourceEnd, -1, 'navigation test boundary exists');
const communitySource = html.slice(navSourceStart, navSourceEnd);
const chromeSourceStart = html.indexOf('    /* On wide screens, bring the brand and account controls');
const chromeSourceEnd = html.indexOf('    /* if the Material Symbols font is unavailable', chromeSourceStart);
assert.notEqual(chromeSourceStart, -1, 'wide-dock chrome relocation exists');
assert.notEqual(chromeSourceEnd, -1, 'wide-dock relocation test boundary exists');
const chromeSource = html.slice(chromeSourceStart, chromeSourceEnd);

class FakeClassList {
    constructor(initial = []) { this.values = new Set(initial); }
    add(value) { this.values.add(value); }
    remove(value) { this.values.delete(value); }
    contains(value) { return this.values.has(value); }
    toggle(value, force) {
        const next = force === undefined ? !this.values.has(value) : !!force;
        if (next) this.values.add(value); else this.values.delete(value);
        return next;
    }
}

class FakeElement {
    constructor(name, { dataset = [], classes = [] } = {}) {
        this.name = name;
        this.dataset = dataset;
        this.children = [];
        this.parentNode = null;
        this.classList = new FakeClassList(classes);
        this.attributes = {};
        this.listeners = {};
        this.hidden = false;
        this.innerHTML = '';
        this.ownerDocument = null;
    }
    appendChild(child) {
        if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(node => node !== child);
        child.parentNode = this;
        this.children.push(child);
        return child;
    }
    insertBefore(child, reference) {
        if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(node => node !== child);
        const index = reference ? this.children.indexOf(reference) : -1;
        child.parentNode = this;
        if (index < 0) this.children.push(child); else this.children.splice(index, 0, child);
        return child;
    }
    contains(target) {
        return this === target || this.children.some(child => child.contains(target));
    }
    querySelector(selector) {
        for (const child of this.children) {
            if (child.matches(selector)) return child;
            const nested = child.querySelector(selector);
            if (nested) return nested;
        }
        return null;
    }
    matches(selector) {
        if (selector === '[data-v2group="community"]') return this.dataset.v2group === 'community';
        if (selector === '[data-v2go]') return Object.hasOwn(this.dataset, 'v2go');
        if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
        return false;
    }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] || null; }
    focus() { this.ownerDocument.activeElement = this; }
}

function makeHarness(width) {
    const doc = {
        activeElement: null,
        listeners: {},
        addEventListener(type, listener) { this.listeners[type] = listener; }
    };
    const body = new FakeElement('body');
    body.ownerDocument = doc;
    doc.body = body;
    doc.activeElement = body;

    const navHost = new FakeElement('navHost');
    navHost.ownerDocument = doc;
    navHost.appendChild(new FakeElement('studyGroup'));
    const communityGroup = new FakeElement('communityGroup', { dataset: { v2group: 'community' } });
    communityGroup.ownerDocument = doc;
    const communityIds = ['league', 'activity', 'messages', 'notes'];
    const routeNodes = communityIds.map(id => {
        const node = new FakeElement(id, { dataset: { v2go: id }, classes: ['v2-nav-item'] });
        node.ownerDocument = doc;
        communityGroup.appendChild(node);
        return node;
    });
    navHost.appendChild(communityGroup);

    const communityControl = new FakeElement('communityControl');
    communityControl.ownerDocument = doc;
    const communityButton = new FakeElement('communityButton');
    communityButton.ownerDocument = doc;
    communityButton.setAttribute('aria-expanded', 'false');
    communityControl.appendChild(communityButton);
    const communityMenu = new FakeElement('communityMenu');
    communityMenu.ownerDocument = doc;
    communityMenu.hidden = true;
    communityControl.appendChild(communityMenu);
    const elements = {
        v2CommunityControl: communityControl,
        v2CommunityBtn: communityButton,
        v2CommunityMenu: communityMenu
    };
    const context = {
        navHost,
        document: doc,
        window: { innerWidth: width },
        $(id) { return elements[id] || null; },
        icon(name, cls) { return `<svg data-icon="${name}" class="${cls || ''}"></svg>`; }
    };
    vm.runInNewContext(communitySource, context, { filename: 'community-navigation.js' });
    return { doc, communityGroup, communityIds, routeNodes, communityControl, communityButton, communityMenu };
}

function makeDockChromeHarness(width) {
    const topBar = new FakeElement('topBar');
    const topBarInner = new FakeElement('topBarInner', { classes: ['v2-topbar-inner'] });
    const brand = new FakeElement('brand', { classes: ['v2-brand'] });
    const topRight = new FakeElement('topRight', { classes: ['v2-top-right'] });
    topBar.appendChild(topBarInner);
    topBarInner.appendChild(brand);
    topBarInner.appendChild(topRight);

    const navHost = new FakeElement('navHost');
    const communityControl = new FakeElement('communityControl');
    const engine = new FakeElement('engine');
    const dock = new FakeElement('dock');
    dock.appendChild(navHost);
    dock.appendChild(communityControl);
    dock.appendChild(engine);
    const elements = { v2TopBar: topBar, sidebar: dock, v2Engine: engine };
    let viewportWidth = width;
    const windowListeners = {};
    const context = {
        navHost,
        window: {
            get innerWidth() { return viewportWidth; },
            addEventListener(type, listener) { windowListeners[type] = listener; }
        },
        $(id) { return elements[id] || null; }
    };
    vm.runInNewContext(chromeSource, context, { filename: 'dock-chrome.js' });
    return {
        topBar, topBarInner, brand, topRight, navHost, communityControl, engine, dock,
        resize(nextWidth) { viewportWidth = nextWidth; windowListeners.resize(); }
    };
}

const chrome = makeDockChromeHarness(1440);
assert.equal(chrome.topBar.hidden, true, 'wide layout removes the separate top bar');
assert.strictEqual(chrome.brand.parentNode, chrome.dock, 'wide layout moves the brand into the dock');
assert.strictEqual(chrome.dock.children[0], chrome.brand, 'brand sits at the dock start');
assert.strictEqual(chrome.topRight.parentNode, chrome.dock, 'wide layout moves account actions into the dock');
assert.strictEqual(chrome.dock.children[3], chrome.topRight, 'actions sit after Study and Community navigation');
chrome.resize(1179);
assert.equal(chrome.topBar.hidden, false, 'compact layout restores the top bar');
assert.strictEqual(chrome.brand.parentNode, chrome.topBarInner, 'compact layout restores the brand');
assert.strictEqual(chrome.topRight.parentNode, chrome.topBarInner, 'compact layout restores account actions');
chrome.resize(1180);
assert.equal(chrome.topBar.hidden, true, 'wide dock activates at its CSS breakpoint');
assert.strictEqual(chrome.brand.parentNode, chrome.dock);

for (const width of [390, 768, 1440]) {
    const { doc, communityGroup, communityIds, routeNodes, communityControl, communityButton, communityMenu } = makeHarness(width);
    assert.strictEqual(communityMenu.children[0], communityGroup,
        `${width}px: the same Community group is moved into the menu`);
    assert.deepEqual(routeNodes.map(node => node.dataset.v2go), communityIds,
        `${width}px: all four Community routes remain present and in order`);
    assert.equal(communityMenu.hidden, true, `${width}px: menu starts closed`);
    assert.equal(communityButton.getAttribute('aria-expanded'), 'false');

    communityButton.listeners.click();
    assert.equal(communityMenu.hidden, false, `${width}px: Community button opens the menu`);
    assert.equal(communityButton.getAttribute('aria-expanded'), 'true');
    assert.equal(communityControl.classList.contains('is-open'), true);
    assert.strictEqual(doc.activeElement, routeNodes[0], 'opening moves focus to the first destination');

    doc.listeners.click({ target: routeNodes[0] });
    assert.equal(communityMenu.hidden, false, 'clicking inside the menu does not dismiss it');
    doc.listeners.keydown({ key: 'Escape' });
    assert.equal(communityMenu.hidden, true, 'Escape closes the menu');
    assert.equal(communityButton.getAttribute('aria-expanded'), 'false');
    assert.strictEqual(doc.activeElement, communityButton, 'Escape restores focus to the trigger');

    communityButton.listeners.click();
    const outside = new FakeElement('outside');
    doc.listeners.click({ target: outside });
    assert.equal(communityMenu.hidden, true, 'clicking outside closes the menu');
    assert.equal(communityButton.getAttribute('aria-expanded'), 'false');
}

assert.match(css, /#sidebar #v2Nav > \[data-v2group="community"\]\s*\{\s*display: none\b/,
    'the Community routes are hidden in the dock at every width');
assert.match(css, /\.v2-community-control[\s\S]{0,120}display: inline-flex;/,
    'the Community trigger is always visible');
// The ledger dock is a full-width ruled bar, not a floating pill.
assert.match(css, /#sidebar\.v2-navigation-dock\s*\{[\s\S]{0,600}?bottom: 0 !important/,
    'the dock sits on the bottom edge of the viewport');
assert.match(css, /#sidebar\.v2-navigation-dock\s*\{[\s\S]{0,900}?width: 100% !important/,
    'the dock spans the page, the way a footer rule does');
assert.match(css, /#sidebar\.v2-navigation-dock\s*\{[\s\S]{0,1200}?height: var\(--lz-dock-h\) !important/,
    'the dock has one fixed bar height');
assert.match(css, /#sidebar\.v2-navigation-dock\s*\{[\s\S]{0,1600}?border-radius: 0 !important/,
    'the dock carries no pill radius');
assert.match(css, /@media \(max-width: 700px\)/, 'phone dock layout is defined');
assert.match(css, /--sl-mobile-dock-reserve: calc\(var\(--lz-dock-h\) \+ env\(safe-area-inset-bottom\)\)/,
    'phone layout reserves the safe-area and fixed dock beneath the scrollport');
assert.match(css, /@media \(min-width: 701px\) and \(max-width: 1179px\)/,
    'tablet layout reserves a separate dock band');
assert.match(css, /height: calc\(100dvh - var\(--lz-dock-h\)\) !important;?/,
    'wide desktop scrollport ends above the dock');
assert.match(css, /@media \(min-width: 1180px\)/, 'wide combined-dock layout is defined');
assert.match(css, /#v2TopBar\[hidden\]\s*\{\s*display: none\b/,
    'the separate top bar is hidden after its controls move into the dock');
assert.match(css, /#v2CommunityMenu \.v2-nav-item\s*\{/, 'Community routes retain menu styling');
assert.match(html, /items: \['league', 'activity', 'messages', 'notes'\]/,
    'Leaderboard, Activity, Messages, and Notes are the Community destinations');
assert.match(html, /id="v2CommunityBtn"[^>]+aria-controls="v2CommunityMenu"[^>]+aria-expanded="false"/,
    'Community trigger exposes its controlled menu accessibly');

console.log('PASS: the wide desktop dock combines brand, routes, and actions; compact layouts remain responsive; Community menu works at every width.');
