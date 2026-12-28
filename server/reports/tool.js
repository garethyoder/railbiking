"use strict";
// For the owner of the map: what riders have reported, and a way to hide what should not be there.
//   npm run reports                   everything, the newest first
//   npm run reports -- hide <what>    hides a report by its id, all of a line by the line's id, or all that came on a day
//   npm run reports -- show <what>    puts it back. By its id, a report also comes back if answers have taken it off the map
const path = require("node:path"), { folder } = require("./kept.js"), { open, sum } = require("./reports.js"), { states, nameOf } = require("./lines.js");
const kept = folder(process.env.KEPT ?? path.join(__dirname, "../kept")), [what, ...words] = process.argv.slice(2);

(async () => {
  if (what && (!["hide", "show"].includes(what) || !words.length)) throw new Error("Use it like this: npm run reports -- hide 2026-12-28");
  let changed = 0;
  const rows = [];
  for (const state of states) {
    const all = await kept.read(state), some = what ? all.reports.filter((r) => [r.id, r.line, r.came].some((v) => words.includes(v))) : [];
    for (const report of some) {
      if (what === "hide") { report.hidden = true; continue; }
      delete report.hidden;
      if (words.includes(report.id)) report.answers = report.answers.filter((a) => a.say === "still");
    }
    if (some.length) await kept.write(state, all, open(all));
    changed += some.length;
    rows.push(...all.reports.map((r) => ({ state, r })));
  }
  if (what && !changed) throw new Error("No report has this id, line or day.");
  if (what) console.log(`${changed} ${changed === 1 ? "report is" : "reports are"} ${what === "hide" ? "hidden" : "back"}.`);
  if (!what && !rows.length) console.log("There are no reports.");
  if (!what) for (const { state, r } of rows.sort((a, b) => b.r.came.localeCompare(a.r.came))) {
    const { shown, last, still, gone, wrong } = sum(r);
    console.log(`${r.id}  ${r.came}  ${r.kind.padEnd(9)}  ${state}/${r.line} (${nameOf(state, r.line)}) at ${r.at[1]}, ${r.at[0]}; get past: ${r.pass}; last seen ${last}; still there: ${still}, gone: ${gone}, not true: ${wrong}${shown ? "" : r.hidden ? "; HIDDEN by you" : "; hidden by answers"}`);
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
