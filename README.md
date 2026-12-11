# @cityssm/sqlite-session-store

[![DeepSource](https://app.deepsource.com/gh/cityssm/node-sqlite-session-store.svg/?label=active+issues&show_trend=true&token=04o6E2mQEOPRe_Zpr_TLRxID)](https://app.deepsource.com/gh/cityssm/node-sqlite-session-store/)
[![codecov](https://codecov.io/gh/cityssm/node-sqlite-session-store/graph/badge.svg?token=2F9ULJ6ZA4)](https://codecov.io/gh/cityssm/node-sqlite-session-store)

A SQLite session store for `express-session` using the built-in `node:sqlite`

## Installation

```bash
npm install @cityssm/sqlite-session-store
```

## Usage

```ts
import express from 'express'
import session from 'express-session'
import { SqliteSessionStore } from '@cityssm/sqlite-session-store'

const app = express()

app.use(
  session({
    store: new SqliteSessionStore({
      databaseFilePath: './sessions.db',
      cleanupInterval: 15 * 60 * 1000, // 15 minutes
      ttl: 24 * 60 * 60 * 1000 // 24 hours
    }),
    secret: 'your-secret',
    resave: false,
    saveUninitialized: false
  })
)
```
