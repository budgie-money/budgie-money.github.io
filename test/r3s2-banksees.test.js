// Run with: node test/r3s2-banksees.test.js
// One rule for "the bank reads this, so there's nothing to tick" (Budgie.bankSees): Home's moves card and button,
// Payday and both emails use it. The bank has to have read the main account in the last 3 days: one that has stopped
// (disconnected, or waiting for Monzo's 90-day approval) never sees the moves, so they're ticked in Budgie again.
// Before, the emails asked whether the main account was ever read and Home whether any account ever was, so a bank
// that stopped reading weeks ago kept saying "Nothing to tick" and "Done in my bank" never saved anything.
// The emails' button words match Home's ("I've done it" for one move). Made-up household only (test/fixture.js).
const B = require("../engine.js"), fixture = require("./fixture.js");
const makeEnv = require("./fake-gas.js"), vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const D = "2026-12-04";
const bank = (t, bal, date) => Object.keys(bal).forEach((acc, i) => t.valuations.push({id: "bk-" + acc + "-" + date, account: acc, date: date, amount: bal[acc], updated: 1 + i}));
const pcOf = (mut, date, p) => { const t = fixture(); if (mut) mut(t); const db = B.load(t, date); return B.potCheck(db, p || "ethan", date); };

ok("no bank: not read", B.bankSees(pcOf(null, D)) === false);
ok("read today: the bank sees the moves", B.bankSees(pcOf(t => bank(t, {"e-main": 5000, "e-bills": 2000}, D), D)) === true);
ok("read 3 days ago: still", B.bankSees(pcOf(t => bank(t, {"e-main": 5000, "e-bills": 2000}, "2026-12-01"), D)) === true);
ok("last read 4 days ago: it has stopped, so not", B.bankSees(pcOf(t => bank(t, {"e-main": 5000, "e-bills": 2000}, "2026-11-30"), D)) === false);
ok("a pot read but not the main account: not (a move to or from Main isn't seen)", B.bankSees(pcOf(t => bank(t, {"e-bills": 2000}, D), D)) === false);
ok("a reading after the day asked about doesn't count", B.bankSees(pcOf(t => bank(t, {"e-main": 5000}, "2026-12-06"), D)) === false);
ok("nothing to read: not", B.bankSees(null) === false && B.bankSees({}) === false);

// payday with a bank that stopped reading before it: the pay counts as in on its day (no week of "Waiting for your
// pay to land" with no moves), as without a bank; a bank still reading waits for it as before
{
  const PD = "2026-12-24", pcAt = (readOn) => pcOf(t => bank(t, {"e-main": 20, "e-bills": 0, "e-food": 0, "e-car": 0}, readOn), PD);
  ok("payday, bank read yesterday: waits for the pay", pcAt("2026-12-23").waiting === true);
  ok("payday, bank read 3 days before: still waits", pcAt("2026-12-21").waiting === true);
  const dead = pcAt("2026-12-10");
  ok("payday, bank stopped a fortnight before: the pay counts as in, and the moves are there", dead.waiting === false && dead.moves.length > 0, {waiting: dead.waiting, moves: dead.moves.length});
  ok("and they're ticked in Budgie (the bank won't see them)", B.bankSees(dead) === false);
}

// ---------- the emails, on the fake Apps Script ----------
const env = makeEnv(), c = env.ctx; c.setup();
const load = (mut) => {
  Object.keys(env.sheets).forEach(n => { const s = env.sheets[n]._s; s.cells = s.cells.slice(0, 1); });
  const fx = fixture(); if (mut) mut(fx);
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {};
};
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "apps-script", "Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
let day = "2027-01-03"; c.exTodayIso_ = () => day;   // (more than a week after payday: the pay isn't waited for)
const todoNote = (p, easy) => { c.CACHE_ = {}; const v = c.exViewOf_(p, day), m = c.exSundayModel_(v, p, day, !!easy); return (m.sections.filter(x => x.title === "Things to do")[0] || {}).note || ""; };
const reminder = (p) => { c.CACHE_ = {}; const v = c.exViewOf_(p, day), items = c.exTodoItems_(v, p, day); return items.length ? c.exTodoModel_({name: "X"}, items, c.exBankedFor_(v, p, day), items.filter(x => x.type === "move").length).sections[0].note : ""; };

// Ethan's bank read the main account today: nothing to tick, in the Sunday email and the move reminder
load(t => bank(t, {"e-main": 3000, "e-bills": 0, "e-food": 0, "e-car": 0}, day));
ok("bank read today: Sunday email says nothing to tick", /nothing to tick/.test(todoNote("ethan")), todoNote("ethan"));
ok("bank read today: the move reminder says nothing to tick", /nothing to tick/.test(reminder("ethan")), reminder("ethan"));
// it stopped reading a fortnight ago: the moves are ticked in Budgie, as Home now asks
load(t => bank(t, {"e-main": 3000, "e-bills": 0, "e-food": 0, "e-car": 0}, "2026-12-20"));
ok("bank stopped: Sunday email says to tap the button", /I.ve done these/.test(todoNote("ethan")) && !/nothing to tick/.test(todoNote("ethan")), todoNote("ethan"));
ok("bank stopped: the move reminder says to tap it", /I.ve done these/.test(reminder("ethan")), reminder("ethan"));
// no bank at all (Sophie in the made-up household), one move: Home's button says "I've done it", and so do the emails
day = "2026-12-27";
load();
c.CACHE_ = {};
const sMoves = c.exTodoItems_(c.exViewOf_("sophie", day), "sophie", day).filter(x => x.type === "move");
ok("Sophie has one move", sMoves.length === 1, sMoves.map(x => x.what));
ok("one move, no bank: the Sunday email names Home's button for one move", /tap \u201cI've done it\u201d/.test(todoNote("sophie", true)) && !/done these/.test(todoNote("sophie", true)), todoNote("sophie", true));
ok("one move, no bank: the move reminder says it the same way", /Make the move in your bank, then tap \u201cI've done it\u201d on Home\./.test(reminder("sophie")), reminder("sophie"));
// a reminder with only one of three moves new still names Home's button for three
const three = [{type: "move", what: "Move £1.00 from A to B", amount: 1, sendKey: "a"}];
ok("only some moves new: Home's count decides the button's words", /I.ve done these/.test(c.exTodoModel_({name: "X"}, three, false, 3).sections[0].note) && /I.ve done it/.test(c.exTodoModel_({name: "X"}, three, false, 1).sections[0].note));
console.log(fails ? "r3s2-banksees: " + passes + " passed, " + fails + " failed" : "r3s2-banksees: All " + passes + " passed");
process.exit(fails ? 1 : 0);
