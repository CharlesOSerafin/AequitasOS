import { expect, test } from "@playwright/test";
import { fakeApi, planned } from "./data";

test("a row can be traded for a hard one", async ({ page }) => {
  const sent = await fakeApi(page, {
    changed: { ...planned, slot: "king_rat", title: "King Rat", rpe: 9, changed: true },
  });
  await page.goto("/today");
  await page.getByRole("button", { name: "Hard rows" }).click();
  const list = page.getByRole("list", { name: "Hard rows" });
  await expect(list.getByRole("button")).toHaveCount(4);
  await list.getByRole("button", { name: /^King Rat/ }).click();
  await expect(list).toHaveCount(0);
  expect(sent[0]).toEqual({
    method: "POST",
    path: "/plan/workouts/1/session",
    body: { slot: "king_rat" },
  });
});
