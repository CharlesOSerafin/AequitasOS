import { expect, test } from "@playwright/test";
import { readSchedule } from "../lib/schedule";
import { timingOf } from "../lib/today";
import { fakeApi, planned, week } from "./data";

const lift = {
  ...planned,
  id: 3,
  workout_type: "lifting",
  slot: "lift_a",
  title: "Lift A",
  minutes: 45,
  start_time: null as string | null,
};
const practice = {
  ...week.team[0],
  session_date: planned.planned_date,
  start_time: "06:00" as string | null,
  minutes: 90,
};
const day = (lifts: Partial<typeof lift>, rows: Partial<typeof practice>) => {
  const mine = { ...lift, ...lifts };
  return timingOf(mine, {
    ...week,
    team: [{ ...practice, ...rows }],
    workouts: [mine],
  });
};

test("a lift stays clear of a row on the same day", () => {
  expect(day({}, {})).toBe("Best from 1:30 PM, 6 hours after your row.");
  expect(day({}, { start_time: "16:00" })).toBe(
    "Best by 9:15 AM, 6 hours before your row."
  );
  expect(day({}, { start_time: "12:30", minutes: 120 })).toContain("as far from your row");
  expect(day({}, { start_time: null })).toContain("Leave 6 hours");
  expect(day({ start_time: "14:00" }, {})).toBeNull();
  expect(day({ start_time: "09:00" }, {})).toContain("close to your row");
  expect(day({ start_time: "07:00" }, {})).toContain("same time");
  expect(day({}, { workout_type: "lifting" })).toBeNull();
  expect(day({}, { session_date: "2026-06-11" })).toBeNull();
});

test("a pasted schedule can have times", () => {
  const read = (time: string) =>
    readSchedule(`Jun 12, ${time}, rowing, 90 min`, planned.planned_date)[0]
      .session;
  expect(read("6 am")?.start_time).toBe("06:00");
  expect(read("6:30 PM")?.start_time).toBe("18:30");
  expect(read("12:15 am")?.start_time).toBe("00:15");
  expect(read("18:30")?.start_time).toBe("18:30");
  expect(read("13 pm")).toMatchObject({ start_time: null, title: "13 pm" });
});

test("a start time can be set, and shows on Today", async ({ page }) => {
  const sent = await fakeApi(page, {
    thisWeek: {
      ...week,
      team: [practice],
      workouts: [{ ...lift, start_time: "09:00" }],
    },
  });
  await page.goto("/today");
  const card = page.getByRole("region", { name: "Today" });
  await expect(card).toContainText("9:00 AM");
  await expect(card).toContainText("6:00 AM · 90 min");
  await expect(card).toContainText("close to your row");
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Starts at").fill("14:00");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => [...sent]).toEqual([
    {
      method: "PATCH",
      path: "/plan/workouts/3",
      body: { planned_date: "2026-06-10", start_time: "14:00" },
    },
  ]);
});
