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

// PAYGAP. Pay that doesn't come for two months running (unpaid leave, say): the pay month runs from the last payday to the
// next one, whichever day you ask about. Before, a day more than ten weeks from either payday got a made-up 30-day month
// (or one starting on the day tracking started), so two days of the same stretch were in different pay months, and the
// budgets, the plan and Pots disagreed from one day to the next.
{
  const t = fixture();
  t.exceptions.push({id: "gap1", item: "s-pay", date: "2027-01-28", action: "skip"}, {id: "gap2", item: "s-pay", date: "2027-02-26", action: "skip"});
  // (28 March 2027 is a Sunday and Friday 26 March is Good Friday, so that pay comes on Thursday 25 March)
  const db = B.load(t, "2027-03-20"), want = ["2026-12-24", "2027-03-25"], seen = {};
  for (let d = "2026-12-24"; d < "2027-03-25"; d = B.addDays(d, 1)) { const per = B.periodAt(db, "sophie", d); seen[per.start + ">" + per.next] = (seen[per.start + ">" + per.next] || 0) + 1; }
  ok("PAYGAP: every day from 24 December to 24 March is in one pay month", JSON.stringify(Object.keys(seen)) === JSON.stringify([want.join(">")]), seen);
  const per = B.periodAt(db, "sophie", "2027-03-10");
  ok("PAYGAP: it's a pay month that started on payday", per.pay && !per.opening && !per.noPayday, per);
  ok("PAYGAP: the next pay month starts on the next payday", B.nextPeriod(db, "sophie", per).start === "2027-03-25", B.nextPeriod(db, "sophie", per));
  ok("PAYGAP: the pay month before is the usual one", B.prevPeriod(db, "sophie", per).start === "2026-11-27", B.prevPeriod(db, "sophie", per));
  // (tracking that starts long after the last payday still has its opening pay month start on that payday)
  const t2 = fixture(); t2.settings.forEach(s => { if (s.person === "sophie") s.value = "2027-03-01"; });
  t2.exceptions.push({id: "gap3", item: "s-pay", date: "2027-01-28", action: "skip"}, {id: "gap4", item: "s-pay", date: "2027-02-26", action: "skip"});
  const db2 = B.load(t2, "2027-03-05"), p2 = B.periodAt(db2, "sophie", "2027-03-05");
  ok("PAYGAP: tracking started in the gap: the opening pay month is the stretch", p2.start === "2026-12-24" && p2.next === "2027-03-25" && p2.opening, p2);
}

// SHORT0. Budgie 2: Home's shortfall is Pots' even when every area is used up. Before, with nothing left to spend, today()
// kept its own cash model's figure (£5,100 here against Pots' £2,920), so the engine had two "short before payday" figures.
{
  const t = fixture(), day = "2027-01-04";
  ["e-main", "e-bills", "e-food", "e-car", "e-emergency"].forEach((a, i) => t.valuations.push({id: "sh0-" + i, account: a, date: "2027-01-02", amount: a === "e-emergency" ? 100 : 0}));
  [["e-food-b", "e-food", 900], ["e-fuel", "e-car", 400], ["e-fun", "e-main", 700]].forEach(([b, a, n], i) => t.transactions.push({id: "sh0-t" + i, date: "2027-01-03", person: "ethan", amount: n, budget: b, account: a}));
  const db = B.load(t, day), pc = B.potCheck(db, "ethan", day), T = B.today(db, "ethan", day);
  ok("SHORT0: every area is used up", T.tiles.every(x => x.left <= 0), T.tiles.map(x => [x.name, x.left]));
  ok("SHORT0: Pots is short", pc.short > 100, pc.short);
  ok("SHORT0: Home's shortfall is Pots'", T.short === pc.short && T.status === "Short", [T.short, pc.short, T.status]);
  // (the old layout keeps its own model)
  B.byBalance(false); const dbC = B.load(t, day), TC = B.today(dbC, "ethan", day); B.byBalance(true);
  ok("SHORT0: the old layout is unchanged", TC.short === 3200, TC.short);
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
