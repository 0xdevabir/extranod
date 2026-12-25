import { expect, test } from "@playwright/test";
import { boot, CAMERA_TOUCHES, countTouches, expectSaved, photoFile, photograph, photosOnServer, setUp, sign } from "./helpers";

test("fast path: photo, saved price, signature in 6 touches or fewer", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  const touches = await countTouches(page);
  await page.goto("/app");
  const began = Date.now();
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await expect(page.getByRole("heading", { name: "Extra work for your approval" })).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveValue("Anna Kowalska");
  await sign(page);
  await page.getByRole("button", { name: /Approve EUR.115\.09/ }).tap();
  await expect(page.locator('[data-gate="go"]')).toContainText("GO");
  const total = (await touches()) + CAMERA_TOUCHES;
  test.info().annotations.push({ type: "fast path", description: `${total} touches, 1 signature stroke, 0 typing, ${Date.now() - began} ms by a script` });
  console.log(`Fast path: ${total} touches (${CAMERA_TOUCHES} of them in the camera), 1 signature, nothing typed`);
  expect(total).toBeLessThanOrEqual(6);

  await page.getByRole("button", { name: "Hand back to Harbour Tiling" }).tap();
  await expect(page.getByText("Extra 1", { exact: false }).first()).toBeVisible();
  await expectSaved(page);
  await expect(page.locator('[data-gate="go"]')).toContainText("Anna Kowalska signed");
  const [extra] = (await boot(context)).extras;
  expect(extra).toMatchObject({ latest: { status: "approved", totalMinor: 11_509 }, approved: { number: 1, totalMinor: 11_509 } });
  expect(await photosOnServer(context)).toEqual([1]);
  // The client can't be shown again by going back.
  await page.goBack();
  await expect(page.locator(".pad")).toHaveCount(0);
});

test("a quick thumb: the price and the next button tapped in the same moment", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).waitFor();
  await page.evaluate(() => {
    const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent!.includes(text))!;
    button("Move the drain").click();
    button("Get signature").click();
    button("Get signature").click();
  });
  await expect(page.getByRole("heading", { name: "Extra work for your approval" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Approve EUR.115\.09/ })).toBeVisible();
  // One step forward, so one step back.
  await page.goBack();
  await expect(page.getByRole("button", { name: "Get signature" })).toBeVisible();
});

test("six photos don't push the buttons off the screen", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  for (let n = 2; n <= 6; n++) {
    const [camera] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Another photo").tap()]);
    await camera.setFiles(await photoFile());
    await expect(page.getByRole("button", { name: /Remove photo/ })).toHaveCount(n);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await expect(page.locator(".pad")).toBeVisible();
});

test("custom price: 9 touches or fewer", async ({ page, context }) => {
  await setUp(context);
  const touches = await countTouches(page);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: "Custom price" }).tap();
  await page.getByLabel("What is it?").tap();
  await page.keyboard.type("Move the drain");
  await page.getByLabel(/^Price for one/).tap();
  await page.keyboard.type("93.57");
  await page.getByRole("button", { name: "Get signature" }).tap();
  await sign(page);
  await page.getByRole("button", { name: /Approve EUR.115\.09/ }).tap();
  await expect(page.locator('[data-gate="go"]')).toBeVisible();
  const total = (await touches()) + CAMERA_TOUCHES;
  console.log(`Custom price: ${total} touches, 1 signature, 2 things typed`);
  expect(total).toBeLessThanOrEqual(9);
});

test("signed without signal, kept through a reload, saved once when signal returns", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await expect(page.getByText("Mill Lane bathroom")).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await sign(page);
  await page.getByRole("button", { name: /^Approve/ }).tap();
  await expect(page.getByText("Signed on this phone, not saved yet.")).toBeVisible();
  await page.goto("/app");
  await expect(page.locator('[data-gate="go"]')).toContainText("not saved yet");
  await expect(page.getByText("1 extra on this phone, waiting for signal")).toBeVisible();
  // Two tabs both try to send it.
  const second = await context.newPage();
  await second.goto("/app");
  await expect(second.locator('[data-gate="go"]')).toBeVisible();
  await context.setOffline(false);
  await expectSaved(page);
  const { extras } = await boot(context);
  expect(extras).toHaveLength(1);
  expect(extras[0]).toMatchObject({ latest: { number: 1, status: "approved" }, approved: { totalMinor: 11_509 } });
  expect(await photosOnServer(context)).toEqual([1]);
});

test("a scribble that is too small, a typed name, and a refusal", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: "Get signature" }).tap();
  await expect(page.getByText("Add a price first.")).toBeVisible();
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  const approve = page.getByRole("button", { name: /^Approve/ });
  await approve.tap();
  await expect(page.getByText("Sign in the box first.")).toBeVisible();
  await page.locator(".pad").click();
  await approve.tap();
  await expect(page.getByText("too small to read")).toBeVisible();

  // Going back to the contractor changes nothing.
  await page.getByRole("button", { name: /^Hand back/ }).tap();
  await expect(page.getByRole("button", { name: "Get signature" })).toBeVisible();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await page.getByRole("button", { name: "Type my name instead" }).tap();
  await approve.tap();
  await expect(page.getByText("Tick the box")).toBeVisible();
  await page.getByRole("button", { name: "Decline" }).tap();
  await page.getByLabel(/^Why/).fill("Too expensive");
  await page.getByRole("button", { name: "Decline" }).tap();
  await expect(page.locator('[data-gate="stop"]')).toContainText("Anna Kowalska said no");
  await page.getByRole("button", { name: /^Hand back/ }).tap();
  await expectSaved(page);
  expect((await boot(context)).extras[0]).toMatchObject({ latest: { status: "declined" }, approved: null });
});

test("a reply lost after signing still makes one record", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  let decisions = 0;
  await page.route("**/api/sync", async (route) => {
    if (route.request().postDataJSON().type !== "decide" || decisions++) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).click();
  await page.getByRole("button", { name: "Get signature" }).click();
  await sign(page);
  await page.getByRole("button", { name: /^Approve/ }).click();
  await expect.poll(() => decisions, { timeout: 20_000 }).toBe(2);
  await page.getByRole("button", { name: /^Hand back/ }).click();
  await expectSaved(page);
  const { extras } = await boot(context);
  expect(extras).toHaveLength(1);
  expect(extras[0]!.latest).toMatchObject({ number: 1, status: "approved" });
  await context.close();
});
