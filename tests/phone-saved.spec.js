"use strict";
const { test, expect } = require("@playwright/test"), fs = require("node:fs");
const { open, reload } = require("./helpers.js");

test("plans and rides fit in a file, and come back on another phone", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(async () => {
    store.write("plans", { "pa/irvona-branch": { start: null, stops: [{ id: "2", at: measure.spotAt(app.page.about("irvona-branch").route, 6), mile: 6 }], reached: 0 } });
    await store.put("rides", "3", { id: "3", line: "pa/irvona-branch", name: "Irvona Branch", practice: false, start: 1e12, end: 1e12 + 6e5, miles: 1, up: 100, down: 50, hours: 0.2, points: [[-76.9, 41.5, 1500, 1e12, 1], [-76.91, 41.5, 1600, 1e12 + 6e5]] });
  });
  await page.click('#tabs [data-tab="saved"]');
  // The simulated phones have no share sheet for files, so they save it.
  await page.evaluate(() => { navigator.canShare = undefined; });
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save my things" }).click()]), at = await file.path();
  expect(file.suggestedFilename()).toMatch(/^Railbike-Mapper-[\d-]+\.json$/);
  const pick = (name, buffer) => page.locator("#saved input[type=file]").setInputFiles({ name, mimeType: "application/json", buffer });
  await page.evaluate(async () => { localStorage.clear(); await store.remove("rides", ["3"]); });
  await reload(page);
  await page.click('#tabs [data-tab="saved"]');
  await expect(page.locator("#saved")).toContainText("tap “Record” to keep a ride.");
  await pick("photo.json", Buffer.from("{}"));
  await expect(page.locator("#toast")).toContainText("This is not a file from this map.");
  await page.waitForFunction(() => app.map.loaded());
  await pick("mine.json", fs.readFileSync(at));
  await expect(page.locator("#toast")).toContainText("Added 1 plan and 1 ride.");
  await page.click('#tabs [data-tab="saved"]');
  await expect(page.locator("#saved .pack", { hasText: "Irvona Branch" })).toBeVisible();
  // The same file again adds nothing, and says so.
  await page.evaluate(() => { document.getElementById("toast").replaceChildren(); });
  await pick("mine.json", fs.readFileSync(at));
  await expect(page.locator("#toast")).toContainText("already here");
  await page.click('#tabs [data-tab="plan"]');
  await expect(page.locator("#plan h4")).toHaveText([/^Stop 1: mile 6\b/]);
  expect(errors).toEqual([]);
});
