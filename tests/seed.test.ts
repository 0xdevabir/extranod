import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { getDb } from "@/server/db";
import { DEMO, seedDemo } from "@/server/demo";
import { listExtras } from "@/server/extras";
import { listJobs } from "@/server/jobs";
import { businesses, extras, extraVersions } from "@/server/schema";
import { checkRecord } from "@/server/check";
import { demoPhoto, type Scene } from "../scripts/demo-photos";
import { ctx, req } from "./helpers";

const photo = (scene: string) => demoPhoto(scene as Scene);
afterEach(() => vi.unstubAllEnvs());

describe("demo data", () => {
  it("refuses in production and on a public address, and leaves nothing behind", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(seedDemo(photo)).rejects.toThrow("NODE_ENV=production");
    vi.unstubAllEnvs();
    vi.stubEnv("APP_URL", "https://extras.example.com");
    await expect(seedDemo(photo)).rejects.toThrow("not a localhost address");
    expect(getDb().select().from(businesses).where(eq(businesses.isDemo, true)).all()).toHaveLength(0);
  });

  it("makes two jobs with an extra in every state, once, and the login works", async () => {
    expect(await seedDemo(photo)).toBe(true);
    const demo = () => getDb().select().from(businesses).where(eq(businesses.isDemo, true)).all();
    expect(demo()).toHaveLength(1);
    const businessId = demo()[0]!.id;
    expect(listJobs(businessId)).toHaveLength(2);

    const rows = () => getDb().select().from(extras).where(eq(extras.businessId, businessId)).all();
    const states = rows().map((extra) => {
      const versions = getDb().select().from(extraVersions).where(eq(extraVersions.extraId, extra.id)).orderBy(extraVersions.number).all();
      return versions.map((v) => v.status).join("+") + (extra.riskStartedAt ? " risk" : "") + (extra.billedMinor ? " billed" : "");
    });
    expect(states.sort()).toEqual(["approved", "approved billed", "approved+sent", "declined", "draft", "draft risk", "sent", "sent"]);
    for (const extra of rows()) expect(checkRecord(businessId, extra.id).ok).toBe(true);
    expect(listExtras(businessId)).toHaveLength(8);

    expect(await seedDemo(photo)).toBe(false);
    expect(demo()).toHaveLength(1);
    expect(rows()).toHaveLength(8);
    expect((await loginRoute(req("/api/auth/login", { body: DEMO }), ctx())).status).toBe(200);
  });
});
