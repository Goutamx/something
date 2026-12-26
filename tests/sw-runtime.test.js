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

const source = fs.readFileSync(path.resolve(__dirname, '..', 'sw.js'), 'utf8');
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
    assert.deepEqual(Array.from(store.keys()), ['studyleague-v66']);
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
    const shellAssets = store.get('studyleague-v66');
    assert.ok(shellAssets.has('./ios.css'), 'offline shell must precache the mobile UI stylesheet');
    assert.ok(shellAssets.has('./desktop-glass.css'), 'offline shell must precache the desktop UI stylesheet');
    assert.ok(shellAssets.has('./navigation.css'), 'offline shell must precache the responsive navigation stylesheet');
    assert.ok(shellAssets.has('./targeted-glass.css'), 'offline shell must precache the targeted glass stylesheet');
    assert.ok(shellAssets.has('./sitewide-glass.css'), 'offline shell must precache the site-wide glass stylesheet');
    assert.ok(shellAssets.has('./liquid-glass.css'), 'offline shell must precache the unified Liquid Glass stylesheet');
    assert.ok(shellAssets.has('./liquidglass-init.js'), 'offline shell must precache the WebGL glass initializer');
    assert.ok(shellAssets.has('./vendor/ybouane-liquidglass-1.0.3.js'), 'offline shell must precache the pinned glass bundle');
    assert.ok(shellAssets.has('./vendor/LIQUIDGLASS-LICENSE.txt'), 'offline shell must precache the upstream license');
    assert.ok(shellAssets.has('./vendor/THIRD-PARTY-NOTICES.txt'), 'offline shell must precache bundled third-party notices');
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
    const appCache = store.get('studyleague-v66');
    assert.equal(appCache.get('./index.html').label, 'fresh-page', 'successful navigation refreshes the app shell');

    fetchImpl = () => Promise.reject(new Error('offline'));
    const offlineNavigation = await fetchFromWorker({ url: 'https://study.test/another-route', mode: 'navigate' });
    assert.equal((await offlineNavigation).label, 'fresh-page', 'offline navigation falls back to cached index.html');

    console.log('PASS: install/activate, version bypass, same-origin navigation cache/fallback, and no cross-origin or non-GET interception.');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
