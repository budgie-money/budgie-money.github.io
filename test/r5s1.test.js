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

// BANKSAVE. With a bank feed, a saving counts once it's made, however the moves were made. Before, the bank's own moves
// said nothing about a saving netted into them, and a bank move out of a saving pot took that month's saving off, so:
// - a saving netted into the bills money a keeping pot gives was asked for again after the moves, and again after that,
//   every time (each "Main to Bills saver £50" made in the bank was cancelled by the bills money that had gone out);
// - Pots asked for a pot's saving again after the fallback pot covered Main from it.
{
  const keeper = (bank) => {
    const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-bills", name: "Bills pot", kind: "pot"}, {id: "a-keep", name: "Bills saver", kind: "saving", open: 1000}], {
      income: [pay(28)], bills: [{id: "rent", person: "a", name: "Rent", amount: 400, account: "a-bills", unit: "month", on: "30", start: "2027-01-01"}],
      budgets: [{id: "fund", person: "a", name: "Bills fund", amount: 50, mode: "saving", account: "a-keep"}]}, "2027-04-28");
    t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-keep"});
    const day = "2027-04-28", ledger = {"a-main": 2000, "a-bills": 0, "a-keep": 1000}, rounds = [];
    if (bank) { t.exceptions.push({id: "x-pay-2027-04-28-bankpaid-a", item: "pay", date: day, action: "paid"}); banked(t, day, ledger); }
    for (let k = 0; k < 4; k++) { const pc = B.potCheck(B.load(t, day), "a", day); rounds.push(mv(pc)); if (!pc.moves.length) break; doMoves(t, day, pc, ledger, bank); if (bank) banked(t, day, ledger); }
    return {rounds, ledger};
  };
  for (const bank of [false, true]) {
    const r = keeper(bank), w = bank ? "with a bank" : "ticked";
    ok("BANKSAVE: " + w + ": the saver gives £350 (the £400 rent, less the £50 saving) and nothing more is asked", r.rounds.length === 2 && JSON.stringify(r.rounds[0]) === JSON.stringify([["a-keep", "a-main", 350], ["a-main", "a-bills", 400]]) && !r.rounds[1].length, r.rounds);
    ok("BANKSAVE: " + w + ": £50 more is saved, once", r.ledger["a-keep"] === 650 && r.ledger["a-main"] === 1950, r.ledger);
  }
  // the fallback pot: the month's £50 saving went in on payday; it later covers Main (made in the bank). When Main has the
  // money again, the saving isn't asked for a second time (next payday's top-up puts the fallback's money back)
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 300}], {
    income: [pay(28), {id: "side", person: "a", name: "Side money", amount: 400, account: "a-main", unit: "month", on: "10", start: "2027-01-01"}],
    budgets: [{id: "rainy", person: "a", name: "Rainy day", amount: 50, mode: "saving", account: "a-save"}, {id: "fun", person: "a", name: "Fun", amount: 1900, mode: "oneoff", account: "a-main"}]}, "2027-04-28");
  const ledger = {"a-main": 2000, "a-save": 300}; let day = "2027-04-28";
  t.exceptions.push({id: "x-pay-2027-04-28-bankpaid-a", item: "pay", date: day, action: "paid"}); banked(t, day, ledger);
  const p0 = B.potCheck(B.load(t, day), "a", day);
  ok("BANKSAVE: payday: the £50 saving goes in", JSON.stringify(mv(p0)) === JSON.stringify([["a-main", "a-save", 50]]), mv(p0));
  doMoves(t, day, p0, ledger, true); banked(t, day, ledger);
  // (a £120 bill out of Main on 2 May leaves it £70 short of Fun until the side money: the fallback covers it)
  day = "2027-05-02"; t.transactions.push({id: "bk-boiler", bankId: "bk-boiler", date: day, person: "a", amount: 120, account: "a-main", note: "Boiler"}); ledger["a-main"] -= 120; banked(t, day, ledger);
  const p1 = B.potCheck(B.load(t, day), "a", day);
  ok("BANKSAVE: the fallback pot covers Main's £70", JSON.stringify(mv(p1)) === JSON.stringify([["a-save", "a-main", 70]]), [mv(p1), p1.short]);
  doMoves(t, day, p1, ledger, true); banked(t, day, ledger);
  // (the side money lands on 10 May: Main has spare again)
  day = "2027-05-10"; t.exceptions.push({id: "x-side-2027-05-10-bankpaid-a", item: "side", date: day, action: "paid"}); ledger["a-main"] += 400; banked(t, day, ledger);
  const p2 = B.potCheck(B.load(t, day), "a", day);
  ok("BANKSAVE: after the cover, the month's saving isn't asked for again", !p2.moves.some(m => m.to === "a-save"), mv(p2));
  // (a saving undone in the bank the same day, the same amount straight back out, isn't made)
  const u = JSON.parse(JSON.stringify(t)); u.moves.push({id: "bk-undo", date: "2027-04-28", person: "a", from: "a-save", to: "a-main", amount: 50, key: "bank:undo", updated: 9999});
  const u2 = B.potCheck(B.load(u, day), "a", day);
  ok("BANKSAVE: a saving moved straight back out the same day is asked for again", u2.moves.some(m => m.to === "a-save" && m.amount === 50), mv(u2));
}

// FBSAVE. The fallback pot isn't asked to pay for the saving into itself: when Main hasn't enough and the fallback pot
// covers it, the saving into that pot waits until Main has the money. Before, the two were netted into one move out of
// the fallback pot (with the saving riding on it), so with a bank feed the saving was then asked for again on top.
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 300}], {
    income: [pay(28), {id: "side", person: "a", name: "Side money", amount: 400, account: "a-main", unit: "month", on: "10", start: "2027-01-01"}],
    budgets: [{id: "rainy", person: "a", name: "Rainy day", amount: 50, mode: "saving", account: "a-save"}, {id: "fun", person: "a", name: "Fun", amount: 2030, mode: "oneoff", account: "a-main"}]}, "2027-04-28");
  const ledger = {"a-main": 2000, "a-save": 300}; let day = "2027-04-28";
  t.exceptions.push({id: "x-pay-2027-04-28-bankpaid-a", item: "pay", date: day, action: "paid"}); banked(t, day, ledger);
  // (Main has £2,000 for £2,030 of Fun and the £50 saving: £80 short)
  const p0 = B.potCheck(B.load(t, day), "a", day), m0 = p0.moves.find(m => m.from === "a-save");
  ok("FBSAVE: the fallback pot covers the £30 Fun needs, and the saving into it waits", JSON.stringify(mv(p0)) === JSON.stringify([["a-save", "a-main", 30]]) && !(m0.saved > 0) && !p0.short, [mv(p0), m0 && m0.saved, p0.short]);
  ok("FBSAVE: and Main isn't asked to keep it for now", !p0.accounts.find(r => r.id === "a-main").needs.some(n => n.kind === "save"), p0.accounts.find(r => r.id === "a-main").needs);
  doMoves(t, day, p0, ledger, true); banked(t, day, ledger);
  const p1 = B.potCheck(B.load(t, day), "a", day);
  ok("FBSAVE: after the move, nothing more is asked", !p1.moves.length, mv(p1));
  day = "2027-05-10"; t.exceptions.push({id: "x-side-2027-05-10-bankpaid-a", item: "side", date: day, action: "paid"}); ledger["a-main"] += 400; banked(t, day, ledger);
  const p2 = B.potCheck(B.load(t, day), "a", day);
  ok("FBSAVE: once the side money is in, the £50 saving is asked for, once", JSON.stringify(mv(p2)) === JSON.stringify([["a-main", "a-save", 50]]), mv(p2));
  doMoves(t, day, p2, ledger, true); banked(t, day, ledger);
  ok("FBSAVE: and then nothing more", !B.potCheck(B.load(t, day), "a", day).moves.length);
  // (with less of a gap than the saving, part of it goes in now)
  const t2 = JSON.parse(JSON.stringify(t)); t2.moves = []; t2.exceptions = t2.exceptions.filter(x => x.item === "pay"); t2.valuations = t2.valuations.filter(v => !/^bk-/.test(v.id)); t2.budgets.find(b => b.id === "fun").amount = 1980;
  banked(t2, "2027-04-28", {"a-main": 2000, "a-save": 300});
  const q = B.potCheck(B.load(t2, "2027-04-28"), "a", "2027-04-28");
  ok("FBSAVE: £30 short with a £50 saving: £20 of the saving goes in now, nothing out of the fallback", JSON.stringify(mv(q)) === JSON.stringify([["a-main", "a-save", 20]]), mv(q));
}

// HOLDPAY. A bills pot whose money waits in another pot until a few days before each bill: on payday the bills pot gets
// its next few days' bills, and the rest of the month's bills money goes to the pot keeping it. Before, whenever the bills
// pot was short after what the keeping pot gave it, Main put the whole month's bills money into the bills pot, and the
// keeping pot was left at nothing, earning nothing.
{
  const mk = (main) => { const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-bills", name: "Bills pot", kind: "pot", open: 0}, {id: "a-rent", name: "Rent pot", kind: "saving", open: 0}], {
    income: [Object.assign(pay(28), {amount: main})], bills: [{id: "rent", person: "a", name: "Rent", amount: 900, account: "a-bills", unit: "month", on: "1", start: "2027-01-01"},
      {id: "phone", person: "a", name: "Phone", amount: 20, account: "a-bills", unit: "month", on: "12", start: "2027-01-01"}, {id: "energy", person: "a", name: "Energy", amount: 90, account: "a-bills", unit: "month", on: "20", start: "2027-01-01"}]}, "2027-04-28");
    t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-rent"}); return t; };
  const t = mk(2000), ledger = {"a-main": 2000, "a-bills": 0, "a-rent": 0}; let day = "2027-04-28";
  t.exceptions.push({id: "x-pay-2027-04-28-bankpaid-a", item: "pay", date: day, action: "paid"}); banked(t, day, ledger);
  const p0 = B.potCheck(B.load(t, day), "a", day);
  ok("HOLDPAY: payday: the rent (due Saturday 1 May) into the bills pot, and the later bills' £110 into the rent pot", JSON.stringify(mv(p0)) === JSON.stringify([["a-main", "a-bills", 900], ["a-main", "a-rent", 110]]), mv(p0));
  doMoves(t, day, p0, ledger, true); banked(t, day, ledger);
  ok("HOLDPAY: after the moves, nothing more", !B.potCheck(B.load(t, day), "a", day).moves.length);
  // (the rent goes; a few days before the phone bill, its money moves across)
  day = "2027-05-09"; t.exceptions.push({id: "x-rent-2027-05-01-bankpaid-a", item: "rent", date: "2027-05-01", action: "paid"}); ledger["a-bills"] -= 900; banked(t, day, ledger);
  const p1 = B.potCheck(B.load(t, day), "a", day);
  ok("HOLDPAY: on 9 May the phone's £20 moves from the rent pot to the bills pot, through Main", JSON.stringify(mv(p1)) === JSON.stringify([["a-rent", "a-main", 20], ["a-main", "a-bills", 20]]), mv(p1));
  // (Main with less than all of it: the rent pot's share for later bills is what waits, not the rent)
  const s = mk(950); s.exceptions.push({id: "x-pay-2027-04-28-bankpaid-a", item: "pay", date: "2027-04-28", action: "paid"}); banked(s, "2027-04-28", {"a-main": 950, "a-bills": 0, "a-rent": 0});
  const q = B.potCheck(B.load(s, "2027-04-28"), "a", "2027-04-28");
  ok("HOLDPAY: £950 for £1,010: the rent's £900 goes in, the rent pot gets the £50 left, £60 short", JSON.stringify(mv(q)) === JSON.stringify([["a-main", "a-bills", 900], ["a-main", "a-rent", 50]]) && q.short === 60, [mv(q), q.short]);
}

// TODOPENNY. The old layout's To do doesn't ask for a move of less than £1, as Pots doesn't. Before, a 40p payment for a
// pot's budget paid from Main gave "Move £0.40 from Car pot to Main account" (the fuzzer found £0.01 ones).
{
  B.byBalance(false);
  const mk = amt => { const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 800}, {id: "a-car", name: "Car pot", kind: "pot", open: 100}], {
    income: [pay(28)], budgets: [{id: "fuel", person: "a", name: "Fuel", amount: 100, mode: "oneoff", account: "a-car"}]}, "2027-04-28");
    t.transactions.push({id: "f1", date: "2027-05-03", person: "a", amount: amt, budget: "fuel", account: "a-main", note: "Fuel"}); return t; };
  const back = amt => B.todo(B.load(mk(amt), "2027-05-04"), "a", "2027-05-04").filter(it => it.type === "move" && it.from === "a-car" && it.to === "a-main");
  ok("TODOPENNY: a £5 payment from Main for Fuel: £5 back from the Car pot", back(5).length === 1 && back(5)[0].amount === 5, back(5).map(it => it.what));
  ok("TODOPENNY: a 40p one: nothing asked", back(0.4).length === 0, back(0.4).map(it => it.what));
  B.byBalance(true);
}

// TODOFUND. The old layout's To do fills a spending pot that's below nothing (a payment with no budget took it under, and
// money due into it later only covers part of that) to what its budgets still have left, in one go. Before, it counted
// the pot as having nothing, so once its moves were ticked the pot was still short by what it was under, and To do asked
// for that again.
{
  B.byBalance(false);
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 3000}, {id: "a-fun", name: "Fun pot", kind: "pot", open: 0}], {
    income: [pay(13), {id: "side", person: "a", name: "Side money", amount: 150, account: "a-fun", unit: "month", on: "31", start: "2027-01-01"}],
    budgets: [{id: "food", person: "a", name: "Food", amount: 300, mode: "daily", account: "a-fun"}]}, "2027-02-01");
  t.transactions.push({id: "big", date: "2027-03-15", person: "a", amount: 250, account: "a-fun", note: "Something"});
  const day = "2027-03-16", show = its => its.filter(i => i.type === "move").map(i => [i.from, i.to, i.amount, i.key]);
  const first = B.todo(B.load(t, day), "a", day).filter(i => i.type === "move");
  first.forEach((i, n) => i.keys.forEach(k => t.moves.push({id: "td" + n + k.key, date: day, person: "a", from: k.from || i.from, to: k.to || i.to, amount: k.amount, key: k.key, batch: "b" + n})));
  const again = B.todo(B.load(t, day), "a", day).filter(i => i.type === "move");
  ok("TODOFUND: once To do's moves are ticked, nothing more is asked", !again.length, [show(first), show(again)]);
  ok("TODOFUND: and the Fun pot has what Food has left", (() => { const db = B.load(t, day), left = B.budgetState(db, "a", B.periodAt(db, "a", day)).food.left; return Math.abs(B.balances(db, day)["a-fun"] - left) < 0.011; })(), B.balances(B.load(t, day), day));
  B.byBalance(true);
}

// HALFWAY. Money for a bill moving from the pot keeping it to the bills pot goes through Main, in two moves. With only the
// first made when Budgie looks again (the bank read in between, or the second left until the next day), Pots asks for the
// second, not the first again. Before, it asked the keeping pot for the same bills money a second time.
{
  const mk = () => { const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-bills", name: "Bills pot", kind: "pot", open: 0}, {id: "a-rent", name: "Rent pot", kind: "saving", open: 1500}], {
    income: [pay(28)], bills: [{id: "rent", person: "a", name: "Rent", amount: 900, account: "a-bills", unit: "month", on: "12", start: "2027-01-01"}]}, "2027-04-28");
    t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-rent"}); t.exceptions.push({id: "x-pay-2027-04-28-bankpaid-a", item: "pay", date: "2027-04-28", action: "paid"}); return t; };
  for (const next of ["2027-05-09", "2027-05-10"]) {
    const t = mk(), ledger = {"a-main": 2000, "a-bills": 0, "a-rent": 1500}; banked(t, "2027-04-28", ledger);
    const day = "2027-05-09"; banked(t, day, ledger);
    const p0 = B.potCheck(B.load(t, day), "a", day);
    ok("HALFWAY: three days before the rent, its £900 moves from the rent pot to the bills pot, through Main", JSON.stringify(mv(p0)) === JSON.stringify([["a-rent", "a-main", 900], ["a-main", "a-bills", 900]]), mv(p0));
    // (the first move made in the bank, and read, the second not yet)
    doMoves(t, day, {moves: [p0.moves[0]]}, ledger, true); banked(t, day, ledger); banked(t, next, ledger);
    const p1 = B.potCheck(B.load(t, next), "a", next);
    ok("HALFWAY: " + next + ": with the first made, only the second is asked for", JSON.stringify(mv(p1)) === JSON.stringify([["a-main", "a-bills", 900]]), mv(p1));
    doMoves(t, next, p1, ledger, true); banked(t, next, ledger);
    ok("HALFWAY: " + next + ": then nothing, and the rent pot gave the £900 once", !B.potCheck(B.load(t, next), "a", next).moves.length && ledger["a-rent"] === 600 && ledger["a-bills"] === 900, ledger);
  }
}

// HALFWAY, a week on: a spending pot whose money waits in the fallback pot, under by a payment; only the first move (the
// fallback pot to Main) made, the second left a week. Pots then asks for the second only. Before, with what counted as
// on its way limited to the last few days, it asked the fallback pot again.
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-fun", name: "Fun pot", kind: "pot", open: 0}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 2000}], {}, "2027-04-12");
  t.settings.push({id: "hold", person: "a", key: "hold.a-fun", value: "a-save"});
  const ledger = {"a-main": 0, "a-fun": -113, "a-save": 2000}; t.transactions.push({id: "bk-x", bankId: "bk-x", date: "2027-05-11", person: "a", amount: 113, account: "a-fun", note: "Tickets"});
  banked(t, "2027-05-15", ledger);
  const p0 = B.potCheck(B.load(t, "2027-05-15"), "a", "2027-05-15");
  ok("HALFWAY (a week): the Fun pot's £113 from the Savings pot, through Main", JSON.stringify(mv(p0)) === JSON.stringify([["a-save", "a-main", 113], ["a-main", "a-fun", 113]]), mv(p0));
  doMoves(t, "2027-05-15", {moves: [p0.moves[0]]}, ledger, true); banked(t, "2027-05-15", ledger); banked(t, "2027-05-22", ledger);
  const p1 = B.potCheck(B.load(t, "2027-05-22"), "a", "2027-05-22");
  ok("HALFWAY (a week): a week later only Main to the Fun pot is asked for", JSON.stringify(mv(p1)) === JSON.stringify([["a-main", "a-fun", 113]]), mv(p1));
}

// FBSAVE, when the fallback pot also keeps a bills pot's money: the same, the saving into it waits rather than the
// fallback pot paying for it.
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-bills", name: "Bills pot", kind: "pot", open: 0}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 1000}], {
    income: [pay(28)], bills: [{id: "rent", person: "a", name: "Rent", amount: 300, account: "a-bills", unit: "month", on: "15", start: "2027-01-01"}],
    budgets: [{id: "rainy", person: "a", name: "Rainy day", amount: 50, mode: "saving", account: "a-save"}, {id: "fun", person: "a", name: "Fun", amount: 2030, mode: "oneoff", account: "a-main"}]}, "2027-04-28");
  t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-save"});
  const ledger = {"a-main": 2000, "a-bills": 0, "a-save": 1000}; t.exceptions.push({id: "x-pay-2027-04-28-bankpaid-a", item: "pay", date: "2027-04-28", action: "paid"}); banked(t, "2027-04-28", ledger);
  const p0 = B.potCheck(B.load(t, "2027-04-28"), "a", "2027-04-28"), m0 = p0.moves.find(m => m.from === "a-save");
  ok("FBSAVE (keeping pot): the Savings pot covers Fun's £30, and the saving into it waits", JSON.stringify(mv(p0)) === JSON.stringify([["a-save", "a-main", 30]]) && !(m0.saved > 0) && !p0.accounts.find(r => r.id === "a-main").needs.some(n => n.kind === "save"), [mv(p0), m0 && m0.saved]);
}

// HALFWAY, spent: the first move made, and then Main's money spent (it's under). What's on its way only counts as far as
// Main still has it, so the moves never take Main further under; the rest is said to be short. Before, the bills pot's
// whole £900 was paid out of Main as if it were there.
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-bills", name: "Bills pot", kind: "pot", open: 0}, {id: "a-rent", name: "Rent pot", kind: "saving", open: 900}], {
    bills: [{id: "rent", person: "a", name: "Rent", amount: 900, account: "a-bills", unit: "month", on: "12", start: "2027-01-01"}]}, "2027-04-28");
  t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-rent"});
  const ledger = {"a-main": 0, "a-bills": 0, "a-rent": 900}; banked(t, "2027-05-09", ledger);
  const p0 = B.potCheck(B.load(t, "2027-05-09"), "a", "2027-05-09");
  doMoves(t, "2027-05-09", {moves: [p0.moves[0]]}, ledger, true);
  t.transactions.push({id: "bk-tv", bankId: "bk-tv", date: "2027-05-09", person: "a", amount: 1000, account: "a-main", note: "Television"}); ledger["a-main"] -= 1000; banked(t, "2027-05-10", ledger);
  const p1 = B.potCheck(B.load(t, "2027-05-10"), "a", "2027-05-10"), main = ledger["a-main"], after = B.round(main + p1.moves.reduce((n, m) => n + (m.to === "a-main" ? m.amount : m.from === "a-main" ? -m.amount : 0), 0));
  ok("HALFWAY (spent): Main is £100 under, and the moves don't take it further under", main === -100 && after >= -100 - 0.005 && p1.short > 0, [main, after, mv(p1), p1.short]);
}

console.log(fails ? fails + " failed, " + passes + " passed" : "r5s1: All " + passes + " passed");
process.exit(fails ? 1 : 0);
