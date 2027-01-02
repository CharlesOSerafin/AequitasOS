import { expect, test } from "@playwright/test";
import { fakeApi } from "./data";

test("tests show their history and what they change", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/progress");
  const card = page.getByRole("region", { name: "Rowing tests" });
  await expect(card.getByRole("listitem")).toHaveCount(2);
  await expect(card).toContainText("6.0s faster");
  await expect(card).toContainText("from your log");
  await expect(card).toContainText("Hard intervals aim for about 1:51.1 /500m");
  // Only one that was typed can be deleted here.
  await expect(card.getByRole("button", { name: /^Delete/ })).toHaveCount(1);
  await card.getByRole("button", { name: "4 x 500 m" }).click();
  await expect(card.getByRole("listitem")).toContainText("1:42.0 avg");
  await expect(card.getByRole("listitem")).toContainText("2 min rest");
});

test("a test can be added and deleted", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/settings/background");
  await page.getByRole("link", { name: "Add a test" }).click();
  const card = page.getByRole("region", { name: "Rowing tests" });
  await card.getByRole("button", { name: "Add test" }).click();
  await card.getByRole("combobox").selectOption("4 x 500 m");
  await card.getByLabel("Minutes").fill("1:38.5");
  await card.getByLabel("Rest each time (min)").fill("3");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Test saved")).toBeVisible();
  expect([...sent]).toEqual([
    {
      method: "POST",
      path: "/me/tests",
      body: {
        key: "test_4x500",
        day: "2026-06-10",
        minutes: expect.closeTo((98.5 * 4) / 60, 8),
        rest_minutes: 9,
      },
    },
  ]);
  await card.getByRole("button", { name: "2k" }).click();
  await card.getByRole("button", { name: /^Delete 2k/ }).click();
  await card.getByRole("button", { name: "Delete it" }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toMatchObject({ method: "DELETE", path: "/me/tests/2" });
});
