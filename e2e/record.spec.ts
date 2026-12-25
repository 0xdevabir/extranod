import { expect, test, type Page } from "@playwright/test";
import { boot, clientPhone, expectSaved, photoFile, photograph, setUp, sign } from "./helpers";

const pagesIn = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;

async function onePageEach(page: Page) {
  await page.waitForLoadState("networkidle");
  for (const format of ["A4", "Letter"]) expect(pagesIn(await page.pdf({ format }))).toBe(1);
}

test("a record with a Greek name and six photos prints on one page, and the check passes", async ({ page, context, browser }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  for (let n = 2; n <= 6; n++) {
    const [camera] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Another photo").tap()]);
    await camera.setFiles(await photoFile(`#${n}a8a90`));
    await expect(page.getByRole("button", { name: /Remove photo/ })).toHaveCount(n);
  }
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await page.getByLabel("Your name").fill("Ελένη Παπαδοπούλου");
  await sign(page);
  await page.getByRole("button", { name: /^Approve/ }).tap();
  await page.getByRole("button", { name: /Hand back/ }).tap();
  await expectSaved(page);

  const [extra] = (await boot(context)).extras;
  await page.goto(`/app/extras/${extra!.id}`);
  await page.getByRole("link", { name: /Version 1, approved/ }).tap();
  await expect(page.getByText("Extra 1, version 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Signature of Ελένη Παπαδοπούλου" })).toBeVisible();
  await onePageEach(page);
  await page.getByRole("button", { name: "Check record" }).tap();
  await expect(page.getByText("Nothing has changed")).toBeVisible();
  const fingerprint = (await page.locator("article footer").innerText()).match(/[0-9a-f]{64}/)![0];

  // The client's printed copy is the same page with the same fingerprint.
  await page.goto(`/app/extras/${extra!.id}`);
  await page.getByRole("button", { name: "Make a link to the copy" }).tap();
  const link = await page.getByLabel("Private link").inputValue();
  const { client, close } = await clientPhone(browser);
  await client.goto(link);
  await expect(client.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  await onePageEach(client);
  await client.emulateMedia({ media: "print" });
  await expect(client.locator("article footer")).toContainText(fingerprint);
  await expect(client.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  await close();
});

test("a Bangla name on the record and on the end-of-job summary", async ({ page, context }) => {
  await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  await page.goto("/app");
  await photograph(page);
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Get signature" }).tap();
  await page.getByLabel("Your name").fill("রহিমা খাতুন");
  await sign(page);
  await page.getByRole("button", { name: /^Approve/ }).tap();
  await page.getByRole("button", { name: /Hand back/ }).tap();
  await expectSaved(page);

  await page.getByRole("link", { name: /New job total/ }).tap();
  await page.getByRole("link", { name: "End-of-job summary" }).tap();
  await expect(page.getByText(/Signed by রহিমা খাতুন on/)).toBeVisible();
  await expect(page.locator("dl > div").filter({ hasText: "Job total" })).toContainText("12,115.09");
  await onePageEach(page);
  const [extra] = (await boot(context)).extras;
  await page.goto(`/app/extras/${extra!.id}/record`);
  await expect(page.locator("dd", { hasText: "রহিমা খাতুন" }).first()).toBeVisible();
  await onePageEach(page);
  if (process.env.PDF_OUT) await page.pdf({ path: process.env.PDF_OUT, format: "A4" });
});
