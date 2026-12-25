import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { boot, CAMERA_TOUCHES, clientPhone, countTouches, photograph, photosOnServer, setUp, sign } from "./helpers";

type Shared = { title: string; text: string; url: string };

/** A share sheet that notes what it was given, as the real one can't be seen from a test. */
async function shareSheet(page: Page): Promise<() => Promise<Shared[]>> {
  await page.addInitScript(() => {
    const w = window as unknown as { shared: unknown[] };
    w.shared = [];
    Object.defineProperty(navigator, "share", { configurable: true, value: async (data: unknown) => void w.shared.push(data) });
  });
  return () => page.evaluate(() => (window as unknown as { shared: Shared[] }).shared);
}

/** Makes an extra, taps Send link and gives back the link. */
async function sendLink(page: Page, context: BrowserContext): Promise<string> {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect(page.getByRole("heading", { name: "The link is ready" })).toBeVisible();
  return page.getByLabel("Private link").inputValue();
}

test("link path: 5 touches or fewer, and the client approves on their own phone", async ({ page, context, browser }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  const touches = await countTouches(page);
  const shared = await shareSheet(page);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect.poll(async () => (await shared()).length).toBe(1);
  const total = (await touches()) + CAMERA_TOUCHES;
  console.log(`Link path: ${total} touches (${CAMERA_TOUCHES} of them in the camera), nothing typed`);
  expect(total).toBeLessThanOrEqual(5);
  const [{ text, url }] = (await shared()) as [Shared];
  expect(text).toContain("Harbour Tiling");
  expect(text).not.toMatch(/115|EUR|€/);
  await expect(page.getByRole("heading", { name: "The link is ready" })).toBeVisible();
  await expect(page.locator('[data-gate="stop"]')).toContainText("Waiting for Anna");

  const { client, close } = await clientPhone(browser);
  const preview = await client.request.get(url);
  expect(await preview.text()).toContain("Approval request from Harbour Tiling");
  expect((await boot(context)).extras[0]!.link!.seenAt).toBeNull();
  await client.goto(url);
  await expect(client.getByRole("heading", { name: "Extra work for your approval" })).toBeVisible();
  await expect.poll(async () => (await boot(context)).extras[0]!.link!.seenAt).not.toBeNull();
  await sign(client);
  await client.getByRole("button", { name: /Approve EUR.115\.09/ }).tap();
  await expect(client.getByRole("heading", { name: "Thank you, that's signed" })).toBeVisible();
  await expect(client.getByRole("img", { name: "Signature of Anna Kowalska" })).toBeVisible();
  await expect(client.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
  await client.reload();
  await expect(client.getByRole("heading", { name: "This extra is approved" })).toBeVisible();
  await expect(client.getByText("Your job total with this")).toBeVisible();
  await close();

  await page.goto("/app");
  await page.getByRole("link", { name: /Anna Kowalska approved/ }).tap();
  await expect(page.locator('[data-gate="go"]')).toContainText("GO");
  await expect(page.getByRole("img", { name: "Signature of Anna Kowalska" })).toBeVisible();
  await expect(page.getByText("Anna Kowalska signed version 1 by private link")).toBeVisible();
  await page.getByRole("link", { name: "Extras" }).tap();
  await expect(page.getByText(/^Needs you/)).toHaveCount(0);
});

test("a question is answered on the same link, then the client declines with a reason", async ({ page, context, browser }) => {
  const url = await sendLink(page, context);
  const { client, close } = await clientPhone(browser);
  await client.goto(url);
  await client.getByRole("button", { name: "Ask a question" }).tap();
  await client.getByLabel("Your question for Harbour Tiling").fill("Can it wait until spring?");
  await client.getByRole("button", { name: "Send question" }).tap();
  await expect(client.getByText("The answer will show here")).toBeVisible();

  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Needs you, 1" })).toBeVisible();
  await page.getByRole("link", { name: /Anna Kowalska asked about/ }).tap();
  await page.getByLabel("Your answer").fill("No, the floor goes over it on Friday.");
  await page.getByRole("button", { name: "Send answer" }).tap();
  await expect(page.getByRole("button", { name: "Send answer" })).toHaveCount(0);

  await client.reload();
  await expect(client.getByText("No, the floor goes over it on Friday.")).toBeVisible();
  await client.getByRole("button", { name: "Decline" }).tap();
  await client.getByRole("button", { name: /^Decline/ }).last().tap();
  await expect(client.getByText(/Say why in a few words/)).toBeVisible();
  await client.getByRole("textbox", { name: /why/i }).fill("Too much for now");
  await client.getByRole("button", { name: /^Decline/ }).last().tap();
  await expect(client.getByRole("heading", { name: "Thank you, that's recorded" })).toBeVisible();
  await close();
  await page.reload();
  await expect(page.locator('[data-gate="stop"]')).toContainText("Anna Kowalska said no.");
  await expect(page.getByText("Too much for now").first()).toBeVisible();
});

test("a link that is turned off says so, a guessed one shows nothing, and a new one works", async ({ page, context, browser }) => {
  const url = await sendLink(page, context);
  const { client, close } = await clientPhone(browser);
  await page.getByRole("button", { name: "Turn off this link" }).tap();
  await expect(page.getByText("There is no working link")).toBeVisible();
  await client.goto(url);
  await expect(client.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await expect(client.locator("body")).toContainText("Ask Harbour Tiling for a new one");
  await expect(client.locator("body")).not.toContainText("Mill Lane");
  expect((await client.goto(`${url.slice(0, -4)}AAAA`))!.status()).toBe(404);
  await page.getByRole("button", { name: "Make a new link" }).tap();
  const next = await page.getByLabel("Private link").inputValue();
  expect(next).not.toBe(url);
  await client.goto(next);
  await expect(client.getByRole("heading", { name: "Extra work for your approval" })).toBeVisible();
  await close();
  // The contractor can look, but not answer for the client.
  await page.goto(next);
  await expect(page.getByText("This is what your client sees.")).toBeVisible();
  await expect(page.locator(".pad")).toHaveCount(0);
});

test("without signal the link waits, and the signature on this phone still works", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  // This screen doesn't say when it has saved, so ask the server.
  await expect.poll(async () => (await boot(context)).extras[0]?.latest.totalMinor).toBe(11_509);
  await expect.poll(() => photosOnServer(context).catch(() => null)).toEqual([1]);
  await context.setOffline(true);
  // Signal must only return after the first try has failed, or that try goes through.
  const failed = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/link"));
  await page.getByRole("button", { name: "Send link" }).tap();
  await failed;
  await expect(page.getByText("Send link needs signal.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Get signature" })).toBeEnabled();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Send link" }).tap();
  await expect(page.getByRole("heading", { name: "The link is ready" })).toBeVisible();
});

test("on plain http, without sharing or clipboard, the link can still be copied", async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    delete (Navigator.prototype as { share?: unknown }).share;
    delete (navigator as { share?: unknown }).share;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  });
  const url = await sendLink(page, context);
  expect(url).toMatch(/^http:\/\/localhost:3105\/a\/[\w-]{40,}$/);
  await expect(page.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Copy link" }).tap();
  await expect(page.getByText("Copied. Paste it into a message")).toBeVisible();
});
