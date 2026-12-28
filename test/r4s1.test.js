// Run with: node test/r4s1.test.js
// Round 4 sweep 1: the bugs the engine fuzzer (test/fuzz.test.js) found, each as a small case of its own.
// Made-up household only.
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
B.byBalance(true);

// DUPNAME. Your partner's split payment counts in your budget of the same name, once: with two of yours of that name running
// in the same pay month (an old Food ending as a new one starts), only the first has it. Before, both did, so your share
// was counted twice (spent, Home, Pots' keep for both, and the Sunday email).
{
  const t = fixture();
  t.budgets.push({id: "s-food2", person: "sophie", name: "Food", amount: 60, mode: "oneoff", account: "s-main", start: "2027-01-01"});
  t.transactions.push({id: "dup-1", date: "2027-01-05", person: "ethan", amount: 40, note: "Shop", budget: "e-food-b", account: "e-food", split: "half"});
  const day = "2027-01-06", db = B.load(t, day), per = B.periodAt(db, "sophie", day), st = B.budgetState(db, "sophie", per);
  ok("DUPNAME: both of Sophie's Food budgets run this pay month", !!st["s-food"] && !!st["s-food2"], Object.keys(st));
  ok("DUPNAME: her half of Ethan's split shop counts once, in the first", st["s-food"].spent === 20 && st["s-food2"].spent === 0, [st["s-food"].spent, st["s-food2"].spent]);
  ok("DUPNAME: the rule is the engine's own, for the screens and the email", B.sameBudget(db, db.byId["s-food"], db.transactions.find(x => x.id === "dup-1")) && !B.sameBudget(db, db.byId["s-food2"], db.transactions.find(x => x.id === "dup-1")));
  const home = B.today(db, "sophie", day).tiles.filter(x => /^Food$/.test(x.name)), spent = home.reduce((n, x) => n + x.spent, 0);
  ok("DUPNAME: Home's Food areas have £20 spent between them", B.round(spent) === 20, home.map(x => [x.id, x.spent]));
  // (and with only one Food, it's that one's, as before)
  const t2 = fixture(); t2.transactions.push({id: "dup-2", date: "2027-01-05", person: "ethan", amount: 40, note: "Shop", budget: "e-food-b", account: "e-food", split: "half"});
  const db2 = B.load(t2, day), st2 = B.budgetState(db2, "sophie", B.periodAt(db2, "sophie", day));
  ok("DUPNAME: one Food: it has her £20", st2["s-food"].spent === 20, st2["s-food"].spent);
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
