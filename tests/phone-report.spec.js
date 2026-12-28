"use strict";
// Reports about blocked spots, with a phone on the line.
const { test, expect } = require("@playwright/test");
const { open: openMap, reload, service, stand, startRide, tile, spotFor, reported, sent, fillReport } = require("./helpers.js");
const open = (page) => openMap(page, { reports: true });
const toast = (page) => page.locator("#toast");

test("on a ride, a report is about the place where someone is, and others see it", async ({ page, browser }, info) => {
  const errors = await open(page), mile = spotFor(info, 1);
  await startRide(page, mile);
  await page.locator("#report-here").tap();
  expect(Math.abs(await page.locator("#report-mile").inputValue() - mile)).toBeLessThan(0.02);
  await expect(page.locator("#report-seen")).toBeHidden(); // it is now
  await fillReport(page, "Fallen tree", "No");
  await expect(toast(page)).toHaveText("Thank you. Everyone can see it now.");
  await expect(tile(page, "Trouble")).toHaveText("Here");
  await expect(page.locator("#ride-top .alert")).toContainText(["Here: Fallen tree (reported)"]);
  // Someone else, with another phone.
  const other = await (await browser.newContext()).newPage(), faults = await open(other);
  await expect(reported(other, mile)).toContainText("Fallen tree");
  await expect(reported(other, mile)).toContainText("You cannot get past.");
  await reported(other, mile).tap();
  await expect(other.locator(".maplibregl-popup.point .ask")).toContainText("Have you been there?");
  await other.context().close();
  expect([...errors, ...faults]).toEqual([]);
});

test("a rider hears about a report before getting there", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 2);
  await sent(page, mile, { kind: "washout", pass: "carry" });
  await startRide(page, mile - 0.4);
  await stand(page, mile - 0.32);
  await expect(page.locator("#ride-top .alert")).toHaveCount(0);
  await stand(page, mile - 0.2);
  await expect(page.locator("#ride-top .alert").first()).toHaveText("In 0.2 mi: Washed out (reported)");
  await expect(page.locator(".tile", { hasText: "Trouble" })).toContainText("Reported");
  expect(errors).toEqual([]);
});

test("without service a report waits, also when the map is closed, and goes out later", async ({ page, browser }, info) => {
  const errors = await open(page), mile = spotFor(info, 3);
  await service(page, false);
  await page.locator("#report-spot").tap();
  await page.locator("#report-mile").fill(mile.toFixed(2));
  await fillReport(page, "Rocks on the track", "By carrying");
  await expect(toast(page)).toContainText("There is no service. This waits here");
  await expect(reported(page, mile)).toContainText("Not sent yet.");
  await expect(page.locator("#line-body")).toContainText(/There is no connection now\. Reports are as of/);
  await reload(page);
  await expect(reported(page, mile)).toContainText("Not sent yet.");
  await page.click('#tabs [data-tab="saved"]');
  await expect(page.locator("#saved .pack", { hasText: "Rocks on the track, mile" })).toContainText("Waits to be sent.");
  // Nobody else has it yet.
  const other = await (await browser.newContext()).newPage(), faults = await open(other);
  await expect(reported(other, mile)).toHaveCount(0);
  await service(page, true);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.locator("#saved .pack", { hasText: "Rocks on the track, mile" })).toHaveCount(0);
  await other.evaluate(() => app.reports.look());
  await expect(reported(other, mile)).toContainText("Rocks on the track");
  await page.click('#tabs [data-tab="lines"]');
  await expect(reported(page, mile)).not.toContainText("Not sent yet.");
  await expect(page.locator("#line-body")).not.toContainText("There is no connection now");
  await other.context().close();
  expect([...errors, ...faults]).toEqual([]);
});

test("what others say about a report shows, and two who say that it is gone take it away", async ({ page, browser }, info) => {
  const errors = await open(page), mile = spotFor(info, 4), box = (p) => p.locator(".maplibregl-popup.point");
  await sent(page, mile, { kind: "gate" });
  const other = await (await browser.newContext()).newPage(), faults = await open(other);
  await reported(page, mile).tap();
  await expect(box(page)).toContainText("Nobody else has confirmed it.");
  await box(page).getByRole("button", { name: "Still there" }).tap();
  await expect(toast(page)).toHaveText("Thank you. Everyone can see your answer.");
  await expect(box(page)).toContainText("One person has seen it too");
  await expect(box(page).getByRole("button", { name: "Still there" })).toHaveAttribute("aria-pressed", "true");
  // Later on it is gone. The new answer takes the place of the old one.
  await box(page).getByRole("button", { name: "Gone" }).tap();
  await expect(box(page)).toContainText("One person says that it is gone.");
  await other.evaluate(() => app.reports.look());
  await reported(other, mile).tap();
  await box(other).getByRole("button", { name: "Gone" }).tap();
  await expect(toast(other)).toHaveText("Thank you. This is off the map now.");
  await expect(box(other)).toHaveCount(0);
  await expect(reported(other, mile)).toHaveCount(0);
  await page.evaluate(() => app.reports.look());
  await expect(box(page)).toHaveCount(0);
  await expect(reported(page, mile)).toHaveCount(0);
  await other.context().close();
  expect([...errors, ...faults]).toEqual([]);
});

test("a practice ride sends nothing", async ({ page }) => {
  const errors = await open(page), posts = [];
  page.on("request", (r) => { if (r.method() === "POST") posts.push(r.url()); });
  // The box about a bridge that is still open goes away, or it would lie over what the ride has to say.
  await page.evaluate(() => { app.visit(app.page.about("irvona-branch").stops.find((s) => s.p.kind === "bridge").p, 14); });
  await expect(page.locator(".maplibregl-popup.point")).toBeVisible();
  await page.evaluate(() => app.rehearsal.start("irvona-branch"));
  await expect(page.locator(".maplibregl-popup.point")).toHaveCount(0);
  await page.locator("#report-here").tap();
  await fillReport(page, "Overgrown", "Yes");
  await expect(toast(page)).toHaveText("This is a practice ride, so nothing is sent.");
  expect(await page.evaluate(() => app.reports.waiting())).toEqual([]);
  expect(posts).toEqual([]);
  expect(errors).toEqual([]);
});

test("holding a finger on the line can start a report too", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { app.setPanel(false); app.plan.menu(measure.spotAt(app.page.about("irvona-branch").route, 7.77), app.reports.menu); });
  await page.locator(".menu").getByRole("button", { name: "Report a blocked spot" }).tap();
  expect(Math.abs(await page.locator("#report-mile").inputValue() - 7.77)).toBeLessThan(0.02);
  // Half a report does not go out.
  await page.locator("#report-kinds .choice", { hasText: "Overgrown" }).tap();
  await page.locator("#report").getByRole("button", { name: "Send" }).tap();
  await expect(page.locator("#report")).toBeVisible();
  await page.locator("#report").getByRole("button", { name: "Cancel" }).tap();
  await expect(page.locator("#report")).toBeHidden();
  expect(await page.evaluate(() => app.reports.waiting())).toEqual([]);
  expect(errors).toEqual([]);
});

test("a box stays in sight when a message comes in, the page opens, or the phone is turned", async ({ page }, info) => {
  const errors = await open(page), mile = spotFor(info, 5);
  await sent(page, mile);
  await startRide(page, mile - 0.4);
  // All of the box is under the messages, above the page or the bar, and nothing lies over its close button.
  const inSight = (when) => expect.poll(() => page.evaluate(() => {
    const box = document.querySelector(".point .maplibregl-popup-content").getBoundingClientRect(), messages = document.getElementById("ride-top"), panel = document.getElementById("panel").getBoundingClientRect(), beside = innerWidth > innerHeight;
    const top = messages.children.length ? messages.getBoundingClientRect().bottom : 0, low = beside || !panel.height ? document.getElementById("tabs").getBoundingClientRect().top : panel.top, close = document.querySelector(".point .maplibregl-popup-close-button"), { left, right, top: y, bottom } = close.getBoundingClientRect();
    return [box.top >= top - 1 || `the top is at ${box.top}, and the messages end at ${top}`, box.bottom <= low + 1 || `the end is at ${box.bottom}, and the map ends at ${low}`, (box.left >= -1 && box.right <= innerWidth + 1) || "it is past the side", !app.map.isMoving() || "the map moves", document.elementFromPoint((left + right) / 2, (y + bottom) / 2) === close || "something lies over the close button"].filter((v) => v !== true);
  }), { message: when, timeout: 10000 }).toEqual([]);
  await page.evaluate((m) => app.visit(app.points.find((p) => p.kind === "report" && Math.abs(p.mile - m) < 0.03)), mile);
  await inSight("on a ride");
  await stand(page, mile - 0.2);
  await expect(page.locator("#ride-top .alert", { hasText: "Fallen tree (reported)" })).toBeVisible();
  await inSight("with a message");
  await page.evaluate(() => app.setPanel(true));
  await inSight("over the page");
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width: height, height: width });
  await inSight("beside the page, on its side");
  await page.evaluate(() => app.setPanel(false));
  await inSight("on its side");
  await page.setViewportSize({ width, height });
  await inSight("upright again");
  await page.locator(".point .maplibregl-popup-close-button").tap();
  await expect(page.locator(".maplibregl-popup.point")).toHaveCount(0);
  expect(errors).toEqual([]);
});
