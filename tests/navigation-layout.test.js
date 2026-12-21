/*
 * Responsive navigation contract test. Exercises the production resize/menu
 * logic with a tiny DOM mock; the menu relocates the existing route buttons,
 * rather than creating replacement routes or duplicate navigation controls.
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
assert.notEqual(navSourceStart, -1, 'responsive Community navigation code exists');
assert.notEqual(navSourceEnd, -1, 'responsive navigation test boundary exists');
const responsiveSource = html.slice(navSourceStart, navSourceEnd);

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
    constructor(name, { selector = '', dataset = {}, classes = [] } = {}) {
        this.name = name;
        this.selector = selector;
        this.dataset = dataset;
        this.children = [];
        this.parentNode = null;
        this.classList = new FakeClassList(classes);
        this.attributes = {};
        this.listeners = {};
        this.hidden = false;
        this.innerHTML = '';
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
        if (selector === '[data-v2go]') return this.dataset.v2go !== undefined;
        if (selector === '.v2-nav-item.is-active') return this.classList.contains('v2-nav-item') && this.classList.contains('is-active');
        if (selector === '.v2-nav-item') return this.classList.contains('v2-nav-item');
        return false;
    }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] || null; }
    focus() { this.ownerDocument.activeElement = this; }
}

const doc = {
    activeElement: null,
    listeners: {},
    body: null,
    addEventListener(type, listener) { this.listeners[type] = listener; }
};
const body = new FakeElement('body');
body.ownerDocument = doc;
body.classList = new FakeClassList();
doc.body = body;
doc.activeElement = body;

const navHost = new FakeElement('navHost');
navHost.ownerDocument = doc;
const studyGroup = new FakeElement('studyGroup');
studyGroup.ownerDocument = doc;
navHost.appendChild(studyGroup);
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
let viewportWidth = 390;
const windowListeners = {};
const context = {
    navHost,
    document: doc,
    window: {
        get innerWidth() { return viewportWidth; },
        matchMedia() { return { matches: viewportWidth <= 1050 }; },
        addEventListener(type, listener) { windowListeners[type] = listener; }
    },
    $(id) { return elements[id] || null; },
    icon(name, cls) { return `<svg data-icon="${name}" class="${cls || ''}"></svg>`; }
};
vm.runInNewContext(responsiveSource, context, { filename: 'responsive-navigation.js' });

const movedGroup = context.communityGroup;
assert.strictEqual(movedGroup, communityGroup, 'the original Community group is reused');
assert.strictEqual(communityMenu.children[0], communityGroup, 'narrow layout moves the existing group into the menu');
assert.deepEqual(communityIds, routeNodes.map(node => node.dataset.v2go));
assert.equal(communityMenu.hidden, true, 'menu starts closed');
assert.equal(communityButton.getAttribute('aria-expanded'), 'false');
assert.equal(body.classList.contains('v2-community-compact'), true);

communityButton.listeners.click();
assert.equal(communityMenu.hidden, false, 'Community button opens the menu');
assert.equal(communityButton.getAttribute('aria-expanded'), 'true');
assert.strictEqual(doc.activeElement, routeNodes[0], 'opening moves focus to the first destination');

doc.listeners.keydown({ key: 'Escape' });
assert.equal(communityMenu.hidden, true, 'Escape closes the menu');
assert.strictEqual(doc.activeElement, communityButton, 'Escape restores focus to the trigger');

viewportWidth = 1200;
windowListeners.resize();
assert.strictEqual(communityGroup.parentNode, navHost, 'wide layout returns the same group to the full dock');
assert.equal(communityMenu.hidden, true);
assert.equal(body.classList.contains('v2-community-compact'), false);

viewportWidth = 900;
windowListeners.resize();
assert.strictEqual(communityMenu.children[0], communityGroup, 'resizing narrow relocates the original group again');
assert.deepEqual(routeNodes.map(node => node.dataset.v2go), communityIds, 'all four original destinations remain present');
assert.match(css, /@media \(max-width: 1050px\)/, 'CSS compact breakpoint matches the router breakpoint');
assert.match(css, /@media \(max-width: 700px\)/, 'phone dock layout is defined');
assert.match(html, /data-v2go="activity"|items: \['league', 'activity', 'messages', 'notes'\]/, 'existing Activity route remains wired');

console.log('PASS: responsive navigation reuses all Community route buttons, maintains expanded state, and moves focus safely.');
