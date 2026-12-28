"use strict";
const { test, expect } = require("@playwright/test");
const { open, reload, stand, tile, startRide } = require("./helpers.js");
const stopAt = (page, mile) => page.evaluate((m) => { app.plan.menu(measure.spotAt(app.page.about(app.state.selected).route, m)); document.querySelector(".menu .main").click(); }, mile);

test("a plan for two days: made, counted down, reached, and kept", async ({ page }) => {
  const errors = await open(page), plan = page.locator("#plan");
  for (const mile of [9, 16]) await stopAt(page, mile);
  await page.click('#tabs [data-tab="plan"]');
  await expect(plan.locator("h4")).toHaveText([/^Stop 1: mile 9\b/, /^Stop 2: mile 16\b/]);
  await plan.getByLabel("Stay the night here").check();
  await expect(plan.locator(".day h3")).toHaveText([/^Day 1: 9 miles, about/, /^Day 2: 7 miles, about/]);
  await plan.getByRole("button", { name: "Ride back to the start" }).click();
  await expect(plan.locator("h4")).toHaveCount(3);
  await expect(plan.locator(".day").nth(1)).toContainText("Stop 3: mile 0");
  // Twice as fast is half the time.
  const hours = async () => { const [, h = 0, , min = 0] = (await plan.locator(".total").textContent()).match(/about (?:(\d+) h)?( ?(\d+) min)?/); return Number(h) + Number(min) / 60; }, slow = await hours();
  await plan.locator("#speed").fill("12");
  await plan.locator("#speed").press("Enter");
  await expect.poll(async () => Math.abs((await hours()) - slow / 2)).toBeLessThan(0.1);

  await startRide(page, 7);
  await expect(tile(page, "Stop 1")).toHaveText("2.0 mi");
  await stand(page, 8.5); await page.waitForTimeout(150); await stand(page, 9);
  await expect(tile(page, "Stop 2")).toHaveText("7.0 mi");
  await expect(page.locator("#toast")).toContainText("Stop 1 reached. Stop 2 is 7 miles away.");
  // The last stop is where the ride began, so the way back is ahead now.
  for (const mile of [15.9, 16]) { await stand(page, mile); await page.waitForTimeout(200); }
  await expect(tile(page, "Stop 3")).toHaveText("16.0 mi");
  expect(await page.evaluate(() => app.rider.state.way)).toBe(-1);
  // Turned around, the same places have other miles, and the ride goes on where it was.
  await page.evaluate(() => { app.select("irvona-branch"); app.page.turn(); });
  await page.click('#tabs [data-tab="plan"]');
  await expect(plan.locator("h4").first()).toContainText(/^Stop 1: mile 19\b/);
  await reload(page);
  await page.waitForFunction(() => app.rider.on);
  await expect(tile(page, "Stop 3")).toHaveText("16.0 mi");
  expect(errors).toEqual([]);
});

test("a plan warns about trains, missing rails and known trouble on the way", async ({ page }) => {
  const errors = await open(page, { id: "ellsworth-branch" }), plan = page.locator("#plan");
  await stopAt(page, 6);
  await page.click('#tabs [data-tab="plan"]');
  await expect(plan.locator(".alert li").first()).toHaveText(/^Mile 0\.5: The bridge over .* is gone$/);
  await expect(plan).toContainText("could be trouble. Nobody has checked");
  await expect(plan).toContainText("A plan is not a permission. Ask the owner before you go.");
  const live = await page.evaluate(() => app.lines.filter((l) => (l.miles.live ?? 0) > 3).map((l) => l.id)[0]);
  await page.evaluate((id) => app.select(id), live);
  await stopAt(page, 3);
  await page.click('#tabs [data-tab="plan"]');
  await expect(plan).toContainText(/Trains may run on .* of it\. Stay off that part\./);
  expect(errors).toEqual([]);
});

test("holding a finger on the line plans a stop, and a sign has the same buttons", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { const at = measure.spotAt(app.page.about("irvona-branch").route, 3); app.map.jumpTo({ center: at, zoom: 14 }); app.map.fire("touchstart", { lngLat: app.map.getCenter(), point: app.map.project(at), points: [1] }); });
  await page.getByRole("button", { name: "Stop here" }).tap();
  await expect(page.locator("#toast")).toContainText("Stop 1: mile 3");
  await page.click('#tabs [data-tab="lines"]');
  await page.locator("#line-body .places button").first().tap();
  await page.locator(".maplibregl-popup.point").getByRole("button", { name: "Start here" }).tap();
  await page.click('#tabs [data-tab="plan"]');
  await expect(page.locator("#plan .start b")).toContainText("Start: mile 3.4, Bridge over Bradley Run");
  await page.getByRole("button", { name: "Start at mile 0" }).tap();
  await expect(page.locator("#plan .start")).toContainText("Start: mile 0");
  await page.getByRole("button", { name: "Delete this plan" }).tap();
  await page.getByRole("button", { name: "Delete it for good?" }).tap();
  await expect(page.locator("#plan h4")).toHaveCount(0);
  expect(await page.evaluate(() => store.read("plans"))).toEqual({});
  // Away from any line there is nothing to plan.
  await page.evaluate(() => app.plan.menu([-78.5, 43.2]));
  await expect(page.locator("#toast")).toContainText("Hold your finger on a line");
  expect(errors).toEqual([]);
});

test("a plan goes to another phone in a link, and does not push out the one that is there", async ({ page, context }) => {
  await page.addInitScript(() => { window.sent = []; navigator.share = async (what) => { window.sent.push(what); }; });
  const errors = await open(page);
  for (const mile of [9, 16]) await stopAt(page, mile);
  await page.click('#tabs [data-tab="plan"]');
  await page.locator("#plan").getByLabel("Stay the night here").check();
  await page.getByRole("button", { name: "Share this plan" }).tap();
  const [{ url, title }] = await page.evaluate(() => window.sent);
  expect(title).toBe("Plan for the Irvona Branch");
  expect(url).toMatch(/#pa\/irvona-branch\/plan\/[-\d.,n_s]+$/);
  const mine = await page.evaluate(() => store.read("plans")["pa/irvona-branch"]);
  // Another phone: nothing is kept there yet.
  await page.evaluate(() => { localStorage.clear(); });
  const other = await context.newPage(), faults = await open(other, { id: null, path: url });
  await expect(other.locator("#plan h4")).toHaveText([/^Stop 1: mile 9\b/, /^Stop 2: mile 16\b/]);
  await expect(other).toHaveURL(/#pa\/irvona-branch$/);
  const theirs = await other.evaluate(() => store.read("plans")["pa/irvona-branch"]);
  expect(theirs.stops.map((s) => [Math.round(s.mile * 50), Boolean(s.night)])).toEqual(mine.stops.map((s) => [Math.round(s.mile * 50), Boolean(s.night)]));
  // With a plan of its own, it asks first.
  await other.getByRole("button", { name: "Remove" }).first().tap();
  await other.evaluate((to) => { location.hash = to.split("#")[1]; }, url);
  await expect(other.locator("#toast")).toContainText("You have a plan for the Irvona Branch already.");
  await expect(other.locator("#plan h4")).toHaveCount(1);
  await other.getByRole("button", { name: "Use it" }).tap();
  await expect(other.locator("#plan h4")).toHaveCount(2);
  // A damaged one does no harm.
  for (const bad of ["x", "40.1234,-78.1234", "0.0000,0.0000_1.0000,1.0000", "40.1,-78.1_<b>"]) {
    await other.evaluate((text) => { location.hash = `pa/irvona-branch/plan/${text}`; }, bad);
    await expect(other.locator("#toast")).toContainText("The plan in this link is damaged.");
    await other.evaluate(() => { document.getElementById("toast").hidden = true; });
  }
  await expect(other.locator("#plan h4")).toHaveCount(2);
  expect([...errors, ...faults]).toEqual([]);
});
