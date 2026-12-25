import { expect, test } from "@playwright/test";

test("the landing page: signing the demo turns STOP to GO, and nothing is asked of another site", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).host !== "localhost:3105") outside.push(request.url());
  });
  await page.goto("/");
  await expect(page.locator("[data-gate=stop]")).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/[“”‘’]/);

  const pad = page.locator(".pad");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 50);
  await page.mouse.down();
  for (let i = 0; i < 30; i++) await page.mouse.move(box.x + 40 + i * 6, box.y + 60 + Math.sin(i / 2) * 25);
  await page.mouse.up();
  await expect(page.locator("[data-gate=go]")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).tap();
  await expect(page.locator("[data-gate=stop]")).toBeVisible();

  for (const image of await page.locator("main img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(outside).toEqual([]);
  await page.getByRole("link", { name: "Create an account" }).first().tap();
  await expect(page).toHaveURL(/\/register$/);
});
