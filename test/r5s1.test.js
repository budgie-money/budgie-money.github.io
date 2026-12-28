// Run with: node test/r5s1.test.js
// Round 5 sweep 1: money accuracy with a bank feed (Monzo, say), found by the fuzzer's bank-feed mode
// (test/fuzz.test.js) and by looking at a bills pot whose money waits in another pot. Each block is one fix. Made-up
// household only.
process.env.TZ = process.env.TZ || "Europe/London";
const B = require("../engine.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
B.byBalance(true);
const tiny = (accounts, more, start) => Object.assign({
  people: [{id: "a", name: "Alex", potWord: "pot"}],
  accounts: accounts.map((a, i) => Object.assign({owner: "a", order: i + 1}, a)), income: [], bills: [], budgets: [], splits: [], transfers: [],
  transactions: [], moves: [], settlements: [], loans: [], goals: [], amounts: [], exceptions: [], meta: [],
  valuations: accounts.map(a => ({id: "v-" + a.id, account: a.id, date: B.addDays(start || "2027-04-01", -1), amount: a.open || 0})),
  settings: [{id: "st-a", person: "a", key: "start", value: start || "2027-04-01"}]}, more || {});
const pay = (on) => ({id: "pay", person: "a", name: "Pay", amount: 2000, account: "a-main", isPay: true, unit: "month", on: String(on || 20), start: "2027-01-01"});
// living a day with a bank feed: the bank reads every account at the end of it, and the moves Pots asks for are made in the
// bank (they come in as the bank's own, keyed "bank:", saying nothing about what Pots said of them)
const banked = (t, day, ledger) => { let u = 1000 + t.valuations.length + t.moves.length; Object.keys(ledger).forEach(a => { const id = "bk-" + a + "-" + day, v = t.valuations.find(x => x.id === id); if (v) { v.amount = ledger[a]; v.updated = ++u; } else t.valuations.push({id, account: a, date: day, amount: ledger[a], updated: ++u}); }); };
const doMoves = (t, day, pc, ledger, bank) => pc.moves.forEach((m, i) => {
  const id = "mv" + t.moves.length; let u = 5000 + t.moves.length;
  t.moves.push(bank ? {id: "bk-" + id, date: day, person: "a", from: m.from, to: m.to, amount: m.amount, key: "bank:" + id, updated: ++u}
    : {id, date: day, person: "a", from: m.from, to: m.to, amount: m.amount, key: "check:" + day + ":" + m.from + ":" + m.to + (m.saved > 0.004 ? ":saved:" + m.saved : "") + (m.savedFor || []).map(x => ":saved:" + x.amount + "@" + x.acc).join(""), batch: "b" + day});
  ledger[m.from] = B.round(ledger[m.from] - m.amount); ledger[m.to] = B.round(ledger[m.to] + m.amount);
});
const mv = pc => pc.moves.map(m => [m.from, m.to, m.amount]);

// POOLGO. A pooled bill's month that began before payday (its estimate's day just before it) keeps what it still has to
// pay in its pot until the month is over, as Plan does. Before, Pots let it go on payday (it only looked at the estimates
// dated in the new pay month), so the pot's money for that month's last bills was free for budgets or left short; and
// without a bank feed it let it go the day after the estimate's day.
{
  const mk = () => tiny([{id: "a-main", name: "Main account", kind: "main", open: 500}, {id: "a-bills", name: "Bills pot", kind: "pot", open: 100}], {
    income: [pay(20)], bills: [{id: "flat", person: "a", name: "Flat bills", amount: 100, variable: true, account: "a-bills", unit: "month", on: "15", start: "2027-01-01", pool: "2027-01-01"}]});
  const need = (t, day) => B.potCheck(B.load(t, day), "a", day).accounts.find(r => r.id === "a-bills");
  // (the April bills month runs from 15 April to 15 May; £60 of it paid on 17 April)
  const t = mk(); t.transactions.push({id: "oct", date: "2027-04-17", person: "a", amount: 60, budget: "flat", account: "a-bills", note: "Energy"});
  const r19 = need(t, "2027-04-19");
  ok("POOLGO: on 19 April, without a bank, the £40 the April month still has to pay is kept", r19.need === 40, r19.needs);
  t.valuations.push({id: "x", account: "a-main", date: "2027-04-20", amount: 2500});
  const r20 = need(t, "2027-04-20");
  ok("POOLGO: on payday, 20 April, the April month's £40 is still kept, with May's £100 estimate", r20.need === 140 && r20.needs.some(n => n.amount === 40 && n.pool), r20.needs);
  const pc20 = B.potCheck(B.load(t, "2027-04-20"), "a", "2027-04-20");
  ok("POOLGO: so payday moves £100 into the bills pot (it has £40)", JSON.stringify(mv(pc20)) === JSON.stringify([["a-main", "a-bills", 100]]), mv(pc20));
  // (once the month is over, 15 May, only the May month is kept)
  const t2 = mk(); t2.valuations.push({id: "x", account: "a-main", date: "2027-05-15", amount: 2400}, {id: "y", account: "a-bills", date: "2027-05-15", amount: 100});
  const r515 = need(t2, "2027-05-15");
  ok("POOLGO: on 15 May the April month is over: just May's £100", r515.need === 100, r515.needs);
  // (and with a bank feed, the same)
  const t3 = mk(); t3.transactions.push({id: "bk-oct", bankId: "bk-oct", date: "2027-04-17", person: "a", amount: 60, budget: "flat", account: "a-bills", note: "Energy"});
  banked(t3, "2027-04-20", {"a-main": 2500, "a-bills": 40}); t3.exceptions.push({id: "x-pay-2027-04-20-bankpaid-a", item: "pay", date: "2027-04-20", action: "paid"});
  const r3 = need(t3, "2027-04-20");
  ok("POOLGO: with a bank feed, on payday, the April month's £40 is kept too", r3.need === 140, r3.needs);
}

console.log(fails ? fails + " failed, " + passes + " passed" : "r5s1: All " + passes + " passed");
process.exit(fails ? 1 : 0);
