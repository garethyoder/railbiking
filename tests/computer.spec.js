"use strict";
const { test, expect, devices } = require("@playwright/test"), path = require("node:path"), url = require("node:url");
const { open, idle, onScreen, LINE } = require("./helpers.js");

test("the list shows the lines, finds them by word, and leaves out the kinds that are off", async ({ page }) => {
  const errors = await open(page, { id: null }), names = page.locator("#list li button b"), found = page.locator("#found");
  await expect(names.first()).toHaveText("Irvona Branch");
  await expect(page.locator("#kinds input")).toHaveCount(5);
  const all = Number((await found.textContent()).replace(/\D/g, ""));
  expect(all).toBeGreaterThan(1500);
  await page.fill("#search", "huntingdon broad top");
  await expect(names.first()).toHaveText("East Broad Top Railroad");
  await page.fill("#search", "no such line anywhere");
  await expect(page.locator("#list")).toContainText("No line matches");
  await page.fill("#search", "");
  await page.click("#only-rails");
  await expect.poll(async () => Number((await found.textContent()).replace(/\D/g, ""))).toBeLessThan(all / 3);
  await expect(page.locator("#kinds input:checked")).toHaveCount(1);
  await expect(page.locator("#list li").first()).toContainText("with rails");
  expect(await page.evaluate(() => ["lines-rails", "lines-bare", "lines-trail"].map((id) => app.map.getLayoutProperty(id, "visibility")))).toEqual(["visible", "none", "none"]);
  await page.click("#only-rails");
  await expect(page.locator("#kinds input:checked")).toHaveCount(5);
  await page.selectOption("#sort", "long");
  await expect(names.first()).toHaveText("Great Allegheny Passage");
  await page.getByRole("button", { name: /^Show more/ }).click();
  await expect(page.locator("#list li button b")).toHaveCount(240);
  expect(errors).toEqual([]);
});

test("the list can keep to what is on the map", async ({ page }) => {
  const errors = await open(page, { id: null });
  await page.evaluate(() => app.map.jumpTo({ center: [-78.5, 40.6], zoom: 11 }));
  await page.check("#in-view");
  await expect(page.locator("#list li button b").first()).toHaveText("Irvona Branch");
  const few = Number((await page.locator("#found").textContent()).replace(/\D/g, ""));
  expect(few).toBeLessThan(100);
  await page.evaluate(() => app.map.jumpTo({ center: [-75.2, 40.1], zoom: 11 }));
  await expect(page.locator("#list")).not.toContainText("Irvona Branch");
  expect(errors).toEqual([]);
});

test("a line's page says what is left, where that is from, and to ask the owner", async ({ page }) => {
  const errors = await open(page, { id: null }), body = page.locator("#line-body");
  await page.getByRole("button", { name: /^Irvona Branch/ }).click();
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  await expect(page).toHaveURL(/#pa\/irvona-branch$/);
  await expect(page).toHaveTitle("Irvona Branch - Railbike Mapper");
  await expect(body).toContainText("Ask the owner first");
  await expect(body.getByRole("link", { name: "trespassing" })).toHaveAttribute("href", /3503/);
  await expect(body).toContainText(/Rails in place \d+(\.\d)? miles/);
  await expect(body).toContainText(/From OpenStreetMap, last changed there in 20\d\d/);
  await expect(body).toContainText("steepest half mile");
  await expect(body).toContainText("Nobody has checked these.");
  await body.locator("summary", { hasText: "Mile by mile" }).click();
  expect(await body.locator("tbody tr").count()).toBeGreaterThan(40);
  await page.click("#back");
  await expect(page.locator("#list")).toBeVisible();
  await expect(page).not.toHaveURL(/#/);
  expect(errors).toEqual([]);
});

test("track where trains may run has a warning first", async ({ page }) => {
  const errors = await open(page, { id: "ellsworth-secondary" }), first = page.locator("#line-body > :first-child");
  const live = await page.evaluate(() => app.lines.filter((l) => (l.miles.live ?? 0) > 3).map((l) => l.id));
  expect(live.length).toBeGreaterThan(3);
  await page.evaluate((id) => app.select(id), live[0]);
  await expect(first).toContainText("Trains may run here");
  await expect(first).toContainText("Stay off it");
  expect(errors).toEqual([]);
});

test("the chart answers to the mouse and the keyboard, and picks out a stretch", async ({ page }) => {
  const errors = await open(page), chart = page.locator("#chart"), box = await chart.boundingBox(), numbers = page.locator(".numbers h3");
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await expect(chart.locator(".tip")).toContainText(/Mile 1\d(\.\d)?/);
  await expect(chart.locator(".tip")).toContainText("ft");
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(numbers).toContainText(/^Mile 1\d(\.\d)? to 2\d/);
  await expect(page.locator("#fly")).toContainText("this part");
  expect(await page.evaluate(() => app.state.stretch.length)).toBeGreaterThan(0);
  await page.click("#whole");
  await expect(numbers).toHaveText("Whole line");
  await page.fill("#from", "2");
  await page.fill("#to", "4.5");
  await page.press("#to", "Enter");
  await expect(numbers).toContainText("Mile 2 to 4.5");
  await numbers.getByRole("button").click();
  await chart.focus();
  await page.keyboard.press("End");
  await expect(chart).toHaveAttribute("aria-valuetext", /^Mile 28\.\d.*feet/);
  await page.keyboard.press("Escape");
  await expect(chart.locator(".tip")).toBeHidden();
  expect(errors).toEqual([]);
});

test("the chart can be closed, and comes back from the line's page or with another line", async ({ page }) => {
  const errors = await open(page), chart = page.locator("main > #profile"), show = page.getByRole("button", { name: "Show height chart" });
  const high = () => page.evaluate(() => app.map.getContainer().offsetHeight), before = await high();
  await expect(show).toBeHidden();
  await page.getByRole("button", { name: "Close the height chart" }).click();
  await expect(chart).toBeHidden();
  expect(await high()).toBeGreaterThan(before + 100);
  await show.click();
  await expect(page.locator("#chart svg")).toBeVisible();
  await page.click("#chart-close");
  await page.evaluate(() => app.select("ellsworth-branch"));
  await expect(chart).toBeVisible();
  expect(errors).toEqual([]);
});

test("a line can be turned around, and its points turn with it", async ({ page }) => {
  const errors = await open(page), first = () => page.evaluate(() => app.page.now.stops[0].p.i), last = () => page.evaluate(() => app.page.now.stops.at(-1).p.i), way = page.locator("#way");
  const [a, z, words] = [await first(), await last(), await way.textContent()];
  await page.click("#turn");
  await expect(way).not.toHaveText(words);
  expect([await first(), await last()]).toEqual([z, a]);
  await page.click("#turn");
  await expect(way).toHaveText(words);
  expect(errors).toEqual([]);
});

test("a point tells what it is, and an estimate says that it is one", async ({ page }) => {
  const errors = await open(page, { id: "ellsworth-branch" }), popup = page.locator(".maplibregl-popup.point"), rows = page.locator("#line-body .places button");
  await expect(page.locator("#line-body")).toContainText("2 bridges are gone.");
  await rows.filter({ hasText: "The bridge over Tenmile Creek is gone" }).first().click();
  await expect(popup).toContainText("You cannot get across.");
  await expect(popup).toContainText("aerial photos");
  await expect(popup).not.toContainText("This is an estimate");
  await rows.filter({ hasText: "No bridge found over Daniels Run" }).click();
  await expect(popup).toContainText("This is an estimate. Nobody has checked it.");
  await expect(popup).toContainText(/Mile 1\.8 of the Ellsworth Branch/);
  await idle(page);
  // The same point, picked on the map.
  await page.locator(".maplibregl-popup-close-button").click();
  await expect(popup).toBeHidden();
  const at = await onScreen(page, await page.evaluate(() => app.points.find((p) => p.kind === "gap" && p.name === "Daniels Run").at));
  await page.mouse.click(at.x, at.y);
  await expect(popup).toContainText("No bridge found over Daniels Run");
  await popup.getByRole("button", { name: "See it from above" }).click();
  await expect(page.locator("#satellite")).toBeChecked();
  expect(errors).toEqual([]);
});

test("the tours that people can book are listed with their websites", async ({ page }) => {
  const errors = await open(page, { id: null });
  await page.locator("#tours summary").click();
  await expect(page.locator("#tour-list button")).toHaveCount(3);
  await page.locator("#tour-list button").first().click();
  await expect(page.locator(".maplibregl-popup.point").getByRole("link", { name: "Their website" })).toHaveAttribute("href", /^https:/);
  expect(errors).toEqual([]);
});

test("a click on the map opens the line there", async ({ page }) => {
  const errors = await open(page, { id: null });
  await page.evaluate(() => app.map.jumpTo({ center: app.byId.get("irvona-branch").pieces[0].line[3], zoom: 12 }));
  await idle(page);
  const at = await onScreen(page, await page.evaluate(() => app.map.getCenter().toArray()));
  await page.mouse.move(at.x, at.y);
  await expect(page.locator(".maplibregl-popup").first()).toBeVisible();
  // A little off the points, which come before the lines.
  const spot = await page.evaluate(() => {
    const rect = app.map.getContainer().getBoundingClientRect(), own = app.map.getStyle().layers.filter((l) => l.source === "points").map((l) => l.id);
    for (const p of app.byId.get("irvona-branch").pieces.flatMap((x) => x.line)) { const { x, y } = app.map.project(p); if (x > 60 && y > 80 && x < rect.width - 80 && y < rect.height - 60 && !app.map.queryRenderedFeatures([[x - 9, y - 9], [x + 9, y + 9]], { layers: own }).length) return { x: x + rect.left, y: y + rect.top }; }
  });
  await page.mouse.click(spot.x, spot.y);
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  expect(errors).toEqual([]);
});

test("the settings switch the look, the map layers and the kinds of point", async ({ page }) => {
  const errors = await open(page), menu = page.locator("#settings"), seen = (id) => page.evaluate((layer) => app.map.getLayoutProperty(layer, "visibility"), id);
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Settings" }).click();
  for (const name of ["Dark mode", "Satellite", "Topo map", "Roads", "Hill shading", "Bridges", "Tunnels", "Road crossings", "Trees or brush over the track"]) await expect(menu.getByLabel(name, { exact: true })).toBeVisible();
  await menu.getByLabel("Dark mode").check();
  expect(await page.evaluate(() => document.documentElement.dataset.look)).toBe("dark");
  const dark = await page.evaluate(() => app.map.getPaintProperty("lines-rails", "line-color"));
  await menu.getByLabel("Dark mode").uncheck();
  expect(await page.evaluate(() => app.map.getPaintProperty("lines-rails", "line-color"))).not.toBe(dark);
  for (const id of ["satellite", "topo", "roads"]) { await page.check(`#${id}`); await expect.poll(() => seen(id)).toBe("visible"); await page.uncheck(`#${id}`); await expect.poll(() => seen(id)).toBe("none"); }
  const drawn = () => page.evaluate(async () => (await app.map.getSource("own").getData()).features.filter((f) => f.properties.kind === "crossing").length);
  expect(await drawn()).toBeGreaterThan(5);
  await menu.getByLabel("Road crossings").uncheck();
  await expect.poll(drawn).toBe(0);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});

test("the look that someone chose is still there the next time", async ({ page }) => {
  await open(page, { id: null });
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator("#dark").check();
  await page.reload();
  await page.waitForFunction(() => window.app?.rider);
  expect(await page.evaluate(() => document.documentElement.dataset.look)).toBe("dark");
});

test("sharing gives a code and a link, and the link opens that line", async ({ page, context }) => {
  const errors = await open(page), box = page.locator("#share");
  await page.click("#share-line");
  await expect(box.locator("svg")).toBeVisible();
  await expect(box).toContainText("only on this computer");
  const link = await page.locator("#share-link").getAttribute("href");
  expect(link).toMatch(/#pa\/irvona-branch$/);
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  const other = await context.newPage();
  await open(other, { id: null, path: link });
  await expect(other.locator("#line-name")).toHaveText("Irvona Branch");
  // The menu shares the whole map when no line is open.
  await page.click("#back");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.click("#share-map");
  expect(await page.locator("#share-link").getAttribute("href")).not.toContain("#");
  expect(errors).toEqual([]);
});

test("a ride is planned beside the map, with the keyboard or the mouse", async ({ page }) => {
  const errors = await open(page), plan = page.locator("#plan"), stops = plan.locator("h4");
  await page.click("#plan-line");
  await expect(plan.locator("h2")).toHaveText("Plan a ride");
  await plan.getByLabel("Stop at mile").fill("9");
  await page.keyboard.press("Enter");
  // The next one can be typed right away.
  await expect(page.locator("#stop-mile")).toBeFocused();
  await page.keyboard.type("16");
  await page.keyboard.press("Enter");
  await expect(stops).toHaveText([/^Stop 1: mile 9\b/, /^Stop 2: mile 16\b/]);
  // The line's own page is one click away, and the plan stays.
  await plan.locator(".back").click();
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  // The right button of the mouse on the line, which opens the plan again.
  await idle(page);
  const at = await onScreen(page, await page.evaluate(() => measure.spotAt(app.page.about("irvona-branch").route, 12)));
  await page.mouse.move(at.x, at.y);
  await page.mouse.click(at.x, at.y, { button: "right", delay: 40 });
  await expect(page.locator(".menu")).toContainText("of the Irvona Branch");
  await page.locator(".menu").getByRole("button", { name: "Stop here" }).click();
  await expect(stops).toHaveCount(3);
  await expect(stops.nth(2)).toContainText(/^Stop 3: mile 1[12](\.\d)?\b/);
  // In another order, and with the start at a bridge that someone clicked.
  await plan.getByRole("button", { name: "Move up" }).nth(1).click();
  await expect(stops.nth(1)).toContainText(/^Stop 2: mile 1[12](\.\d)?\b/);
  await page.evaluate(() => { const s = app.page.about("irvona-branch").stops.find((x) => x.p.kind === "bridge"); app.visit(s.p, 14); });
  await page.locator(".maplibregl-popup.point").getByRole("button", { name: "Start here" }).click();
  await expect(plan.locator(".start b")).toHaveText("Start: mile 3.4, Bridge over Bradley Run");
  await expect(page.locator("#toast")).toHaveText("Your ride starts at mile 3.4.");
  // Away from any line there is nothing to plan. Another line has a plan of its own.
  await page.evaluate(() => app.plan.menu([-78.5, 43.2]));
  await expect(page.locator("#toast")).toHaveText("Right-click a line, to plan a stop there.");
  await page.evaluate(() => { app.select("ellsworth-branch"); app.showTab("plan"); });
  await expect(stops).toHaveCount(0);
  await page.reload();
  await page.waitForFunction(() => window.app?.rider);
  await page.evaluate(() => { app.select("irvona-branch"); app.showTab("plan"); });
  await expect(stops).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("a plan goes from the computer to a phone", async ({ page, browser, baseURL }) => {
  const errors = await open(page), plan = page.locator("#plan");
  await page.click("#plan-line");
  for (const mile of ["9", "16"]) { await plan.getByLabel("Stop at mile").fill(mile); await page.keyboard.press("Enter"); }
  await plan.getByLabel("Stay the night here").check();
  await plan.locator("#speed").fill("10");
  await page.keyboard.press("Tab");
  await plan.getByRole("button", { name: "Send this plan to a phone" }).click();
  await expect(page.locator("#share")).toContainText("to open your plan for the Irvona Branch there");
  await expect(page.locator("#share-code svg")).toBeVisible();
  const link = await page.locator("#share-link").getAttribute("href");
  // Places are cut to about 40 feet, and nothing else is in it.
  expect(link).toMatch(/#pa\/irvona-branch\/plan\/(-?\d+\.\d{4},-?\d+\.\d{4}n?_){3}s10$/);
  const phone = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 1, baseURL }), other = await phone.newPage(), faults = await open(other, { id: null, path: link });
  await expect(other.locator("#plan h4")).toHaveText([/^Stop 1: mile 9\b/, /^Stop 2: mile 16\b/]);
  await expect(other.locator("#plan .day h3")).toHaveText([/^Day 1: 9 miles, about 55 min/, /^Day 2: 7 miles, about 40 min/]);
  await expect(other.locator("#speed")).toHaveValue("10");
  await phone.close();
  expect([...errors, ...faults]).toEqual([]);
});

test("nothing of ride mode shows on a computer", async ({ page }) => {
  const errors = await open(page);
  for (const at of ["#tabs", "#ride", "#saved", "#install", "#ride-top", "#ride-tools", ".save"]) await expect(page.locator(at).first(), at).toBeHidden();
  await page.evaluate(() => app.showTab("ride"));
  await expect(page.locator("#line-name")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a damaged link still opens the map", async ({ page }) => {
  for (const hash of ["#%", "#pa/%E0%A4%A", "#pa/no-such-line", "#zz/irvona-branch", "#pa/"]) {
    const errors = await open(page, { id: null, path: `./?${encodeURIComponent(hash)}${hash}` });
    await expect(page.locator("#list li button b").first()).toHaveText("Irvona Branch");
    expect(errors, hash).toEqual([]);
  }
});

test("the map turns to 3D and back, and the hills can be made higher", async ({ page }) => {
  const errors = await open(page), mode = page.locator("#mode");
  await mode.click();
  await expect(mode).toHaveText("Back to flat map");
  expect(await page.evaluate(() => app.map.getTerrain().exaggeration)).toBe(1.5);
  await page.locator("#height").fill("3");
  await expect(page.locator("#height-out")).toHaveText("3×");
  expect(await page.evaluate(() => app.map.getTerrain().exaggeration)).toBe(3);
  await expect.poll(() => page.evaluate(() => app.map.getPitch())).toBeGreaterThan(50);
  await page.click("#orbit");
  await expect(page.locator("#orbit")).toHaveText("Stop");
  await page.click("#orbit");
  await mode.click();
  expect(await page.evaluate(() => app.map.getTerrain())).toBeNull();
  await expect.poll(() => page.evaluate(() => app.map.getPitch())).toBe(0);
  expect(errors).toEqual([]);
});

test("the flyover starts, moves on and ends", async ({ page }) => {
  const errors = await open(page, { id: "ellsworth-branch" });
  await page.click("#fly");
  await expect(page.locator("#flight")).toBeVisible();
  await expect.poll(() => page.locator("#flight-text").textContent(), { timeout: 30000 }).toMatch(/Mile/);
  await page.locator("#flight-place").fill("5");
  await expect.poll(() => page.locator("#flight-text").textContent()).toMatch(/Mile [5-9]/);
  await page.click("#flight-end");
  await expect(page.locator("#flight")).toBeHidden();
  await expect(page.locator("#satellite")).not.toBeChecked();
  expect(await page.evaluate(() => app.map.getTerrain())).toBeNull();
  expect(errors).toEqual([]);
});

test("the button for the list is in the corner of the panel, then in the corner of the map", async ({ page }) => {
  const errors = await open(page, { id: null }), button = page.locator("#toggle-panel"), box = (at) => page.locator(at).boundingBox();
  const inPanel = async () => { const [b, p] = [await button.boundingBox(), await box("#panel")]; expect(p.x + p.width - b.x - b.width).toBeLessThan(20); expect(b.y).toBeLessThan(20); };
  await inPanel();
  await button.click();
  await expect(page.locator("#panel")).toBeHidden();
  await expect(page.locator("body")).not.toHaveClass(/sliding/);
  const [b, l] = [await button.boundingBox(), await box("#layers")];
  expect(Math.max(b.x, b.y)).toBeLessThan(20);
  expect(l.x).toBeGreaterThan(b.x + b.width);
  await button.click();
  await expect(page.locator("#panel")).toBeVisible();
  await inPanel();
  expect(errors).toEqual([]);
});

test("the terms and the privacy policy open from under the list", async ({ page }) => {
  const errors = await open(page, { id: null });
  await expect(page.locator("#browse footer .version")).toHaveText(/^Version \d+\.\d+\.\d+$/);
  for (const [name, id] of [["Terms and conditions", "terms"], ["Privacy policy", "privacy"]]) {
    await page.locator("#browse footer").getByRole("button", { name }).click();
    await expect(page.locator(`#${id}`)).toBeVisible();
    await page.locator(`#${id} .shut`).click();
    await expect(page.locator(`#${id}`)).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test("the page asks nobody for anything but map pictures", async ({ page }) => {
  const outside = new Set();
  page.on("request", (r) => { const { host, protocol } = new URL(r.url()); if (/^https?:$/.test(protocol) && host !== new URL(page.url()).host && page.url() !== "about:blank") outside.add(host); });
  const errors = await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  for (const id of ["satellite", "topo", "roads"]) { await page.check(`#${id}`); await idle(page); }
  await page.click("#mode");
  await idle(page);
  expect([...outside]).toEqual([]); // the tests answer these requests themselves, so none of them leaves the page
  expect(await page.evaluate(() => [...new Set(window.asked)].sort())).toEqual(["basemap.nationalmap.gov", "carto.nationalmap.gov", "s3.amazonaws.com"]);
  expect(errors).toEqual([]);
});

test.describe("with a state that is made up", () => {
// The made-up files come from the test. The part that keeps files for later would ask the server for the real ones.
test.use({ serviceWorkers: "block" });
test("another state only needs its files and a row, and then people can choose it", async ({ page }) => {
  const line = { id: "test-branch", name: "Test Branch", company: "Test Railroad", counties: ["Kent"], ends: ["Here", "There"], legs: [1], pieces: [["rails", 2.4, "", { from: "fra" }]] };
  const FILES = { lines: ["RAIL_LINES", { state: "Delaware", date: "2026-12-27", lines: [line] }], places: ["RAIL_PLACES", { towns: [], counties: [], borders: [] }], heights: ["RAIL_HEIGHTS", {}], points: ["RAIL_POINTS", { lines: [], points: [], tours: [] }] };
  // Two places, two and a half miles apart, in the short text of the data files.
  line.pieces[0][2] = ((spots) => { let last = [0, 0], text = ""; for (const [lon, lat] of spots) for (const [i, v] of [lat, lon].entries()) { const now = Math.round(v * 1e5); let n = now - last[i]; last[i] = now; n = n < 0 ? ~(n << 1) : n << 1; while (n >= 32) { text += String.fromCharCode((32 | (n & 31)) + 63); n >>= 5; } text += String.fromCharCode(n + 63); } return text; })([[-75.5, 39.1], [-75.5, 39.135]]);
  await page.route("**/load.js", async (route) => { const reply = await route.fetch(); await route.fulfill({ response: reply, body: (await reply.text()).replace("window.STATES = [", 'window.STATES = [{ id: "de", name: "Delaware", box: [-75.8, 38.44, -74.97, 39.85] },') }); });
  await page.route("**/data/de/*.js", (route) => { const [name, data] = FILES[route.request().url().match(/(\w+)\.js/)[1]]; return route.fulfill({ contentType: "text/javascript", body: `(window.${name} ??= {}).de = ${JSON.stringify(data)};` }); });
  const errors = await open(page), choice = page.locator("#state-choice"), names = page.locator("#list li button b");
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  await page.click("#back");
  await expect(choice).toHaveValue("pa");
  // With no service, the state that is there stays.
  await page.route("**/data/de/lines.js", (route) => route.abort(), { times: 1 });
  await choice.selectOption("Delaware");
  await expect(page.locator("#toast")).toContainText("That state did not load.");
  await expect(choice).toHaveValue("pa");
  await choice.selectOption("Delaware");
  await expect(names).toHaveText(["Test Branch"]);
  await expect(page).toHaveURL(/#de$/);
  await names.first().click();
  await expect(page.locator("#line-body")).toContainText(/Rails in place 2\.4 miles/);
  await expect(page.locator("#line-body")).toContainText("Ask the owner first");
  await page.click("#back");
  // The state that someone chose is still there the next time, also without its name in the address.
  await page.goto("./");
  await page.waitForFunction(() => window.app?.rider);
  await expect(names).toHaveText(["Test Branch"]);
  expect(errors).toEqual([]);
});
});

test("a name from the map data stays text", async ({ page }) => {
  await page.route("**/data/pa/lines.js", async (route) => {
    const reply = await route.fetch(), body = await reply.text();
    await route.fulfill({ response: reply, body: body.replaceAll('"Irvona Branch"', JSON.stringify("<img src=x onerror=window.hacked=1>Irvona")) });
  });
  const errors = await open(page);
  await expect(page.locator("#line-name")).toHaveText("<img src=x onerror=window.hacked=1>Irvona");
  await page.click("#back");
  await expect(page.locator("#list li button b").first()).toHaveText("<img src=x onerror=window.hacked=1>Irvona");
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  expect(errors).toEqual([]);
});

test("tiles that do not come are reported, and the message goes when they do", async ({ page }) => {
  await open(page, { id: null });
  await page.evaluate(() => { window.noService = true; });
  await page.getByRole("button", { name: "Settings" }).click();
  await page.check("#topo");
  await expect(page.locator("#status")).toContainText("Topo map tiles are not loading");
  await page.evaluate(() => { window.noService = false; app.map.refreshTiles("topo"); });
  await expect(page.locator("#status")).toBeHidden();
});

test("the page also works straight from the folder, without a server", async ({ page }) => {
  const errors = await open(page, { path: url.pathToFileURL(path.join(__dirname, "../index.html")).href });
  await expect(page.locator("#line-name")).toHaveText("Irvona Branch");
  expect(await page.evaluate(() => app.lines.length)).toBeGreaterThan(3000);
  // Nobody takes reports there, and it says so.
  await expect(page.locator("#line-body")).toContainText("What riders report only shows on the map’s website.");
  await page.click("#report-spot");
  await expect(page.locator("#toast")).toContainText("Reports only work on the map’s website");
  await expect(page.locator("#report")).toBeHidden();
  expect(errors).toEqual([]);
});
