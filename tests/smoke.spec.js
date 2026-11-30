import { expect, test } from "@playwright/test";

test("stage 1 can be poured and stopped", async ({ page }) => {
  await page.goto("/?nosw=1");
  await expect(page.getByRole("heading", { name: "넘치기 직전에 멈춰라" })).toBeVisible();
  await page.getByRole("button", { name: "시작하기" }).click();
  await page.waitForFunction(() => window.__WATER__?.screen === "play");
  const kettle = await page.waitForFunction(() => {
    const p = window.__WATER__.kettleClient();
    return p && p.x > 0 ? p : null;
  });
  const point = await kettle.jsonValue();
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(650);
  await page.mouse.click(point.x, point.y);
  const grade = page.getByTestId("grade");
  await expect(grade).toBeVisible({ timeout: 8000 });
  await expect(grade).toHaveText(/완벽|훌륭|괜찮|넘쳤|더 부어야|너무 많/);
  await expect(grade).toHaveAttribute("data-grade", /PERFECT|GREAT|OK|overflow|short|over/);
});
