import { afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Every test file gets its own database and photo folder.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "extranod-test-"));
process.env.DATA_DIR = dir;
delete process.env.APP_URL;
delete process.env.APP_SECRET;
delete process.env.TRUST_PROXY;

afterAll(async () => {
  const { closeDb } = await import("@/server/db");
  closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});
