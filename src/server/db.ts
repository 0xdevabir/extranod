import "server-only";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;
type Open = { db: Db; sqlite: Database.Database };

const holder = globalThis as unknown as { __extranodDb?: Open };

function open(): Open {
  const dir = dataDir();
  fs.mkdirSync(dir, { recursive: true });
  const sqlite = new Database(path.join(dir, "extranod.db"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.join(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });
  return { db, sqlite };
}

/** Opens on first use, never at import, so `next build` does not touch the database. */
export function getDb(): Db {
  return (holder.__extranodDb ??= open()).db;
}

export function getSqlite(): Database.Database {
  getDb();
  return holder.__extranodDb!.sqlite;
}

/** Runs a write in BEGIN IMMEDIATE, so two writers queue instead of failing half-way. */
export function write<T>(fn: (tx: Db) => T): T {
  const db = getDb();
  return db.transaction((tx) => fn(tx as unknown as Db), { behavior: "immediate" });
}

export function closeDb(): void {
  holder.__extranodDb?.sqlite.close();
  holder.__extranodDb = undefined;
}
