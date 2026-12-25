import { describe, expect, it } from "vitest";
import { GET as bootstrapRoute } from "@/app/api/bootstrap/route";
import { PATCH } from "@/app/api/saved-items/[id]/route";
import { POST } from "@/app/api/saved-items/route";
import { emptyContent, notReady, priceOf, quantityText, titleOf, visibleLines, type DraftContent, type DraftLine } from "@/lib/draft";
import { newId } from "@/lib/id";
import type { Bootstrap } from "@/server/bootstrap";
import { ctx, makeAccount, req } from "./helpers";

const item = (over = {}) => ({ id: newId(), name: "Extra socket", unit: "each", unitPriceMinor: 4500, kind: "item", markupMilliPct: 15000, taxable: true, ...over });
const create = (cookie: string, body: object) => POST(req("/api/saved-items", { cookie, body }), ctx());
const patch = (cookie: string, id: string, body: object) => PATCH(req(`/api/saved-items/${id}`, { method: "PATCH", cookie, body }), ctx({ id }));
const list = async (cookie: string) => ((await (await bootstrapRoute(req("/api/bootstrap", { cookie }), ctx())).json()) as Bootstrap).savedItems;

describe("quick prices", () => {
  it("lists the most used first and drops removed ones", async () => {
    const a = await makeAccount();
    const [one, two] = [item({ name: "One" }), item({ name: "Two" })];
    await create(a.cookie, one);
    await create(a.cookie, one);
    await new Promise((r) => setTimeout(r, 3));
    await create(a.cookie, two);
    expect((await list(a.cookie)).map((i) => i.name)).toEqual(["One", "Two"]);
    await patch(a.cookie, two.id, { used: true });
    expect((await list(a.cookie)).map((i) => i.name)).toEqual(["Two", "One"]);
    await patch(a.cookie, two.id, { archived: true });
    expect((await list(a.cookie)).map((i) => i.name)).toEqual(["One"]);
  });

  it("belongs to one business", async () => {
    const [a, b] = [await makeAccount(), await makeAccount()];
    const mine = item();
    await create(a.cookie, mine);
    expect((await patch(b.cookie, mine.id, { unitPriceMinor: 1 })).status).toBe(404);
    expect((await create(b.cookie, mine)).status).toBe(404);
    expect(await list(b.cookie)).toEqual([]);
    expect((await list(a.cookie))[0]).toMatchObject({ unitPriceMinor: 4500, currency: "GBP" });
  });

  it("refuses bad values", async () => {
    const a = await makeAccount();
    for (const bad of [{ unitPriceMinor: -1 }, { markupMilliPct: 500_001 }, { name: " " }, { kind: "gift" }, { currency: "XXX" }]) {
      expect((await create(a.cookie, item(bad))).status, JSON.stringify(bad)).toBe(422);
    }
  });
});

describe("a draft's price", () => {
  const line = (over: Partial<DraftLine> = {}): DraftLine => ({
    id: "l", description: "Socket", unit: "h", qtyMilli: 1500, unitMinor: 4500, markupMilliPct: 20000, taxable: true, ...over,
  });
  const content = (over: Partial<DraftContent> = {}): DraftContent => ({
    ...emptyContent({ currency: "GBP", taxMode: "exclusive", taxName: "VAT", taxRateMilliPct: 20000 }), lines: [line()], ...over,
  });

  it("gives the client's lines without cost or markup", () => {
    const draft = content();
    const lines = visibleLines(draft.lines, priceOf(draft)!);
    expect(lines).toEqual([{ description: "Socket", qtyMilli: 1500, unit: "h", taxable: true, amountMinor: 8100 }]);
    expect(JSON.stringify(lines)).not.toMatch(/4500|20000|markup|unitMinor/i);
  });

  it("says what is missing", () => {
    expect(notReady(content(), null)).toMatch(/job/);
    expect(notReady(content({ lines: [] }), "j")).toMatch(/price/);
    expect(notReady(content({ lines: [line({ unitMinor: null })] }), "j")).toMatch(/price/);
    expect(notReady(content({ lines: [line({ description: " " })] }), "j")).toMatch(/what the extra is/);
    expect(notReady(content({ lines: [line({ qtyMilli: null })] }), "j")).toMatch(/quantity/);
    expect(notReady(content({ lines: [line({ unitMinor: 1e12, qtyMilli: 1e8 })] }), "j")).toMatch(/too big/);
    expect(notReady(content({ money: null }), "j")).toMatch(/currency/);
    expect(notReady(content(), "j")).toBeNull();
  });

  it("names the extra after its lines unless told otherwise", () => {
    expect(titleOf(content({ lines: [line(), line({ description: "Cable" })] }))).toBe("Socket, Cable");
    expect(titleOf(content({ description: " Move the socket " }))).toBe("Move the socket");
    expect(quantityText({ qtyMilli: 1000, unit: "each" })).toBe("");
    expect(quantityText({ qtyMilli: 2500, unit: "h" })).toBe("2.5 h");
  });
});
