"use strict";
const { test, expect, devices, chromium, webkit } = require("@playwright/test");
const { open } = require("./helpers.js");
const SIZES = [["iPhone SE", webkit], ["iPhone 15 Pro Max", webkit], ["iPhone 15 Pro Max landscape", webkit], ["Galaxy S9+", chromium], ["Pixel 7", chromium], ["Pixel 7 landscape", chromium], ["iPad Mini", webkit], ["iPad Mini landscape", webkit]];
for (const [name, engine] of SIZES) {
  test(`${name}: every page fits, and buttons are big enough for a finger`, async ({ baseURL }) => {
    const browser = await engine.launch(), context = await browser.newContext({ ...devices[name], deviceScaleFactor: 1, baseURL }), page = await context.newPage();
    try {
      const errors = await open(page, { id: null });
      const check = () => page.evaluate(() => {
        const found = [], seen = (el) => el.getClientRects().length > 0 && !el.closest("details:not([open]) > :not(summary)");
        if (document.documentElement.scrollWidth > innerWidth) found.push("the page is wider than the screen");
        for (const b of document.querySelectorAll("#panel button:not(.link):not(.place), .place, #panel .chip, #layers button, #settings button:not(.link), #settings .check, #settings-open, #toggle-panel")) {
          const r = b.getBoundingClientRect(), words = b.textContent || b.id;
          if (!seen(b) || b.id === "chart-close") continue;
          if (r.height < 35.5) found.push(`${words} is only ${r.height} high`);
          if (r.left < -1 || r.right > innerWidth + 1) found.push(`${words} is off the screen`);
          if (b.scrollWidth > b.clientWidth + 1) found.push(`${words} does not fit`);
        }
        return found;
      });
      expect(await check(), "the list").toEqual([]);
      await page.evaluate(() => app.select("knox-and-kane-rail-trail-james-city-to-south-bradford", true));
      await page.waitForTimeout(250);
      expect(await check(), "a line").toEqual([]);
      const chart = await page.locator("#chart svg").boundingBox();
      expect(chart.x + chart.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
      await page.getByRole("button", { name: "Settings" }).click();
      expect(await check(), "the settings").toEqual([]);
      const menu = await page.locator("#settings").boundingBox(), { width, height } = page.viewportSize();
      expect(Math.min(menu.x, menu.y)).toBeGreaterThanOrEqual(0);
      expect(menu.x + menu.width).toBeLessThanOrEqual(width);
      expect(menu.y + menu.height).toBeLessThanOrEqual(height);
      await page.evaluate(() => document.getElementById("terms").showModal());
      const terms = await page.locator("#terms").boundingBox();
      expect(terms.x).toBeGreaterThanOrEqual(0);
      expect(terms.x + terms.width).toBeLessThanOrEqual(width);
      expect(terms.y + terms.height).toBeLessThanOrEqual(height);
      expect(errors).toEqual([]);
    } finally { await browser.close(); }
  });
}
