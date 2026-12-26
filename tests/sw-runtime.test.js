/*
 * Small mocked service-worker routing test. It does not replace a real browser
 * install/offline test, but verifies the worker's request/cache decisions.
 * Run with: node tests/sw-runtime.test.js
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const source = read('sw.js');
const version = JSON.parse(read('version.json'));
const CACHE = version.sw;
const handlers = {};
const store = new Map();
const pendingWrites = [];
let skippedWaiting = false;
let claimed = false;
let fetchCalls = 0;
let fetchImpl = () => Promise.resolve(response('network'));

function response(label, ok = true) {
    return { label, ok, clone() { return response(label, ok); } };
}
function cacheKey(request) {
    if (typeof request === 'string') return request;
    const url = new URL(request.url);
    return url.pathname === '/' ? './' : './' + url.pathname.split('/').pop();
}
const caches = {
    open(name) {
        let entries = store.get(name);
        if (!entries) { entries = new Map(); store.set(name, entries); }
        return Promise.resolve({
            addAll(paths) {
                paths.forEach(p => entries.set(p, response(`precache:${p}`)));
                return Promise.resolve();
            },
            match(request) { return Promise.resolve(entries.get(cacheKey(request)) || null); },
            put(request, value) {
                entries.set(cacheKey(request), value);
                const done = Promise.resolve(); pendingWrites.push(done); return done;
            }
        });
    },
    keys() { return Promise.resolve(Array.from(store.keys())); },
    delete(name) { return Promise.resolve(store.delete(name)); },
    match(request) {
        const key = cacheKey(request);
        for (const entries of store.values()) if (entries.has(key)) return Promise.resolve(entries.get(key));
        return Promise.resolve(null);
    }
};
const self = {
    location: { origin: 'https://study.test' },
    clients: { claim() { claimed = true; return Promise.resolve(); } },
    skipWaiting() { skippedWaiting = true; return Promise.resolve(); },
    addEventListener(name, fn) { handlers[name] = fn; }
};
const context = {
    self, caches,
    fetch(request) { fetchCalls++; return fetchImpl(request); },
    URL, Promise
};
vm.runInNewContext(source, context, { filename: 'sw.js' });

async function runInstall() {
    let completion;
    handlers.install({ waitUntil(promise) { completion = promise; } });
    await completion;
    await Promise.all(pendingWrites);
    assert.equal(skippedWaiting, true);
}
async function runActivate() {
    store.set('old-cache', new Map());
    let completion;
    handlers.activate({ waitUntil(promise) { completion = promise; } });
    await completion;
    assert.equal(claimed, true);
    assert.deepEqual(Array.from(store.keys()), [CACHE]);
}
async function fetchFromWorker({ url, method = 'GET', mode = 'cors' }) {
    let result;
    const event = {
        request: { url, method, mode },
        respondWith(promise) { result = promise; }
    };
    handlers.fetch(event);
    return result;
}

(async function main() {
    await runInstall();
    const shellAssets = store.get(CACHE);
    assert.ok(shellAssets, 'the offline shell cache is created under the versioned name');
    // The 9.0 design system is five ordered layers; every one must be offline.
    for (const sheet of ['./ui/tokens.css', './ui/app-layout.css', './ui/surfaces.css',
                         './ui/components.css', './ui/screens.css']) {
        assert.ok(shellAssets.has(sheet), 'offline shell must precache ' + sheet);
    }
    assert.ok(shellAssets.has('./index.html'), 'offline shell must precache the app shell');
    // The removed WebGL/legacy glass stack must not linger in the precache.
    for (const gone of ['./liquid-glass.css', './liquidglass-init.js', './ios.css',
                        './sitewide-glass.css', './vendor/ybouane-liquidglass-1.0.3.js']) {
        assert.ok(!shellAssets.has(gone), 'offline shell must not precache removed asset ' + gone);
    }
    await runActivate();

    const versionCalls = fetchCalls;
    fetchImpl = () => Promise.resolve(response('fresh-version'));
    const version = await fetchFromWorker({ url: 'https://study.test/version.json', mode: 'cors' });
    assert.equal((await version).label, 'fresh-version');
    assert.equal(fetchCalls, versionCalls + 1, 'version.json must bypass caches');

    const callsBeforeExternal = fetchCalls;
    const external = await fetchFromWorker({ url: 'https://firestore.googleapis.com/v1/projects/x' });
    assert.equal(external, undefined, 'cross-origin requests are left to the browser');
    assert.equal(fetchCalls, callsBeforeExternal, 'worker must not intercept Firebase requests');
    const post = await fetchFromWorker({ url: 'https://study.test/write', method: 'POST' });
    assert.equal(post, undefined, 'non-GET requests are not cached');

    fetchImpl = () => Promise.resolve(response('fresh-page'));
    const navigation = await fetchFromWorker({ url: 'https://study.test/', mode: 'navigate' });
    assert.equal((await navigation).label, 'fresh-page');
    await Promise.all(pendingWrites);
    const appCache = store.get(CACHE);
    assert.equal(appCache.get('./index.html').label, 'fresh-page', 'successful navigation refreshes the app shell');

    fetchImpl = () => Promise.reject(new Error('offline'));
    const offlineNavigation = await fetchFromWorker({ url: 'https://study.test/another-route', mode: 'navigate' });
    assert.equal((await offlineNavigation).label, 'fresh-page', 'offline navigation falls back to cached index.html');

    console.log('PASS: install/activate, version bypass, same-origin navigation cache/fallback, and no cross-origin or non-GET interception.');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
