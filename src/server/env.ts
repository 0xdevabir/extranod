import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || "./data");
}

export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3105").replace(/\/+$/, "");
}

/** Links made with a localhost address open only on this computer. */
export function isLocalAddress(): boolean {
  const host = new URL(appUrl()).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

export function secureCookies(): boolean {
  return appUrl().startsWith("https://");
}

export function trustProxy(): boolean {
  return process.env.TRUST_PROXY === "1";
}

/** The secret behind approval links. Made once and kept beside the database. */
export function appSecret(): string {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;
  const file = path.join(dataDir(), "app-secret");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    fs.mkdirSync(dataDir(), { recursive: true });
    try {
      // "wx" fails if another process made it first, in which case theirs wins.
      fs.writeFileSync(file, crypto.randomBytes(32).toString("base64url"), { mode: 0o600, flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    return fs.readFileSync(file, "utf8").trim();
  }
}
