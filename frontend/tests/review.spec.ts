import { expect, test } from "@playwright/test";
import { fakeApi, week } from "./data";

const review = {
  week_start: "2026-06-01",
  planned_minutes: 480,
  done_minutes: 470,
  share: 0.97,
  sessions: 8,
  sessions_done: 7,
  good: 3,
  ok: 1,
  rough: 0,
  reason: "fine",
  hours: 8,
  new_hours: 8.5,
  next_planned: true,
};

test("the review offers a change to the usual week", async ({ page }) => {
  const sent = await fakeApi(page, { thisWeek: { ...week, review } });
  await page.goto("/today");
  const card = page.getByRole("region", { name: "Week in review" });
  await expect(card).toContainText("7h 50m of 8h");
  await expect(card).toContainText("7/8");
  await expect(card).toContainText("3 good, 1 OK");
  await expect(card).toContainText("This week is planned already");
  await card.getByRole("button", { name: "Up to 8h 30m" }).click();
  await expect(page.getByText("Your usual week is now 8h 30m")).toBeVisible();
  expect([...sent]).toEqual([
    {
      method: "POST",
      path: "/plan/review",
      body: { today: "2026-06-10", week_start: "2026-06-01", hours: 8.5 },
    },
  ]);
});

test("a week that changes nothing can be closed", async ({ page }) => {
  const sent = await fakeApi(page, {
    thisWeek: {
      ...week,
      review: { ...review, reason: "less", share: 0.5, new_hours: 8 },
    },
  });
  await page.goto("/today");
  const card = page.getByRole("region", { name: "Week in review" });
  await expect(card).toContainText("log it first");
  await expect(card.getByRole("button")).toHaveCount(1);
  await card.getByRole("button", { name: "Got it" }).click();
  await expect.poll(() => [...sent]).toMatchObject([{ body: { hours: 8 } }]);
});
