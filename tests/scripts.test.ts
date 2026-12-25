import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DEMO } from "@/server/demo";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "extranod-scripts-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

/** Runs the script the way package.json does, because loading it is the part that unit tests can't see. */
function run(script: string, args: string[] = [], env: Record<string, string> = {}) {
  const result = spawnSync("node_modules/.bin/tsx", ["--conditions=react-server", `scripts/${script}.ts`, ...args], {
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "development", APP_URL: "", DATA_DIR: dir, ...env },
  });
  return { code: result.status, out: result.stdout + result.stderr };
}

describe("command-line scripts", () => {
  it("seed prints the login, does nothing the second time and refuses in production", () => {
    const refused = run("seed", [], { NODE_ENV: "production" });
    expect(refused).toMatchObject({ code: 1, out: expect.stringContaining("NODE_ENV=production") });
    expect(run("seed")).toMatchObject({ code: 0, out: expect.stringContaining(DEMO.password) });
    expect(run("seed")).toMatchObject({ code: 0, out: expect.stringContaining("already there") });
  });

  it("reset-password gives a new password, and says when no account matches", () => {
    expect(run("reset-password", [DEMO.email])).toMatchObject({ code: 0, out: expect.stringContaining(`New password for ${DEMO.email}`) });
    expect(run("reset-password", ["nobody@example.com"])).toMatchObject({ code: 1, out: expect.stringContaining("No account uses") });
    expect(run("reset-password").code).toBe(1);
  });
});
