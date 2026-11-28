import { expect, type Page } from "@playwright/test";

export const PASSWORD = "crusher-demo-2026";
export const GRANITE = "owner@graniteridge.test";
export const NORTHLINE = "owner@northline.test";
export const ADMIN = "admin@crusherlife.test";
export const BUYER = "buyer@graniteridge.test";

export async function signIn(page: Page, email: string, next?: string) {
  await page.goto(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.getByTestId("sign-in-submit").click();
  await expect(page.getByTestId("nav-account")).toBeVisible({ timeout: 20_000 });
}

export async function addToCart(page: Page, sku: string, quantity = 1) {
  await page.goto(`/parts?q=${encodeURIComponent(sku)}`);
  const card = page.locator(`[data-testid=product-card][data-sku="${sku}"]`);
  await expect(card).toBeVisible();
  await card.locator('input[name="quantity"]').fill(String(quantity));
  await card.getByTestId("add-to-cart").click();
  await expect(card.getByTestId("add-to-cart")).toHaveText("Added", { timeout: 15_000 });
}

export async function fakeAcrium(page: Page, body: Record<string, unknown>) {
  const res = await page.request.post("/api/dev/fake-acrium", { data: body });
  expect(res.ok()).toBeTruthy();
}

export async function fakeState(page: Page) {
  const res = await page.request.get("/api/dev/fake-acrium");
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as { orders: { input?: { customerOrderNumber?: string } }[] };
}

/** Fill PO, check out, pay on the mock page; returns the order id. */
export async function checkoutAndPay(page: Page, po: string): Promise<string> {
  await page.goto("/cart");
  await page.getByTestId("order-number-input").fill(po);
  await page.getByTestId("checkout-button").click();
  await page.waitForURL(/\/dev\/mock-checkout\//, { timeout: 30_000 });
  await page.getByTestId("mock-pay").click();
  // The mock pay action clears the cart and redirects to /order/<id>, like Stripe's return URL.
  await page.waitForURL(/\/order\/[0-9a-f-]{36}/, { timeout: 30_000 });
  const id = new URL(page.url()).pathname.split("/")[2]!;
  await expect(page.getByTestId("order-ref")).toBeVisible();
  return id;
}

export async function waitForOrderStatus(page: Page, label: string) {
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId("order-status")).toHaveText(label, { timeout: 2_000 });
  }).toPass({ timeout: 45_000, intervals: [1_000, 2_000, 3_000] });
}
