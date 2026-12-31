import { expect, test, type Page } from "@playwright/test";
import { fakeApi } from "./data";

const LATEST = "Edit lifting, Tue, Jun 9";

async function deleteLatest(page: Page) {
  await page.getByRole("button", { name: LATEST }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByRole("button", { name: LATEST })).toHaveCount(0);
}

async function fillRow(page: Page, minutes: string, meters: string) {
  await page.getByLabel("Minutes").fill(minutes);
  await page.getByLabel("Distance (m)").fill(meters);
}

const save = (page: Page) =>
  page.getByRole("button", { name: "Save workout" }).click();

test("deleting asks first and can be undone", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/log");
  await page.getByRole("button", { name: LATEST }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();

  await deleteLatest(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: LATEST })).toBeVisible();
  // Longer than the time to undo.
  await page.waitForTimeout(8500);
  expect(sent).toHaveLength(0);
});

test("a deleted workout is gone once the time to undo is over", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/log");
  await deleteLatest(page);
  expect(sent).toHaveLength(0);
  await expect.poll(() => sent, { timeout: 10_000 }).toHaveLength(1);
  expect(sent[0]).toMatchObject({ method: "DELETE", path: "/workouts/12" });
});

test("closing the app finishes a deletion", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/log");
  await deleteLatest(page);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => sent).toHaveLength(1);
});

test("kilometers typed as meters are caught", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/log");
  await fillRow(page, "41", "9.5");
  await save(page);
  await expect(page.getByText("9.5 m in 41 min doesn't look right.")).toBeVisible();
  expect(sent).toHaveLength(0);

  await page.getByRole("button", { name: "Save as 9,500 m" }).click();
  await expect(page.getByText("Workout saved")).toBeVisible();
  expect(sent[0].body).toMatchObject({ distance_meters: 9500 });
});

test("the same workout twice is caught, and can be saved anyway", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/log");
  await page.getByLabel("Date").fill("2026-06-08");
  await fillRow(page, "45", "9000");
  await save(page);
  await expect(page.getByText("You already have this rowing workout")).toBeVisible();
  await page.getByRole("button", { name: "Save anyway" }).click();
  await expect(page.getByText("Workout saved")).toBeVisible();
  expect(sent).toHaveLength(1);
});

test("a half-typed row survives a reload", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/log");
  await fillRow(page, "41", "9500");
  await page.getByLabel("Notes").fill("felt smooth");
  await page.reload();

  await expect(page.getByText("This one isn't saved yet.")).toBeVisible();
  await expect(page.getByLabel("Minutes")).toHaveValue("41");
  await expect(page.getByLabel("Distance (m)")).toHaveValue("9500");
  await expect(page.getByLabel("Notes")).toHaveValue("felt smooth");

  await page.getByRole("button", { name: "Clear it" }).click();
  await page.reload();
  await expect(page.getByLabel("Minutes")).toHaveValue("");
});

test("a suggestion doesn't replace what was typed", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/log");
  await fillRow(page, "41", "9500");
  await page.goto("/today");
  await page.getByRole("link", { name: "Log it" }).click();
  await expect(page.getByLabel("Minutes")).toHaveValue("41");
  await page.getByRole("button", { name: "Use the suggestion instead" }).click();
  await expect(page.getByLabel("Minutes")).toHaveValue("50");
});

test("a save that fails keeps the workout for later", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/log");
  await fillRow(page, "41", "9500");
  sent.state.down = true;
  await save(page);
  await expect(page.getByText(/^Can't reach your Mac/)).toBeVisible();
  await expect(page.getByText("Not saved yet.")).toBeVisible();

  sent.state.down = false;
  await save(page);
  await expect(page.getByText("Workout saved")).toBeVisible();
  expect(sent).toHaveLength(1);
});

test("without the server, the last training still shows", async ({ page }) => {
  const sent = await fakeApi(page);
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "Easy row" })).toBeVisible();
  sent.state.down = true;
  await page.reload();

  await expect(page.getByRole("heading", { name: "Can't reach your Mac" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Easy row" })).toBeVisible();

  sent.state.down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Can't reach your Mac" })).toHaveCount(0);
});

test("without the server or anything saved, it says what to do", async ({ page }) => {
  const sent = await fakeApi(page);
  sent.state.down = true;
  await page.goto("/log");
  await expect(page.getByText("Check that it's awake")).toBeVisible();
  await expect(page.getByText("Log a workout")).toHaveCount(0);
});

test("search finds old workouts", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/log");
  const rows = page.getByRole("button", { name: /^Edit / });
  const search = page.getByLabel("Search workouts");

  await search.fill("back squat june");
  await expect(rows).toHaveCount(1);
  await search.fill("9k may");
  await expect(page.getByText("5 workouts found")).toBeVisible();
  await search.fill("2k");
  await expect(page.getByText("Nothing matches.")).toBeVisible();
  await search.fill("");
  await page.getByLabel("Type", { exact: true }).last().selectOption("lifting");
  await expect(page.getByText("6 workouts found")).toBeVisible();
});
