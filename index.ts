/* eslint-disable @typescript-eslint/no-unsafe-type-assertion */
/* eslint-disable unicorn/no-null */
/* eslint-disable @typescript-eslint/no-restricted-types */

import { type StatementSync, DatabaseSync } from 'node:sqlite'

import expressSession from 'express-session'

export type SessionDatabaseRecord = {
  expiryMillis: number
  sessionId: string
  sessionJson: string
}

export type SqliteSessionStoreOptions = {
  /**
   * Interval in milliseconds for cleaning up expired sessions.
   */
  cleanupInterval?: number

  /**
   * Path to the SQLite database file.
   */
  databaseFilePath?: string

  /**
   * Time-to-live for session records in milliseconds.
   */
  ttl?: number
}

export const defaultDatabaseFilePath = './sessions.db'

export class SqliteSessionStore extends expressSession.Store {
  database: DatabaseSync

  ttl: number

  readonly #databaseStatements: {
    all: StatementSync
    cleanup: StatementSync
    clear: StatementSync
    destroy: StatementSync
    get: StatementSync
    length: StatementSync
    set: StatementSync
    touch: StatementSync
  }

  readonly #timer: NodeJS.Timeout

  constructor(options: SqliteSessionStoreOptions = {}) {
    super()

    this.database = new DatabaseSync(
      options.databaseFilePath ?? defaultDatabaseFilePath,
      {
        timeout: 10_000
      }
    )

    this.ttl = options.ttl ?? 86_400 * 1000 // Default: 24 hours in ms

    // Enable WAL mode for better concurrent read/write performance
    this.database.exec('PRAGMA journal_mode = WAL;')

    this.database.exec(/* sql */ `
      CREATE TABLE IF NOT EXISTS sessions (
        sessionId TEXT PRIMARY KEY,
        sessionJson TEXT NOT NULL,
        expiryMillis INTEGER NOT NULL
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_sessions_expired ON sessions (expiryMillis);
    `)

    // Pre-compile statements for performance
    this.#databaseStatements = {
      all: this.database.prepare(
        'SELECT sessionId, sessionJson FROM sessions WHERE expiryMillis > ?'
      ),
      cleanup: this.database.prepare(
        'DELETE FROM sessions WHERE expiryMillis <= ?'
      ),
      clear: this.database.prepare('DELETE FROM sessions'),
      destroy: this.database.prepare(
        'DELETE FROM sessions WHERE sessionId = ?'
      ),
      get: this.database.prepare(
        'SELECT sessionJson FROM sessions WHERE sessionId = ? AND expiryMillis > ?'
      ),
      length: this.database.prepare(
        'SELECT COUNT(*) AS count FROM sessions WHERE expiryMillis > ?'
      ),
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
      touch: this.database.prepare(
        'UPDATE sessions SET expiryMillis = ? WHERE sessionId = ?'
      )
    }

    // Periodically purge expired sessions (default: every 15 minutes)
    const cleanupInterval = options.cleanupInterval ?? 15 * 60 * 1000

    this.#timer = setInterval(() => {
      this.cleanup()
    }, cleanupInterval).unref()
  }

  all(
    callback?: (error: Error | null, sessions?: Record<string, any>) => void
  ) {
    try {
      const rows = this.#databaseStatements.all.all(
        Date.now()
      ) as unknown as Array<{
        sessionId: string
        sessionJson: string
      }>

      const sessions: Record<string, any> = {}

      for (const row of rows) {
        sessions[row.sessionId] = JSON.parse(row.sessionJson)
      }

      callback?.(null, sessions)
    } catch (error: unknown) {
      callback?.(error as Error)
    }
  }

  cleanup() {
    this.#databaseStatements.cleanup.run(Date.now())
  }

  clear(callback?: (error: Error | null) => void) {
    try {
      this.#databaseStatements.clear.run()
      callback?.(null)
    } catch (error: unknown) {
      callback?.(error as Error)
    }
  }

  close() {
    clearInterval(this.#timer)
    this.database.close()
  }

  destroy(sid, callback?: (error: Error | null) => void) {
    try {
      this.#databaseStatements.destroy.run(sid)
      callback?.(null)
    } catch (error: unknown) {
      callback?.(error as Error)
    }
  }

  get(sessionId, callback?: (error: Error | null, session?: any) => void) {
    try {
      const row = this.#databaseStatements.get.get(sessionId, Date.now()) as
        { sessionJson: string } | undefined
      callback?.(null, row === undefined ? null : JSON.parse(row.sessionJson))
    } catch (error: unknown) {
      callback?.(error as Error)
    }
  }

  length(callback?: (error: Error | null, count?: number) => void) {
    try {
      const row = this.#databaseStatements.length.get(Date.now()) as
        { count: number } | undefined

      callback?.(null, row?.count ?? 0)
    } catch (error: unknown) {
      callback?.(error as Error)
    }
  }

  set(
    sessionId: string,
    sessionJson: any,
    callback?: (error: Error | null) => void
  ) {
    try {
      this.#databaseStatements.set.run(
        sessionId,
        JSON.stringify(sessionJson),
        this.#getExpiration(sessionJson)
      )
      callback?.(null)
    } catch (error: unknown) {
      callback?.(error as Error)
    }
  }

  touch(
    sessionId: string,
    sessionJson: any,
    callback?: (error: Error | null) => void
  ) {
    try {
      this.#databaseStatements.touch.run(
        this.#getExpiration(sessionJson),
        sessionId
      )
      callback?.(null)
    } catch (error: unknown) {
      callback?.(error as Error)
    }
  }

  #getExpiration(session) {
    const maxAge = session?.cookie?.maxAge

    if (typeof maxAge === 'number') {
      return Date.now() + maxAge
    }

    const expires = session?.cookie?.expires

    return expires === undefined || expires === null
      ? Date.now() + this.ttl
      : new Date(expires).getTime()
  }
}
