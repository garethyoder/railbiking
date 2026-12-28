"use strict";
const { test, expect } = require("@playwright/test");
const { open, service, startRide, tile } = require("./helpers.js");
const IRVONA = "pa/irvona-branch";

test("a saved line works with no service, and deleting it frees the space", async ({ page, context }) => {
  const errors = await open(page);
  // The app keeps itself, and the files of the state that is shown.
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => navigator.serviceWorker.controller !== null));
  await page.waitForFunction(async () => Boolean(await caches.match("data/pa/points.js")) && Boolean(await caches.match("data/pa/lines.js")) && Boolean(await caches.match("data/pa/heights.js")));
  await page.locator("#save-map").click();
  await expect(page.locator(".save .pack")).toContainText("Saved,", { timeout: 40000 });
  const saved = await page.evaluate(async () => (await store.keys("tiles")).length);
  expect(saved).toBe(await page.evaluate(() => offline.tilesOf(offline.packs()[0]).length));

  await service(page, false);
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.app?.rider);
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  await startRide(page, 5);
  await expect(tile(page, "Road")).toHaveText(/mi|ft/);
  await page.waitForTimeout(1500);
  // The map is drawn from saved tiles, and does not complain about finer ones that nobody can save.
  await expect.poll(() => page.evaluate(() => app.map.queryRenderedFeatures({ layers: ["hit"] }).length), { timeout: 15000 }).toBeGreaterThan(0);
  await expect(page.locator("#status")).toBeHidden();
  expect(await page.evaluate(() => document.getElementById("topo").checked)).toBe(true);
  await page.evaluate(() => app.map.jumpTo({ center: [-75.5, 41.2], zoom: 14 }));
  await expect(page.locator("#status")).toContainText("not saved");

  await page.click('#tabs [data-tab="saved"]');
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete this map?" }).click();
  await expect.poll(() => page.evaluate(async () => [offline.packs().length, (await store.keys("tiles")).length])).toEqual([0, 0]);
  expect(errors).toEqual([]);
});

test("a map can be paused, goes on where it stopped, and shares tiles with another", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate((line) => { offline.save(line, [5, 12], ["topo", "terrain"]); }, IRVONA);
  await page.waitForFunction(async () => (await store.keys("tiles")).length > 30);
  await page.evaluate(() => offline.pause(offline.packs()[0].id));
  await expect.poll(() => page.evaluate(() => offline.packs()[0].state)).toBe("paused");
  const half = await page.evaluate(async () => (await store.keys("tiles")).length);
  await page.waitForTimeout(400);
  expect(await page.evaluate(async () => (await store.keys("tiles")).length)).toBe(half);
  await page.evaluate(() => offline.run(offline.packs()[0].id));
  await page.evaluate((line) => offline.save(line, [10, 14], ["topo", "terrain"]), IRVONA);
  expect(await page.evaluate(() => offline.packs().map((p) => p.state))).toEqual(["saved", "saved"]);
  // A map of a state that this page does not show keeps its tiles too.
  await page.evaluate(async () => { store.write("maps", [...offline.packs(), { id: "9", line: "de/other-line", name: "Other Line", part: null, maps: ["topo"], state: "saved", done: 1, total: 1, bytes: 9 }]); await store.put("tiles", "topo/14/1/1", new ArrayBuffer(9)); });
  await page.evaluate(() => offline.forget(offline.packs()[0].id));
  const [left, need, other] = await page.evaluate(async () => { const have = new Set(await store.keys("tiles")); return [have.size, offline.tilesOf(offline.packs()[0]).filter((k) => have.has(k)).length, have.has("topo/14/1/1")]; });
  expect(other).toBe(true);
  expect(left).toBe(need + 1); expect(left).toBeGreaterThan(50);
  expect(errors).toEqual([]);
});

test("when the connection fails, saving stops, says so and goes on later", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { const real = setTimeout; window.setTimeout = (f, ms, ...a) => real(f, Math.min(ms, 30), ...a); });
  await service(page, false);
  await page.evaluate((line) => offline.save(line, [5, 7], ["topo", "terrain"]), IRVONA);
  expect(await page.evaluate(() => offline.packs()[0].state)).toBe("broken");
  await service(page, true);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect.poll(() => page.evaluate(() => offline.packs()[0].state), { timeout: 20000 }).toBe("saved");
  expect(errors).toEqual([]);
});

test("someone who wants the satellite photos while a map is being saved gets them too", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate((line) => { offline.save(line, [5, 9], ["topo", "terrain"]); }, IRVONA);
  await page.waitForFunction(async () => (await store.keys("tiles")).length > 30);
  await page.evaluate((line) => offline.save(line, [5, 9], ["topo", "terrain", "satellite"]), IRVONA);
  const [state, missing, photos] = await page.evaluate(async () => { const [pack] = offline.packs(), have = new Set(await store.keys("tiles")), need = offline.tilesOf(pack); return [`${offline.packs().length} ${pack.state}`, need.filter((k) => !have.has(k)).length, need.filter((k) => k.startsWith("satellite/")).length]; });
  expect([state, missing]).toEqual(["1 saved", 0]);
  expect(photos).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});
