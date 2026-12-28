// Run with: node test/r3s2-owed-email.test.js
// What you owe your partner for split payments and shared bills is one of the emails' things to do, but it isn't on
// Home: it's in Money owed, under More. The emails said "Open Budgie to see these on Home" for it (and "tap I've done
// these" beside it, a button that has nothing to do with it), so it was nowhere to be found. Now they say where it is.
// Made-up household only (test/fixture.js).
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 900) : ""); };
const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
// Ethan paid for a shared shop, half each: Sophie owes him half
fx.transactions.push({id: "t-shop", date: "2026-12-25", person: "ethan", amount: 45, budget: "e-food-b", account: "e-food", split: "half", note: "Big shop"});
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "apps-script", "Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
c.CACHE_ = {}; c.setup();
const day = "2026-12-27"; c.exTodayIso_ = () => day;
const v = c.exViewOf_("sophie", day), items = c.exTodoItems_(v, "sophie", day), owed = items.filter(x => x.type === "settle")[0];
ok("Sophie owes Ethan for the shared shop", owed && /^Pay Ethan £22\.50$/.test(owed.what), items.map(x => x.what));
for (const easy of [false, true]) {
  const m = c.exSundayModel_(v, "sophie", day, easy), sec = m.sections.filter(x => x.title === "Things to do")[0];
  ok("Sunday email" + (easy ? " (Easy read)" : "") + ": it's listed", sec.rows.some(r => /Pay Ethan £22\.50/.test(r.label)));
  ok("Sunday email" + (easy ? " (Easy read)" : "") + ": says where to find it", /What you owe Ethan is in Money owed\. Find it under More\./.test(sec.note), sec.note);
  // (one move: Sophie isn't short before payday, as the side money still to come in pays for that part of her Fun; the
  // round 4 fuzzer found that "£135 short" was never so)
  ok("Sunday email" + (easy ? " (Easy read)" : "") + ": the move is still on Home, with Home's button for one", /see this on Home, and tap \u201cI've done it\u201d once it's done\./.test(sec.note), sec.note);
  ok("Sunday email" + (easy ? " (Easy read)" : "") + ": no false shortfall", !sec.rows.some(r => /short before payday/.test(r.label)), sec.rows.map(r => r.label));
}
// a reminder with only what's owed in it
const only = c.exTodoModel_({name: "Sophie"}, [owed], false, 0).sections[0].note;
ok("move reminder with only what's owed: says where it is, not Home", only === "What you owe Ethan is in Money owed. Find it under More.", only);
// with a move as well
const both = c.exTodoModel_({name: "Sophie"}, items, false, items.filter(x => x.type === "move").length).sections[0].note;
ok("move reminder with a move and what's owed: both said", /Make the move in your bank, then tap \u201cI've done it\u201d on Home\. What you owe Ethan is in Money owed\. Find it under More\./.test(both), both);
// nothing owed, nothing to do: unchanged
const none = c.exSundayModel_(c.exViewOf_("ethan", "2027-01-24"), "ethan", "2027-01-24", false);
ok("nothing to do is still said plainly", /Nothing for you to do\.|Open Budgie/.test(none.sections.filter(x => x.title === "Things to do")[0].note));
// a payment Budgie couldn't place on its own isn't said twice ("It's on Home. Open Budgie to see it on Home.")
const lone = c.exThingsNote_([], false, 0, 1);
ok("one unplaced payment, nothing else: said once", lone === "There's a payment Budgie couldn't place. It's on Home.", lone);
console.log(fails ? "r3s2-owed-email: " + passes + " passed, " + fails + " failed" : "r3s2-owed-email: All " + passes + " passed");
process.exit(fails ? 1 : 0);
