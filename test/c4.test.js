// Run with: node test/c4.test.js
// Round 4 combining review: Plan's next payday says what Pots will really do. Made-up household only.
const B = require("../engine.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
B.byBalance(true);

const tiny = (accounts, more) => Object.assign({
  people: [{id: "a", name: "Alex", potWord: "pot"}],
  accounts: accounts.map((a, i) => Object.assign({owner: "a", order: i + 1}, a)), income: [], bills: [], budgets: [], splits: [], transfers: [],
  transactions: [], moves: [], settlements: [], loans: [], goals: [], amounts: [], exceptions: [], meta: [],
  valuations: accounts.map(a => ({id: "v-" + a.id, account: a.id, date: "2027-03-01", amount: a.open || 0})),
  settings: [{id: "st-a", person: "a", key: "start", value: "2027-03-02"}]}, more || {});
const pay = {id: "pay", person: "a", name: "Pay", amount: 1500, account: "a-main", isPay: true, unit: "month", on: "28", shift: "previous working day", start: "2027-01-01"};
const tick = (t, day, pc, pre) => pc.moves.forEach((m, i) => t.moves.push({id: (pre || "m") + i, date: day, person: "a", from: m.from, to: m.to, amount: m.amount, key: "check:" + day + ":" + m.from + ":" + m.to}));
const putIn = (pl, acc) => B.round(pl.lines.filter(l => l.account === acc).reduce((n, l) => n + (l.kind === "in" ? -l.amount : l.amount), 0));

// BUFFER. The buffer your spare rules keep in Main ("Kept in the main account as a buffer" on Pots) stays in Main on payday,
// so Plan's next payday doesn't count it as left over. Before, "Left in Main account from last month" had it in, so Plan's
// whatever is left was the buffer more than payday really moves to savings (round 4 sweep 5), and with
// whatever is left in Main to spend, the buffer was in it too, so Pots topped Main up from savings for the buffer.
{
  const mk = (buf, remAcc) => {
    const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 900}, {id: "a-food", name: "Food pot", kind: "pot", open: 50}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 1000}], {
      income: [pay], bills: [{id: "phone", person: "a", name: "Phone", amount: 30, account: "a-main", unit: "month", on: "10", start: "2027-01-01"}],
      budgets: [{id: "food", person: "a", name: "Food", amount: 200, mode: "weekly", account: "a-food"}, {id: "rest", person: "a", name: "Whatever is left", mode: "remainder", account: remAcc}]});
    t.settings.push({id: "spare", person: "a", key: "spare.rules", value: JSON.stringify({version: 1, since: "2027-03-02", buffer: buf, savings: "a-save", when: ""})});
    return t;
  };
  for (const buf of [10, 200]) {
    const t = mk(buf, "a-save"), day = "2027-04-12";
    let db = B.load(t, day); tick(t, day, B.potCheck(db, "a", day));
    db = B.load(t, day);
    const per = B.periodAt(db, "a", day), nx = B.nextPeriod(db, "a", per), pl = B.planFor(db, "a", nx), st = B.budgetState(db, "a", per);
    ok("BUFFER £" + buf + ": Plan's next payday has nothing left in Main but the buffer", !pl.lines.some(l => l.leftover), pl.lines.filter(l => l.leftover));
    // payday comes: Food's money all spent, the phone paid, the pay in
    t.transactions.push({id: "sf", date: "2027-04-20", person: "a", amount: st.food.left, budget: "food", account: "a-food"});
    const db2 = B.load(t, nx.start), pc2 = B.potCheck(db2, "a", nx.start), toSave = B.round(pc2.moves.filter(m => m.to === "a-save").reduce((n, m) => n + m.amount, 0));
    ok("BUFFER £" + buf + ": what Plan said is left over is what payday moves to savings", B.round(pl.remainder) === toSave && toSave === 1270, [pl.remainder, toSave]);
    ok("BUFFER £" + buf + ": after payday's moves Main keeps the buffer and next month's phone bill", B.round(B.balances(db2, nx.start)["a-main"] - pc2.moves.filter(m => m.from === "a-main").reduce((n, m) => n + m.amount, 0)) === buf + 30, B.balances(db2, nx.start));
  }
  // (whatever is left kept in Main to spend: the buffer isn't part of it, so Pots doesn't top Main up from savings for it)
  const t = mk(200, "a-main"), day = "2027-04-12", db = B.load(t, day), pc = B.potCheck(db, "a", day);
  ok("BUFFER: whatever is left in Main: no move from savings for the buffer", !pc.moves.some(m => m.from === "a-save"), pc.moves.map(m => [m.from, m.to, m.amount]));
  ok("BUFFER: and it isn't short", !(pc.short > 0), pc.short);
}

console.log(fails ? "c4: " + fails + " failed, " + passes + " passed" : "c4: All " + passes + " passed");
process.exit(fails ? 1 : 0);
