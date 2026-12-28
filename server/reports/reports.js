"use strict";
// Riders' reports about blocked spots: takes them in, takes what others say about them, and decides what everyone sees.
// The same code runs on this computer and later on AWS. Only the place where the reports are kept differs: see kept.js.
//
// A report is made of fixed words, a place and a day. It has no text of one's own, so nobody can post names, links or insults.
const { createHash } = require("node:crypto"), { isIPv6 } = require("node:net");

// reports.js of the page has the same words. A test compares them.
const KINDS = ["overgrown", "rocks", "tree", "washout", "bridge", "rails", "gate"], PASS = ["yes", "carry", "no"], ANSWERS = ["still", "gone", "wrong"];
const SAME = 50; // metres: two reports of the same kind this close are about the same thing
const AGE = 365; // days until a report drops off, if nobody says that the trouble is still there
const GONE = 2, WRONG = 3; // how many people it takes to hide one
// What one visitor can send in an hour, how many new reports a state takes in a day, and how many it has at most.
const LIMITS = { hour: 40, day: 300, most: 5000 };

const HOUR = 3600000, DAY = 24 * HOUR;
const dayOf = (time) => new Date(time).toISOString().slice(0, 10), before = (day, days) => dayOf(Date.parse(day) - days * DAY);
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111100);

// Every phone makes up a number for itself. It is only kept scrambled, and differently for each report. So a phone answers
// a report once and can take back its own, but nobody can see which reports came from the same phone.
const scramble = (phone, id) => createHash("sha256").update(`${phone} ${id}`).digest("base64url").slice(0, 22);

// Who sends something, for the limit by the hour. A home has a whole block of the newer, longer addresses.
function visitorOf(address) {
  const plain = String(address).replace(/^::ffff:(?=\d+\.)/, "");
  if (!isIPv6(plain)) return plain;
  const [start, end] = plain.split("%")[0].split("::").map((part) => part.split(":").filter(Boolean));
  const all = end ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end] : start;
  return all.slice(0, 4).map((part) => part.toLowerCase().replace(/^0+(?=.)/, "")).join(":");
}
const HERE = /^(127\.|0:0:0:0$)/; // everyone on this computer has the same address, so here it does not tell people apart

// What people have said about a report, in the order of the days on which they were there. "Still there" makes up for
// everyone who said "gone" before that.
function sum(report) {
  const found = { last: report.seen, still: 0, gone: 0, wrong: 0 };
  for (const { from, say, day } of [...report.answers].sort((a, b) => a.day.localeCompare(b.day))) {
    if (say === "still") {
      found.gone = 0;
      if (from !== report.from) found.still++;
      if (day > found.last) found.last = day;
    } else found[say]++;
  }
  return { ...found, shown: !report.hidden && found.gone < GONE && found.wrong < WRONG };
}
// What everyone gets to see.
function open(all) {
  const reports = [];
  for (const report of all.reports) {
    const { id, line, at, kind, pass, seen } = report, { shown, ...said } = sum(report);
    if (shown) reports.push({ id, line, at, kind, pass, seen, ...said });
  }
  return { reports };
}

const no = (status, problem) => ({ status, body: { problem } });

// `kept` keeps the reports of a state, and `lineAt(state, line, spot)` says which line a spot is on.
function make({ kept, lineAt, now = Date.now, limits = LIMITS }) {
  // One after the other, or two people who send something at the same moment would undo each other's report.
  let turn = Promise.resolve();
  const inTurn = (work) => { const mine = turn.then(work); turn = mine.catch(() => {}); return mine; };

  // What each visitor sent within the last hour: when, and as whom they answered a report. Addresses are only in this list, in
  // memory, and are not written down. Null for someone who has sent too much.
  const visitors = new Map();
  function visit(address) {
    const time = now(), who = visitorOf(address);
    for (const [other, { times }] of visitors) if (times.at(-1) <= time - HOUR) visitors.delete(other);
    if (HERE.test(who)) return { said: new Map() };
    const one = visitors.get(who) ?? { times: [], said: new Map() };
    one.times = one.times.filter((t) => t > time - HOUR);
    if (one.times.length >= limits.hour) return null;
    one.times.push(time);
    visitors.set(who, one);
    return one;
  }

  // Only what looks exactly right gets in.
  const is = (value, shape) => typeof value === "string" && shape.test(value);
  function read(text, today) {
    let given;
    try { given = JSON.parse(text); } catch { return null; }
    if (given === null || typeof given !== "object") return null;
    const { do: what, id, phone, line, at, kind, pass, say, seen } = given;
    if (!is(id, /^[a-z2-7]{16}$/) || !is(phone, /^[a-z2-7]{24}$/)) return null;
    // Reports can wait on a phone for a while. If the day makes no sense, it is today.
    const day = is(seen, /^\d{4}-\d\d-\d\d$/) && Date.parse(seen) && dayOf(Date.parse(seen)) === seen && seen <= today && seen > before(today, AGE) ? seen : today;
    if (what === "remove") return { what, id, phone, day };
    if (what === "answer") return ANSWERS.includes(say) ? { what, id, phone, day, say } : null;
    if (what !== "report" || !KINDS.includes(kind) || !PASS.includes(pass) || !is(line, /^[a-z0-9-]{1,90}$/)) return null;
    if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite) || Math.abs(at[0]) > 180 || Math.abs(at[1]) > 90) return null;
    return { what, id, phone, day, line, kind, pass, at: at.map((v) => Math.round(v * 1e5) / 1e5) };
  }

  // Someone's newest answer counts. Whoever takes a new number for every answer, for example with a new browser window, still
  // counts once as long as the address is the same. Or one person could take a true warning off the map.
  function answer(report, phone, say, day, { said }) {
    const own = scramble(phone, report.id), from = said.get(report.id) ?? own;
    said.set(report.id, from);
    report.answers = [...report.answers.filter((a) => a.from !== from && a.from !== own), { from, say, day }];
  }
  const DO = {
    report(all, { id, phone, day, line, at, kind, pass }, { state, today, visitor }) {
      const from = scramble(phone, id), twin = all.reports.find((r) => r.id === id);
      // The phone may not have heard that its report arrived, and sends it again.
      if (twin) return twin.from === from ? {} : no(409, "There is a report with this number already.");
      const on = lineAt(state, line, at);
      if (!on) return no(400, "This spot is not on a line of the map.");
      const same = all.reports.find((r) => r.kind === kind && metres(r.at, at) <= SAME && sum(r).shown);
      if (same) {
        // The newest word on getting past it counts. If two people disagree on the same day, the one who could not does.
        const { last } = sum(same), worse = PASS.indexOf(pass) > PASS.indexOf(same.pass);
        if (day > last || (day === last && (worse || same.from === scramble(phone, same.id)))) same.pass = pass;
        answer(same, phone, "still", day, visitor);
        return { same: same.id };
      }
      if (all.reports.length >= limits.most || all.reports.filter((r) => r.came === today).length >= limits.day) return no(429, "There are too many new reports today.");
      all.reports.push({ id, line: on, at, kind, pass, seen: day, came: today, from, answers: [] });
      return {};
    },
    answer(all, { id, phone, day, say }, about) {
      const report = all.reports.find((r) => r.id === id);
      // It may have dropped off while the answer was waiting for service.
      if (!report || report.hidden) return {};
      if (say !== "still" && report.from === scramble(phone, id)) return DO.remove(all, { id, phone, day }, about);
      answer(report, phone, say, day, about.visitor);
      return {};
    },
    remove(all, { id, phone, day }, { visitor }) {
      const report = all.reports.find((r) => r.id === id);
      if (!report) return {};
      if (report.from !== scramble(phone, id)) return no(403, "Only the phone that sent a report can take it back.");
      // If others have seen it too, it stays, and this is one who says that it is gone.
      if (report.answers.some((a) => a.say === "still" && a.from !== report.from)) answer(report, phone, "gone", day, visitor); else all.reports = all.reports.filter((r) => r !== report);
      return {};
    },
  };
  const fresh = (all, today) => { all.reports = all.reports.filter((r) => sum(r).last > before(today, AGE)); return all; };

  // Someone sent `text` about a state. Gives back what to answer. After a change, that has the new list in it.
  async function handle({ state, text, address }) {
    const visitor = visit(address);
    if (!visitor) return no(429, "You have sent a lot in the last hour.");
    const today = dayOf(now()), message = read(text, today);
    if (!message) return no(400, "This is not a report.");
    return inTurn(async () => {
      const all = fresh(await kept.read(state), today), result = DO[message.what](all, message, { state, today, visitor });
      if (result.status) return result;
      const seen = open(all);
      await kept.write(state, all, seen);
      return { status: 200, body: { ...result, ...seen } };
    });
  }
  return { handle };
}

module.exports = { KINDS, PASS, ANSWERS, LIMITS, AGE, make, open, sum, visitorOf };
