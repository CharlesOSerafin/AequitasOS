import { expect, test, type Page } from "@playwright/test";
import { fakeApi, planned, unplanned, user, week } from "./data";

const card = (page: Page) => page.getByRole("region", { name: "Today" });
const asked = { ...week, check: null };

test("a rough day offers an easy version", async ({ page }) => {
  const sent = await fakeApi(page, { thisWeek: asked });
  await page.goto("/today");
  await page.getByRole("button", { name: "Rough" }).click();
  await expect.poll(() => [...sent]).toEqual([
    {
      method: "PUT",
      path: "/plan/today",
      body: { today: "2026-06-10", feel: "rough" },
    },
  ]);

  await page.unrouteAll({ behavior: "wait" });
  const later = await fakeApi(page, {
    thisWeek: { ...week, check: { feel: "rough", settled: false } },
    changed: { ...planned, minutes: 30, changed: true },
  });
  await page.goto("/today");
  await expect(page.getByRole("button", { name: "Rough" })).toHaveCount(0);
  await page.getByRole("button", { name: "Easy version" }).click();
  await expect.poll(() => [...later]).toMatchObject([
    { path: "/plan/workouts/1/version", body: { kind: "easy" } },
  ]);
});

test("nothing is asked once it's settled or there's nothing to do", async ({
  page,
}) => {
  await fakeApi(page, {
    thisWeek: { ...week, check: { feel: "rough", settled: true } },
  });
  await page.goto("/today");
  await expect(card(page)).toContainText("Easy row");
  await expect(page.getByRole("button", { name: "Easy version" })).toHaveCount(0);

  await page.unrouteAll({ behavior: "wait" });
  await fakeApi(page, { thisWeek: { ...asked, workouts: [] } });
  await page.goto("/today");
  await expect(card(page)).toContainText("Rest day");
  await expect(page.getByText("How do you feel?")).toHaveCount(0);
});

test("a missed hard session can move", async ({ page }) => {
  const missed = {
    ...planned,
    id: 3,
    slot: "intervals",
    title: "Intervals",
    planned_date: "2026-06-09",
  };
  const sent = await fakeApi(page, {
    thisWeek: {
      ...week,
      workouts: [missed, planned],
      advice: { kind: "missed", workout_id: 3, day: "2026-06-12" },
    },
  });
  await page.goto("/today");
  const offer = page.getByRole("group", { name: /Yesterday's session/ });
  await expect(offer).toContainText("Intervals, rowing");
  await expect(offer).toContainText("Jun 12");
  await page.getByRole("button", { name: "Move it" }).click();
  await expect(page.getByText("Workout moved")).toBeVisible();
  expect(sent[0]).toMatchObject({
    path: "/plan/catch-up",
    body: { today: "2026-06-10" },
  });
});

test("a big day yesterday offers less today, and that can be left", async ({
  page,
}) => {
  const sent = await fakeApi(page, {
    thisWeek: {
      ...week,
      advice: { kind: "more", workout_id: 1, day: "2026-06-10" },
    },
  });
  await page.goto("/today");
  await expect(card(page)).toContainText("more than planned yesterday");
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect.poll(() => [...sent]).toMatchObject([
    { path: "/plan/today", body: { settled: true } },
  ]);
});

test("a workout can be shortened or stopped for pain", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Short on time" }).click();
  await expect.poll(() => sent).toHaveLength(1);

  await page.getByRole("button", { name: "Pain or sick" }).click();
  await expect(page.getByLabel("Stop")).toHaveValue("rowing");
  await page.getByRole("button", { name: "Pause it" }).click();
  await expect.poll(() => sent).toHaveLength(2);
  await expect(page.getByLabel("Stop")).toHaveCount(0);

  await page.getByRole("button", { name: "Pain or sick" }).click();
  await page.getByRole("button", { name: "Sick", exact: true }).click();
  await page.getByRole("button", { name: "Pause it" }).click();
  await expect.poll(() => sent).toHaveLength(3);

  expect(sent.map(({ path, body }) => [path, body])).toEqual([
    ["/plan/workouts/1/version", { kind: "short" }],
    ["/plan/pauses", { today: "2026-06-10", reason: "pain", sport: "rowing" }],
    ["/plan/pauses", { today: "2026-06-10", reason: "illness", sport: null }],
  ]);
});

test("a paused sport isn't suggested until it's over", async ({ page }) => {
  const sent = await fakeApi(page, {
    thisWeek: {
      ...asked,
      pauses: [
        { id: 7, reason: "pain", sport: "rowing", started: "2026-06-09" },
      ],
      workouts: [{ ...planned, paused: true, can_harden: false }],
    },
  });
  await page.goto("/today");
  await expect(page.getByText("Rowing is paused")).toBeVisible();
  await expect(card(page)).toContainText("Rest day");
  await expect(page.getByRole("link", { name: "Log it" })).toHaveCount(0);

  await page.getByRole("button", { name: "I'm better" }).click();
  await expect(page.getByRole("button", { name: "Adjust it" })).toBeVisible();
  expect(sent[0]).toMatchObject({
    path: "/plan/pauses/7/end",
    body: { today: "2026-06-10" },
  });
});

test("Today leads to the setup, also on a day with a practice", async ({
  page,
}) => {
  await fakeApi(page, {
    user: { ...user, weekly_hours: null, plan_start: null },
    thisWeek: {
      ...unplanned,
      kind: null,
      team: [{ ...week.team[0], session_date: "2026-06-10" }],
    },
  });
  await page.goto("/today");
  await expect(card(page)).toContainText("Morning practice");
  await page.getByRole("link", { name: "Set up your week" }).click();
  await expect(page.getByLabel("Hours in a usual week")).toBeInViewport();
});

test("a week can be planned from a day with a practice", async ({ page }) => {
  await fakeApi(page, {
    thisWeek: {
      ...unplanned,
      team: [{ ...week.team[0], session_date: "2026-06-10" }],
    },
  });
  await page.goto("/today");
  await expect(
    page.getByRole("button", { name: "Plan this week" })
  ).toBeVisible();
});
