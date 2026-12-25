import { expect, test, type Browser, type Page } from "@playwright/test";
import { boot, clientPhone, photograph, setUp, sign } from "./helpers";

const linkOn = (page: Page) => page.getByLabel("Private link").inputValue();

async function approveByLink(browser: Browser, url: string, look?: (client: Page) => Promise<void>) {
  const { client, close } = await clientPhone(browser);
  await client.goto(url);
  await look?.(client);
  await sign(client);
  await client.getByRole("button", { name: /^(Approve|Agree)/ }).tap();
  await expect(client.getByRole("heading", { name: "Thank you, that's signed" })).toBeVisible();
  await close();
}

test("a signed extra is changed: the client sees old against new, and version 1 holds until they sign", async ({ page, context, browser }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await sign(page);
  await page.getByRole("button", { name: /Approve EUR.115\.09/ }).tap();
  await expect(page.locator('[data-gate="go"]')).toBeVisible();
  await page.getByRole("button", { name: /Hand back/ }).tap();
  await page.getByRole("link", { name: /Move the drain/ }).tap();

  await page.getByRole("link", { name: "Change this extra" }).tap();
  await expect(page.getByRole("heading", { name: "Extra 1, version 2" })).toBeVisible();
  // Looking is not changing: nothing is sent, and the same price isn't asked twice.
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect(page.getByText("Nothing has changed yet.")).toBeVisible();
  expect((await boot(context)).extras[0]!.latest).toMatchObject({ number: 1, status: "approved" });
  await page.getByText("Days, reason and details").tap();
  await page.getByRole("button", { name: "More: Added days" }).tap();
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect(page.getByRole("heading", { name: "The link is ready" })).toBeVisible();
  await expect(page.locator('[data-gate="go"]')).toContainText("for version 1 only");

  await approveByLink(browser, await linkOn(page), async (client) => {
    await expect(client.getByText(/This replaces version 1, which you approved at EUR.115\.09/)).toBeVisible();
    await expect(client.getByText("The price stays the same, and 1 day more.")).toBeVisible();
    await expect(client.locator("img").first()).toHaveJSProperty("complete", true);
  });
  await page.reload();
  await expect(page.locator('[data-gate="go"]')).toContainText("approved");
  expect((await boot(context)).extras[0]!.approved).toMatchObject({ number: 2, addedDays: 1 });

  await page.getByRole("link", { name: "Cancel this extra" }).tap();
  await expect(page.getByRole("heading", { name: "Cancel this extra" })).toBeVisible();
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect(page.getByRole("heading", { name: "The link is ready" })).toBeVisible();
  await approveByLink(browser, await linkOn(page), async (client) => {
    await expect(client.getByRole("heading", { name: "Please agree to cancel an extra" })).toBeVisible();
  });
  await page.reload();
  await expect(page.locator('[data-gate="stop"]')).toContainText("cancelled");
  await expect(page.getByRole("link", { name: "Change this extra" })).toHaveCount(0);
});

test("while a new price waits, the green plate keeps the signed price beside it", async ({ page, context }) => {
  const { jobId } = await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }, { name: "New valve", unitPriceMinor: 4_000 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await sign(page);
  await page.getByRole("button", { name: /Approve EUR.115\.09/ }).tap();
  await page.getByRole("button", { name: /Hand back/ }).tap();
  await page.getByRole("link", { name: /Move the drain/ }).tap();
  await page.getByRole("link", { name: "Change this extra" }).tap();
  await page.getByRole("button", { name: "Custom price" }).waitFor();
  await page.getByRole("button", { name: /New valve/ }).tap();
  await expect.poll(async () => (await boot(context)).extras[0]!.latest.number).toBe(2);
  const { id, latest } = (await boot(context)).extras[0]!;
  expect(latest.totalMinor).not.toBe(11_509);
  const unsigned = new RegExp(`signed EUR.115\\.09\\. Version 2 at EUR.${(latest.totalMinor / 100).toFixed(2).replace(".", "\\.")} is not approved`);

  await page.goto("/app");
  const row = page.locator("li").filter({ hasText: "Move the drain" });
  await expect(row).toContainText("version 1, signed");
  await expect(row.locator(".figures")).toHaveText(/EUR.115\.09/);
  await expect(row.locator('[data-gate="go"]')).toContainText(unsigned);

  await page.goto(`/app/jobs/${jobId}`);
  await expect(row).toContainText("version 1, signed");
  await expect(row.locator(".figures")).toHaveText(/EUR.115\.09/);
  await expect(row.locator('[data-gate="go"]')).toContainText(unsigned);
  await expect(page.locator("dl > div").filter({ has: page.getByText("New job total", { exact: true }) })).toContainText("12,115.09");

  await page.goto(`/app/extras/${id}`);
  await expect(page.getByText("version 1, signed")).toBeVisible();
  await expect(page.locator('[data-gate="go"]')).toContainText(unsigned);
});

test("Needs you names the version the client answered, not a newer one", async ({ page, context, browser }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect(page.getByRole("heading", { name: "The link is ready" })).toBeVisible();
  await approveByLink(browser, await linkOn(page));

  // Another phone of the same business starts a change before anyone here has looked.
  const { id, jobId, rev, latest } = (await boot(context)).extras[0]!;
  const content = { ...latest.content, description: "Move the drain and the sink" };
  const data = { type: "save_draft", extraId: id, versionId: crypto.randomUUID(), jobId, rev: rev + 1, content };
  expect((await context.request.post("/api/sync", { data, headers: { origin: "http://localhost:3105" } })).ok()).toBe(true);

  await page.goto("/app");
  const needsYou = page.getByRole("region", { name: "Needs you, 1" });
  await expect(needsYou.getByRole("link")).toHaveText(/Anna Kowalska approved Move the drain, version 1$/);
});

test("changing a sent extra turns its link off, and backing out without a change does not", async ({ page, context, browser }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }, { name: "New valve", unitPriceMinor: 4_000 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect(page.getByRole("heading", { name: "The link is ready" })).toBeVisible();
  const first = await linkOn(page);
  const { client, close } = await clientPhone(browser);

  await page.getByRole("link", { name: "Change this extra" }).tap();
  await page.getByRole("button", { name: "Keep version 1 as it is" }).tap();
  await expect(page.locator('[data-gate="stop"]')).toContainText("Waiting for Anna");
  await client.goto(first);
  await expect(client.getByRole("heading", { name: "Extra work for your approval" })).toBeVisible();

  await page.getByRole("link", { name: /Move the drain/ }).tap();
  await page.getByRole("link", { name: "Change this extra" }).tap();
  await page.getByRole("button", { name: "Custom price" }).waitFor();
  await page.getByRole("button", { name: /New valve/ }).tap();
  await expect.poll(async () => (await boot(context)).extras[0]!.latest.number).toBe(2);
  await client.reload();
  await expect(client.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await close();

  // Half way through a change, the page still shows what the client was last shown.
  await page.getByRole("link", { name: "See its history" }).tap();
  await expect(page.getByRole("link", { name: "Carry on with version 2" })).toBeVisible();
  await expect(page.getByText("saw in version 1")).toBeVisible();
});

test("work started without approval stays red, with the name of who decided", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByText("Start without approval").tap();
  await page.getByLabel("Who decided to start").fill("Marek Nowak");
  await page.getByRole("button", { name: "Record the start at our own risk" }).tap();
  await expect(page.locator('[data-gate="risk"]')).toContainText("Marek Nowak decided to start.");
  await expect(page.getByRole("button", { name: "Delete this draft" })).toHaveCount(0);
  await page.getByRole("button", { name: "Extras" }).tap();
  await expect(page.locator('[data-gate="risk"]')).toContainText("STARTED AT OWN RISK");
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await sign(page);
  await page.getByRole("button", { name: /^Approve/ }).tap();
  await expect(page.locator('[data-gate="go"]')).toContainText("approved");
  // Signed work is no longer at risk, so a later change doesn't start out red.
  await page.getByRole("button", { name: /Hand back/ }).tap();
  await page.getByRole("link", { name: /Move the drain/ }).tap();
  await expect(page.getByText("Marek Nowak decided to start without approval")).toBeVisible();
  await page.getByRole("link", { name: "Change this extra" }).tap();
  await expect(page.getByText("Start without approval")).toBeVisible();
  await expect(page.locator('[data-gate="risk"]')).toHaveCount(0);
});
