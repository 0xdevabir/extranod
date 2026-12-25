import { devices, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";
import type { Bootstrap } from "../src/server/bootstrap";

export const PASSWORD = "tiles and grout 9";
let n = 0;

/** A business in euros with 23% VAT, one job and the quick prices a test asks for. */
export async function setUp(context: BrowserContext, prices: { name: string; unitPriceMinor: number; unit?: string }[] = []) {
  const headers = { origin: "http://localhost:3105" };
  const post = async (path: string, data: object) => {
    const response = await context.request.post(path, { data, headers });
    if (!response.ok()) throw new Error(`${path}: ${response.status()} ${await response.text()}`);
    return response;
  };
  const email = `e2e${Date.now()}-${++n}@example.com`;
  await post("/api/auth/register", { businessName: "Harbour Tiling", email, password: PASSWORD, currency: "EUR" });
  const saved = await context.request.patch("/api/business", {
    headers,
    data: { name: "Harbour Tiling", phone: "+44 7700 900123", currency: "EUR", taxMode: "exclusive", taxName: "VAT", taxRateMilliPct: 23_000, defaultMarkupMilliPct: 0, linkDays: 14 },
  });
  if (!saved.ok()) throw new Error(await saved.text());
  const jobId = crypto.randomUUID();
  await post("/api/jobs", { id: jobId, name: "Mill Lane bathroom", clientName: "Anna Kowalska", address: "", originalMinor: 1_200_000, plannedFinish: "2027-03-10" });
  for (const price of prices) {
    await post("/api/saved-items", { id: crypto.randomUUID(), currency: "EUR", unit: "each", kind: "labour", markupMilliPct: 0, taxable: true, ...price });
  }
  return { email, jobId };
}

export const photoFile = async (background = "#7a8a90") => ({
  name: "photo.jpg",
  mimeType: "image/jpeg",
  buffer: await sharp({ create: { width: 1600, height: 1200, channels: 3, background } }).jpeg().toBuffer(),
});

export async function photograph(page: Page, background?: string): Promise<void> {
  const [camera] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Photograph extra").tap()]);
  await camera.setFiles(await photoFile(background));
  await expect(page.getByText("Another photo")).toBeVisible();
}

export const boot = async (context: BrowserContext) => (await (await context.request.get("/api/bootstrap")).json()) as Bootstrap;

export async function expectSaved(page: Page): Promise<void> {
  await expect(page.getByText(/on this phone, waiting|^Saving /)).toHaveCount(0);
}

/** Each photo of each extra can be fetched, so it really arrived. */
export async function photosOnServer(context: BrowserContext): Promise<number[]> {
  const counts: number[] = [];
  for (const extra of (await boot(context)).extras) {
    let found = 0;
    for (const id of extra.latest.content.photoIds) if ((await context.request.get(`/api/photos/${id}`)).ok()) found++;
    expect(found).toBe(extra.latest.content.photoIds.length);
    counts.push(found);
  }
  return counts;
}

/** Draws across the signature box like a finger would. */
export async function sign(page: Page): Promise<void> {
  const pad = page.locator(".pad");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(0.15, 0.6));
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(...at(0.15 + i * 0.027, 0.5 + 0.25 * Math.sin(i * 1.1)));
  await page.mouse.up();
}

/** Counts every touch the page really receives, apart from the signature itself. Call before opening the page. */
export async function countTouches(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const w = window as unknown as { touches: number };
    w.touches = 0;
    window.addEventListener("pointerdown", (event) => {
      if (event.isTrusted && !(event.target as Element).closest?.(".pad")) w.touches++;
    }, true);
  });
  return () => page.evaluate(() => (window as unknown as { touches: number }).touches);
}
/** The shutter and "use photo" happen in the phone's own camera, where a test can't see them. */
export const CAMERA_TOUCHES = 2;

/** The client on their own phone: no login, no cookies. */
export async function clientPhone(browser: Browser): Promise<{ client: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "en-GB" });
  return { client: await context.newPage(), close: () => context.close() };
}
