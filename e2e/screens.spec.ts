import { test } from "@playwright/test";
import { GRANITE, ADMIN, addToCart, checkoutAndPay, signIn, waitForOrderStatus } from "./helpers";

const DIR = "/tmp/claude-0/-home-user-Crusher-life-website/3de9c901-1d37-573d-a075-ed1b09069335/scratchpad/e2e-shots";

test.skip(process.env.SCREENSHOTS !== "1", "set SCREENSHOTS=1 to capture screenshots");

for (const [label, width, height] of [["1440", 1440, 900], ["390", 390, 844]] as const) {
  test(`screenshots @${label}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    const shot = (name: string) => page.screenshot({ path: `${DIR}/${name}-${label}.png`, fullPage: true });
    await page.goto("/");
    await page.waitForTimeout(3500);
    await shot("home");
    await signIn(page, GRANITE);
    await page.goto("/parts");
    await shot("parts");
    await addToCart(page, "CL-IDL-TR-36", 1);
    await page.goto("/cart");
    await shot("cart");
    const id = await checkoutAndPay(page, `PO-SHOT-${label}`);
    await waitForOrderStatus(page, "Confirmed");
    await shot("order");
    void id;
    await context.clearCookies();
    await signIn(page, ADMIN);
    await page.goto("/admin");
    await shot("admin");
  });
}
