// Run with: node test/c3-fast.test.js
// "A bit fast" on Home (combine 3): one rule that calms a lumpy area and still flags real drift. An area is spending fast
// only when it's ahead of an even pace by more than its usual single payment (the middle one of the last 90 days), and
// the forecast says it would run out before payday (when it can say). One £45 tank of a £90 Fuel budget isn't fast
// (round 3 sweep 3: the headline for 10 days); small payments adding up to well ahead of the line are (round 1's O10).
// Made-up household only.
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
B.byBalance(true);
let n = 0;
// (no carry-over from the made-up months before, so each budget is just this pay month's)
const fixtureNoCarry = () => { const t = fixture(); t.budgets.forEach(b => { b.carry = false; }); return t; };
const pay = (t, date, amount, budget, account) => t.transactions.push({id: "c3f-" + (++n), date, person: "ethan", amount, note: "Shop", budget, account: account || "e-main"});
const fastOn = (t, date) => { const db = B.load(t, date); return {db, fast: B.fastAreas(db, "ethan", date), tiles: B.today(db, "ethan", date).tiles}; };
const ids = r => r.fast.map(f => f.id);
// 1. one tank of fuel, early in the pay month (24 December to 28 January): ahead of the line, but by less than one tank
{
  const t = fixtureNoCarry(); pay(t, "2026-12-26", 45, "e-fuel", "e-car");
  const r = fastOn(t, "2026-12-27"), fuel = r.tiles.find(x => x.id === "e-fuel");
  ok("one tank: Fuel is ahead of the line", fuel.pace < -1, fuel.pace);
  ok("one tank: but it isn't spending fast", !ids(r).includes("e-fuel"), r.fast);
  ok("one tank: its usual payment is the tank", B.typicalPayment(r.db, "ethan", "e-fuel", "2026-12-27") === 45);
  // (and later in the month, one more tank is still a tank's worth ahead at most)
  pay(t, "2027-01-08", 30, "e-fuel", "e-car");
  const r2 = fastOn(t, "2027-01-09");
  ok("two tanks ten days apart: not fast", !ids(r2).includes("e-fuel"), r2.fast);
}
// 2. the same with tanks in the months before: what's usual is a tank
{
  const t = fixtureNoCarry(); ["2026-10-30", "2026-11-12", "2026-11-26", "2026-12-10"].forEach(d => pay(t, d, 40, "e-fuel", "e-car")); pay(t, "2026-12-25", 40, "e-fuel", "e-car");
  const r = fastOn(t, "2026-12-27");
  ok("history of tanks: one tank this month isn't fast", !ids(r).includes("e-fuel"), r.fast);
}
// 3. one big weekly shop at the start of a week isn't fast either
{
  const t = fixtureNoCarry(); pay(t, "2026-12-24", 90, "e-food-b", "e-food");
  const r = fastOn(t, "2026-12-25"), food = r.tiles.find(x => x.id === "e-food-b");
  ok("one big shop: ahead of the week", food.pace < -1, food.pace);
  ok("one big shop: not fast", !ids(r).includes("e-food-b"), r.fast);
}
// 4. real drift (O10): small payments every day, well ahead of the line and heading to run out: fast, and said
{
  const t = fixtureNoCarry(); for (let i = 0; i < 10; i++) pay(t, B.addDays("2026-12-24", i), 12, "e-fun");
  const r = fastOn(t, "2027-01-02"), f = r.fast.find(x => x.id === "e-fun");
  ok("drift: Fun is spending fast", !!f, r.fast);
  ok("drift: it's ahead by more than a usual payment, and the forecast has it running out", f && f.ahead > f.typical && f.over > 0, f);
  // (Fuel, with one tank as well, stays calm beside it)
  pay(t, "2026-12-30", 45, "e-fuel", "e-car");
  const r2 = fastOn(t, "2027-01-02");
  ok("drift: Fun fast, Fuel's one tank not", ids(r2).includes("e-fun") && !ids(r2).includes("e-fuel"), r2.fast);
}
// 5. two areas drifting: the one heading furthest over is named first
{
  const t = fixtureNoCarry();
  for (let i = 0; i < 10; i++) { pay(t, B.addDays("2026-12-24", i), 12, "e-fun"); pay(t, B.addDays("2026-12-24", i), 6, "e-fuel", "e-car"); }
  const r = fastOn(t, "2027-01-02");
  ok("two drifting: both fast", ids(r).includes("e-fun") && ids(r).includes("e-fuel"), r.fast);
  ok("two drifting: furthest over first", r.fast.length > 1 && r.fast[0].over >= r.fast[1].over, r.fast);
}
// 6. an even pace is never fast, and an area used up isn't "fast" (it's used up)
{
  const t = fixtureNoCarry(); for (let i = 0; i < 10; i++) pay(t, B.addDays("2026-12-24", i), 4, "e-fun");
  ok("even pace: not fast", !ids(fastOn(t, "2027-01-02")).includes("e-fun"));
  const t2 = fixtureNoCarry(); for (let i = 0; i < 15; i++) pay(t2, B.addDays("2026-12-24", i), 10, "e-fun");
  ok("used up: not fast", !ids(fastOn(t2, "2027-01-08")).includes("e-fun"));
}
console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
process.exit(fails ? 1 : 0);
