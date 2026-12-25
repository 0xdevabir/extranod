import { expect, test } from "@playwright/test";
import { expectSaved, photograph, setUp, sign } from "./helpers";

test("the job total follows signatures, and a bill is marked and undone", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  const total = page.getByRole("link", { name: /New job total/ });
  await expect(total).toContainText("12,000.00");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await sign(page);
  await page.getByRole("button", { name: /^Approve/ }).tap();
  await page.getByRole("button", { name: /Hand back/ }).tap();
  await expect(total).toContainText("12,115.09");
  await expectSaved(page);

  await total.tap();
  const line = (label: string) => page.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });
  await expect(line("New job total")).toContainText("12,115.09");
  await expect(line("Not billed yet")).toContainText("115.09");
  await page.getByRole("link", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Mark as billed" }).tap();
  await expect(page.getByText(/115\.09 marked as billed on/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark as billed" })).toHaveCount(0);

  await page.locator("header").getByRole("link", { name: "Bathroom" }).tap();
  await expect(line("Billed")).toContainText("115.09");
  await expect(line("Not billed yet")).toContainText("0.00");
  await page.getByRole("link", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Undo the last mark" }).tap();
  await expect(page.getByRole("button", { name: "Mark as billed" })).toBeVisible();
  await expect(page.getByText("Last billed mark taken off")).toBeVisible();
});
