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

// LATEBILL. A bill due by today that the bank hasn't seen go (late, or due today after the day's read), which Pots still
// keeps the money for in its pot, is paid before payday, as Pots expects: Plan's next payday doesn't count that money as
// already in the pot. Before, Plan said "Already in Car pot £50" for it, so its Car line was £50 short of payday's move
// and whatever is left £50 too much (round 4 sweep 5).
{
  const run = (day, read) => {
    const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 900}, {id: "a-car", name: "Car pot", kind: "pot"}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 1000}], {
      income: [pay], bills: [{id: "park", person: "a", name: "Parking", amount: 50, account: "a-car", unit: "month", on: "10", start: "2027-01-01"}],
      budgets: [{id: "fuel", person: "a", name: "Fuel", amount: 100, mode: "weekly", account: "a-car"}, {id: "rest", person: "a", name: "Whatever is left", mode: "remainder", account: "a-save"}]});
    const b0 = B.balances(B.load(t, day), read);
    t.valuations.push({id: "bk-car", account: "a-car", date: read, amount: b0["a-car"]}, {id: "bk-main", account: "a-main", date: read, amount: b0["a-main"]});
    let db = B.load(t, day); const pc = B.potCheck(db, "a", day), need = pc.accounts.find(a => a.id === "a-car").needs.find(n => n.kind === "bill");
    tick(t, day, pc); db = B.load(t, day);
    const per = B.periodAt(db, "a", day), nx = B.nextPeriod(db, "a", per), pl = B.planFor(db, "a", nx);
    return {need, pl, t, db, per, nx};
  };
  for (const [day, read, late] of [["2027-04-12", "2027-04-11", true], ["2027-04-10", "2027-04-10", false]]) {
    const r = run(day, read);
    ok("LATEBILL " + day + ": Pots keeps the parking's £50 in the Car pot", !!r.need && r.need.amount === 50 && !!r.need.late === late, r.need);
    ok("LATEBILL " + day + ": Plan's next payday has nothing already in the Car pot", !r.pl.lines.some(l => l.account === "a-car" && l.already), r.pl.lines.filter(l => l.account === "a-car"));
    ok("LATEBILL " + day + ": what Plan puts in the Car pot is its bill and Fuel", putIn(r.pl, "a-car") === 150, putIn(r.pl, "a-car"));
  }
  // payday comes with the parking paid and Fuel's money spent: Pots' move into the Car pot is what Plan said
  const r = run("2027-04-12", "2027-04-11"), st = B.budgetState(r.db, "a", r.per);
  r.t.transactions.push({id: "pk", date: "2027-04-15", person: "a", amount: 50, account: "a-car", bill: "park", isBillPayment: true, note: "Parking"},
    {id: "sf", date: "2027-04-20", person: "a", amount: st.fuel.left, budget: "fuel", account: "a-car"});
  const pc2 = B.potCheck(B.load(r.t, r.nx.start), "a", r.nx.start), into = B.round(pc2.moves.filter(m => m.to === "a-car").reduce((n, m) => n + m.amount, 0));
  ok("LATEBILL: on payday, Pots' move into the Car pot is what Plan said", into === putIn(r.pl, "a-car"), [into, putIn(r.pl, "a-car")]);
}

console.log(fails ? "c4: " + fails + " failed, " + passes + " passed" : "c4: All " + passes + " passed");
process.exit(fails ? 1 : 0);
