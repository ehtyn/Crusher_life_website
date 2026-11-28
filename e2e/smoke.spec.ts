import { expect, test } from "@playwright/test";
import {
  ADMIN, BUYER, GRANITE, NORTHLINE,
  addToCart, checkoutAndPay, fakeAcrium, fakeState, signIn, waitForOrderStatus,
} from "./helpers";

test.describe.configure({ mode: "serial" });

let graniteOrderId = "";

test("homepage renders hero and doors", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Downtime? Never heard of it.");
  const hero = page.getByTestId("hero");
  await expect(hero).toBeVisible();
  await expect(hero).toHaveAttribute("data-hero-state", /^(on|fallback-css|fallback-gradient)$/, { timeout: 20_000 });
  const main = page.locator("main");
  for (const href of ["/machines", "/parts", "/engineering"]) {
    await expect(main.locator(`a[href="${href}"]`).first()).toBeVisible();
  }
});

test("parts list, search and out-of-stock", async ({ page }) => {
  await page.goto("/parts");
  const cards = page.getByTestId("product-card");
  expect(await cards.count()).toBeGreaterThan(5);
  await page.getByTestId("search-input").fill("idler");
  await page.getByTestId("search-input").press("Enter");
  await expect(page).toHaveURL(/q=idler/);
  const filtered = page.getByTestId("product-card");
  expect(await filtered.count()).toBeGreaterThan(0);
  for (const text of await filtered.allInnerTexts()) expect(text).toMatch(/idler|roller/i);

  await page.goto("/parts?q=CL-LNR-MTL-200");
  const oos = page.locator('[data-testid=product-card][data-sku="CL-LNR-MTL-200"]');
  await expect(oos).toBeVisible();
  await expect(oos.getByTestId("add-to-cart")).toBeDisabled();
});

test("parts pager: page 2 and back", async ({ page }) => {
  await page.goto("/parts");
  const cards = page.getByTestId("product-card");
  await expect(cards).toHaveCount(24);
  await expect(page.getByTestId("pager-status")).toContainText(/Page 1 of 2/);
  await expect(page.getByTestId("pager-prev")).toHaveAttribute("aria-disabled", "true");
  const firstPage = await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-sku")));
  await page.getByTestId("pager-next").click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByTestId("pager-status")).toContainText(/Page 2 of 2/);
  await expect(page.getByTestId("pager-next")).toHaveAttribute("aria-disabled", "true");
  const secondPage = await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-sku")));
  expect(secondPage.length).toBeGreaterThan(0);
  for (const sku of secondPage) expect(firstPage).not.toContain(sku);
  await page.getByTestId("pager-prev").click();
  await expect(page).not.toHaveURL(/page=/);
  await expect(cards).toHaveCount(24);
  await page.goBack();
  await expect(page).toHaveURL(/page=2/);
  await page.goto("/parts?page=999");
  await expect(page.getByTestId("pager-status")).toContainText(/Page 2 of 2/);
  await page.goto("/parts?page=abc");
  await expect(page.getByTestId("pager-status")).toContainText(/Page 1 of 2/);
});

test("SKU aliases per workspace", async ({ page, context }) => {
  await signIn(page, GRANITE);
  await page.goto("/parts?q=CL-LNR-MTL-300");
  const card = page.locator('[data-testid=product-card][data-sku="CL-LNR-MTL-300"]');
  await expect(card.getByTestId("alias-sku")).toContainText("GRQ-44817");
  await page.goto("/parts?q=GRQ-20931");
  await expect(page.locator('[data-testid=product-card][data-sku="CL-IDL-TR-36"]')).toBeVisible();

  await context.clearCookies();
  await signIn(page, NORTHLINE);
  await page.goto("/parts?q=CL-LNR-MTL-300");
  const card2 = page.locator('[data-testid=product-card][data-sku="CL-LNR-MTL-300"]');
  await expect(card2).toBeVisible();
  await expect(card2.getByTestId("alias-sku")).toHaveCount(0);
  await page.goto("/parts?q=GRQ-20931");
  await expect(page.getByTestId("product-card")).toHaveCount(0);
});

test("sign in and sign out", async ({ page }) => {
  await signIn(page, GRANITE);
  await expect(page.getByTestId("nav-sign-in")).toHaveCount(0);
  await page.getByTestId("sign-out").click();
  await expect(page.getByTestId("nav-sign-in")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("nav-account")).toHaveCount(0);
});

test("cart pricing and region change", async ({ page }) => {
  await signIn(page, GRANITE);
  await addToCart(page, "CL-LNR-MTL-300", 2);
  await addToCart(page, "CL-IDL-TR-36", 1);
  await page.goto("/cart");
  await expect(page.getByTestId("cart-line")).toHaveCount(2);
  await expect(page.getByTestId("region-select")).toHaveValue("US-TX");

  // list 2*6840 + 295 = 13975.00; discount 2*684 + 15 = 1383.00; parts 12592.00.
  // Freight 170 + 45 = 215 but parts >= 5000 threshold -> 0. Tax 8.25% = 1038.84.
  await expect(page.getByTestId("cart-subtotal")).toHaveText("$13,975.00");
  await expect(page.getByTestId("cart-discount")).toHaveText("−$1,383.00");
  await expect(page.getByTestId("cart-freight")).toHaveText("$0.00");
  await expect(page.getByTestId("cart-tax")).toHaveText("$1,038.84");
  await expect(page.getByTestId("cart-total")).toHaveText("$13,630.84");

  await page.getByTestId("region-select").selectOption("CA-ON");
  // 13% of 12592.00 = 1636.96
  await expect(page.getByTestId("cart-tax")).toHaveText("$1,636.96", { timeout: 15_000 });
  await expect(page.getByTestId("cart-total")).toHaveText("$14,228.96");
});

test("checkout through mock payment confirms the order", async ({ page }) => {
  await signIn(page, GRANITE);
  await addToCart(page, "CL-IDL-TR-36", 1);
  graniteOrderId = await checkoutAndPay(page, "PO-7781");
  await waitForOrderStatus(page, "Confirmed");
  await expect(page.getByTestId("order-customer-number")).toHaveText("PO-7781");
  await expect(page.getByTestId("order-acrium-ref")).toContainText(/FAKE-/);
  const state = await fakeState(page);
  expect(state.orders.some((o) => o.input?.customerOrderNumber === "PO-7781")).toBeTruthy();
});

test("insufficient stock after payment is refunded", async ({ page }) => {
  const sku = "CL-SCM-TSR";
  try {
    await signIn(page, GRANITE);
    await addToCart(page, sku, 1);
    await fakeAcrium(page, { action: "set_quantity", sku, quantity: 0 });
    await checkoutAndPay(page, "PO-REFUND-1");
    await waitForOrderStatus(page, "Refunded");
    await expect(page.getByTestId("order-out-of-stock")).toContainText(sku);
    const res = await page.request.get("/api/dev/payments");
    const body = (await res.json()) as { refunds: unknown[] };
    expect(body.refunds.length).toBeGreaterThan(0);
  } finally {
    await fakeAcrium(page, { action: "reset" });
  }
});

test("admin creates discount group and northline sees the price", async ({ page, context }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin/discounts");
  const groupName = `E2E Hydraulics ${Date.now()}`;
  await page.locator('form:has(button:text-is("Create")) input[name="name"]').fill(groupName);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("link", { name: groupName }).click();
  await expect(page).toHaveURL(/\/admin\/discounts\/[0-9a-f-]{36}/, { timeout: 15_000 });

  await page.locator("select#target").selectOption("Part: Hydraulics");
  await page.locator("select#type").selectOption("percent");
  await page.locator("input#value").fill("20");
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.locator("table").first()).toContainText("Hydraulics", { timeout: 15_000 });

  await page.locator("select#workspace_id").selectOption({ label: "Northline Aggregates" });
  await page.locator('form:has(select#workspace_id) button').click();
  await expect(page.locator("table").nth(1)).toContainText("Northline Aggregates", { timeout: 15_000 });

  await context.clearCookies();
  await signIn(page, NORTHLINE);
  await page.goto("/parts?q=CL-HYD-FLT-KIT");
  const card = page.locator('[data-testid=product-card][data-sku="CL-HYD-FLT-KIT"]');
  await expect(card.getByTestId("price-list")).toContainText("$145.00");
  await expect(card.getByTestId("price-yours")).toContainText("$116.00");
});

test("admin adds alias visible to workspace", async ({ page, context }) => {
  await signIn(page, ADMIN);
  await page.goto("/admin/aliases");
  await page.locator("select#ws").selectOption({ label: "Northline Aggregates" });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(/ws=/);
  await page.locator("input#sku").fill("CL-BRG-22328");
  await page.locator("input#alias_sku").fill("NLA-555");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("table").first()).toContainText("NLA-555", { timeout: 15_000 });

  await context.clearCookies();
  await signIn(page, NORTHLINE);
  await page.goto("/parts?q=NLA-555");
  const card = page.locator('[data-testid=product-card][data-sku="CL-BRG-22328"]');
  await expect(card).toBeVisible();
  await expect(card.getByTestId("alias-sku")).toContainText("NLA-555");
});

test("admin area refused for non-admins and signed-out users", async ({ page, context }) => {
  await signIn(page, BUYER);
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
  await context.clearCookies();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("orders are isolated between workspaces", async ({ page }) => {
  expect(graniteOrderId).not.toBe("");
  await signIn(page, NORTHLINE);
  const res = await page.goto(`/order/${graniteOrderId}`);
  expect(res?.status()).toBe(404);
  await page.goto("/account");
  await expect(page.locator(`a[href="/order/${graniteOrderId}"]`)).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("PO-7781");
});

test("@mobile pages fit 390px and nav works", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "runs in the mobile project only");
  for (const path of ["/", "/parts", "/cart"]) {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `${path} scrollWidth`).toBeLessThanOrEqual(390);
  }
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Parts" }).click();
  await expect(page).toHaveURL(/\/parts/);
  await expect(page.getByTestId("nav-cart")).toBeVisible();
});
