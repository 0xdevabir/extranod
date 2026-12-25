import { describe, expect, it } from "vitest";
import { PATCH as patchJob } from "@/app/api/jobs/[id]/route";
import { POST as postJob } from "@/app/api/jobs/route";
import { GET as bootstrapRoute } from "@/app/api/bootstrap/route";
import { newId } from "@/lib/id";
import type { Bootstrap } from "@/server/bootstrap";
import { ctx, makeAccount, req } from "./helpers";

const job = (over = {}) => ({ id: newId(), name: "Bathroom", clientName: "Anna", address: "", originalMinor: 1200000, plannedFinish: "2027-03-10", ...over });
const create = (cookie: string, body: object) => postJob(req("/api/jobs", { cookie, body }), ctx());
const patch = (cookie: string, id: string, body: object) => patchJob(req(`/api/jobs/${id}`, { method: "PATCH", cookie, body }), ctx({ id }));
const jobsOf = async (cookie: string) => ((await (await bootstrapRoute(req("/api/bootstrap", { cookie }), ctx())).json()) as Bootstrap).jobs;

describe("jobs", () => {
  it("needs only a name and a price, and takes the business currency", async () => {
    const a = await makeAccount();
    const response = await create(a.cookie, job({ clientName: "", plannedFinish: "" }));
    expect(response.status).toBe(201);
    expect((await response.json()).job).toMatchObject({ clientName: null, address: null, plannedFinish: null, currency: "GBP" });
  });

  it("makes one job from a double tap", async () => {
    const a = await makeAccount();
    const same = job();
    await Promise.all([create(a.cookie, same), create(a.cookie, same)]);
    expect(await jobsOf(a.cookie)).toHaveLength(1);
  });

  it("puts the last used job first and hides archived ones", async () => {
    const a = await makeAccount();
    const [first, second] = [job({ name: "First" }), job({ name: "Second" })];
    await create(a.cookie, first);
    await create(a.cookie, second);
    await new Promise((r) => setTimeout(r, 5));
    await patch(a.cookie, first.id, { used: true });
    expect((await jobsOf(a.cookie)).map((j) => j.name)).toEqual(["First", "Second"]);
    await patch(a.cookie, first.id, { archived: true });
    expect((await jobsOf(a.cookie)).map((j) => j.name)).toEqual(["Second"]);
    await patch(a.cookie, first.id, { archived: false });
    expect(await jobsOf(a.cookie)).toHaveLength(2);
  });

  it("answers 404 for another business's job", async () => {
    const [a, b] = [await makeAccount(), await makeAccount()];
    const mine = job();
    await create(a.cookie, mine);
    expect((await patch(b.cookie, mine.id, { name: "Stolen" })).status).toBe(404);
    expect((await create(b.cookie, mine)).status).toBe(404);
    expect(await jobsOf(b.cookie)).toEqual([]);
    expect((await jobsOf(a.cookie))[0]!.name).toBe("Bathroom");
  });

  it("refuses bad values", async () => {
    const a = await makeAccount();
    for (const bad of [{ name: "" }, { originalMinor: -1 }, { originalMinor: 1.5 }, { originalMinor: 1e13 }, { plannedFinish: "2027-02-30" }, { id: "../x" }]) {
      expect((await create(a.cookie, job(bad))).status, JSON.stringify(bad)).toBe(422);
    }
  });
});
