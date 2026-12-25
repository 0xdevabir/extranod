import { expect, test, type Page } from "@playwright/test";
import Database from "better-sqlite3";
import { expectSaved, photograph, setUp } from "./helpers";

/** The label is whole, inside its picture and not covered. */
async function readable(page: Page, text: string) {
  const tag = page.getByText(text, { exact: true });
  await expect(tag).toBeVisible();
  await tag.scrollIntoViewIfNeeded();
  const fits = await tag.evaluate((el) => {
    const [own, picture] = [el.getBoundingClientRect(), el.parentElement!.getBoundingClientRect()];
    const inside = own.left >= picture.left && own.right <= picture.right && own.bottom <= picture.bottom;
    return inside && el.scrollWidth <= el.clientWidth && document.elementFromPoint(own.x + own.width / 2, own.y + own.height / 2) === el;
  });
  expect(fits).toBe(true);
}

test("every small picture of the demo business says it is a demo", async ({ page, context }) => {
  const { email, jobId } = await setUp(context, [{ name: "Move the drain", unitPriceMinor: 9_357 }]);
  const db = new Database(".data-e2e/extranod.db");
  db.prepare("update businesses set is_demo = 1 where id = (select business_id from users where email = ?)").run(email);
  db.close();

  await page.goto("/app");
  await photograph(page);
  await readable(page, "Demo photo");
  await page.getByRole("button", { name: /Move the drain/ }).tap();
  await page.getByRole("button", { name: "Extras" }).tap();
  await expectSaved(page);
  await readable(page, "Demo");
  await page.goto(`/app/jobs/${jobId}`);
  await readable(page, "Demo");
});
