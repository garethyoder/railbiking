"use strict";
const http = require("node:http"), { test, expect } = require("@playwright/test");
const { open, reload } = require("./helpers.js");
const toMap = (page) => page.evaluate(() => app.setPanel(false));
// What Chrome sends when it is ready to install a page. The simulated one never does so by itself.
const offer = (page, outcome) => page.evaluate((o) => { const e = new Event("beforeinstallprompt", { cancelable: true }); window.prompts ??= 0; e.prompt = () => { window.prompts++; }; e.userChoice = Promise.resolve({ outcome: o }); dispatchEvent(e); return e.defaultPrevented; }, outcome);

test("Android: one tap installs, also when Chrome was not ready yet", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "iPhones have no such button");
  const errors = await open(page, { id: null }), banner = page.locator("#install");
  await toMap(page);
  await banner.getByRole("button", { name: "Add to home screen" }).click();
  await expect(banner).toContainText("half a minute");
  expect(await offer(page, "dismissed")).toBe(true);
  await banner.getByRole("button", { name: "Add now" }).click();
  expect(await page.evaluate(() => prompts)).toBe(1);
  // Someone who changed their mind can still do it.
  await expect(banner.getByRole("button", { name: "Add to home screen" })).toBeVisible();
  await offer(page, "accepted");
  await banner.getByRole("button", { name: "Add to home screen" }).click();
  expect(await page.evaluate(() => prompts)).toBe(2);
  await page.evaluate(() => dispatchEvent(new Event("appinstalled")));
  await expect(banner).toBeHidden();
  await expect(page.locator("#toast")).toContainText("new icon");
  await reload(page);
  await toMap(page);
  await expect(banner).toBeHidden();
  expect(errors).toEqual([]);
});

test("iPhone: the steps are shown, and the app itself does not ask", async ({ page, browserName }) => {
  test.skip(browserName !== "webkit", "Android has a button");
  const errors = await open(page, { id: null });
  await toMap(page);
  await page.locator("#install").getByRole("button", { name: "Show me how" }).click();
  await expect(page.locator("#guide li")).toHaveCount(4);
  await expect(page.locator("#guide")).toContainText("Add to Home Screen");
  await expect(page.locator("#guide-other")).toBeHidden();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.locator("#guide")).toBeHidden();
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await reload(page);
  await toMap(page);
  await expect(page.locator("#install")).toBeHidden();
  await page.click('#tabs [data-tab="saved"]');
  await expect(page.locator("#saved .card")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("\"Not now\" is remembered, and the Saved page still offers it", async ({ page }) => {
  const errors = await open(page, { id: null });
  await toMap(page);
  await page.locator("#install").getByRole("button", { name: "Not now" }).click();
  await expect(page.locator("#install")).toBeHidden();
  await reload(page);
  await toMap(page);
  await expect(page.locator("#install")).toBeHidden();
  await page.click('#tabs [data-tab="saved"]');
  await expect(page.locator("#saved .card .main")).toBeVisible();
  expect(errors).toEqual([]);
});

// The map as it is on the web, where sw.js has the version in it and the map opens from what the phone keeps.
async function publish(from) {
  const map = { version: "0.0.1" }, server = http.createServer(async (ask, reply) => {
    const got = await fetch(new URL(ask.url, from)), body = Buffer.from(await got.arrayBuffer());
    reply.writeHead(got.status, { "Content-Type": got.headers.get("content-type"), "Cache-Control": "no-cache" });
    reply.end(ask.url.startsWith("/sw.js") ? body.toString().replace('VERSION = "dev"', `VERSION = "${map.version}"`) : body);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return Object.assign(map, { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.close(); server.closeAllConnections(); } });
}
test("a new version is offered to those who have an older one, and nobody else", async ({ page, baseURL }) => {
  const map = await publish(baseURL), toast = page.locator("#toast"), kept = () => page.evaluate(() => caches.keys());
  try {
    const errors = await open(page, { path: map.url }), look = () => page.evaluate(() => navigator.serviceWorker.getRegistration().then((reg) => reg.update()).then(() => {}));
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated" && app.map.loaded());
    await expect(toast).toBeHidden(); // this is the first visit
    expect(await kept()).toEqual(["railbike-mapper-0.0.1"]);
    await look();
    await expect(toast).toBeHidden(); // nothing new yet
    map.version = "0.0.2";
    await look();
    await expect(toast).toContainText("A new version of this map is ready.");
    expect((await kept()).sort()).toEqual(["railbike-mapper-0.0.1", "railbike-mapper-0.0.2"]);
    await Promise.all([page.waitForEvent("load"), toast.getByRole("button", { name: "Update" }).tap()]);
    await page.waitForFunction(() => window.app?.rider);
    await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
    await expect.poll(kept).toEqual(["railbike-mapper-0.0.2"]);
    await expect(toast).toBeHidden();
    expect(errors).toEqual([]);
  } finally { map.close(); }
});
