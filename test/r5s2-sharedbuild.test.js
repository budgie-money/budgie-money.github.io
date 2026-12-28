// Run with: node test/r5s2-sharedbuild.test.js
// Round 5 sweep 2: shared-bill money that builds up during the month. A share of the partner's shared bill that the
// regular payments don't cover is only owed once its calendar month is over (the 1st), so before, it sat in "whatever is
// left" until then, and on the 1st Home went "short" by it. Now it's kept for from the bill's day, in Plan and Pots alike,
// so "whatever is left" never includes it and the 1st changes nothing. Made-up household only.
const B = require("../engine.js");
B.byBalance(true);
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
const base = () => {
  const t = require("./fixture.js")();
  // a shared bill with no regular payment for it: £30 on the 10th, half each, paid by Ethan
  t.bills.push({id: "e-net", person: "ethan", name: "Internet", amount: 30, account: "e-bills", unit: "month", on: "10", start: "2026-11-01", split: "half"});
  return t;
};
const at = (t, day, who) => { const db = B.load(JSON.parse(JSON.stringify(t)), day); return {db, td: B.today(db, who || "sophie", day), pc: B.potCheck(db, who || "sophie", day)}; };
const fun = r => r.td.tiles.find(x => x.name === "Fun");
const need = (r, acc) => r.pc.accounts.find(a => a.id === acc);
{
  // Sophie makes her moves on 30 December: her Main then holds exactly what Pots says it needs
  const t = base(), r0 = at(t, "2026-12-30");
  t.valuations.push({id: "sb1", account: "s-main", date: "2026-12-30", amount: need(r0, "s-main").need}, {id: "sb2", account: "s-rent", date: "2026-12-30", amount: need(r0, "s-rent").need});
  const days = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-11", "2027-01-27"], rs = days.map(d => at(t, d));
  const lefts = rs.map(r => fun(r).left + (fun(r).notThere || 0) * 0), shorts = rs.map(r => r.td.short || 0);
  ok("never short over the month change (before: £15 short from 1 January, when December's share fell due)", shorts.every(s => !(s > 0.004)), {days, shorts});
  ok("status stays On track", rs.every(r => r.td.status === "On track"), rs.map(r => r.td.status));
  ok("Fun left is the same every day with no spending (the 1st changes nothing)", new Set(rs.map(r => fun(r).left)).size === 1, rs.map(r => fun(r).left));
  // £2,285 without the Internet bill: November's, December's and January's £15 shares all kept for
  ok("Fun is £45 less than without the uncovered shares", Math.abs(fun(rs[0]).left - (fun(at(require("./fixture.js")(), "2026-12-30")).left - 45)) < 0.005, [fun(rs[0]).left]);
  const line = r => (need(r, "s-main").needs.find(n => n.kind === "shared") || {}).amount || 0;
  ok("Pots keeps December's and January's uncovered shares in Main on 30 December", Math.abs(line(rs[0]) - 30) < 0.005, need(rs[0], "s-main").needs);
  ok("from 1 January December's is owed (What you owe Ethan), and only January's is still building", Math.abs(line(rs[2]) - 15) < 0.005 && need(rs[2], "s-main").needs.some(n => n.kind === "owe" && Math.abs(n.amount - 30) < 0.005), need(rs[2], "s-main").needs);
  ok("nothing is owed yet that between() didn't say (Between you two unchanged)", B.between(rs[0].db, "sophie", "2026-12-30").iOwe === 15);
  // the next payday's plan keeps February's share too
  const db = rs[0].db, nx = B.nextPeriod(db, "sophie", B.periodAt(db, "sophie", "2026-12-30")), pl = B.planFor(db, "sophie", nx);
  const ln = pl.lines.find(l => l.sharedBuild);
  ok("Plan's next payday has the uncovered share building up in that pay month (February's £15)", ln && Math.abs(ln.amount - 15) < 0.005 && ln.kind === "bill", pl.lines.filter(l => l.kind === "bill"));
  // Ethan, who pays the bill, is owed it: nothing kept for him
  const e = at(t, "2026-12-30", "ethan");
  ok("Ethan (who is owed it) keeps nothing for it", !need(e, "e-main").needs.some(n => n.kind === "shared"), need(e, "e-main").needs);
}
{
  // the made-up household as it is: every share is covered by a regular payment, so nothing changes
  const t = require("./fixture.js")();
  for (const d of ["2026-12-30", "2027-01-01", "2027-01-14", "2027-01-16"]) {
    const r = at(t, d);
    ok(d + ": shares covered by regular payments: no shared-bills line", !need(r, "s-main").needs.some(n => n.kind === "shared"), need(r, "s-main").needs);
  }
  const db = B.load(JSON.parse(JSON.stringify(t)), "2026-12-30"), pl = B.planFor(db, "sophie", B.nextPeriod(db, "sophie", B.periodAt(db, "sophie", "2026-12-30")));
  ok("and no line in Plan", !pl.lines.some(l => l.sharedBuild));
}
{
  // a shared bill that costs more one month than the regular payment for it: the difference is kept for from the bill's day
  const t = require("./fixture.js")();
  t.amounts.push({id: "sb-a", item: "e-flat", start: "2027-01-01", amount: 450});
  t.amounts.push({id: "sb-b", item: "e-flat", start: "2027-02-01", amount: 420});
  const r = at(t, "2027-01-02");
  ok("Household bills £450 in January (Sophie's third £150, her payment £140): £10 kept from the 1st", Math.abs(((need(r, "s-main").needs.find(n => n.kind === "shared") || {}).amount || 0) - 10) < 0.005, need(r, "s-main").needs);
  const r2 = at(t, "2026-12-31");
  ok("…and the day before, it's in the plan for this pay month already, so Fun was never more than it should be", Math.abs(fun(r2).left - fun(r).left) < 0.005, [fun(r2).left, fun(r).left]);
}
console.log(fails ? "r5s2-sharedbuild: " + passes + " passed, " + fails + " failed" : "r5s2-sharedbuild: All " + passes + " passed");
process.exit(fails ? 1 : 0);
