/* eslint-disable @typescript-eslint/no-unsafe-type-assertion */
/* eslint-disable unicorn/no-null */
/* eslint-disable @typescript-eslint/no-restricted-types */
import { DatabaseSync } from 'node:sqlite';
import expressSession from 'express-session';
export const defaultDatabaseFilePath = './sessions.db';
export class SqliteSessionStore extends expressSession.Store {
    database;
    ttl;
    #databaseStatements;
    #timer;
    constructor(options = {}) {
        super();
        this.database = new DatabaseSync(options.databaseFilePath ?? defaultDatabaseFilePath, {
            timeout: 10_000
        });
        this.ttl = options.ttl ?? 86_400 * 1000; // Default: 24 hours in ms
        // Enable WAL mode for better concurrent read/write performance
        this.database.exec('PRAGMA journal_mode = WAL;');
        this.database.exec(/* sql */ `
      CREATE TABLE IF NOT EXISTS sessions (
        sessionId TEXT PRIMARY KEY,
        sessionJson TEXT NOT NULL,
        expiryMillis INTEGER NOT NULL
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_sessions_expired ON sessions (expiryMillis);
    `);
        // Pre-compile statements for performance
        this.#databaseStatements = {
            all: this.database.prepare('SELECT sessionId, sessionJson FROM sessions WHERE expiryMillis > ?'),
            cleanup: this.database.prepare('DELETE FROM sessions WHERE expiryMillis <= ?'),
            clear: this.database.prepare('DELETE FROM sessions'),
            destroy: this.database.prepare('DELETE FROM sessions WHERE sessionId = ?'),
            get: this.database.prepare('SELECT sessionJson FROM sessions WHERE sessionId = ? AND expiryMillis > ?'),
            length: this.database.prepare('SELECT COUNT(*) AS count FROM sessions WHERE expiryMillis > ?'),
            set: this.database.prepare(/* sql */ `
        INSERT INTO
          sessions (sessionId, sessionJson, expiryMillis)
        VALUES
          (?, ?, ?)
        ON CONFLICT (sessionId) DO UPDATE
        SET
          sessionJson = excluded.sessionJson,
          expiryMillis = excluded.expiryMillis
      `),
            touch: this.database.prepare('UPDATE sessions SET expiryMillis = ? WHERE sessionId = ?')
        };
        // Periodically purge expired sessions (default: every 15 minutes)
        const cleanupInterval = options.cleanupInterval ?? 15 * 60 * 1000;
        this.#timer = setInterval(() => {
            this.cleanup();
        }, cleanupInterval).unref();
    }
    all(callback) {
        try {
            const rows = this.#databaseStatements.all.all(Date.now());
            const sessions = {};
            for (const row of rows) {
                sessions[row.sessionId] = JSON.parse(row.sessionJson);
            }
            callback?.(null, sessions);
        }
        catch (error) {
            callback?.(error);
        }
    }
    cleanup() {
        this.#databaseStatements.cleanup.run(Date.now());
    }
    clear(callback) {
        try {
            this.#databaseStatements.clear.run();
            callback?.(null);
        }
        catch (error) {
            callback?.(error);
        }
    }
    close() {
        clearInterval(this.#timer);
        this.database.close();
    }
    destroy(sid, callback) {
        try {
            this.#databaseStatements.destroy.run(sid);
            callback?.(null);
        }
        catch (error) {
            callback?.(error);
        }
    }
    get(sessionId, callback) {
        try {
            const row = this.#databaseStatements.get.get(sessionId, Date.now());
            callback?.(null, row === undefined ? null : JSON.parse(row.sessionJson));
        }
        catch (error) {
            callback?.(error);
        }
    }
    length(callback) {
        try {
            const row = this.#databaseStatements.length.get(Date.now());
            callback?.(null, row?.count ?? 0);
        }
        catch (error) {
            callback?.(error);
        }
    }
    set(sessionId, sessionJson, callback) {
        try {
            this.#databaseStatements.set.run(sessionId, JSON.stringify(sessionJson), this.#getExpiration(sessionJson));
            callback?.(null);
        }
        catch (error) {
            callback?.(error);
        }
    }
    touch(sessionId, sessionJson, callback) {
        try {
            this.#databaseStatements.touch.run(this.#getExpiration(sessionJson), sessionId);
            callback?.(null);
        }
        catch (error) {
            callback?.(error);
        }
    }
    #getExpiration(session) {
        const maxAge = session?.cookie?.maxAge;
        if (typeof maxAge === 'number') {
            return Date.now() + maxAge;
        }
        const expires = session?.cookie?.expires;
        return expires === undefined || expires === null
            ? Date.now() + this.ttl
            : new Date(expires).getTime();
    }
}
