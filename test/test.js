/* eslint-disable max-lines */
/* eslint-disable unicorn/max-nested-calls */
/* eslint-disable runtime-cleanup/no-floating-timers */
/* eslint-disable unicorn/no-null */
/* eslint-disable node-test/no-constant-assertion */
/* eslint-disable node-test/no-async-describe */
import { existsSync, unlinkSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import { defaultDatabaseFilePath, SqliteSessionStore } from '../index.js';
function differenceInSeconds(date1, date2) {
    return Math.floor((date1.getTime() - date2.getTime()) / 1000);
}
await describe('SqliteSessionStore', async () => {
    const testDatabaseFilePath = './test/test.db';
    let store;
    function cleanupStore() {
        try {
            store?.close();
            store = undefined;
        }
        catch { }
    }
    function cleanupDatabases() {
        try {
            if (existsSync(testDatabaseFilePath)) {
                unlinkSync(testDatabaseFilePath);
            }
        }
        catch { }
        try {
            if (existsSync(defaultDatabaseFilePath)) {
                unlinkSync(defaultDatabaseFilePath);
            }
        }
        catch { }
    }
    afterEach(() => {
        cleanupStore();
        cleanupDatabases();
    });
    await it("should run interface methods safely when `cb` isn't present", (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        store.all();
        store.destroy('non-existent');
        store.clear();
        store.length();
        store.get('non-existent');
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 2000 }, name: 'sample name' };
        store.set(sessionId, sessionJson);
        store.touch(sessionId, sessionJson);
        t.assert.ok(true);
    });
    await it('should initialize a store correctly', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const [sessionId, sessionJson, expire] = store.database
            .prepare('PRAGMA table_info (sessions)')
            .all();
        t.assert.strictEqual(sessionId.name, 'sessionId');
        t.assert.strictEqual(sessionId.type, 'TEXT');
        t.assert.strictEqual(sessionJson.name, 'sessionJson');
        t.assert.strictEqual(sessionJson.type, 'TEXT');
        t.assert.strictEqual(expire.name, 'expiryMillis');
        t.assert.strictEqual(expire.type, 'INTEGER');
    });
    await it('should allow initialization to be run twice without any errors', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        // eslint-disable-next-line sonarjs/no-unused-vars, sonarjs/no-dead-store
        const store2 = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const [sessionId, sessionJson, expiryMillis] = store.database
            .prepare('PRAGMA table_info (sessions)')
            .all();
        t.assert.strictEqual(sessionId.name, 'sessionId');
        t.assert.strictEqual(sessionId.type, 'TEXT');
        t.assert.strictEqual(sessionJson.name, 'sessionJson');
        t.assert.strictEqual(sessionJson.type, 'TEXT');
        t.assert.strictEqual(expiryMillis.name, 'expiryMillis');
        t.assert.strictEqual(expiryMillis.type, 'INTEGER');
    });
    await it('should initialize without options', (t) => {
        store = new SqliteSessionStore();
        t.assert.ok(store);
    });
    await it('should save a new session record', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 5000 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        const databaseSession = store.database
            .prepare('SELECT * FROM sessions WHERE sessionId = ?')
            .get(sessionId);
        t.assert.strictEqual(databaseSession.sessionJson, JSON.stringify(sessionJson));
        t.assert.strictEqual(databaseSession.sessionId, sessionId);
        const diff = differenceInSeconds(new Date(databaseSession.expiryMillis), new Date());
        t.assert.strictEqual(diff * 1000 >= sessionJson.cookie.maxAge - 1000, true);
    });
    await it('should overwrite an already-existing session', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 2000 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        const databaseSession = store.database
            .prepare('SELECT * FROM sessions WHERE sessionId = ?')
            .get(sessionId);
        t.assert.strictEqual(databaseSession.sessionJson, JSON.stringify(sessionJson));
        t.assert.strictEqual(databaseSession.sessionId, sessionId);
        const sessionJson2 = { cookie: { maxAge: 5000 }, name: 'replaced name' };
        store.set(sessionId, sessionJson2, (error) => {
            t.assert.ok(!error);
        });
        const databaseSession2 = store.database
            .prepare('SELECT * FROM sessions WHERE sessionId = ?')
            .get(sessionId);
        t.assert.strictEqual(databaseSession2.sessionJson, JSON.stringify(sessionJson2));
        t.assert.strictEqual(databaseSession2.sessionId, sessionId);
    });
    await it('should save a session with a missing maxAge too', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: {}, name: 'sample name' };
        const oneDayAge = 86_400;
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        const databaseSession = store.database
            .prepare('SELECT * FROM sessions WHERE sessionId = ?')
            .get(sessionId);
        t.assert.strictEqual(databaseSession.sessionJson, JSON.stringify(sessionJson));
        t.assert.strictEqual(databaseSession.sessionId, sessionId);
        t.assert.ok(differenceInSeconds(new Date(databaseSession.expiryMillis), new Date()) >=
            oneDayAge - 5);
    });
    await it('should return null when no session was found', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        store.get('non-existent', (error, responseSession) => {
            t.assert.ok(!error);
            t.assert.strictEqual(responseSession, null);
        });
    });
    await it('should ignore an expired session when trying to get a session', async (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        // NOTE: Session expires immediately with maxAge being 1 second.
        const sessionJson = { cookie: { maxAge: 1 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        // NOTE: Wait 2 sec to make sure that session is expired.
        await new Promise((resolve) => {
            setTimeout(resolve, 2000);
        });
        store.get(sessionId, (error, responseSession) => {
            t.assert.ok(!error);
            t.assert.strictEqual(responseSession, null);
        });
    });
    await it('should retrieve an active session when calling get', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 100 * 1000 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        store.get(sessionId, (error, databaseSession) => {
            t.assert.ok(!error);
            t.assert.deepStrictEqual(sessionJson, databaseSession);
        });
    });
    await it('should destroy a session', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 100 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        store.destroy(sessionId, (error) => {
            t.assert.ok(!error);
        });
        const { numOfSessions } = store.database
            .prepare('SELECT COUNT(*) AS numOfSessions FROM sessions')
            .get();
        t.assert.strictEqual(numOfSessions, 0);
    });
    await it('should destroy a non-existent session without throwing an error too', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        store.destroy(sessionId, (error) => {
            t.assert.ok(!error);
        });
    });
    await it('should count all sessions correctly', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        store.length((error, count) => {
            t.assert.strictEqual(typeof count, 'number');
            t.assert.strictEqual(count, 0);
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 100 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        store.length((error, count) => {
            t.assert.strictEqual(typeof count, 'number');
            t.assert.strictEqual(count, 1);
        });
    });
    await it('should clear all sessions', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionId2 = '456';
        const sessionJson = { cookie: { maxAge: 100 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        store.set(sessionId2, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        store.length((error, count) => {
            t.assert.strictEqual(count, 2);
        });
        store.clear((error) => {
            t.assert.ok(!error);
        });
        store.length((error, count) => {
            t.assert.strictEqual(count, 0);
        });
    });
    await it('should touch a session when expires key is present', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 100 * 1000 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        const newExpires = new Date(Date.now() + 1337 * 60 * 1000).toISOString();
        const sessionJson2 = {
            cookie: { expires: newExpires },
            name: 'sample name'
        };
        store.touch(sessionId, sessionJson2, (error) => {
            t.assert.ok(!error);
        });
        const sessionRecord = store.database
            .prepare('SELECT expiryMillis FROM sessions WHERE sessionId = ?')
            .get(sessionId);
        t.assert.ok(sessionRecord);
        t.assert.strictEqual(new Date(sessionRecord.expiryMillis).toISOString(), newExpires);
    });
    await it('should ignore an inactive session when touching', async (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 1 * 1000 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        // NOTE: Wait 2 sec to make sure that session is expired.
        await new Promise((resolve) => {
            setTimeout(resolve, 2000);
        });
        const newExpires = new Date(Date.now() + 1337 * 1000).toISOString();
        const sessionJson2 = {
            cookie: { expires: newExpires },
            name: 'sample name'
        };
        store.touch(sessionId, sessionJson2, (error) => {
            t.assert.ok(!error);
        });
        const sessionRecord = store.database
            .prepare('SELECT expiryMillis FROM sessions WHERE sessionId = ?')
            .get(sessionId);
        t.assert.ok(sessionRecord);
        t.assert.ok(differenceInSeconds(new Date(), new Date(sessionRecord.expiryMillis)) < 5);
    });
    await it('should use a default TTL if `expires` is omitted from cookie', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        const sessionJson = { cookie: { maxAge: 100 * 1000 }, name: 'sample name' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        const sessionJson2 = { cookie: {}, name: 'sample name' };
        store.touch(sessionId, sessionJson2, (error) => {
            t.assert.ok(!error);
        });
        const sessionRecord = store.database
            .prepare('SELECT expiryMillis FROM sessions WHERE sessionId = ?')
            .get(sessionId);
        t.assert.ok(sessionRecord);
        t.assert.ok(Math.abs(differenceInSeconds(new Date(sessionRecord.expiryMillis), new Date(Date.now() + 86_400 * 1000))) < 5);
    });
    await it('should delete an expired session by continuously deleting expired sessions', async (t) => {
        store = new SqliteSessionStore({
            cleanupInterval: 3000,
            databaseFilePath: testDatabaseFilePath
        });
        const sessionId = '123';
        // NOTE: Session expires immediately with maxAge being 1 second.
        const sessionJson = { cookie: { maxAge: 1 * 1000 }, name: 'instant expire' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(!error);
        });
        const sessionId2 = '456';
        const sessionJson2 = { cookie: { maxAge: 100 * 1000 }, name: 'long expire' };
        store.set(sessionId2, sessionJson2, (error) => {
            t.assert.ok(!error);
        });
        // NOTE: Wait to make sure that first session is expired.
        await new Promise((resolve) => {
            setTimeout(resolve, 4000);
        });
        store.get(sessionId, (error, responseSession) => {
            t.assert.ok(!error);
            t.assert.strictEqual(responseSession, null);
        });
        store.get(sessionId2, (error, responseSession) => {
            t.assert.ok(!error);
            t.assert.deepStrictEqual(sessionJson2, responseSession);
        });
    });
    await it('should throw when table is deleted and all methods are invoked', (t) => {
        store = new SqliteSessionStore({
            databaseFilePath: testDatabaseFilePath,
            cleanupInterval: 3000
        });
        store.database.prepare('DROP TABLE sessions').run();
        const sessionId = '123';
        // NOTE: Session expires immediately with maxAge being 1 second.
        const sessionJson = { cookie: { maxAge: 1 }, name: 'instant expire' };
        store.set(sessionId, sessionJson, (error) => {
            t.assert.ok(error);
        });
        store.get(sessionId, (error, responseSession) => {
            t.assert.ok(error);
        });
        store.touch(sessionId, null, (error) => {
            t.assert.ok(error);
        });
        store.clear((error) => {
            t.assert.ok(error);
        });
        store.length((error, responseData) => {
            t.assert.ok(error);
        });
        store.destroy(sessionId, (error) => {
            t.assert.ok(error);
        });
    });
});
