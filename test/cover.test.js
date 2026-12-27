// Run with: node test/cover.test.js
// Unplanned covers going over in the other budgets first, as far as it has money; the pot that covers going over only
// takes what it can't. Made-up household only (test/fixture.js).
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
const near = (a, b) => Math.abs(a - b) < 0.011;
const D = "2026-12-04";
const make = (funSpent, mut) => {
  const t = fixture();
  t.accounts.push({id: "e-ents", owner: "ethan", name: "Ents pot", kind: "pot", order: 6});
  t.budgets.push({id: "e-unpl", person: "ethan", name: "Unplanned", amount: 100, mode: "oneoff", account: "e-ents", carry: 6, start: "2026-11-26"});
  if (funSpent) t.transactions.push({id: "x-fun", date: "2026-12-01", person: "ethan", amount: funSpent, budget: "e-fun", account: "e-main", note: "Night out"});
  ["e-main", "e-bills", "e-food", "e-car", "e-emergency", "e-ents"].forEach((a, i) => t.valuations.push({id: "bk-" + a + "-" + D, account: a, date: D, amount: {"e-main": 3000, "e-bills": 2000, "e-food": 200, "e-car": 80, "e-emergency": 500, "e-ents": 100}[a], updated: i + 1}));
  if (mut) mut(t);
  return B.load(t, D);
};
{
  const db = make(330), per = B.periodAt(db, "ethan", D), st = B.budgetState(db, "ethan", per);
  const fun = st["e-fun"], un = st["e-unpl"], over = B.round(fun.spent - fun.avail);
  ok("going over Fun is covered by Unplanned", over > 0 && near(fun.over, 0) && near(fun.covered, over) && fun.coveredBy === "e-unpl" && near(fun.left, 0), fun);
  ok("Unplanned has that much less left, and nothing is counted as spent twice", near(un.left, 100 - over) && near(un.absorbed, over) && near(un.spent, 0), un);
  const nx = B.nextPeriod(db, "ethan", per), st2 = B.budgetState(db, "ethan", nx);
  ok("next month Unplanned carries only what's really left", near(st2["e-unpl"].carryIn, 100 - over), st2["e-unpl"]);
  const tl = B.today(db, "ethan", D).tiles.filter(x => x.id === "e-fun")[0];
  ok("Today's tile says what covered it", near(tl.covered, over) && tl.coveredBy === "e-unpl" && !(B.today(db, "ethan", D).overs || []).some(o => o.id === "e-fun"), tl);
  // the money: the Ents pot keeps only what Unplanned has left, and gives the rest to Main, so the pot that covers going
  // over isn't asked for it
  const pc = B.potCheck(db, "ethan", D), ents = pc.accounts.filter(a => a.id === "e-ents")[0];
  const back = pc.moves.filter(m => m.from === "e-ents" && m.to === "e-main")[0];
  ok("the Ents pot only needs what Unplanned has left, and gives the rest back", near(ents.need, 100 - over) && back && near(back.amount, over), {ents, moves: pc.moves});
  const base = make(330, t => t.settings.push({person: "ethan", key: "cover.budget", value: "none"}));
  const sb = B.budgetState(base, "ethan", per);
  ok("with covering turned off, Fun stays over and Unplanned keeps all of it", near(sb["e-fun"].over, over) && near(sb["e-unpl"].left, 100), [sb["e-fun"], sb["e-unpl"]]);
  const y1 = B.year(db, "ethan", D).filter(r => r.current)[0], y0 = B.year(base, "ethan", D).filter(r => r.current)[0];
  ok("what was spent this month is the same either way", near(y1.spent, y0.spent), [y1.spent, y0.spent]);
  // To do: the cover for Fun (paid from Main) comes from the Ents pot, not the emergency pot
  const td = B.reimbursements(db, "ethan", per, D).filter(it => /^cover:e-fun:/.test(it.key));
  ok("To do asks for Unplanned's cover from its own pot", td.length === 1 && td[0].from === "e-ents" && near(td[0].amount, over), td);
}
{
  const db = make(450), per = B.periodAt(db, "ethan", D), st = B.budgetState(db, "ethan", per);
  const fun = st["e-fun"], over = B.round(fun.spent - fun.avail);
  ok("more over than Unplanned has: it covers what it can, the rest is still over", near(fun.covered, 100) && near(fun.over, over - 100) && near(st["e-unpl"].left, 0), [fun, st["e-unpl"]]);
  const td = B.reimbursements(db, "ethan", per, D).filter(it => /^cover:e-fun:/.test(it.key));
  const fromEnts = td.filter(x => x.from === "e-ents")[0], fromEm = td.filter(x => x.from === "e-emergency")[0];
  ok("To do: Unplanned's part from its pot, the rest from the pot that covers going over", fromEnts && near(fromEnts.amount, 100) && fromEm && near(fromEm.amount, over - 100), td);
}
console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
process.exit(fails ? 1 : 0);
