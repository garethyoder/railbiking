"use strict";
const { test, expect } = require("@playwright/test");
const { open, reload, stand, tile, startRide } = require("./helpers.js");
// What is ahead, straight from the data file and not from the code that is being tested.
const after = (page, mile, kinds) => page.evaluate(([m, some]) => {
  const { lines, points } = RAIL_POINTS.pa, line = lines.indexOf("irvona-branch");
  return Math.min(...points.filter(([kind, , , l, at, , more]) => l === line && at !== null && at >= m && some.includes(kind) && !(kind === "crossing" && more?.how)).map((p) => p[4])) - m;
}, [mile, kinds]);
const TROUBLE = ["removed", "noted", "gate", "gap", "break", "slope", "brush"];
const shown = async (page, name) => { const text = await tile(page, name).textContent(); return text === "Here" ? 0 : text.endsWith("ft") ? parseFloat(text) / 5280 : parseFloat(text); };
const ride = async (page, miles, wait = 150) => { for (const mile of miles) { await stand(page, mile); await page.waitForTimeout(wait); } };

test("trouble, roads and the map follow someone along the line", async ({ page }) => {
  const errors = await open(page);
  await startRide(page, 5);
  const first = await shown(page, "Road");
  expect(Math.abs(first - (await after(page, 5, ["crossing"])))).toBeLessThan(0.1);
  expect(Math.abs((await shown(page, "Trouble")) - (await after(page, 5, TROUBLE)))).toBeLessThan(0.1);
  await ride(page, [5.05, 5.1]);
  await expect.poll(() => page.evaluate(() => app.rider.state.mile)).toBeGreaterThan(5.08);
  // Low on the screen, but above the sheet.
  await expect.poll(() => page.evaluate(() => { const { x, y } = app.map.project(app.rider.state.fix.spot); return Math.abs(x - innerWidth / 2) < 4 && y > innerHeight * 0.35 && y < document.getElementById("panel").getBoundingClientRect().top; })).toBe(true);
  expect(errors).toEqual([]);
});

test("the map turns with the line, also when someone turns back, and can keep north up", async ({ page }) => {
  const errors = await open(page);
  await startRide(page, 5);
  const off = () => page.evaluate(() => { const { route } = app.page.about("irvona-branch"), { mile, way } = app.rider.state, along = measure.bearing(measure.spotAt(route, mile - way * 0.015), measure.spotAt(route, mile + way * 0.015)); return Math.abs(ahead.turnFrom(app.map.getBearing(), along)); });
  await ride(page, [5.04, 5.08, 5.12]);
  await expect.poll(off).toBeLessThan(3);
  expect(await page.evaluate(() => app.rider.state.way)).toBe(1);
  const forward = await page.evaluate(() => app.map.getBearing());
  await ride(page, [5.08, 5.04, 5.0]);
  await expect.poll(() => page.evaluate(() => app.rider.state.way)).toBe(-1);
  await expect.poll(off).toBeLessThan(3);
  expect(Math.abs(await page.evaluate((was) => ahead.turnFrom(app.map.getBearing(), was), forward))).toBeGreaterThan(90);
  // Behind is ahead now.
  await expect(page.locator(".more .where")).toContainText(/Toward/);
  await page.locator(".grip").click();
  await page.getByText("I ride the other way").click();
  expect(await page.evaluate(() => app.rider.state.way)).toBe(1);
  await page.click("#north");
  await expect.poll(() => page.evaluate(() => Math.abs(app.map.getBearing()))).toBeLessThan(1.5);
  await expect(page.locator("#north")).toHaveAttribute("aria-label", "Turn the map with me");
  expect(errors).toEqual([]);
});

test("leaving the line raises a warning, and coming back ends it", async ({ page }) => {
  const errors = await open(page);
  await startRide(page, 5);
  const warning = page.locator("#ride-top .off");
  await stand(page, 5.01, 260); await page.waitForTimeout(150);
  await expect(warning).toHaveCount(0);
  for (const step of [262, 264, 266]) { await stand(page, 5.01, step); await page.waitForTimeout(150); }
  await expect(warning).toContainText(/feet from the line/);
  await ride(page, [5.02, 5.03, 5.04]);
  await expect(warning).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a bridge that is gone, and track with trains, are announced in time", async ({ page }) => {
  const errors = await open(page, { id: "ellsworth-branch" }), said = page.locator("#ride-top");
  const gone = await page.evaluate(() => app.page.about("ellsworth-branch").stops.find((s) => s.p.kind === "removed").mile);
  await startRide(page, gone - 0.45);
  await expect(said).not.toContainText("is gone");
  await ride(page, [gone - 0.35, gone - 0.25]);
  await expect(said.locator(".grave")).toContainText(/^In 0\.\d mi: The bridge over .* is gone$/);
  // A line where trains may run on a part.
  const [id, edge] = await page.evaluate(() => { for (const l of app.lines) { const parts = app.page.about(l.id).route.parts, i = parts.findIndex((p, n) => n && p.piece.status === "live" && p.to - p.from > 0.3 && parts[n - 1].piece.status === "rails" && parts[n - 1].to - parts[n - 1].from > 0.5); if (i > 0) return [l.id, parts[i].from]; } });
  await page.evaluate((line) => { app.rider.stop(); app.select(line); }, id);
  await startRide(page, edge - 0.4);
  await ride(page, [edge - 0.3, edge - 0.15]);
  await expect(said.locator(".grave").first()).toContainText("trains may run on this track. Stop before it.");
  await ride(page, [edge + 0.05]);
  await expect(said.locator(".grave").first()).toContainText("Trains may run on this track. Get off it.");
  expect(errors).toEqual([]);
});

test("looking around stops the map from following until Recenter", async ({ page }) => {
  const errors = await open(page);
  await startRide(page, 5);
  await page.waitForTimeout(800);
  await page.evaluate(() => app.goTo([-76.9, 41.6], 13));
  await expect(page.locator("#recenter")).toBeVisible();
  await stand(page, 5.1); await page.waitForTimeout(700);
  const away = () => page.evaluate(() => measure.metresBetween(app.map.getCenter().toArray(), app.rider.state.fix.spot));
  expect(await away()).toBeGreaterThan(3000);
  await page.click("#recenter");
  await expect.poll(away).toBeLessThan(900);
  expect(errors).toEqual([]);
});

test("without permission for the position, it says what to do", async ({ page, context }) => {
  await context.clearPermissions();
  await open(page);
  await page.evaluate(() => { navigator.geolocation.watchPosition = (_, no) => { setTimeout(() => no({ code: 1 }), 50); return 1; }; navigator.geolocation.getCurrentPosition = (_, no) => { setTimeout(() => no({ code: 1 }), 50); }; });
  await page.click('#tabs [data-tab="ride"]');
  await page.getByRole("button", { name: /^Start: / }).click();
  await expect(page.locator("#ride-top .alert")).toContainText("Allow location");
  await page.evaluate(() => { app.rider.stop(); app.select(null); });
  await page.click('#tabs [data-tab="ride"]');
  await page.getByRole("button", { name: "Find lines near me" }).click();
  await expect(page.locator("#near")).toContainText("Allow location");
});

test("lines near someone are found, the closest first", async ({ page, context }) => {
  const errors = await open(page, { id: null });
  await context.setGeolocation(await page.evaluate(() => { const [lon, lat] = measure.spotAt(app.page.about("irvona-branch").route, 3); return { longitude: lon + 0.001, latitude: lat }; }));
  await page.click('#tabs [data-tab="ride"]');
  await page.getByRole("button", { name: "Find lines near me" }).click();
  await expect(page.locator("#near .place").first()).toContainText("Irvona Branch");
  await page.locator("#near .place").first().click();
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  expect(errors).toEqual([]);
});

test("a recorded ride has a gap where the phone was locked, and can be shared as GPX", async ({ page, browserName }) => {
  const errors = await open(page), fs = require("node:fs");
  await startRide(page, 5);
  await page.locator(".grip").click();
  await page.getByRole("button", { name: "Record", exact: true }).click();
  for (let mile = 5; mile < 5.5; mile += 0.05) { await stand(page, mile); await page.waitForTimeout(150); }
  // The phone closes the app; it is opened again further along.
  await page.evaluate(() => app.recorder.flush());
  await stand(page, 7);
  await reload(page);
  await page.waitForFunction(() => app.rider.on && app.recorder.on);
  // The simulated iPhone goes quiet after one reading. The app has to notice that and ask again.
  if (browserName === "webkit") await page.waitForTimeout(9000);
  for (let mile = 7; mile < 7.3; mile += 0.05) { await stand(page, mile); await page.waitForTimeout(150); }
  await expect.poll(() => page.evaluate(() => rides.runs(app.recorder.points).length)).toBe(2);
  const sum = await page.evaluate(() => app.recorder.sum());
  expect(sum.miles).toBeGreaterThan(0.5); expect(sum.miles).toBeLessThan(0.85); // and not the 1.5 miles in between
  await page.locator(".grip").click();
  await expect(page.locator("#recorded")).toContainText(/Recording: 0\.\d miles/);
  await page.getByRole("button", { name: "Finish" }).click();
  await page.click('#tabs [data-tab="saved"]');
  await page.evaluate(() => { navigator.canShare = () => false; });
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Share GPX" }).click()]);
  expect(file.suggestedFilename()).toBe("Irvona-Branch.gpx");
  const text = fs.readFileSync(await file.path(), "utf8");
  expect(text.match(/<trkseg>/g)).toHaveLength(2);
  expect(text.match(/<trkpt/g).length).toBeGreaterThan(12);
  expect(errors).toEqual([]);
});

test("a practice ride moves along the line, is labelled, and ends", async ({ page }) => {
  const errors = await open(page);
  await page.click('#tabs [data-tab="saved"]');
  await page.getByText("Practice ride: Irvona Branch").click();
  await expect(page.locator("#ride-top .practice")).toContainText("not your real position");
  await expect.poll(() => page.evaluate(() => app.rider.state.mile), { timeout: 15000 }).toBeGreaterThan(0.03);
  await page.getByRole("button", { name: "Leave the line" }).click();
  await expect(page.locator("#ride-top .off")).toBeVisible({ timeout: 12000 });
  await page.locator(".grip").click();
  await page.getByText("End the practice ride").click();
  await expect(page.locator("#ride-top > div")).toHaveCount(0);
  expect(await page.evaluate(() => store.read("ride", null))).toBe(null);
  // The chart is back on the line's page.
  await page.click('#tabs [data-tab="lines"]');
  await expect(page.locator("#line #profile")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the phone check does not give away a position", async ({ page }) => {
  const errors = await open(page);
  await page.click('#tabs [data-tab="saved"]');
  await page.getByText("Phone check").click();
  await expect(page.locator(".check-phone dl")).toContainText("Browser");
  expect(await page.locator(".check-phone dl").textContent()).not.toMatch(/4[01]\.\d{3}|-7\d\.\d{3}/);
  expect(errors).toEqual([]);
});
