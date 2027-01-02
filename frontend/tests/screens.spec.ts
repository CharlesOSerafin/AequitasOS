import { expect, test, type Page } from "@playwright/test";
import {
  fakeApi,
  planned,
  TODAY,
  unplanned,
  week,
  workout,
  workouts,
} from "./data";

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
  await expect(page.getByText("18–20 spm")).toBeVisible();
  // 45 rowed and 45 lifted, of 45 + 50 planned, a 90 practice and the lift.
  await expect(page.getByText("of 3h 50m")).toBeVisible();
  await expect(page.getByText("1h 30m")).toBeVisible();
  await expect(page.getByText("1/3")).toBeVisible();
  await expect(page.getByText("1/1")).toBeVisible();
  await expect(page.getByText("Morning practice")).toBeVisible();
});

function todayCard(page: Page) {
  return page.getByRole("region", { name: "Today", exact: true });
}

// This week, with today's suggestion done by that workout.
function weekDoneBy(id: number, extra: Partial<typeof planned>[] = []) {
  return {
    ...week,
    workouts: [
      week.workouts[0],
      { ...planned, workout_id: id },
      ...extra.map((change) => ({ ...planned, ...change })),
    ],
  };
}

test("Today shows what was done, and the plan if that was different", async ({
  page,
}) => {
  const row = {
    ...workout(20, TODAY, "rowing", 62),
    distance_meters: 13_000,
    intensity_rpe: 5,
  };
  await fakeApi(page, { thisWeek: weekDoneBy(20), logged: [row] });
  await page.goto("/today");

  const card = todayCard(page);
  await expect(card.getByRole("heading", { name: "13,000 m row" })).toBeVisible();
  await expect(card).toContainText("13,000 m");
  await expect(card).toContainText("62 min");
  await expect(card).toContainText(
    "Planned: Easy row · 10,000 m · 50 min · RPE 3"
  );
  await expect(card.getByRole("link", { name: "Log it" })).toHaveCount(0);
});

test("a practice is named by what was done, with its time to the second", async ({
  page,
}) => {
  const row = { ...workout(20, TODAY, "rowing", 29.49), distance_meters: 8000 };
  await fakeApi(page, {
    logged: [row],
    thisWeek: {
      ...week,
      workouts: [],
      team: [
        {
          ...week.team[0],
          session_date: TODAY,
          title: "10k with firm strokes",
          minutes: 50,
          rpe: 4,
          workout_id: 20,
        },
      ],
    },
  });
  const plan = "Planned: 10k with firm strokes · 50 min · RPE 4";
  for (const path of ["/today", `/plan?day=${TODAY}`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "8,000 m row" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /firm/ })).toHaveCount(0);
    await expect(page.getByText(plan)).toBeVisible();
    await expect(page.getByRole("main")).toContainText("29:29");
    await expect(page.getByRole("main")).not.toContainText("29.49");
  }
});

test("a time can be typed with seconds", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/log");
  const minutes = page.getByLabel("Minutes");
  await minutes.pressSequentially("29.");
  await expect(page.getByLabel("Seconds")).toBeFocused();
  await page.keyboard.type("29");
  await expect(minutes).toHaveValue("29");
  await expect(page.getByLabel("Seconds")).toHaveValue("29");
  await page.getByLabel(/Distance/).fill("8000");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect.poll(() => sent.length).toBe(1);
  const { duration_minutes } = sent[0].body as { duration_minutes: number };
  expect(duration_minutes * 60).toBeCloseTo(29 * 60 + 29);
});

test("Today leaves the plan out if it was followed", async ({ page }) => {
  const row = { ...workout(20, TODAY, "rowing", 49), distance_meters: 10_020 };
  await fakeApi(page, { thisWeek: weekDoneBy(20), logged: [row] });
  await page.goto("/today");

  await expect(todayCard(page)).toContainText("10,020 m");
  await expect(todayCard(page)).not.toContainText("Planned");
});

test("another sport stands in for the suggested one", async ({ page }) => {
  await fakeApi(page, { logged: [workout(20, TODAY, "running", 40)] });
  await page.goto("/today");

  const card = todayCard(page);
  await expect(card.getByRole("heading", { name: "Run", exact: true })).toBeVisible();
  await expect(card).toContainText("Planned: Easy row");
  await expect(card.getByRole("link", { name: "Log it" })).toHaveCount(0);
});

for (const [name, logged] of [
  ["a short jog", workout(20, TODAY, "running", 10)],
  ["a lift", workout(20, TODAY, "lifting", 45)],
] as const) {
  test(`${name} leaves the suggestion to do`, async ({ page }) => {
    await fakeApi(page, { logged: [logged] });
    await page.goto("/today");

    const card = todayCard(page);
    await expect(card.getByRole("heading", { name: "Easy row" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Log it" })).toBeVisible();
    await expect(card.getByLabel("Done")).toHaveCount(1);
    await expect(card).not.toContainText("Planned");
  });
}

test("with two sessions, one can be done and one to do", async ({ page }) => {
  const lift = {
    id: 3,
    workout_type: "lifting",
    slot: "lift",
    title: "Full body",
    distance_meters: null,
    speed_low: null,
    speed_high: null,
  };
  const row = { ...workout(20, TODAY, "rowing", 50), distance_meters: 10_000 };
  await fakeApi(page, { thisWeek: weekDoneBy(20, [lift]), logged: [row] });
  await page.goto("/today");

  const card = todayCard(page);
  await expect(card.getByRole("heading")).toHaveText(["Full body", "10,000 m row"]);
  await expect(card.getByLabel("Done")).toHaveCount(1);
  await expect(card.getByRole("link", { name: "Log it" })).toBeVisible();
});

test("a week can still be planned after logging today", async ({ page }) => {
  await fakeApi(page, {
    thisWeek: unplanned,
    logged: [workout(20, TODAY, "rowing", 40)],
  });
  await page.goto("/today");

  await expect(page.getByRole("button", { name: "Plan this week" })).toBeVisible();
  await expect(todayCard(page)).toContainText("8,000 m");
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

test("Easier and Harder change the suggestion", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Harder" }).click();
  await expect.poll(() => sent).toHaveLength(1);
  await page.getByRole("button", { name: "Easier" }).click();
  await expect.poll(() => sent).toHaveLength(2);

  expect(sent.map(({ path, body }) => [path, body])).toEqual([
    ["/plan/workouts/1/step", { direction: "harder" }],
    ["/plan/workouts/1/step", { direction: "easier" }],
  ]);
});

test("a harder day offers to adjust the week", async ({ page }) => {
  const sent = await fakeApi(page, {
    changed: { ...planned, slot: "steady_hard", rpe: 6, minutes: 40, changed: true },
  });
  await page.goto("/today");
  await page.getByRole("button", { name: "Harder" }).click();
  await page.getByRole("button", { name: "Adjust it" }).click();

  await expect(page.getByText("Week adjusted")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adjust it" })).toHaveCount(0);
  expect(sent[1]).toMatchObject({
    method: "PUT",
    path: "/plan/weeks/2026-06-08",
    body: { adjust: true },
  });
});

test("a changed workout says so and can be put back", async ({ page }) => {
  const sent = await fakeApi(page, {
    thisWeek: {
      ...week,
      workouts: [
        {
          ...planned,
          changed: true,
          can_harden: false,
          warning: "That makes two hard days in a row.",
        },
      ],
    },
  });
  await page.goto("/today");

  const card = todayCard(page);
  await expect(card).toContainText("Changed by you");
  await expect(card).toContainText("two hard days in a row");
  await expect(card.getByRole("button", { name: "Harder" })).toBeDisabled();
  await card.getByRole("button", { name: "Put it back" }).click();
  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0].path).toBe("/plan/workouts/1/restore");
});

test("Edit changes everything about a workout", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Edit", exact: true }).click();

  const form = page.getByRole("form", { name: "Edit the workout" });
  await expect(form.getByLabel("Name")).toHaveValue("Easy row");
  await expect(form.getByLabel("Split (/500m)")).toHaveValue("2:30.0");
  await expect(form.getByLabel("Rate (spm)")).toHaveValue("19");
  await form.getByRole("button", { name: "Clear it" }).click();
  await form.getByLabel("Name").fill("Pyramid");
  await form.getByLabel("Rate (spm)").fill("28");
  await form.getByLabel("Minutes").fill("55");
  await form.getByLabel("RPE, 1–10").fill("7");
  await form.getByLabel("Split (/500m)").fill("2.05");
  await expect(form.getByRole("alert")).toBeVisible();
  await form.getByLabel("Split (/500m)").fill("2:05");
  await form.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    method: "PUT",
    path: "/plan/workouts/1",
    body: {
      workout_type: "rowing",
      title: "Pyramid",
      minutes: 55,
      distance_meters: null,
      rpe: 7,
      detail: null,
      speed: 240,
      stroke_rate: 28,
    },
  });
  await expect(form).toHaveCount(0);
});

test("Edit keeps the app's targets when only the sport changes", async ({
  page,
}) => {
  const sent = await fakeApi(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const form = page.getByRole("form", { name: "Edit the workout" });
  await form.getByLabel("Sport").selectOption("running");
  await form.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    method: "PATCH",
    path: "/plan/workouts/1",
    body: { workout_type: "running" },
  });
});

test("a lift the user wrote opens filled in", async ({ page }) => {
  const sets = [1, 2, 3].map(() => ({
    exercise: "Front squat",
    reps: 5,
    weight_kg: 80,
  }));
  await fakeApi(page, {
    thisWeek: {
      ...week,
      workouts: [
        {
          ...planned,
          workout_type: "lifting",
          slot: "own",
          title: "Legs",
          distance_meters: null,
          speed_low: null,
          speed_high: null,
          changed: true,
          sets,
        },
      ],
    },
  });
  await page.goto("/today");
  await expect(todayCard(page)).toContainText("Front squat 3 × 5 at 80 kg");
  await page.getByRole("link", { name: "Log it" }).click();
  await expect(page.getByLabel("Exercise")).toHaveValue("Front squat");
  await expect(page.getByLabel(/^Weight in kg/)).toHaveCount(3);
});

test("usual numbers say where they come from and can be typed", async ({
  page,
}) => {
  const sent = await fakeApi(page);
  await page.goto("/settings/background");

  const rows = page.getByRole("listitem");
  await expect(rows.filter({ hasText: "Easy rows" })).toContainText(
    "A guess, from 2 rows"
  );
  await expect(rows.filter({ hasText: "Easy rows" })).toContainText("2:30.0 /500m");
  await expect(rows.filter({ hasText: "Hard rows" })).toContainText("From your 2k on");
  await expect(rows.filter({ hasText: "Back squat" })).toContainText("100 kg × 5");
  await expect(rows.filter({ hasText: "Hard runs" })).toContainText("None logged yet");

  await page.getByRole("button", { name: "Edit Easy rows" }).click();
  await expect(page.getByLabel("Minutes")).toHaveValue("2");
  await expect(page.getByLabel("Seconds")).toHaveValue("30");
  await page.getByLabel("Minutes").fill("0");
  await page.getByLabel("Seconds").fill("0");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(page.getByText("Type the minutes and seconds.")).toBeVisible();
  // Key by key, so that a point on its own isn't lost.
  await page.getByLabel("Minutes").fill("");
  await page.getByLabel("Minutes").pressSequentially("2");
  await page.getByLabel("Seconds").fill("");
  await page.getByLabel("Seconds").pressSequentially("10.9");
  await expect(page.getByLabel("Seconds")).toHaveValue("10.9");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();

  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    method: "PUT",
    path: "/me/usual",
    body: { key: "easy_row", speed: expect.closeTo((500 * 60) / 130.9, 8) },
  });

  await page.getByRole("button", { name: "Edit Easy rows" }).click();
  // Pasted or typed in one go works too.
  await page.getByLabel("Minutes").fill("2:05.5");
  await expect(page.getByLabel("Seconds")).toHaveValue("05.5");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect.poll(() => sent).toHaveLength(2);
  expect(sent[1].body).toEqual({
    key: "easy_row",
    speed: expect.closeTo((500 * 60) / 125.5, 8),
  });
});

test("a day turned into rest can be put back", async ({ page }) => {
  await fakeApi(page, {
    thisWeek: {
      ...week,
      workouts: [
        {
          ...planned,
          workout_type: "off",
          slot: "rest",
          title: "Rest",
          minutes: 0,
          rpe: 0,
          distance_meters: null,
          changed: true,
          can_ease: false,
        },
      ],
    },
  });
  await page.goto("/today");
  await expect(todayCard(page)).toContainText("Rest day");
  await expect(todayCard(page).getByRole("button", { name: "Put it back" })).toBeVisible();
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
