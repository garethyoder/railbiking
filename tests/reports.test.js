"use strict";
// What the server does with reports: what it takes, what it refuses, and what everyone sees of it.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { execFileSync } = require("node:child_process");
const { KINDS, PASS, ANSWERS, LIMITS, make, open, visitorOf } = require("../server/reports/reports.js"), { memory, folder } = require("../server/reports/kept.js"), { states, lineAt } = require("../server/reports/lines.js");

const DAY = 86400000, START = Date.parse("2027-05-10T15:00:00Z"), SPOT = [-78.5, 40.8];
const letters = (n) => String(n).replace(/\d/g, (d) => "abcdefghij"[d]), phone = (n) => `phone${letters(n)}`.padEnd(24, "x"), id = (n) => `report${letters(n)}`.padEnd(16, "x");
// A server with a clock of its own. Every spot is on a line, unless it lies in the south. Every phone has its own address.
function setUp(limits) {
  const kept = memory(), clock = { time: START }, { handle } = make({ kept, lineAt: (state, line, [, lat]) => (lat > 40 ? line : null), now: () => clock.time, ...(limits ? { limits: { ...LIMITS, ...limits } } : {}) });
  const send = (what, address = "10.0.0.1") => handle({ state: "pa", text: typeof what === "string" ? what : JSON.stringify(what), address });
  const home = (from) => `10.0.0.${from}`, day = () => new Date(clock.time).toISOString().slice(0, 10);
  const report = (n, more = {}, from = n, address = home(from)) => send({ do: "report", id: id(n), phone: phone(from), line: "old-line", at: SPOT, kind: "tree", pass: "carry", seen: "2027-05-10", ...more }, address);
  const answer = (n, from, say, seen = day(), address = home(from)) => send({ do: "answer", id: id(n), phone: phone(from), say, seen }, address);
  const back = (n, from) => send({ do: "remove", id: id(n), phone: phone(from) }, home(from));
  return { kept, clock, send, report, answer, back, seen: async () => (await kept.open("pa")).reports };
}

test("everyone sees a report right away, and nothing about who sent it", async () => {
  const s = setUp(), reply = await s.report(2);
  assert.equal(reply.status, 200);
  const shown = { id: id(2), line: "old-line", at: SPOT, kind: "tree", pass: "carry", seen: "2027-05-10", last: "2027-05-10", still: 0, gone: 0, wrong: 0 };
  assert.deepEqual(reply.body.reports, [shown]);
  assert.deepEqual(await s.seen(), [shown]);
  // Not the number of the phone or an address, not even in what nobody gets to see.
  const all = JSON.stringify(await s.kept.read("pa"));
  assert.ok(!all.includes(phone(2)) && !all.includes("10.0.0."));
});

test("two reports of one phone cannot be told to be of the same one", async () => {
  const s = setUp();
  await s.report(2, {}, 7);
  await s.report(3, { kind: "rocks" }, 7);
  const [a, b] = (await s.kept.read("pa")).reports;
  assert.notEqual(a.from, b.from);
});

test("whatever is not a report is refused, and changes nothing", async () => {
  const s = setUp({ hour: 1000 }), good = { do: "report", id: id(2), phone: phone(2), line: "old-line", at: SPOT, kind: "tree", pass: "carry", seen: "2027-05-10" };
  for (const text of ["", "null", "5", "[]", "{}", '"report"', "{", '{"__proto__":{"do":"report"}}']) assert.equal((await s.send(text)).status, 400, text);
  const wrong = { do: ["", "delete", null, "constructor", "__proto__"], id: ["", "short", 5, null, [id(2)], id(2).toUpperCase(), `${id(2)}x`, "<script>alert(1)"], phone: ["", null, "x", [phone(2)]], line: ["", null, 5, "Old Line", "../secret", "a".repeat(91), ["old-line"]], kind: ["", null, "bomb", ["tree"], "constructor"], pass: ["", null, "maybe", true],
    at: [null, [], [1], [1, 2, 3], ["-78.5", "40.8"], [null, null], [200, 40.8], [-78.5, 95], { 0: -78.5, 1: 40.8, length: 2 }] };
  for (const [key, values] of Object.entries(wrong)) for (const value of values) assert.equal((await s.send({ ...good, [key]: value })).status, 400, `${key}: ${JSON.stringify(value)}`);
  for (const say of ["", null, "yes", ["still"], "remove"]) assert.equal((await s.send({ do: "answer", id: id(2), phone: phone(3), say })).status, 400);
  assert.deepEqual((await s.kept.read("pa")).reports, []);
  // More than what belongs to a report is left out.
  await s.send({ ...good, note: "Call me", hidden: true, from: "me", answers: [1], came: "2000-01-01" });
  const [one] = (await s.kept.read("pa")).reports;
  assert.deepEqual(Object.keys(one).sort(), ["answers", "at", "came", "from", "id", "kind", "line", "pass", "seen"]);
  assert.deepEqual(one.answers, []);
  assert.equal(one.came, "2027-05-10");
});

test("a spot has to be on a line of the map", async () => {
  const s = setUp(), reply = await s.report(2, { at: [-78.5, 39] });
  assert.equal(reply.status, 400);
  assert.match(reply.body.problem, /not on a line/);
});

test("the day is when someone was there, but not in the future or long ago", async () => {
  const s = setUp(), day = async (n, seen) => { await s.report(n, { seen, at: [-78.5, 40.8 + n / 100] }); return (await s.seen()).find((r) => r.id === id(n)).seen; };
  assert.equal(await day(2, "2027-05-02"), "2027-05-02");
  for (const [n, seen] of [[3, "2027-05-11"], [4, "2020-01-01"], [5, "2027-02-31"], [6, "yesterday"], [7, null], [22, "2027-13-01"]]) assert.equal(await day(n, seen), "2027-05-10", String(seen));
});

test("two who say gone take it away, unless someone sees it in between", async () => {
  const s = setUp();
  await s.report(2);
  await s.answer(2, 3, "gone");
  assert.equal((await s.seen())[0].gone, 1);
  await s.answer(2, 3, "gone"); // the same phone counts once
  assert.equal((await s.seen())[0].gone, 1);
  await s.answer(2, 4, "still");
  assert.deepEqual((({ still, gone }) => ({ still, gone }))((await s.seen())[0]), { still: 1, gone: 0 });
  await s.answer(2, 5, "gone");
  assert.equal((await s.seen()).length, 1);
  await s.answer(2, 6, "gone");
  assert.deepEqual(await s.seen(), []);
});

test("one person who takes a new number for every answer counts once", async () => {
  const s = setUp();
  await s.report(2);
  for (const from of [3, 4, 5]) await s.answer(2, from, "gone", undefined, "10.0.0.9");
  assert.equal((await s.seen())[0].gone, 1);
  for (const from of [3, 4, 5, 6]) await s.answer(2, from, "still", undefined, "10.0.0.9");
  assert.deepEqual((({ still, gone }) => ({ still, gone }))((await s.seen())[0]), { still: 1, gone: 0 });
  // Someone else at that address can still answer about something else, and later on about this too.
  await s.report(3, { kind: "rocks" });
  await s.answer(3, 6, "gone", undefined, "10.0.0.9");
  assert.equal((await s.seen())[1].gone, 1);
  s.clock.time += 3600001;
  await s.answer(2, 7, "gone", undefined, "10.0.0.9");
  assert.deepEqual((({ still, gone }) => ({ still, gone }))((await s.seen())[0]), { still: 1, gone: 1 });
  // On one computer everyone has the same address, so there only the numbers count.
  for (const [n, address] of [[4, "127.0.0.1"], [5, "::1"]]) {
    await s.report(n, { kind: "gate", at: [-78.5, 40.8 + n / 100] });
    for (const from of [10 * n, 10 * n + 1]) await s.answer(n, from, "gone", undefined, address);
    assert.ok(!(await s.seen()).some((r) => r.id === id(n)), address);
  }
});

test("three who say that it is not true take it away", async () => {
  const s = setUp();
  await s.report(2);
  await s.answer(2, 3, "wrong");
  await s.answer(2, 4, "still");
  await s.answer(2, 5, "wrong");
  assert.equal((await s.seen())[0].wrong, 2);
  await s.answer(2, 6, "wrong");
  assert.deepEqual(await s.seen(), []);
});

test("an answer that waited for service counts for the day on which it was given", async () => {
  const s = setUp();
  await s.report(2, { seen: "2027-05-01" });
  await s.answer(2, 3, "gone", "2027-05-08");
  await s.answer(2, 4, "gone", "2027-05-09");
  assert.deepEqual(await s.seen(), []);
  await s.answer(2, 5, "still", "2027-05-05"); // before the other two were there
  assert.deepEqual(await s.seen(), []);
  await s.answer(2, 6, "still", "2027-05-10");
  assert.equal((await s.seen())[0].last, "2027-05-10");
});

test("a new answer takes the place of the old one", async () => {
  const s = setUp();
  await s.report(2);
  await s.answer(2, 3, "wrong");
  await s.answer(2, 3, "still");
  const [{ still, wrong }] = await s.seen();
  assert.deepEqual({ still, wrong }, { still: 1, wrong: 0 });
});

test("a report drops off a year after someone last said that it is there", async () => {
  const s = setUp();
  await s.report(2);
  s.clock.time += 300 * DAY;
  await s.answer(2, 3, "still");
  await s.answer(2, 4, "gone"); // this does not make it last longer
  s.clock.time += 364 * DAY;
  await s.report(3, { at: [-78.6, 40.8], seen: null });
  assert.equal((await s.seen()).length, 2);
  s.clock.time += DAY;
  await s.report(4, { at: [-78.7, 40.8], seen: null });
  assert.deepEqual((await s.seen()).map((r) => r.id), [id(3), id(4)]);
  assert.equal((await s.kept.read("pa")).reports.length, 2);
});

test("the same trouble twice is one report that two people have seen", async () => {
  const s = setUp();
  await s.report(2, { seen: "2027-05-01" });
  const reply = await s.report(3, { at: [SPOT[0] + 0.0004, SPOT[1]], pass: "no" });
  assert.equal(reply.body.same, id(2));
  const all = await s.seen();
  assert.equal(all.length, 1);
  assert.deepEqual((({ still, last, pass, seen }) => ({ still, last, pass, seen }))(all[0]), { still: 1, last: "2027-05-10", pass: "no", seen: "2027-05-01" });
  // Something else there, or the same thing further away, is a report of its own.
  await s.report(4, { kind: "rocks" });
  await s.report(5, { at: [SPOT[0] + 0.002, SPOT[1]] });
  assert.equal((await s.seen()).length, 3);
  // The same phone again only says that it is still there.
  await s.report(6, {}, 2);
  assert.equal((await s.seen()).length, 3);
});

test("the newest word on getting past counts, and in doubt the one who could not", async () => {
  const s = setUp(), pass = async () => (await s.seen())[0].pass;
  await s.report(2, { seen: "2027-05-05", pass: "carry" });
  await s.report(3, { seen: "2027-05-05", pass: "no" });
  assert.equal(await pass(), "no");
  await s.report(4, { seen: "2027-05-05", pass: "yes" }); // on the same day
  assert.equal(await pass(), "no");
  await s.report(5, { seen: "2027-05-03", pass: "yes" }); // from before, but sent later
  assert.equal(await pass(), "no");
  await s.report(6, { seen: "2027-05-08", pass: "yes" });
  assert.equal(await pass(), "yes");
  await s.report(7, { seen: "2027-05-08", pass: "carry" });
  assert.equal(await pass(), "carry");
  // The one who sent the first report can put it right on the same day.
  await s.report(8, { seen: "2027-05-08", pass: "yes" }, 2);
  assert.equal(await pass(), "yes");
  assert.equal((await s.seen()).length, 1);
});

test("once it is off the map, the next one there is a new report", async () => {
  const s = setUp();
  await s.report(2);
  await s.answer(2, 3, "gone");
  await s.answer(2, 4, "gone");
  assert.equal((await s.report(5)).body.same, undefined);
  assert.deepEqual((await s.seen()).map((r) => r.id), [id(5)]);
});

test("a report that is sent twice is there once", async () => {
  const s = setUp();
  await s.report(2);
  const again = await s.report(2);
  assert.equal(again.status, 200);
  assert.equal(again.body.reports.length, 1);
  assert.equal(again.body.reports[0].still, 0);
  assert.equal((await s.report(2, {}, 3)).status, 409); // someone else with the same number
});

test("only the phone that sent a report can take it back", async () => {
  const s = setUp();
  await s.report(2);
  assert.equal((await s.back(2, 3)).status, 403);
  assert.equal((await s.seen()).length, 1);
  assert.equal((await s.back(2, 2)).status, 200);
  assert.deepEqual((await s.kept.read("pa")).reports, []);
  assert.equal((await s.back(2, 2)).status, 200); // once more does no harm
});

test("a report that others have seen too stays when it is taken back", async () => {
  const s = setUp();
  await s.report(2);
  await s.answer(2, 3, "still");
  await s.back(2, 2);
  assert.equal((await s.seen())[0].gone, 1);
  await s.answer(2, 4, "gone");
  assert.deepEqual(await s.seen(), []);
});

test("the one who sent it can say that it is still there, but does not count as another person", async () => {
  const s = setUp();
  await s.report(2);
  s.clock.time += 30 * DAY;
  await s.answer(2, 2, "still");
  const [{ still, last, seen }] = await s.seen();
  assert.deepEqual({ still, last, seen }, { still: 0, last: "2027-06-09", seen: "2027-05-10" });
  await s.answer(2, 2, "wrong"); // this is the same as taking it back
  assert.deepEqual(await s.seen(), []);
});

test("one visitor can send only so much in an hour, and others are not held up", async () => {
  const s = setUp({ hour: 3 }), at = (n) => ({ at: [-78.5, 40.8 + n / 100] });
  for (const n of [2, 3, 4]) assert.equal((await s.report(n, at(n), n, "10.0.0.1")).status, 200);
  assert.equal((await s.report(5, at(5), 5, "10.0.0.1")).status, 429);
  assert.equal((await s.send({ do: "report", id: id(6), phone: phone(6), line: "old-line", at: [-78.4, 40.8], kind: "gate", pass: "no" }, "10.0.0.2")).status, 200);
  s.clock.time += 3600001;
  assert.equal((await s.report(5, at(5), 5, "10.0.0.1")).status, 200);
});

test("a state takes only so many new reports in a day, and has only so many", async () => {
  const s = setUp({ day: 2, most: 3 }), at = (n) => ({ at: [-78.5, 40.8 + n / 100] });
  assert.equal((await s.report(2, at(2))).status, 200);
  assert.equal((await s.report(3, at(3))).status, 200);
  assert.equal((await s.report(4, at(4))).status, 429);
  assert.equal((await s.answer(2, 9, "still")).status, 200); // answers go on
  s.clock.time += DAY;
  assert.equal((await s.report(4, at(4))).status, 200);
  assert.equal((await s.report(5, at(5))).status, 429);
});

test("a home with the long kind of address is one visitor", () => {
  assert.equal(visitorOf("2001:db8:1:2:aaaa::1"), visitorOf("2001:0db8:0001:0002:bbbb:1:2:3"));
  assert.notEqual(visitorOf("2001:db8:1:2::1"), visitorOf("2001:db8:1:3::1"));
  assert.equal(visitorOf("::ffff:10.0.0.1"), "10.0.0.1");
  assert.equal(visitorOf("::1"), "0:0:0:0");
  assert.notEqual(visitorOf("10.0.0.1"), visitorOf("10.0.0.2"));
});

test("reports that come at the same moment are all kept", async () => {
  const s = setUp();
  await Promise.all(Array.from({ length: 20 }, (_, n) => s.report(n + 100, { at: [-78.5, 40.8 + n / 100] }, n + 100)));
  assert.equal((await s.seen()).length, 20);
});

test("a problem with the disk is no reason to stop, and does not count as sent", async () => {
  const kept = memory(), { write } = kept, { handle } = make({ kept, lineAt: () => "old-line", now: () => START });
  kept.write = async () => { throw new Error("The disk is full."); };
  const send = (n) => handle({ state: "pa", address: "10.0.0.1", text: JSON.stringify({ do: "report", id: id(n), phone: phone(n), line: "old-line", at: [-78.5, 40.8 + n / 100], kind: "tree", pass: "no" }) });
  await assert.rejects(send(2), /disk is full/);
  kept.write = write;
  assert.equal((await send(3)).body.reports.length, 1);
});

test("in a folder, everyone's list is apart from the rest, and a damaged file is left alone", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "railbike-reports-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const kept = folder(dir), all = { reports: [{ id: id(2), line: "x", at: SPOT, kind: "tree", pass: "no", seen: "2027-05-10", came: "2027-05-10", from: "secret", answers: [] }] };
  assert.deepEqual(await kept.open("pa"), { reports: [] });
  await kept.write("pa", all, open(all));
  assert.deepEqual(await kept.read("pa"), all);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, "open/pa.json"), "utf8"), /secret|came|answers/);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["open", "pa.json"]);
  fs.writeFileSync(path.join(dir, "pa.json"), "{ half a file");
  await assert.rejects(kept.read("pa"));
});

test("the owner can hide reports and put them back", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "railbike-reports-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const kept = folder(dir), { handle } = make({ kept, lineAt }), today = new Date().toISOString().slice(0, 10), tool = (...words) => execFileSync(process.execPath, [path.join(__dirname, "../server/reports/tool.js"), ...words], { env: { ...process.env, KEPT: dir }, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  assert.match(tool(), /There are no reports/);
  // On the Irvona Branch, twice.
  const { measure, line } = irvona();
  const send = (n, mile) => handle({ state: "pa", address: "10.0.0.1", text: JSON.stringify({ do: "report", id: id(n), phone: phone(n), line, at: measure(mile), kind: "gate", pass: "no" }) });
  assert.equal((await send(2, 3)).status, 200);
  assert.equal((await send(3, 5)).status, 200);
  assert.match(tool(), new RegExp(`${id(2)} .*Irvona Branch`));
  assert.match(tool("hide", id(2)), /1 report is hidden/);
  assert.deepEqual((await kept.open("pa")).reports.map((r) => r.id), [id(3)]);
  assert.match(tool(), /HIDDEN by you/);
  // Nobody else can bring it back, by an answer or by sending it again.
  await handle({ state: "pa", address: "10.0.0.1", text: JSON.stringify({ do: "answer", id: id(2), phone: phone(9), say: "still" }) });
  await send(2, 3);
  assert.equal((await kept.open("pa")).reports.length, 1);
  assert.match(tool("hide", line), /2 reports are hidden/);
  assert.match(tool("show", today), /2 reports are back/);
  assert.equal((await kept.open("pa")).reports.length, 2);
  // If answers have taken a true report off the map, its id brings it back. A day only brings back what the owner has hidden.
  for (const [n, address] of [[7, "10.0.0.7"], [8, "10.0.0.8"]]) await handle({ state: "pa", address, text: JSON.stringify({ do: "answer", id: id(3), phone: phone(n), say: "gone" }) });
  assert.match(tool(), /hidden by answers/);
  tool("show", today);
  assert.equal((await kept.open("pa")).reports.length, 1);
  tool("show", id(3));
  assert.deepEqual((await kept.open("pa")).reports.map((r) => [r.id, r.gone]), [[id(2), 0], [id(3), 0]]);
  assert.throws(() => tool("hide", "nothing"));
  assert.throws(() => tool("delete", id(2)));
});

// The Irvona Branch from the real data.
function irvona() {
  const { load } = require("./load.js");
  if (!globalThis.model) { globalThis.STATE = { id: "pa" }; load("measure.js", "data/pa/lines.js", "model.js"); }
  return { line: "irvona-branch", measure: (mile) => globalThis.measure.spotAt(globalThis.model.routeOf("irvona-branch"), mile) };
}
test("the server knows which line a spot is on", () => {
  const { line, measure } = irvona(), spot = measure(4);
  assert.ok(states.includes("pa"));
  assert.equal(lineAt("pa", line, spot), line);
  assert.ok(lineAt("pa", "a-line-that-had-another-name", spot)); // an old phone can still know it by another id
  assert.equal(lineAt("pa", line, [-70, 41]), null);
});

test("the page and the server have the same words", () => {
  irvona();
  assert.deepEqual(Object.keys(globalThis.model.REPORTED), KINDS);
  assert.deepEqual(Object.keys(globalThis.model.PASS), PASS);
  assert.deepEqual(ANSWERS, ["still", "gone", "wrong"]);
});
