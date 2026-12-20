/*
 * Focused privacy-sync contract tests for the inline app code.
 * Run with: node tests/privacy-sync.test.js
 *
 * These tests execute the actual sync/member-create functions with a tiny
 * Firestore mock. They are not a substitute for Firebase Rules Emulator tests.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');

function between(start, end) {
    const from = html.indexOf(start);
    assert.notEqual(from, -1, `missing source marker: ${start}`);
    const to = html.indexOf(end, from + start.length);
    assert.notEqual(to, -1, `missing end marker: ${end}`);
    return html.slice(from, to);
}

const syncSource = between('    function syncNow() {', '    window.__slSyncLeagueNow');
const memberPayloadSource = between('    function memberProfilePayload(pr, uid) {', '    function ensureSignedIn()');

function makeLocalStorage(seed = {}) {
    const data = new Map(Object.entries(seed));
    return {
        data,
        getItem(key) { return data.has(key) ? data.get(key) : null; },
        setItem(key, value) { data.set(key, String(value)); },
        removeItem(key) { data.delete(key); }
    };
}

function memberRuleFields() {
    const from = rules.indexOf('    function validMemberRow() {');
    const to = rules.indexOf('    function ownMemberRow(', from);
    assert.notEqual(from, -1, 'validMemberRow rule is present');
    assert.notEqual(to, -1, 'ownMemberRow rule is present');
    const body = rules.slice(from, to);
    const match = body.match(/request\.resource\.data\.keys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/);
    assert.ok(match, 'member row has an explicit allowlist');
    return new Set(Array.from(match[1].matchAll(/'([^']+)'/g), item => item[1]));
}

function makeSyncHarness({
    prefs = {}, stats = null, remote = {}, stored = {}, uid = 'google-user-1', code = 'ABCD2345',
    name = 'A Student', emoji = '📚'
} = {}) {
    let row = remote;
    const writes = [];
    const localStorage = makeLocalStorage(stored);
    const memberRef = {
        get() {
            return Promise.resolve({ exists: true, data: () => row });
        },
        set(payload, ...options) {
            writes.push([payload, ...options]);
            row = payload;
            return Promise.resolve();
        }
    };
    const db = {
        collection(collectionName) {
            assert.equal(collectionName, 'leagues');
            return {
                doc(leagueCode) {
                    assert.equal(leagueCode, code);
                    return {
                        collection(subcollectionName) {
                            assert.equal(subcollectionName, 'members');
                            return { doc(memberUid) { assert.equal(memberUid, uid); return memberRef; } };
                        }
                    };
                }
            };
        }
    };
    const context = {
        membershipLeaving: false,
        db,
        currentUser: { uid },
        myCode: () => code,
        profile: () => ({ name, emoji }),
        currentPrivacyPrefs: () => Object.assign({
            shareProgress: false,
            shareActivity: false,
            sharePresence: false,
            shareFocusChapter: false,
            showFocusOnLeaderboard: false,
            inboxAlerts: false
        }, prefs),
        computeMyStats: () => stats,
        localStorage,
        firebase: { firestore: { FieldValue: { serverTimestamp: () => ({ __field: 'serverTimestamp' }) } } },
        navigator: { onLine: true },
        setStatus() {},
        lastSyncHash: ''
    };
    const syncNow = vm.runInNewContext(`${syncSource}\nsyncNow;`, context);
    return { syncNow, writes, localStorage, getRow: () => row };
}

function makeMemberPayload(pr, uid, prefs) {
    const context = {
        currentPrivacyPrefs: () => prefs,
        firebase: { firestore: { FieldValue: { serverTimestamp: () => ({ __field: 'serverTimestamp' }) } } }
    };
    const createPayload = vm.runInNewContext(`${memberPayloadSource}\nmemberProfilePayload;`, context);
    return createPayload(pr, uid);
}

function validateMemberShape(payload) {
    const allowed = memberRuleFields();
    for (const key of Object.keys(payload)) assert.ok(allowed.has(key), `member field ${key} must be allowed by rules`);
    assert.equal(payload.privacyVersion, 1);
    assert.equal(payload.authProvider, 'google');
    assert.equal(typeof payload.uid, 'string');
    assert.ok(payload.displayName.length >= 1 && payload.displayName.length <= 30);
    assert.ok(payload.emoji.length >= 1 && payload.emoji.length <= 16);
    for (const key of ['shareProgress', 'shareActivity', 'sharePresence', 'shareFocusChapter',
        'showFocusOnLeaderboard', 'inboxAlerts', 'focusHidden']) {
        assert.equal(typeof payload[key], 'boolean', `${key} must be a boolean`);
    }
    const progressLimits = {
        xp: 1e9, percent: 100, tasksCompleted: 1e7, tasksTotal: 1e7,
        chaptersDone: 1e6, chaptersTotal: 1e6, focusWeekMin: 1e6, streak: 1e5
    };
    for (const [key, max] of Object.entries(progressLimits)) {
        if (Object.hasOwn(payload, key)) {
            assert.equal(typeof payload[key], 'number', `${key} must be numeric`);
            assert.ok(payload[key] >= 0 && payload[key] <= max, `${key} must satisfy the rules range`);
        }
    }
    const progressKeys = Object.keys(progressLimits).filter(key => Object.hasOwn(payload, key));
    if (progressKeys.length) assert.equal(payload.shareProgress, true);
    if (Object.hasOwn(payload, 'focusWeekMin')) {
        assert.equal(payload.showFocusOnLeaderboard, true);
        assert.equal(payload.focusHidden, false);
    }
    for (const key of ['lastSeen', 'presenceStatus', 'focusChapter']) {
        if (Object.hasOwn(payload, key)) assert.equal(payload.sharePresence, true);
    }
    if (Object.hasOwn(payload, 'focusChapter')) assert.equal(payload.shareFocusChapter, true);
    assert.deepEqual(payload.updatedAt, { __field: 'serverTimestamp' });
}

async function testPrivateReplacementClearsLegacyFields() {
    const harness = makeSyncHarness({
        prefs: { shareActivity: true },
        remote: {
            uid: 'google-user-1', privacyVersion: 0, authProvider: 'legacy',
            displayName: 'Old name', email: 'private@example.invalid', focusTodayMin: 91,
            focusWeekMin: 400, dailyGoal: 120, oldPrivateField: 'remove me'
        }
    });
    assert.equal(await harness.syncNow(), true);
    assert.equal(harness.writes.length, 1);
    assert.equal(harness.writes[0].length, 1, 'sync must replace the document, never merge');
    const payload = harness.getRow();
    validateMemberShape(payload);
    assert.equal(payload.shareActivity, true);
    for (const key of ['email', 'focusTodayMin', 'dailyGoal', 'oldPrivateField', 'focusWeekMin']) {
        assert.equal(Object.hasOwn(payload, key), false, `${key} must be removed when not consented`);
    }
}

async function testProgressAndFocusAreIndependentlyGated() {
    const stats = {
        xp: 25, percent: 40, tasksCompleted: 4, tasksTotal: 10,
        chaptersDone: 2, chaptersTotal: 5, focusTodayMin: 99,
        focusWeekMin: 75, streak: 3
    };
    const privateFocus = makeSyncHarness({
        prefs: { shareProgress: true, showFocusOnLeaderboard: false }, stats,
        remote: { privacyVersion: 1, authProvider: 'google', sharePresence: false }
    });
    assert.equal(await privateFocus.syncNow(), true);
    const withoutFocus = privateFocus.getRow();
    validateMemberShape(withoutFocus);
    for (const key of ['xp', 'percent', 'tasksCompleted', 'tasksTotal', 'chaptersDone', 'chaptersTotal', 'streak']) {
        assert.equal(withoutFocus[key], stats[key]);
    }
    assert.equal(Object.hasOwn(withoutFocus, 'focusWeekMin'), false);
    assert.equal(Object.hasOwn(withoutFocus, 'focusTodayMin'), false);

    const sharedFocus = makeSyncHarness({
        prefs: { shareProgress: true, showFocusOnLeaderboard: true }, stats,
        remote: { privacyVersion: 1, authProvider: 'google', sharePresence: false }
    });
    assert.equal(await sharedFocus.syncNow(), true);
    const withFocus = sharedFocus.getRow();
    validateMemberShape(withFocus);
    assert.equal(withFocus.focusWeekMin, 75);
    assert.equal(withFocus.focusHidden, false);
}

async function testFirstSyncPreservesRemoteProgressUntilExplicitUntick() {
    const remote = {
        uid: 'google-user-1', privacyVersion: 0, authProvider: 'legacy',
        xp: 80, percent: 60, tasksCompleted: 6, tasksTotal: 10,
        chaptersDone: 3, chaptersTotal: 5, focusWeekMin: 42, streak: 4,
        privateNote: 'must not survive replacement'
    };
    const zeroStats = {
        xp: 0, percent: 0, tasksCompleted: 0, tasksTotal: 10,
        chaptersDone: 0, chaptersTotal: 5, focusTodayMin: 8, focusWeekMin: 0, streak: 0
    };
    const firstSync = makeSyncHarness({
        prefs: { shareProgress: true, showFocusOnLeaderboard: true }, stats: zeroStats, remote
    });
    assert.equal(await firstSync.syncNow(), true);
    const preserved = firstSync.getRow();
    assert.equal(preserved.xp, 80);
    assert.equal(preserved.focusWeekMin, 42);
    assert.equal(Object.hasOwn(preserved, 'privateNote'), false);

    const afterUntick = makeSyncHarness({
        prefs: { shareProgress: true, showFocusOnLeaderboard: true }, stats: zeroStats, remote,
        stored: { slDidUntick: 'google-user-1' }
    });
    assert.equal(await afterUntick.syncNow(), true);
    const reset = afterUntick.getRow();
    assert.equal(reset.xp, 0);
    assert.equal(reset.percent, 0);
    assert.equal(reset.focusWeekMin, 0);
}

async function testPresenceRequiresContinuedConsent() {
    const stamp = { toMillis: () => 1234 };
    const remote = {
        privacyVersion: 1, authProvider: 'google', sharePresence: true,
        shareFocusChapter: true, lastSeen: stamp, presenceStatus: 'focusing',
        focusChapter: 'Biology'
    };
    const stillShared = makeSyncHarness({
        prefs: { sharePresence: true, shareFocusChapter: true }, remote
    });
    assert.equal(await stillShared.syncNow(), true);
    assert.equal(stillShared.getRow().lastSeen, stamp);
    assert.equal(stillShared.getRow().focusChapter, 'Biology');

    const previouslyPrivate = makeSyncHarness({
        prefs: { sharePresence: true, shareFocusChapter: true },
        remote: Object.assign({}, remote, { sharePresence: false })
    });
    assert.equal(await previouslyPrivate.syncNow(), true);
    assert.equal(Object.hasOwn(previouslyPrivate.getRow(), 'lastSeen'), false);
    assert.equal(Object.hasOwn(previouslyPrivate.getRow(), 'presenceStatus'), false);
    assert.equal(Object.hasOwn(previouslyPrivate.getRow(), 'focusChapter'), false);
}

function testCreatePayloadAndAuthRules() {
    const prefs = {
        shareProgress: false, shareActivity: true, sharePresence: false,
        shareFocusChapter: false, showFocusOnLeaderboard: false, inboxAlerts: false
    };
    const payload = makeMemberPayload({ name: 'N'.repeat(40), emoji: '⭐'.repeat(20) }, 'google-user-1', prefs);
    validateMemberShape(payload);
    assert.equal(payload.displayName.length, 30);
    assert.ok(payload.emoji.length <= 16);
    assert.equal(payload.shareActivity, true);

    assert.match(rules, /request\.auth\.token\.firebase\.sign_in_provider\s*==\s*'google\.com'/);
    assert.match(rules, /function ownMemberRow\(code, memberId\)/);
    assert.match(rules, /existsAfter\(leaguePath\(code\)\)/,
        'atomic league + first-member creation must still validate the parent league');
    assert.match(html, /new firebase\.auth\.GoogleAuthProvider\(\)/);
    assert.match(rules, /allow get: if signedIn\(\) && uid\(\) == userId;/,
        'profile document reads are owner-only');
    assert.match(rules, /allow get, list: if isMember\(code\) && resource\.data\.recipientUid == uid\(\);/,
        'notification reads require league membership and recipient ownership');
    assert.match(rules, /match \/appConfig\/\{configId\}[\s\S]*?allow get: if configId == 'global';/,
        'the public remote lock config remains readable without granting client writes');
    assert.match(rules, /match \/wipeConfig\/\{code\}[\s\S]*?allow get: if isMember\(code\);/,
        'league wipe controls are member-only');
}

(async function main() {
    await testPrivateReplacementClearsLegacyFields();
    await testProgressAndFocusAreIndependentlyGated();
    await testFirstSyncPreservesRemoteProgressUntilExplicitUntick();
    await testPresenceRequiresContinuedConsent();
    testCreatePayloadAndAuthRules();
    console.log('PASS: member replacement, progress/focus preferences, first-sync migration, presence consent, create payload, and Google-auth rule contracts.');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
