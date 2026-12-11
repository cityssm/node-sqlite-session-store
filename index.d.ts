import { DatabaseSync } from 'node:sqlite';
import session from 'express-session';
export type SessionRecord = {
    sessionId: string;
    sessionJson: string;
    expiryMillis: number;
};
export type SqliteSessionStoreOptions = {
    cleanupInterval?: number;
    databaseFilePath?: string;
    ttl?: number;
};
export declare class SqliteSessionStore extends session.Store {
    #private;
    database: DatabaseSync;
    ttl: number;
    constructor(options?: SqliteSessionStoreOptions);
    all(callback?: (error: Error | null, sessions?: Record<string, any>) => void): void;
    cleanup(): void;
    clear(callback?: (error: Error | null) => void): void;
    close(): void;
    destroy(sid: any, callback?: (error: Error | null) => void): void;
    get(sid: any, callback?: (error: Error | null, session?: any) => void): void;
    length(callback?: (error: Error | null, count?: number) => void): void;
    set(sessionId: string, sessionJson: any, callback?: (error: Error | null) => void): void;
    touch(sessionId: string, sess: any, callback?: (error: Error | null) => void): void;
}
