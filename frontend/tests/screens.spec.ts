import { expect, test, type Page } from "@playwright/test";
import { fakeApi, unplanned, workouts } from "./data";

const SCREENS = [
  { path: "/", shows: "Athletic Training, Performance and Recovery" },
  { path: "/login", shows: "Welcome back" },
  { path: "/register", shows: "Create your account" },
  { path: "/today", shows: "Easy day" },
  { path: "/plan", shows: "June 2026" },
  { path: "/log", shows: "Log a workout" },
  { path: "/progress", shows: "Training load" },
  { path: "/settings", shows: "Units and display" },
  { path: "/settings/background", shows: "Your training week" },
];

function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Main" });
}

for (const { path, shows } of SCREENS) {
  test(`${path} opens and fits`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await fakeApi(page);
    await page.goto(path);

    await expect(page.getByText(shows).first()).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);

    // Everything has to fit the width, also what the page would clip.
    const tooWide = await page.locator("main *").evaluateAll((elements) =>
      elements
        .filter((e) => {
          const box = e.getBoundingClientRect();
          return box.width > 1 && (box.right > innerWidth + 1 || box.left < -1);
        })
        .map((e) => e.outerHTML.slice(0, 100))
    );
    expect(tooWide).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test("the four tabs, the profile and the settings lead to their screens", async ({
  page,
}) => {
  await fakeApi(page);
  await page.goto("/today");
  await expect(mainNav(page).getByRole("link")).toHaveText([
    "Today",
    "Plan",
    "Log",
    "Progress",
  ]);

  for (const name of ["Plan", "Log", "Progress", "Today"]) {
    await mainNav(page).getByRole("link", { name }).click();
    await expect(page).toHaveURL(`/${name.toLowerCase()}`);
  }
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL("/settings");

  await page.goto("/today");
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL("/settings/account");
});

test("the logo sits in the middle, between the profile and the settings", async ({
  page,
}) => {
  await fakeApi(page);
  await page.goto("/today");
  const box = async (name: string) =>
    (await page.getByRole("link", { name, exact: true }).boundingBox())!;
  const [profile, logo, settings] = [
    await box("Profile"),
    await box("Argo"),
    await box("Settings"),
  ];

  const width = await page.evaluate(() => document.body.clientWidth);
  expect(Math.abs(logo.x + logo.width / 2 - width / 2)).toBeLessThan(2);
  expect(profile.x + profile.width).toBeLessThan(logo.x);
  expect(settings.x).toBeGreaterThan(logo.x + logo.width);
});

test("the old addresses still work", async ({ page }) => {
  await fakeApi(page);
  for (const [from, to] of [
    ["/dashboard", "/today"],
    ["/workouts", "/log"],
    ["/goals", "/progress"],
  ]) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
  }
});

test("Today shows the workout, the week and tomorrow", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/today");

  await expect(page.getByRole("heading", { name: "Easy row" })).toBeVisible();
  await expect(page.getByText("10,000 m")).toBeVisible();
  await expect(page.getByText("2:27–2:32 /500m")).toBeVisible();
  // 45 rowed and 45 lifted, of 45 + 50 planned, a 90 practice and the lift.
  await expect(page.getByText("of 3h 50m")).toBeVisible();
  await expect(page.getByText("1h 30m")).toBeVisible();
  await expect(page.getByText("1/3")).toBeVisible();
  await expect(page.getByText("1/1")).toBeVisible();
  await expect(page.getByText("Morning practice")).toBeVisible();
});

test("Log it fills in the suggestion and saves it", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/today");
  await page.getByRole("link", { name: "Log it" }).click();

  await expect(page.getByLabel("Minutes")).toHaveValue("50");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL("/log");
  await expect(page.getByLabel("Minutes")).toHaveValue("");
  expect(sent[0]).toMatchObject({
    method: "POST",
    path: "/workouts/",
    body: {
      workout_type: "rowing",
      duration_minutes: 50,
      distance_meters: 10_000,
      workout_date: "2026-06-10",
    },
  });
});

test("Change it swaps the sport", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Change it" }).click();
  await page.getByLabel("Sport").selectOption("running");

  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    method: "PATCH",
    path: "/plan/workouts/1",
    body: { workout_type: "running" },
  });
});

test("an unplanned week can be planned from Today", async ({ page }) => {
  const sent = await fakeApi(page, { thisWeek: unplanned });
  await page.goto("/today");
  await page.getByRole("button", { name: "Plan this week" }).click();

  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ method: "PUT", path: "/plan/weeks/2026-06-08" });
});

test("Log keeps the history short until asked", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/log");
  const rows = page.getByRole("button", { name: /^Edit / });
  await expect(rows).toHaveCount(8);
  await page.getByRole("button", { name: "Show 4 more of 12" }).click();
  await expect(rows).toHaveCount(workouts.length);
});

test("a day in the strip opens in the plan", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/today");
  await page.getByRole("link", { name: /^Thu, Jun 11/ }).click();
  await expect(page).toHaveURL("/plan?day=2026-06-11");
  await expect(page.getByRole("heading", { name: "Morning practice" })).toBeVisible();
});
