"use strict";
// Reports about blocked spots, on a computer.
const { test, expect } = require("@playwright/test");
const { open: openMap, reload, idle, onScreen, spotFor, reported, sent, fillReport } = require("./helpers.js");
const open = (page) => openMap(page, { reports: true });
const toast = (page) => page.locator("#toast"), box = (page) => page.locator(".maplibregl-popup.point");

test("a report shows up in a browser that is already open, within a minute", async ({ page, browser }, info) => {
  test.setTimeout(100000);
  const other = await (await browser.newContext()).newPage(), faults = await open(other), errors = await open(page), mile = spotFor(info, 1);
  await page.click("#report-spot");
  await page.locator("#report-mile").fill(mile.toFixed(2));
  await page.locator("#report-day").fill(await page.evaluate(() => new Date(Date.now() - 3 * 86400000).toLocaleDateString("en-CA")));
  await fillReport(page, "Bridge is out", "No");
  const start = Date.now();
  await expect(toast(page)).toHaveText("Thank you. Everyone can see it now.");
  await expect(reported(page, mile)).toContainText("Bridge is out");
  await expect(reported(other, mile)).toContainText("Bridge is out", { timeout: 60000 });
  expect(Date.now() - start).toBeLessThan(60000);
  // It says when it was seen, not when it was sent.
  const day = await page.evaluate(() => new Date(Date.now() - 3 * 86400000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }));
  await expect(reported(other, mile)).toContainText(`Seen on ${day}.`);
  await other.context().close();
  expect([...errors, ...faults]).toEqual([]);
});

test("a report is on the map, on the chart, in the table and in a plan", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 2);
  await sent(page, mile, { kind: "rails" });
  await expect(page.locator("#chart .reported").first()).toBeVisible();
  await page.evaluate((m) => { app.map.jumpTo({ center: measure.spotAt(app.page.about("irvona-branch").route, m), zoom: 14.5 }); }, mile); // from 14 on, no sign gives way to another
  await idle(page);
  const { x, y } = await onScreen(page, await page.evaluate((m) => measure.spotAt(app.page.about("irvona-branch").route, m), mile));
  await page.mouse.click(x, y);
  await expect(box(page)).toContainText("Rails are missing");
  await expect(box(page)).toContainText("Reported by a rider");
  // The box is all in sight, with the answers in it.
  const [map, words] = [await page.locator("#map").boundingBox(), await box(page).boundingBox()];
  expect(words.y).toBeGreaterThanOrEqual(map.y);
  await expect.poll(async () => { const b = await box(page).boundingBox(); return b.y + b.height; }).toBeLessThanOrEqual(map.y + map.height);
  await page.locator("#line-body summary", { hasText: "Mile by mile" }).click();
  await expect(page.locator("#line-body table")).toContainText("Rails are missing (reported)");
  await page.click("#plan-line");
  await page.locator("#plan").getByLabel("Stop at mile").fill("27");
  await page.keyboard.press("Enter");
  await expect(page.locator("#plan .alert", { hasText: "On the way" })).toContainText(/\(reported\)/);
  // Its kind can be switched off like the others.
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator("#guesses").getByLabel("Reported by riders").uncheck();
  await expect(box(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a click with the right button or on a bridge starts a report there", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { app.map.jumpTo({ center: measure.spotAt(app.page.about("irvona-branch").route, 12.6), zoom: 14 }); });
  await idle(page);
  const { x, y } = await onScreen(page, await page.evaluate(() => measure.spotAt(app.page.about("irvona-branch").route, 12.6)));
  await page.mouse.move(x, y);
  await page.mouse.click(x, y, { button: "right", delay: 60 });
  await page.locator(".menu").getByRole("button", { name: "Report a blocked spot" }).click();
  expect(Math.abs(await page.locator("#report-mile").inputValue() - 12.6)).toBeLessThan(0.05);
  await page.keyboard.press("Escape");
  await expect(page.locator("#report")).toBeHidden();
  await page.locator("#line-body .places button", { hasText: "Bridge over Bradley Run" }).click();
  await box(page).getByRole("button", { name: "Report trouble here" }).click();
  await expect(page.locator("#report-near")).toHaveText("At Bridge over Bradley Run");
  expect(Math.abs(await page.locator("#report-mile").inputValue() - 3.4)).toBeLessThan(0.06);
  // Another mile is another place.
  await page.locator("#report-mile").fill("9");
  await expect(page.locator("#report-near")).toHaveText("");
  expect(errors).toEqual([]);
});

test("on a line that is turned around, the miles of a report count from the other end", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 1) - 2, other = await page.evaluate((m) => app.page.about("irvona-branch").route.miles - m, mile);
  const turn = () => page.locator("#line-body").getByRole("button", { name: "Reverse" }).click();
  await turn();
  await page.click("#report-spot");
  await page.locator("#report-mile").fill(other.toFixed(2));
  await fillReport(page, "Overgrown", "By carrying");
  await expect(toast(page)).toHaveText("Thank you. Everyone can see it now.");
  await expect(reported(page, other)).toContainText("Overgrown");
  await turn();
  await expect(reported(page, mile)).toContainText("Overgrown");
  // The page about a stretch only has what is on it.
  await page.fill("#from", String(Math.ceil(mile) + 1));
  await page.keyboard.press("Enter");
  await expect(reported(page, mile)).toHaveCount(0);
  await page.fill("#from", "0");
  await page.keyboard.press("Enter");
  await expect(reported(page, mile)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("someone can take back their own report, but not one of others", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 3);
  await page.click("#report-spot");
  await page.locator("#report-mile").fill(mile.toFixed(2));
  await fillReport(page, "Overgrown", "Yes");
  await expect(toast(page)).toContainText("Thank you.");
  await reload(page); // the browser still knows that it is theirs
  await reported(page, mile).click();
  await expect(box(page)).toContainText("This is your report.");
  await box(page).getByRole("button", { name: "Take it back" }).click();
  await box(page).getByRole("button", { name: "Take it back?" }).click();
  await expect(toast(page)).toHaveText("Your report is off the map.");
  await expect(reported(page, mile)).toHaveCount(0);
  await sent(page, mile + 0.12);
  await reported(page, mile + 0.12).click();
  await expect(box(page).getByRole("button", { name: "Not true" })).toBeVisible();
  await expect(box(page).getByRole("button", { name: "Take it back" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("reporting what is there already confirms it", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 4);
  await sent(page, mile, { kind: "washout", pass: "carry" });
  await page.click("#report-spot");
  await page.locator("#report-mile").fill((mile + 0.01).toFixed(2));
  await fillReport(page, "Washed out", "No");
  await expect(toast(page)).toHaveText("Thank you. Someone had reported this already, so yours confirms it.");
  await expect(reported(page, mile)).toHaveCount(1);
  await reported(page, mile).click();
  await expect(box(page)).toContainText("You cannot get past.");
  await expect(box(page)).toContainText("One person has seen it too");
  expect(errors).toEqual([]);
});

test("when the server is busy, a report waits, and what it refuses is not kept", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 5), answer = (status, problem) => page.route("**/reports/pa", (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ problem }) }), { times: 1 });
  const report = async (kind) => { await page.click("#report-spot"); await page.locator("#report-mile").fill(mile.toFixed(2)); await fillReport(page, kind, "No"); };
  await answer(429, "There are too many new reports today.");
  await report("Fallen tree");
  await expect(toast(page)).toHaveText("This is not sent yet. There are too many new reports today. It goes out later by itself.");
  await expect(reported(page, mile)).toContainText("Not sent yet.");
  await reported(page, mile).click();
  await box(page).getByRole("button", { name: "Take it back" }).click();
  await box(page).getByRole("button", { name: "Take it back?" }).click();
  await expect(reported(page, mile)).toHaveCount(0);
  await answer(400, "This spot is not on a line of the map.");
  await report("Locked gate");
  await expect(toast(page)).toHaveText("This was not taken. This spot is not on a line of the map.");
  expect(await page.evaluate(() => app.reports.waiting())).toEqual([]);
  await expect(reported(page, mile)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("every report is in the list, and a list that someone opened stays open when one comes in", async ({ page }) => {
  let many = 14;
  await page.route("**/reports/pa.json", async (route) => {
    const spots = await page.evaluate(() => Array.from({ length: 20 }, (_, n) => measure.spotAt(app.page.about("irvona-branch").route, 1 + n)));
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ reports: spots.slice(0, many).map((at, n) => ({ id: `${"abcdefghijklmnopqrst"[n]}`.repeat(16), line: "irvona-branch", at, kind: "tree", pass: "no", seen: "2026-12-20", last: "2026-12-20" })) }) });
  });
  const errors = await open(page), entries = page.locator("#line-body .places button", { hasText: "Seen on" }), roads = page.locator("#line-body details", { hasText: "Road crossings (" });
  await page.evaluate(() => app.reports.look());
  await expect(entries).toHaveCount(14);
  await roads.locator("summary").click();
  await expect(roads.locator(".place")).toHaveCount(12);
  await roads.getByRole("button", { name: /^Show all \d+$/ }).click();
  const all = await roads.locator(".place").count();
  expect(all).toBeGreaterThan(12);
  await expect(roads.locator(".place").nth(12)).toBeFocused();
  many = 15;
  await page.evaluate(() => app.reports.look());
  await expect(entries).toHaveCount(15);
  await expect(roads.locator(".place")).toHaveCount(all);
  // Another line starts short again.
  await page.evaluate(() => { app.select("ellsworth-branch"); app.select("irvona-branch"); });
  await expect(roads.locator(".place")).toHaveCount(12);
  expect(errors).toEqual([]);
});

test("a report that comes in does not take away what someone is typing", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 1) - 0.09, plan = page.locator("#plan"), field = plan.getByLabel("Stop at mile"), way = plan.locator(".alert", { hasText: "On the way" });
  await page.click("#plan-line");
  await field.fill("27");
  await page.keyboard.press("Enter");
  await field.click();
  await page.keyboard.type("12");
  await sent(page, 3, { line: "ellsworth-branch", at: await page.evaluate(() => measure.spotAt(app.page.about("ellsworth-branch").route, 3)) });
  await expect(field).toBeFocused();
  await sent(page, mile, { kind: "gate" });
  await expect(field).toBeFocused();
  await page.keyboard.type(".5");
  await expect(field).toHaveValue("12.5");
  // The button still works, and after that the page has the news.
  await plan.getByRole("button", { name: "Add", exact: true }).click();
  await expect(plan.locator("h4")).toHaveText([/^Stop 1: mile 27\b/, /^Stop 2: mile 12\.5/]);
  await expect(way.first()).toContainText("Locked gate (reported)");
  expect(errors).toEqual([]);
});

test("nothing that a server could say gets into the page as anything but text", async ({ page }) => {
  const bad = "<img src=x onerror=window.hacked=1>", good = { line: "irvona-branch", at: [-78.49, 40.62], pass: "no", seen: "2026-12-20", last: "2026-12-20" };
  await page.route("**/reports/pa.json", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ reports: [null, 5, { id: bad }, { ...good, id: "a".repeat(16), kind: bad, still: bad }, { ...good, id: "b".repeat(16), kind: "constructor", pass: bad, at: [-78.5, 40.61] }, { ...good, id: "c".repeat(16), seen: bad }, { ...good, id: "d".repeat(16), at: "here" }] }) }));
  const errors = await open(page);
  await page.evaluate(() => app.reports.look());
  // A kind that this version does not know still says that something is there.
  expect(await page.evaluate(() => app.points.filter((p) => p.kind === "report").map((p) => [p.id[0], p.what, model.tell(p).title]))).toEqual([["a", "other", "The line is blocked"], ["b", "other", "The line is blocked"]]);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  expect(errors).toEqual([]);
});
