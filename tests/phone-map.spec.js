"use strict";
const { test, expect } = require("@playwright/test");
const { open, idle, onScreen } = require("./helpers.js");
const box = (page, at) => page.locator(at).boundingBox();

test("the list lies over the lower part of the map, and its button puts it away", async ({ page }) => {
  const errors = await open(page, { id: null }), go = page.locator("#tabs [data-tab=lines]"), high = page.viewportSize().height, top = (await box(page, "#panel")).y;
  expect(top).toBeGreaterThan(high * 0.35);
  // All of the state is in the part of the map that is left, and fills more of it when the list is away.
  const state = async () => { await idle(page); const [a, b] = [await onScreen(page, [-80.53, 42.28]), await onScreen(page, [-74.68, 39.71])]; return { left: a.x, top: a.y, right: b.x, bottom: b.y }; };
  await expect.poll(async () => { const s = await state(); return s.left > 0 && s.top > 0 && s.right < page.viewportSize().width && s.bottom < top; }).toBe(true);
  const small = await state();
  await go.tap();
  await expect(page.locator("#panel")).toBeHidden();
  await expect.poll(async () => { const s = await state(); return s.bottom > top - 40 || s.right - s.left > (small.right - small.left) * 1.05; }).toBe(true);
  await go.tap();
  await page.locator("#list li button").first().tap();
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  expect(errors).toEqual([]);
});

test("a line's page has its buttons first, then the chart, then the rest", async ({ page }) => {
  const errors = await open(page), [acts, chart, body, head] = [await box(page, "#line-acts"), await box(page, "#profile"), await box(page, "#line-body"), await box(page, "#line header")];
  expect(acts.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
  expect(chart.y).toBeGreaterThanOrEqual(acts.y + acts.height - 1);
  expect(body.y).toBeGreaterThanOrEqual(chart.y + chart.height - 1);
  // The whole line is in the part of the map that the page leaves free.
  await idle(page);
  const ends = await page.evaluate(() => { const [[w, s], [e, n]] = app.byId.get("irvona-branch").bounds; return [[w, s], [e, n]]; }), top = (await box(page, "#panel")).y;
  for (const at of ends) { const { x, y } = await onScreen(page, at); expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(page.viewportSize().width); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(top); }
  expect(errors).toEqual([]);
});

test("a phone that is turned on its side still shows the line", async ({ page }) => {
  const errors = await open(page), { width, height } = page.viewportSize();
  await idle(page);
  const spot = await page.evaluate(() => { const [[w, s], [e, n]] = app.byId.get("irvona-branch").bounds; return [(w + e) / 2, (s + n) / 2]; });
  const where = async () => { await idle(page); const at = await onScreen(page, spot), panel = await box(page, "#panel"); return { ...at, panel }; };
  await page.setViewportSize({ width: height, height: width });
  await expect.poll(async () => { const { x, y, panel } = await where(); return x > panel.x + panel.width + 20 && x < height - 20 && y > 0 && y < width - 60; }).toBe(true);
  await page.setViewportSize({ width, height });
  await expect.poll(async () => { const { x, y, panel } = await where(); return x > 20 && x < width - 20 && y > 40 && y < panel.y; }).toBe(true);
  expect(errors).toEqual([]);
});

test("a finger on the chart moves the mark, and does not pick a stretch", async ({ page }) => {
  const errors = await open(page), chart = page.locator("#chart");
  await chart.scrollIntoViewIfNeeded();
  const { x, y, width } = await chart.boundingBox();
  await page.touchscreen.tap(x + width / 2, y + 40);
  await expect(chart.locator(".tip")).toContainText(/Mile 1\d/);
  await expect(page.locator(".numbers h3")).toHaveText("Whole line");
  expect(errors).toEqual([]);
});

test("a tap on a place in the list shows it above the page, with what is known", async ({ page }) => {
  const errors = await open(page, { id: "ellsworth-branch" }), popup = page.locator(".maplibregl-popup.point");
  await page.locator("#line-body .places button").filter({ hasText: "No bridge found over Daniels Run" }).tap();
  await expect(popup).toContainText("This is an estimate");
  await idle(page);
  const [p, panel] = [await popup.boundingBox(), await box(page, "#panel")];
  expect(p.y).toBeGreaterThanOrEqual(0);
  expect(p.y + p.height).toBeLessThanOrEqual(panel.y + 1);
  // Nothing lies over its title, and the 3D button comes back when it is closed.
  expect(await popup.locator("b").first().evaluate((b) => { const r = b.getBoundingClientRect(); return [r.left + 2, r.right - 2].every((x) => b.contains(document.elementFromPoint(x, r.top + r.height / 2))); })).toBe(true);
  await popup.locator(".maplibregl-popup-close-button").tap();
  await expect(page.locator("#mode")).toBeVisible();
  expect(errors).toEqual([]);
});

test("sharing uses the phone's own menu", async ({ page }) => {
  await page.addInitScript(() => { window.sent = []; navigator.share = async (what) => { window.sent.push(what); }; });
  const errors = await open(page);
  await page.locator("#share-line").tap();
  await expect.poll(() => page.evaluate(() => window.sent)).toEqual([{ title: "Irvona Branch - Railbike Mapper", url: expect.stringMatching(/#pa\/irvona-branch$/) }]);
  await expect(page.locator("#share")).toBeHidden();
  expect(errors).toEqual([]);
});

test("without that menu, sharing gives a code and a link", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true }); });
  const errors = await open(page);
  await page.locator("#share-line").tap();
  await expect(page.locator("#share-code svg")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the settings close with a tap on the map, and hold the terms", async ({ page }) => {
  const errors = await open(page, { id: null });
  await page.locator("#tabs [data-tab=lines]").tap();
  await page.getByRole("button", { name: "Settings" }).tap();
  await page.locator("#settings").getByRole("button", { name: "Terms and conditions" }).tap();
  await expect(page.locator("#terms")).toBeVisible();
  await page.locator("#terms .shut").tap();
  await expect(page.locator("#settings")).toBeVisible();
  await page.touchscreen.tap(30, page.viewportSize().height - 160);
  await expect(page.locator("#settings")).toBeHidden();
  expect(errors).toEqual([]);
});
