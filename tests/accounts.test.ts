import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { GET as bootstrapRoute } from "@/app/api/bootstrap/route";
import { PATCH as businessRoute } from "@/app/api/business/route";
import { resetPassword } from "@/server/accounts";
import { getSqlite } from "@/server/db";
import { cookieOf, ctx, makeAccount, req } from "./helpers";

const settings = {
  name: "Harbour Tiling", phone: "", currency: "EUR", taxMode: "inclusive", taxName: "BTW", taxRateMilliPct: 21000, defaultMarkupMilliPct: 15000, linkDays: 14,
};
const login = (email: string, password: string) => loginRoute(req("/api/auth/login", { body: { email, password } }), ctx());
const boot = (cookie?: string) => bootstrapRoute(req("/api/bootstrap", { cookie }), ctx());

afterEach(() => vi.useRealTimers());

describe("accounts", () => {
  it("registers, stores only hashes, and signs in with any letter case", async () => {
    const a = await makeAccount();
    expect((await boot(a.cookie)).status).toBe(200);
    const dump = JSON.stringify([getSqlite().prepare("select * from users").all(), getSqlite().prepare("select * from sessions").all()]);
    expect(dump).not.toContain(a.password);
    expect(dump).not.toContain(a.cookie.split("=")[1]);
    expect((await login(a.email.toUpperCase(), a.password)).status).toBe(200);
  });

  it("sets a safe cookie", async () => {
    const a = await makeAccount();
    const header = (await login(a.email, a.password)).headers.get("set-cookie")!;
    expect(header).toMatch(/HttpOnly; SameSite=Lax; Max-Age=7776000$/);
  });

  it("refuses short passwords, bad emails and a repeated email", async () => {
    const a = await makeAccount();
    const attempt = (body: object) => registerRoute(req("/api/auth/register", { body: { businessName: "Best Tiles", email: "x@example.com", password: "long enough 1", ...body } }), ctx());
    expect((await attempt({ password: "short" })).status).toBe(422);
    expect((await attempt({ email: "nope" })).status).toBe(422);
    expect((await attempt({ email: a.email })).status).toBe(409);
  });

  it("gives the same answer for a wrong password and an unknown email, then slows down", async () => {
    const a = await makeAccount();
    const wrong = await login(a.email, "not the password");
    const unknown = await login("nobody@example.com", "not the password");
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
    for (let i = 0; i < 4; i++) await login(a.email, "not the password");
    const limited = await login(a.email, a.password);
    expect(limited.status).toBe(429);
  });

  it("ends the session on sign out", async () => {
    const a = await makeAccount();
    await logoutRoute(req("/api/auth/logout", { method: "POST", cookie: a.cookie }), ctx());
    expect((await boot(a.cookie)).status).toBe(401);
  });

  it("renews with use and ends after 90 days without it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const a = await makeAccount();
    const start = Date.now();
    const day = 86_400_000;
    vi.setSystemTime(start + 60 * day);
    const used = await boot(a.cookie);
    expect(cookieOf(used)).toBe(a.cookie);
    vi.setSystemTime(start + 120 * day);
    expect((await boot(a.cookie)).status).toBe(200);
    vi.setSystemTime(start + 211 * day);
    expect((await boot(a.cookie)).status).toBe(401);
  });

  it("signs out every phone on password reset", async () => {
    const a = await makeAccount();
    const second = cookieOf(await login(a.email, a.password));
    expect(await resetPassword(a.email, "a brand new password")).toBe(true);
    expect((await boot(a.cookie)).status).toBe(401);
    expect((await boot(second)).status).toBe(401);
    expect((await login(a.email, a.password)).status).toBe(401);
    expect((await login(a.email, "a brand new password")).status).toBe(200);
    expect(await resetPassword("nobody@example.com", "a brand new password")).toBe(false);
  });
});

describe("business settings", () => {
  const save = (cookie: string | undefined, body: object, headers = {}) =>
    businessRoute(req("/api/business", { method: "PATCH", cookie, body: { ...settings, ...body }, headers }), ctx());

  it("saves for the signed-in business only", async () => {
    const [a, b] = [await makeAccount("Alpha Tiles"), await makeAccount("Beta Tiles")];
    expect((await save(a.cookie, {})).status).toBe(200);
    expect((await (await boot(a.cookie)).json()).business).toMatchObject({ currency: "EUR", taxName: "BTW", phone: null, setupDone: true });
    expect((await (await boot(b.cookie)).json()).business).toMatchObject({ name: "Beta Tiles", currency: "GBP" });
    expect((await save(undefined, {})).status).toBe(401);
  });

  it("checks every value on the server", async () => {
    const a = await makeAccount();
    for (const bad of [{ currency: "XXX" }, { taxRateMilliPct: 100001 }, { taxRateMilliPct: 1.5 }, { defaultMarkupMilliPct: -1 }, { linkDays: 5 }, { taxMode: "half" }, { name: " " }]) {
      expect((await save(a.cookie, bad)).status, JSON.stringify(bad)).toBe(422);
    }
  });

  it("refuses writes from another site", async () => {
    const a = await makeAccount();
    expect((await save(a.cookie, {}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await save(a.cookie, {}, { origin: "null" })).status).toBe(403);
  });
});
