import { test as base, expect } from "@playwright/test";

// every test fails on a script error or a missing local file; outside sites are blocked
const test = base.extend({
  openPage: async ({ browser, baseURL }, use) => {
    const errors = [], contexts = [];
    await use(async (url = "/", viewport = { width: 390, height: 844 }) => {
      const context = await browser.newContext({ baseURL, viewport });
      contexts.push(context);
      await context.route("**/*", (r) => (r.request().url().startsWith(baseURL) ? r.continue() : r.abort()));
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("response", (r) => { if (r.url().startsWith(baseURL) && r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
      await page.goto(url);
      return page;
    });
    for (const c of contexts) await c.close();
    expect(errors).toEqual([]);
  },
});

test("menu, how to play and leaderboard open", async ({ openPage }) => {
  const page = await openPage();
  await page.click("#how");
  await expect(page.locator("#howto")).toBeVisible();
  await page.click("#howClose");
  await page.click("#leaders");
  await expect(page.locator("#board100")).toBeVisible();
  await page.click("#lbBack");
  await expect(page.locator("#menu")).toBeVisible();
});

for (const [size, cells] of [[9, 81], [16, 256]]) {
  test(`bot game ${size}x${size} fits a 360px phone`, async ({ openPage }) => {
    const page = await openPage("/", { width: 360, height: 740 });
    await page.click("#play");
    await page.click("#vsBot");
    await page.click(`#size${size}`);
    await page.click("#botEasy");
    await expect(page.locator("#board .c")).toHaveCount(cells);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.locator("#board .c:not(.g)").first().click();
    await expect(page.locator("#board .c.sel")).toHaveCount(1);
  });
}

test("a friend joins with the host's settings, and resigning ends the game", async ({ openPage }) => {
  const host = await openPage();
  await host.click("#friend");
  await host.click("#set16");
  await expect(host.locator("#set16")).toHaveAttribute("aria-pressed", "true");
  await expect(host.locator("#setRanked")).toBeDisabled();
  const friend = await openPage(await host.locator("#link").inputValue());
  await expect(friend.locator("#board .c")).toHaveCount(256);
  await expect(host.locator("#game")).toBeVisible();
  friend.on("dialog", (d) => d.accept());
  await friend.click("#leave");
  await expect(host.locator("#end")).toBeVisible();
});