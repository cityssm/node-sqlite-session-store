import { DatabaseSync } from 'node:sqlite';
import expressSession from 'express-session';
export type SessionDatabaseRecord = {
    expiryMillis: number;
    sessionId: string;
    sessionJson: string;
};
export type SqliteSessionStoreOptions = {
    /**
     * Interval in milliseconds for cleaning up expired sessions.
     */
    cleanupInterval?: number;
    /**
     * Path to the SQLite database file.
     */
    databaseFilePath?: string;
    /**
     * Time-to-live for session records in milliseconds.
     */
    ttl?: number;
};
export declare const defaultDatabaseFilePath = "./sessions.db";
export declare class SqliteSessionStore extends expressSession.Store {
    #private;
    database: DatabaseSync;
    ttl: number;
    constructor(options?: SqliteSessionStoreOptions);
    all(callback?: (error: Error | null, sessions?: Record<string, any>) => void): void;
    cleanup(): void;
    clear(callback?: (error: Error | null) => void): void;
    close(): void;
    destroy(sid: any, callback?: (error: Error | null) => void): void;
    get(sessionId: any, callback?: (error: Error | null, session?: any) => void): void;
    length(callback?: (error: Error | null, count?: number) => void): void;
    set(sessionId: string, sessionJson: any, callback?: (error: Error | null) => void): void;
    touch(sessionId: string, sessionJson: any, callback?: (error: Error | null) => void): void;
}
