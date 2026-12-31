import { expect, test } from "@playwright/test";
import { fakeApi, week } from "./data";

const comeback = { last_logged: "2026-06-04", sport: null, until: "2026-06-14" };

test("a gap in the log is asked about before how you feel", async ({ page }) => {
  const sent = await fakeApi(page, {
    thisWeek: { ...week, check: null, comeback },
  });
  await page.goto("/today");
  await expect(page.getByText("Nothing logged since Thu, Jun 4.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rough" })).toHaveCount(0);
  await page.getByRole("button", { name: "Ease back in" }).click();
  await expect(page.getByText("Workouts made lighter")).toBeVisible();
  expect([...sent]).toEqual([
    { method: "POST", path: "/plan/comeback", body: { today: "2026-06-10" } },
  ]);
});

test("the plan can stay as it is after a pause", async ({ page }) => {
  const sent = await fakeApi(page, {
    thisWeek: { ...week, comeback: { ...comeback, last_logged: null, sport: "rowing" } },
  });
  await page.goto("/today");
  await expect(page.getByRole("group", { name: "Ease back in?" })).toContainText(
    "Your rowing workouts through Sun, Jun 14 can start light"
  );
  await page.getByRole("button", { name: "Keep the plan" }).click();
  await expect.poll(() => [...sent]).toEqual([
    { method: "PUT", path: "/plan/today", body: { today: "2026-06-10", settled: true } },
  ]);
});
