import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { getSqlite, write } from "@/server/db";
import { appSecret, dataDir } from "@/server/env";
import { rateLimits } from "@/server/schema";
import fs from "node:fs";
import path from "node:path";

describe("base app", () => {
  it("opens the database, runs migrations and reports health", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(getSqlite().pragma("journal_mode", { simple: true })).toBe("wal");
    expect(getSqlite().pragma("foreign_keys", { simple: true })).toBe(1);
  });

  it("rolls a failed write back", () => {
    expect(() =>
      write((tx) => {
        tx.insert(rateLimits).values({ key: "x", windowStart: 1, count: 1 }).run();
        throw new Error("stop");
      }),
    ).toThrow("stop");
    expect(getSqlite().prepare("select count(*) c from rate_limits").get()).toEqual({ c: 0 });
  });

  it("makes the link secret once, readable only by the owner", () => {
    const first = appSecret();
    expect(first.length).toBeGreaterThanOrEqual(43);
    expect(appSecret()).toBe(first);
    expect(fs.statSync(path.join(dataDir(), "app-secret")).mode & 0o777).toBe(0o600);
  });
});
