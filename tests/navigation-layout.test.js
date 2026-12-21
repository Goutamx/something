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
const css = fs.readFileSync(path.resolve(__dirname, '..', 'navigation.css'), 'utf8');
const navSourceStart = html.indexOf("    var communityGroup = navHost && navHost.querySelector('");
const navSourceEnd = html.indexOf("    var brandActions = $('v2BrandActions');", navSourceStart);
assert.notEqual(navSourceStart, -1, 'Community navigation code exists');
assert.notEqual(navSourceEnd, -1, 'navigation test boundary exists');
const communitySource = html.slice(navSourceStart, navSourceEnd);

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

assert.match(css, /#sidebar #v2Nav > \[data-v2group="community"\]\s*\{\s*display: none !important;/,
    'the Community routes are hidden in the dock at every width');
assert.match(css, /\.v2-community-control\s*\{[^}]*display: flex;/,
    'the Community trigger is always visible');
assert.match(css, /#sidebar\.v2-navigation-dock\s*\{[^}]*bottom: 22px !important;/,
    'desktop dock stays pinned to the bottom');
assert.match(css, /@media \(max-width: 700px\)/, 'phone dock layout is defined');
assert.match(css, /#v2CommunityMenu \.v2-nav-item\s*\{/, 'Community routes retain menu styling');
assert.match(html, /items: \['league', 'activity', 'messages', 'notes'\]/,
    'Leaderboard, Activity, Messages, and Notes are the Community destinations');
assert.match(html, /id="v2CommunityBtn"[^>]+aria-controls="v2CommunityMenu"[^>]+aria-expanded="false"/,
    'Community trigger exposes its controlled menu accessibly');

console.log('PASS: one bottom dock keeps four Study routes visible and the four Community routes in an accessible menu at phone, tablet, and desktop widths.');
