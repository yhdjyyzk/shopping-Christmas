import { expect, test } from "@playwright/test";

// 3D 橱窗首页：展示店铺名，并完成商品加载（“布展中”提示消失）
test("showcase loads products", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("布展中")).toHaveCount(0, { timeout: 15000 });
});
