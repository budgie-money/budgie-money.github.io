// Run with: node test/r3s4-short.test.js
// When the pot check says it's short before payday, what's left to spend is cut by exactly that much: Home's
// "£X short before payday" and its "Left to spend" are one story (and the partner tab, which reads the same figures).
// Before, the engine cut by its own cash model: £68.16 short beside £1,023 cut. Made-up household only.
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
const near = (a, b) => Math.abs(a - b) < 0.011;
const day = (date, main, paid) => {
  const t = fixture();
  t.valuations.push({id: "r3s-v1", account: "s-main", date: "2026-12-29", amount: main}, {id: "r3s-v2", account: "s-rent", date: "2026-12-29", amount: 640}, {id: "r3s-v3", account: "s-savings", date: "2026-12-29", amount: 250});
  [["r3s-x1", "2026-12-29", 42.15, "s-food"], ["r3s-x2", "2026-12-29", 18.2, "s-food"], ["r3s-x3", "2026-12-30", 23.4, "s-fun"]].forEach(x => t.transactions.push({id: x[0], date: x[1], person: "sophie", amount: x[2], note: "Shop", budget: x[3], account: "s-main"}));
  if (paid) t.settlements.push({id: "r3s-s1", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  B.byBalance(true); // Budgie 2, as the phone runs it
  const db = B.load(t, date), pc = B.potCheck(db, "sophie", date), td = B.today(db, "sophie", date);
  const tiles = td.tiles.filter(x => /^(daily|weekly|oneoff|remainder)$/.test(x.mode));
  const left = tiles.reduce((s, x) => s + Math.max(0, x.left), 0), plan = tiles.reduce((s, x) => s + Math.max(0, x.planLeft !== undefined ? x.planLeft : x.left), 0);
  return {db, pc, td, left, plan};
};
// the repayment due yesterday isn't in, and Main has less: short (with £2,400 in Main it isn't: the side money still to
// come on 31 December pays for that part of Fun, round 4's fuzzer found)
{
  const r = day("2026-12-29", 2200, false);
  ok("the pot check is short", r.pc.short > 0.004, r.pc.short);
  ok("what's left is cut by what the pot check says is short, no more", near(r.plan - r.left, r.pc.short), {plan: r.plan, left: r.left, short: r.pc.short});
  const sm = B.summary(r.db, "sophie", "2026-12-29");
  ok("the partner tab's figure is the same", near(sm.leftToSpend + (sm.unplannedLeft || 0), r.left), {sm: sm.leftToSpend, left: r.left});
}
// much shorter (little in Main): still cut by exactly the shortfall, and never below nothing
{
  const r = day("2026-12-29", 300, false);
  ok("much shorter: cut by exactly the shortfall", near(r.plan - r.left, Math.min(r.plan, r.pc.short)) && r.left >= 0, {short: r.pc.short, plan: r.plan, left: r.left});
  const r2 = day("2026-12-29", -3000, false);
  ok("short by more than all that's left: nothing left, not below nothing", r2.pc.short > r2.plan && r2.left < 0.005 && r2.td.tiles.every(x => x.left >= -0.004 || x.spent > 0), {short: r2.pc.short, plan: r2.plan, left: r2.left});
}
// covered: nothing is cut
{
  const r = day("2026-12-30", 2400, true);
  ok("covered: nothing cut", !(r.pc.short > 0.004) && near(r.plan, r.left), {short: r.pc.short, plan: r.plan, left: r.left});
}
console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
process.exit(fails ? 1 : 0);
