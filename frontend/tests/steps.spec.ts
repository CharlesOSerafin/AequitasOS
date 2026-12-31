import { expect, test } from "@playwright/test";
import { fakeApi, week } from "./data";

const step = {
  exercise: "Back squat",
  workout_id: 12,
  direction: "up" as const,
  from_kg: 100,
  to_kg: 105,
};

test("a change in weight waits for a yes", async ({ page }) => {
  const sent = await fakeApi(page, {
    thisWeek: {
      ...week,
      lift_steps: [
        step,
        { ...step, exercise: "Bench pull", direction: "down", from_kg: 80, to_kg: 75 },
      ],
    },
  });
  await page.goto("/today");
  await expect(page.getByText("Every rep done at 100 kg")).toBeVisible();
  await expect(page.getByText("Missed reps twice at 80 kg")).toBeVisible();
  await page.getByRole("button", { name: "Change Back squat to 105 kg" }).click();
  await page.getByRole("button", { name: "Keep Bench pull at 80 kg" }).click();
  await expect.poll(() => [...sent]).toEqual(
    [
      { exercise: "Back squat", accept: true },
      { exercise: "Bench pull", accept: false },
    ].map((body) => ({
      method: "POST",
      path: "/plan/lift-steps",
      body: { today: "2026-06-10", workout_id: 12, ...body },
    }))
  );
});
