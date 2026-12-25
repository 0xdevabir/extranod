import { expect, test } from "@playwright/test";
import { boot, expectSaved, PASSWORD, photograph, photosOnServer, setUp } from "./helpers";

test.describe("with the offline copy of the app", () => {
  test("captured without signal, then saved by itself when signal returns", async ({ page, context }) => {
    await setUp(context, [{ name: "Tile labour", unitPriceMinor: 4_500, unit: "h" }]);
    await page.goto("/app");
    await expect(page.getByText("Mill Lane bathroom")).toBeVisible();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText("Mill Lane bathroom")).toBeVisible();
    await photograph(page);
    await page.getByRole("button", { name: /Tile labour/ }).click();
    await expect(page.locator(".figures", { hasText: "EUR 55.35" }).or(page.getByText("€55.35")).first()).toBeVisible();
    // Closing and opening it again, still without signal, loses nothing.
    await page.reload();
    await expect(page.getByText("Another photo")).toBeVisible();
    await page.getByRole("button", { name: "Extras" }).click();
    await expect(page.getByText("1 extra on this phone, waiting for signal")).toBeVisible();
    await expect(page.getByText(/It saves by itself when you have signal/)).toBeVisible();
    await photograph(page);
    await page.getByRole("button", { name: "Extras" }).click();
    await expect(page.getByText("2 extras on this phone, waiting for signal")).toBeVisible();
    await expect(page.getByText(/They save by themselves when you have signal/)).toBeVisible();

    await context.setOffline(false);
    await expectSaved(page);
    const { extras } = await boot(context);
    expect(extras.map((extra) => extra.latest.totalMinor).sort()).toEqual([0, 5_535]);
    expect(await photosOnServer(context)).toEqual([1, 1]);
  });

  test("other pages say they need signal and lead back", async ({ page, context }) => {
    await setUp(context);
    await page.goto("/app");
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.goto("/app/settings");
    await expect(page.getByText("This page needs signal")).toBeVisible();
    await page.getByRole("link", { name: "Go to your extras" }).click();
    await expect(page.getByText("Mill Lane bathroom")).toBeVisible();
  });
});

test.describe("sending", () => {
  // Requests passing through a service worker can't be interfered with from a test.
  test.use({ serviceWorkers: "block" });

  test("a reply lost after the server saved makes no second extra or photo", async ({ page, context }) => {
    await setUp(context);
    let lostDrafts = 0;
    let lostPhotos = 0;
    await page.route("**/api/sync", async (route) => {
      if (lostDrafts++) return route.continue();
      await route.fetch();
      await route.abort();
    });
    await page.route("**/api/photos/*?extraId=*", async (route) => {
      if (lostPhotos++) return route.continue();
      await route.fetch();
      await route.abort();
    });
    await page.goto("/app");
    await photograph(page);
    await expect.poll(() => lostPhotos, { timeout: 30_000 }).toBeGreaterThan(1);
    await page.getByRole("button", { name: "Extras" }).click();
    await expectSaved(page);
    expect(lostDrafts).toBeGreaterThan(1);
    expect(await photosOnServer(context)).toEqual([1]);
  });

  test("two open tabs send one extra once", async ({ page, context }) => {
    await setUp(context);
    const second = await context.newPage();
    await Promise.all([page.goto("/app"), second.goto("/app")]);
    await expect(second.getByText("Extras on this job")).toBeVisible();
    await context.setOffline(true);
    await photograph(page);
    await page.getByRole("button", { name: "Extras" }).click();
    await expect(second.getByText("Not described yet")).toBeVisible();
    let puts = 0;
    for (const tab of [page, second]) tab.on("request", (r) => void (r.method() === "PUT" && puts++));
    await context.setOffline(false);
    await expectSaved(page);
    await expectSaved(second);
    expect(await photosOnServer(context)).toEqual([1]);
    expect(puts).toBe(1);
  });

  test("closed in the middle of an upload, it carries on when opened again", async ({ page, context }) => {
    await setUp(context);
    await page.goto("/app");
    let started = 0;
    await page.route("**/api/photos/*?extraId=*", async (route) => {
      if (started++) return route.continue();
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      await route.abort().catch(() => {});
    });
    await photograph(page);
    await expect.poll(() => started, { timeout: 20_000 }).toBe(1);
    await page.reload();
    await expect(page.getByText("Another photo")).toBeVisible();
    await page.getByRole("button", { name: "Extras" }).click();
    await expect.poll(() => started, { timeout: 20_000 }).toBe(2);
    await expectSaved(page);
    expect(await photosOnServer(context)).toEqual([1]);
  });

  test("an expired login pauses sending and signing in finishes it", async ({ page, context }) => {
    const { email } = await setUp(context);
    await page.goto("/app");
    await expect(page.getByText("Extras on this job")).toBeVisible();
    await context.clearCookies();
    await photograph(page);
    await page.getByRole("button", { name: "Extras" }).click();
    await expect(page.getByText("Sign in to finish saving 1 extra")).toBeVisible();
    await expect(page.getByText("It is safe on this phone. Use the same account, and it finishes saving by itself.")).toBeVisible();
    await page.getByRole("link", { name: "Sign in" }).click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Extras on this job")).toBeVisible();
    await expectSaved(page);
    expect(await photosOnServer(context)).toEqual([1]);
  });

  test("signing out warns when something is only on this phone", async ({ page, context }) => {
    await setUp(context);
    await page.goto("/app");
    await page.route("**/api/sync", (route) => route.abort());
    await photograph(page);
    await page.goto("/app/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByText("1 extra is only on this phone")).toBeVisible();
    await page.getByRole("button", { name: "Go and save it" }).click();
    await page.unroute("**/api/sync");
    await expect(page.getByText("Extras on this job")).toBeVisible();
    await expect.poll(async () => (await boot(context)).extras.length, { timeout: 30_000 }).toBe(1);
  });
});
