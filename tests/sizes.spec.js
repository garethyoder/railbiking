"use strict";
const { test, expect, devices, chromium, webkit } = require("@playwright/test");
const { open } = require("./helpers.js");
const SIZES = [["iPhone SE", webkit], ["iPhone 15 Pro Max", webkit], ["iPhone 15 Pro Max landscape", webkit], ["Galaxy S9+", chromium], ["Pixel 7", chromium], ["Pixel 7 landscape", chromium], ["iPad Mini", webkit], ["iPad Mini landscape", webkit]];
for (const [name, engine] of SIZES) {
  test(`${name}: every page fits, and buttons are big enough for a finger`, async ({ baseURL }) => {
    const browser = await engine.launch(), context = await browser.newContext({ ...devices[name], deviceScaleFactor: 1, baseURL }), page = await context.newPage();
    try {
      const errors = await open(page, { id: null }), { width, height } = page.viewportSize();
      const check = () => page.evaluate(() => {
        const found = [], seen = (el) => el.getClientRects().length > 0 && !el.closest("details:not([open]) > :not(summary)");
        if (document.documentElement.scrollWidth > innerWidth) found.push("the page is wider than the screen");
        for (const b of document.querySelectorAll("#panel button:not(.link):not(.grip), #panel .chip, #layers button, #settings button:not(.link), #settings .check, #settings-open, #tabs button, #ride-top button, #ride-tools button, #install button")) {
          const r = b.getBoundingClientRect(), words = b.textContent || b.id;
          if (!seen(b) || b.id === "chart-close") continue;
          if (r.height < 35.5) found.push(`${words} is only ${r.height} high`);
          if (r.left < -1 || r.right > innerWidth + 1) found.push(`${words} is off the screen`);
          if (b.scrollWidth > b.clientWidth + 1) found.push(`${words} does not fit`);
        }
        const panel = document.getElementById("panel").getBoundingClientRect(), bar = document.getElementById("tabs").getBoundingClientRect();
        if (panel.height && panel.bottom > bar.top + 1) found.push("the page goes under the bar");
        return found;
      });
      const inside = (box, what, low = height) => { expect(Math.min(box.x, box.y), what).toBeGreaterThanOrEqual(0); expect(box.x + box.width, what).toBeLessThanOrEqual(width); expect(box.y + box.height, what).toBeLessThanOrEqual(low + 1); };
      expect(await check(), "the list").toEqual([]);
      // The offer for the home screen, on the map, and the steps for an iPhone.
      await page.evaluate(() => app.setPanel(false));
      inside(await page.locator("#install").boundingBox(), "the offer");
      expect(await check(), "the map").toEqual([]);
      if (engine === webkit) {
        await page.locator("#install .main").click();
        inside(await page.locator("#guide").boundingBox(), "the guide");
        expect(await page.locator("#guide").evaluate((g) => g.scrollTop), "the guide starts at step 1").toBe(0);
        await page.locator("#guide .shut").click();
      }
      // A message, such as the one that there is no service. Nothing may cover it, not even the open page of a line.
      const covered = () => page.evaluate(() => {
        const box = document.getElementById("status"), was = [box.textContent, box.hidden];
        [box.textContent, box.hidden] = ["Hill shading tiles are not loading. Check your connection.", false];
        const { left, top, right, bottom } = box.getBoundingClientRect(), found = [];
        for (const open of [true, false]) {
          document.querySelector(".maplibregl-ctrl-attrib").classList.toggle("maplibregl-compact-show", open);
          for (const [x, y] of [[left + 6, top + 6], [right - 6, top + 6], [left + 6, bottom - 6], [right - 6, bottom - 6], [(left + right) / 2, (top + bottom) / 2]]) if (document.elementFromPoint(x, y) !== box) found.push(document.elementFromPoint(x, y)?.outerHTML.slice(0, 80) ?? "off the screen");
        }
        [box.textContent, box.hidden] = was;
        return found;
      });
      expect(await covered(), "a message on the map").toEqual([]);
      await page.evaluate(() => app.select("knox-and-kane-rail-trail-james-city-to-south-bradford", true));
      await page.waitForTimeout(250);
      expect(await covered(), "a message over an open line").toEqual([]);
      expect(await check(), "a line").toEqual([]);
      const chart = await page.locator("#chart svg").boundingBox();
      expect(chart.x + chart.width).toBeLessThanOrEqual(width + 1);
      await page.evaluate(() => { for (const mile of [4, 9]) { app.plan.menu(measure.spotAt(app.page.about(app.state.selected).route, mile)); document.querySelector(".menu .main").click(); } });
      for (const tab of ["lines", "plan", "saved", "ride"]) {
        await page.evaluate((t) => { app.showTab(t); if (t === "ride") app.rehearsal.start(); }, tab);
        await page.waitForTimeout(400);
        expect(await check(), tab).toEqual([]);
      }
      // The three numbers of ride mode, then all of it.
      inside(await page.locator(".glance").boundingBox(), "the three numbers", (await page.locator("#tabs").boundingBox()).y);
      await page.evaluate(() => app.setPanel(true));
      await page.waitForTimeout(250);
      expect(await check(), "all of ride mode").toEqual([]);
      const message = await page.locator("#ride-top .practice").boundingBox();
      inside(message, "a message while riding");
      await page.getByRole("button", { name: "Settings" }).click();
      expect(await check(), "the settings").toEqual([]);
      inside(await page.locator("#settings").boundingBox(), "the settings", (await page.locator("#tabs").boundingBox()).y);
      await page.evaluate(() => document.getElementById("terms").showModal());
      inside(await page.locator("#terms").boundingBox(), "the terms");
      expect(errors).toEqual([]);
    } finally { await browser.close(); }
  });
}
