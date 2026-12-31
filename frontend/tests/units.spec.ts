import { expect, test } from "@playwright/test";
import { fakeApi, user, workout } from "./data";

const mixed = {
  ...user,
  rowing_unit: "m" as const,
  running_unit: "mi" as const,
  biking_unit: "km" as const,
};
const logged = [
  { ...workout(91, "2026-06-10", "rowing", 40), distance_meters: 10000 },
  { ...workout(92, "2026-06-10", "running", 48), distance_meters: 9656.064 },
  { ...workout(93, "2026-06-10", "biking", 60), distance_meters: 30000 },
];

test("each sport is shown in its own unit", async ({ page }) => {
  await fakeApi(page, { user: mixed, logged });
  await page.goto("/log");
  const main = page.getByRole("main");
  await expect(main).toContainText("10,000 m");
  await expect(main).toContainText("6 mi");
  await expect(main).toContainText("30 km");
  // 48 minutes over 6 miles.
  await expect(main).toContainText("8:00");
});

test("distances of different sports aren't added together", async ({ page }) => {
  await fakeApi(page, { user: mixed, logged });
  await page.goto("/progress");
  const sports = page.getByRole("group", { name: "Sport" });
  await sports.getByRole("button", { name: "Biking" }).click();
  await expect(sports.getByRole("button", { name: "Biking" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(page.getByText("30 km")).not.toHaveCount(0);
});

test("one sport's unit can be changed on its own", async ({ page }) => {
  const sent = await fakeApi(page, { user: mixed });
  await page.goto("/settings/preferences");
  await page
    .getByRole("group", { name: "Running", exact: true })
    .getByText("km", { exact: true })
    .click();
  await expect.poll(() => [...sent]).toEqual([
    { method: "PATCH", path: "/me", body: { running_unit: "km" } },
  ]);
});

test("three sports fit next to a long distance", async ({ page }) => {
  await fakeApi(page, { user: mixed, logged });
  await page.goto("/progress");
  await expect(page.getByRole("group", { name: "Sport" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
  ).toBeLessThanOrEqual(0);
});
