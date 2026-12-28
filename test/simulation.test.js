// Run with: node test/simulation.test.js [seed] [days] [bank]
// A seeded, made-up household lived day by day for over a year: random payments (split, on credit, from the wrong pot),
// partial refunds, pay that comes early, budget changes from a date, money between the two of you, an IOU paid back
// monthly, Monzo Flex paid off each month and the pot moves Budgie 2 asks for (done straight away, or days later).
// Every day it checks what must always hold, against a ledger kept here, outside the engine:
//  - money is conserved: each account's balance in Budgie equals the ledger (every payment, bill and move counted once)
//  - each budget's spent is the sum of its payments (your share), and left = amount + carried in - spent (+ covered)
//  - what carries on is never more than the cap, and is what the next pay period carries in
//  - Unplanned covers going over elsewhere only as far as it has money
//  - a move never takes more out of a pot than it has, and after the moves are made no more are asked for
//  - after the moves every pot covers what it needs, or the shortfall is said
//  - the Flex pot holds exactly what's owed on Flex, and once the moves are made what's left to spend is really there
//  - an IOU's paid and left add up to what it's for, and the payments still to come add up to what's left
//  - what's owed between you is what the split payments, shared bills, bills months and settling up say, on both phones
//  - the Lifetime ISA's paid in, bonus and allowance left this tax year, and no more than £4,000 asked for
//  - with a bank feed, the monthly check finds no difference in an account the bank reads
//  - on payday, what Plan says payday puts into each pot is the move Pots asks for, and what Plan said for it the day before
//  - around each payday (the day before, payday before and after the pay lands, early or a day late, the days after) every
//    screen agrees: Home, the partner tab, the Sunday email, Pots' shortfall and Plan's payday
//  - each phone, working only on the rows the server sends it, says what the whole sheet says about its owner
// With "bank", Ethan's accounts are read by a bank feed each day and his pay sometimes lands a day late.
// Also: a car bought with a 0% loan from Ethan's dad (not his partner) paid back in 12 monthly repayments, the pay rise
// from February, a budget that ends, and big nights out that send everyday Fun over for Unplanned to cover.
// Every name and amount is invented.
const B = require("../engine.js");
// (the household uses Budgie 2, whose plan goes by the balances; CLASSIC=1 runs the old layout's plan instead)
B.byBalance(!process.env.CLASSIC);
const SEED = +(process.argv[2] || 20261226), DAYS = +(process.argv[3] || 430), BANK = process.argv[4] === "bank" || !!process.env.BANK;
// BANK: Ethan's accounts are read by a bank feed every day (his payments, bills paid, moves and balances come from it, and
// his pay sometimes lands a day late); the Lifetime ISA isn't read
let clock = 1000; const tick = () => ++clock;
const bankRead = a => BANK && a.indexOf("e-") === 0 && a !== "e-lisa";
let rnd = (function (a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })(SEED);
const pick = a => a[Math.floor(rnd() * a.length)], chance = p => rnd() < p, cash = (lo, hi) => B.round(lo + rnd() * (hi - lo));
const START = "2026-10-26";
const t = {
  people: [{id: "ethan", name: "Ethan", partner: "sophie"}, {id: "sophie", name: "Sophie", partner: "ethan"}],
  accounts: [
    {id: "e-main", owner: "ethan", name: "Main account", kind: "main", order: 1},
    {id: "e-bills", owner: "ethan", name: "Bills pot", kind: "pot", order: 2},
    {id: "e-food", owner: "ethan", name: "Food pot", kind: "pot", order: 3},
    {id: "e-car", owner: "ethan", name: "Car pot", kind: "pot", order: 4},
    {id: "e-ents", owner: "ethan", name: "Ents pot", kind: "pot", order: 5},
    {id: "e-gifts", owner: "ethan", name: "Gifts pot", kind: "pot", order: 6},
    {id: "e-flexpot", owner: "ethan", name: "Flex pot", kind: "pot", order: 7},
    {id: "e-flex", owner: "ethan", name: "Flex", kind: "credit", order: 8},
    {id: "e-save", owner: "ethan", name: "Savings pot", kind: "saving", fallback: true, order: 9},
    {id: "e-lisa", owner: "ethan", name: "Lifetime ISA", kind: "lisa", order: 10},
    {id: "e-billsave", owner: "ethan", name: "Bills saver", kind: "saving", order: 11},
    {id: "e-chal", owner: "ethan", name: "Saving challenge", kind: "saving", order: 12},
    {id: "s-main", owner: "sophie", name: "Main account", kind: "main", order: 1},
    {id: "s-rent", owner: "sophie", name: "Rent Space", kind: "pot", order: 2},
    {id: "s-save", owner: "sophie", name: "Savings Space", kind: "saving", fallback: true, order: 3}
  ],
  income: [
    {id: "e-pay", person: "ethan", name: "Pay", amount: 2300, account: "e-main", isPay: true, unit: "month", on: "last thursday", start: "2026-10-01"},
    {id: "s-pay", person: "sophie", name: "Pay", amount: 1900, account: "s-main", isPay: true, unit: "month", on: "28", shift: "previous working day", start: "2026-10-01"}
  ],
  bills: [
    {id: "e-rent", person: "ethan", name: "Rent", amount: 900, account: "e-bills", unit: "month", on: "1", shift: "next working day", start: "2026-11-01", split: "rent"},
    {id: "e-phone", person: "ethan", name: "Phone", amount: 18, account: "e-bills", unit: "month", on: "12", start: "2026-11-01"},
    {id: "e-flexpay", person: "ethan", name: "Flex repayment", amount: 40, variable: true, account: "e-flexpot", creditAccount: "e-flex", unit: "month", on: "20", start: "2026-11-01"},
    {id: "e-flat", person: "ethan", name: "Flat bills", amount: 220, variable: true, account: "e-bills", unit: "month", on: "1", start: "2026-11-01", split: "half", pool: "2026-10-16"},
    {id: "e-chal-b", person: "ethan", name: "1p saving challenge", amount: 0.01, dailyIncrease: 0.01, account: "e-main", toAccount: "e-chal", unit: "day", start: "2027-01-01", end: "2027-12-31"},
    {id: "s-gym", person: "sophie", name: "Gym", amount: 30, account: "s-main", unit: "month", on: "3", start: "2026-11-01"}
  ],
  budgets: [
    {id: "e-food-b", person: "ethan", name: "Food", amount: 260, mode: "weekly", account: "e-food", carry: true},
    {id: "e-fuel", person: "ethan", name: "Fuel", amount: 90, mode: "daily", account: "e-car", carry: true},
    {id: "e-fun", person: "ethan", name: "Fun", amount: 180, mode: "daily", account: "e-main", carry: true},
    {id: "e-house", person: "ethan", name: "Household", amount: 40, mode: "oneoff", account: "e-main"},
    {id: "e-gift-b", person: "ethan", name: "Gifts", amount: 30, mode: "oneoff", account: "e-gifts", carry: "6"},
    {id: "e-unpl", person: "ethan", name: "Unplanned", amount: 60, mode: "oneoff", account: "e-ents", carry: "3"},
    {id: "e-lisa-b", person: "ethan", name: "Lifetime ISA", amount: +(process.env.LISA || 250), mode: "saving", account: "e-lisa"},
    {id: "e-carup", person: "ethan", name: "Car upkeep", amount: 25, mode: "saving", account: "e-car", start: "2027-01-28"},
    // a budget that ends: what's left in it stops being kept once it's over
    {id: "e-xmas", person: "ethan", name: "Christmas food", amount: 45, mode: "oneoff", account: "e-main", start: "2026-11-20", end: "2027-01-10"},
    {id: "e-rest", person: "ethan", name: "Savings", mode: "remainder", account: "e-save"},
    {id: "s-food", person: "sophie", name: "Food", amount: 140, mode: "weekly", account: "s-main", carry: true},
    {id: "s-fun", person: "sophie", name: "Fun", mode: "remainder", account: "s-main"}
  ],
  splits: [{id: "half", name: "Half each", shares: "ethan:1, sophie:1"}, {id: "rent", name: "Rent", shares: "sophie=450"}],
  transfers: [{id: "s-rent-share", from: "sophie", to: "ethan", name: "Rent share", amount: 450, fromAccount: "s-rent", toAccount: "e-bills", unit: "month", on: "29", start: "2026-11-01"}],
  transactions: [], moves: [], settlements: [],
  loans: [{id: "iou", lender: "ethan", borrower: "sophie", name: "Phone and chair", amount: 960, date: "2026-10-20", repay: 80, repayFrom: "2026-12-28", repayDay: "28"}],
  goals: [], valuations: [], amounts: [{id: "rise", item: "e-pay", start: "2027-02-01", amount: 2500}], exceptions: [],
  settings: [{person: "ethan", key: "start", value: START}, {person: "sophie", key: "start", value: START}, {person: "ethan", key: "hold.e-bills", value: "e-billsave"}],
  meta: []
};
const opening = {"e-billsave": 300, "e-chal": 0, "e-main": 400, "e-bills": 120, "e-food": 50, "e-car": 20, "e-ents": 0, "e-gifts": 10, "e-flexpot": 0, "e-flex": 0, "e-save": 900, "e-lisa": 3000, "s-main": 300, "s-rent": 450, "s-save": 500};
const ledger = Object.assign({}, opening);
Object.keys(opening).forEach((a, i) => t.valuations.push({id: "v" + i, account: a, date: B.addDays(START, -1), amount: opening[a]}));

// each phone works on what the server sends it (its own rows, and of the other's only what's shared: the backend's own
// rule, canSee_ in Code.gs), so what each phone says about its owner is checked against the whole sheet's answer
const gas = require("./fake-gas.js")().ctx;
// (and the Sunday email's model, as the backend works it out)
require("vm").runInContext(require("fs").readFileSync(require("path").join(__dirname, "../apps-script/Extras.gs"), "utf8"), gas, {filename: "Extras.gs"});
// --- every screen says the same, each day around payday (the day before, payday before and after the pay lands, pay that's
// early or a day late, and the days after): Home's "Left to spend" and each area, the partner tab (worked out on the
// backend from the whole sheet), the Sunday email's budgets (the backend's own engine), the pot check's shortfall, and Plan
const screens = (p, day, when) => {
  const d = B.load(t, day), T = B.today(d, p, day), pc = B.potCheck(d, p, day), S = B.summary(d, p, day), per = B.periodAt(d, p, day);
  const covered = !pc.waiting && !(pc.short > 0.004), spendy = x => /^(daily|weekly|oneoff|remainder)$/.test(x.mode || "daily");
  // Home (now.js areas): what's left in each area, the whole of it when the moves cover everything
  const home = T.tiles.filter(spendy).map(x => [x.name, B.round(covered && x.planLeft !== undefined && x.notThere > 0.004 ? x.planLeft : x.left)]);
  const unp = home.filter(x => /unplanned/i.test(x[0])), lts = B.round(home.filter(x => !/unplanned/i.test(x[0])).reduce((n, x) => n + Math.max(0, x[1]), 0));
  const info = {day, p, when, waiting: pc.waiting, short: pc.short, home};
  ok("screens agree: the partner tab's Left to spend is Home's", near(S.leftToSpend, lts) && near(S.unplannedLeft, B.round(unp.reduce((n, x) => n + Math.max(0, x[1]), 0))), Object.assign({tab: [S.leftToSpend, S.unplannedLeft], lts}, info));
  ok("screens agree: the partner tab's areas are Home's", JSON.stringify((S.tiles || []).filter(spendy).map(x => [x.name, B.round(x.left)])) === JSON.stringify(home), Object.assign({tab: (S.tiles || []).map(x => [x.name, x.left])}, info));
  // the Sunday email, worked out by the backend's own copy of the engine from the whole sheet
  const em = gas.exSundayModel_(gas.Budgie.load(JSON.parse(JSON.stringify(t)), day), p, day, false), rows = (em.sections.find(x => x.title === "Your budgets") || {rows: []}).rows;
  const want = T.tiles.filter(x => x.amount > 0.004 || x.spent > 0.004).map(x => { const lf = B.round(covered && x.planLeft !== undefined ? x.planLeft : x.left); return [x.name.replace(/ \(what's left\)/, ""), lf < -0.004 ? B.money(-lf) + " over" : B.money(lf) + " left"]; });
  ok("screens agree: the Sunday email's budgets are Home's", JSON.stringify(rows.map(r => [r.label, r.value])) === JSON.stringify(want), Object.assign({email: rows.map(r => [r.label, r.value]), want}, info));
  // Home and Pots: nothing is "not there" while Pots covers everything; when it's short, what's short is what comes off
  // what's left to spend (as far as there is any), and Home's shortfall is Pots'
  const cut = B.round(T.tiles.reduce((n, x) => n + (x.notThere || 0), 0)), whole = B.round(T.tiles.filter(x => (x.day !== null || (x.mode === "oneoff" && x.amount > 0.004))).reduce((n, x) => n + Math.max(0, x.planLeft !== undefined ? x.planLeft : x.left), 0));
  if (!pc.waiting) {
    ok("screens agree: Home's shortfall is Pots'", near(T.short, pc.short || 0), Object.assign({today: T.short}, info));
    ok("screens agree: what isn't there is what Pots says is short", covered ? !(cut > 0.004) : near(cut, Math.min(pc.short, whole), 0.02), Object.assign({cut, whole}, info));
  }
  // Plan: the payday it shows is Home's (today's while the pay's due), and with every pot covered there's nothing for it to
  // catch up on that payday
  const nx = pc.waiting ? per : B.nextPeriod(d, p, per), pl = B.planFor(d, p, nx);
  ok("screens agree: Plan's payday is Home's", pc.waiting ? nx.start <= day : nx.start === T.nextPay || nx.start > day, Object.assign({plan: nx.start, home: T.nextPay}, info));
  // (under £1 is left out, as Pots doesn't move less than that. So is the main account: what you'll owe your partner by
  // then, a shared bill's month that's over say, is kept in it on payday, and that can be more than Pots keeps for it
  // now. A card's pot is checked too: Plan's repayment before then takes what's owed, as Pots has the pot hold)
  const skip = {}; skip[B.mainOf(d, p)] = true;
  if (covered && !pc.moves.length) ok("screens agree: with every pot covered, Plan has no pot to catch up next payday", !pl.lines.some(l => l.catchup && !skip[l.account] && l.amount >= 1), Object.assign({catchup: pl.lines.filter(l => l.catchup || l.already || l.leftover).map(l => [l.name, l.amount])}, info));
  // (and nothing on any of them was worked out from a pot check that was still being worked out)
  ok("screens agree: no figure comes from an unfinished pot check", !d.pcBusy, info);
  report.screens = (report.screens || 0) + 1;
};
const nearPayday = (p, day) => { const d = B.load(t, day), per = B.periodAt(d, p, day); return B.diff(day, per.next) <= 2 || B.diff(per.start, day) <= 3; };
const viewOf = me => { const idx = {}, out = {}; Object.keys(t).forEach(k => (t[k] || []).forEach(r => { if (r && r.id !== undefined) idx[k + "|" + r.id] = r; }));
  gas.byId_ = (k, i) => idx[k + "|" + i] || null;
  gas.findItem_ = i => { for (const k of ["bills", "income", "transfers", "budgets"]) if (idx[k + "|" + i]) return {t: k, row: idx[k + "|" + i]}; return null; };
  const partner = me === "ethan" ? "sophie" : "ethan", sharing = gas.sharingIn_(t.settings, partner), stub = {};
  Object.keys(t).forEach(k => { out[k] = (t[k] || []).filter(r => gas.canSee_(me, k, r, sharing)); if (k === "transactions") out[k].forEach(r => { if (r.person !== me && r.budget) stub[r.budget] = true; }); });
  t.budgets.forEach(b => { if (stub[b.id] && !out.budgets.some(x => x.id === b.id)) out.budgets.push({id: b.id, person: b.person, name: b.name, hidden: true}); });
  return out; };
const own = {ethan: t.accounts.filter(a => a.owner === "ethan").map(a => a.id), sophie: t.accounts.filter(a => a.owner === "sophie").map(a => a.id)};
let ids = 0; const id = p => p + "-" + (++ids);
const fails = {}, examples = {}; let checks = 0;
const ok = (name, cond, info) => { checks++; if (cond) return; fails[name] = (fails[name] || 0) + 1; if (!examples[name]) examples[name] = info; };
const near = (a, b, tol) => Math.abs(a - b) < (tol || 0.011);
// (the budgets that are on in a pay period: started by its middle day and not ended before it, worked out here)
const onIn = (b, per) => { const mid = B.addDays(per.start, Math.floor(B.diff(per.start, per.next) / 2)); return (!b.start || b.start <= mid) && (!b.end || b.end >= mid); };
const spendBudgets = (p, day) => t.budgets.filter(b => b.person === p && b.mode !== "saving" && b.mode !== "remainder" && (!day || onIn(b, B.periodAt(B.load(t, day), p, day))));
// the car, bought with a 0% loan from Ethan's dad (not his partner, and not someone who uses Budgie): 12 equal monthly
// repayments, the schedule worked out here
const CAR = {day: "2027-01-10", price: 4200, loan: 3600, repay: 300, from: "2027-02-01"};
const carSchedule = Array.from({length: 12}, (_, i) => { const y = 2027 + Math.floor((1 + i) / 12), m = (1 + i) % 12; return {date: y + "-" + String(m + 1).padStart(2, "0") + "-01", amount: 300}; });
// the pay rise: the pay from 1 February 2027 is £2,500 (before it £2,300), worked out here from the date it's for
const payFor = orig => orig >= "2027-02-01" ? 2500 : 2300;
const flexOwed = () => B.round(Math.max(0, -ledger["e-flex"]));
// what a pay period's plan puts into an account: what it needs from it, less what it has coming in to it (already in it, say)
const planPut = (pl, acc) => B.round(pl.lines.reduce((n, l) => l.account !== acc ? n : n + (l.kind === "in" ? -l.amount : l.amount), 0));
const planEst = {};
const cashMove = (from, to, amount) => { ledger[from] = B.round(ledger[from] - amount); ledger[to] = B.round(ledger[to] + amount); };

// the share of a payment that counts for p (half each, the payer has the odd penny)
const shareFor = (x, p) => { const a = +x.amount; if (!x.split) return x.person === p ? a : 0; const other = B.round(a / 2); return x.person === p ? B.round(a - other) : other; };
// independent budget state: walking pay periods from the start, as the spec says
function myBudgets(db, p, per) {
  const st = B.startOf(db, p), list = B.periods(db, p, st, B.addDays(per.next, 0)).filter(pk => pk.start <= per.start);
  let prev = {}, out = {};
  list.forEach(pk => {
    out = {};
    const mid = B.addDays(pk.start, Math.floor(B.diff(pk.start, pk.next) / 2));
    B.budgetsOf(db, p, pk).forEach(b => {
      if (b.mode === "saving" || b.mode === "remainder") return;
      const amountOn = (pp) => { let best = null; t.amounts.forEach(a => { if (a.item === b.id && a.start <= B.addDays(pp.start, Math.floor(B.diff(pp.start, pp.next) / 2)) && (!best || a.start >= best.start)) best = a; }); return best ? best.amount : b.amount; };
      let amt = amountOn(pk);
      if (pk.start <= st && st < pk.next) { const len = B.diff(pk.start, pk.next); amt = B.round(amt * B.diff(st, pk.next) / (pk.pay ? len : Math.max(28, len))); }
      const carries = b.carry === true && (b.mode !== "oneoff" || b.carryMonths > 0), months = b.carryMonths || 1;
      const carryIn = carries ? ((prev[b.id] || {}).carryOut || 0) : 0;
      let spent = 0;
      t.transactions.forEach(x => { if (x.billId) return; const orig = x.refundOf ? t.transactions.find(o => o.id === x.refundOf) : null; const bud = orig ? orig.budget : x.budget; const day = orig ? orig.date : x.date; if (bud === b.id && day >= B.addDays(pk.start, 0) && day >= st && day < pk.next) spent += shareFor(orig ? Object.assign({}, x, {split: orig.split}) : x, p); });
      // a partner's split payment under their budget of the same name counts too
      t.transactions.forEach(x => { if (x.person === p) return; const o = x.refundOf ? t.transactions.find(z => z.id === x.refundOf) : x; if (!o.split) return; const xb = t.budgets.find(z => z.id === o.budget); if (!xb || xb.name.toLowerCase() !== b.name.toLowerCase() || xb.id === b.id) return; if (o.date >= pk.start && o.date >= st && o.date < pk.next) spent += shareFor(Object.assign({}, x, {split: o.split}), p); });
      spent = B.round(spent);
      const avail = B.round(amt + carryIn), nextAmt = amountOn({start: pk.next, next: B.addDays(pk.next, 30)});
      out[b.id] = {amount: amt, carryIn: B.round(carryIn), spent, avail, left: B.round(avail - spent), over: B.round(Math.max(0, spent - avail)), carryOut: carries ? B.round(Math.min(Math.max(0, avail - spent), Math.max(amt, nextAmt) * months)) : 0, budget: b};
    });
    let cov = Object.keys(out).find(k => out[k].budget.mode === "oneoff" && /^unplanned/i.test(out[k].budget.name)), c = cov ? out[cov] : null;
    // (with no Unplanned, Budgie 2's "whatever is left" budget you spend from covers going over: it isn't modelled here, so
    // what it has before covering is the engine's)
    if (!cov && !process.env.CLASSIC) { const es = B.budgetState(db, p, pk), rk = Object.keys(es).find(k => es[k].budget.mode === "remainder" && !/saving|isa|lisa|pension/.test((t.accounts.find(a => a.id === es[k].budget.account) || {}).kind || "")); if (rk) { cov = rk; c = {left: B.round(es[rk].left + (es[rk].absorbed || 0)), carryOut: 0}; } }
    if (cov) {
      Object.keys(out).filter(k => k !== cov && out[k].over > 0.004).sort((a, b) => out[b].over - out[a].over).forEach(k => { const take = B.round(Math.min(out[k].over, Math.max(0, c.left))); if (take > 0.004) { out[k].over = B.round(out[k].over - take); out[k].left = B.round(out[k].left + take); out[k].covered = take; c.left = B.round(c.left - take); c.absorbed = B.round((c.absorbed || 0) + take); } });
      if (c.absorbed) c.carryOut = B.round(Math.min(c.carryOut, Math.max(0, c.left)));
    }
    prev = out;
  });
  return out;
}

// a payment: mostly from the budget's own pot, sometimes from Main or on Flex (Ethan), sometimes split half each
function spend(p, day, only) {
  const b = only || pick(spendBudgets(p, day)), size = b.mode === "weekly" ? cash(4, 70) : b.mode === "oneoff" ? cash(5, 45) : cash(2, 25);
  let acc = b.account || (p === "ethan" ? "e-main" : "s-main"), r = rnd();
  if (p === "ethan" && r < 0.12) acc = "e-flex"; else if (r < 0.2) acc = p === "ethan" ? "e-main" : "s-main";
  const x = {id: (BANK && p === "ethan" ? "bk-" : "") + id("tx"), date: day, person: p, amount: size, budget: b.id, account: acc, split: b.name === "Food" && chance(0.3) ? "half" : "", updated: tick()};
  if (BANK && p === "ethan") x.bankId = x.id;
  t.transactions.push(x); ledger[acc] = B.round(ledger[acc] - size);
  return x;
}
function refund(p, day) {
  const mine = t.transactions.filter(x => x.person === p && +x.amount > 0 && !x.refundOf && x.date < day && B.diff(x.date, day) < 40 && !t.transactions.some(r => r.refundOf === x.id));
  if (!mine.length) return;
  const o = pick(mine), part = chance(0.5) ? o.amount : B.round(o.amount * (0.2 + rnd() * 0.6));
  // (a refund lands where the money went out from, and is shared as its purchase was, as the app and the bank feed file it)
  const r = {id: (BANK && p === "ethan" ? "bk-" : "") + id("rf"), date: day, person: p, amount: -part, budget: o.budget, account: o.account, refundOf: o.id, split: o.split || "", updated: tick()};
  if (BANK && p === "ethan") r.bankId = r.id;
  t.transactions.push(r); ledger[o.account] = B.round(ledger[o.account] + part);
}

let latePay = null;
// (the feed keeps one balance row per account a day, updated at each read)
const readBank = day => { if (BANK) Object.keys(ledger).forEach(a => { if (!bankRead(a)) return; const vid = "bk-" + a + "-" + day, v = t.valuations.find(x => x.id === vid); if (v) { v.amount = ledger[a]; v.updated = tick(); } else t.valuations.push({id: vid, account: a, date: day, amount: ledger[a], updated: tick()}); }); };
let report = {latePay: 0, payDays: 0, moveDays: 0, moves: 0, txns: 0, short: 0, flexOwed: 0, covered: 0, fallbackMoves: 0};
let lastPc = {};
for (let k = 0; k < DAYS; k++) {
  const day = B.addDays(START, k);
  // plans made ahead: a budget change from a date, pay that comes a few days early
  if (chance(0.02)) { const b = pick(spendBudgets("ethan", day)); t.amounts.push({id: id("am"), item: b.id, start: B.addDays(day, 1 + Math.floor(rnd() * 20)), amount: B.round(b.amount * (0.7 + rnd() * 0.7))}); }
  if (chance(0.03)) {
    const db0 = B.load(t, day), next = B.occurrences(db0, db0.byId["e-pay"], B.addDays(day, 5), B.addDays(day, 12))[0];
    if (next && !t.exceptions.some(x => x.item === "e-pay" && x.date === next.orig)) t.exceptions.push({id: id("x"), item: "e-pay", date: next.orig, action: "move", newDate: B.addDays(next.date, -(1 + Math.floor(rnd() * 3)))});
  }
  // the day's scheduled money, from the schedules (dates from the engine, money in the ledger here)
  let db = B.load(t, day);
  if (latePay) { ledger[latePay.account] = B.round(ledger[latePay.account] + latePay.amount); t.exceptions.push({id: "x-e-pay-" + latePay.orig + "-bankpaid-ethan", item: "e-pay", date: latePay.orig, action: "paid"}); latePay = null; }
  db.income.forEach(i => B.occurrences(db, i, day, B.addDays(day, 1)).forEach(o => {
    if (i.isPay && i.person === "ethan") { report.payDays++; const ex = t.exceptions.some(x => x.item === i.id && x.date === o.orig && x.action === "amount"); if (!ex) ok("the pay rise: the pay is the amount for the month it's for", near(o.amount, payFor(o.orig)), {day, orig: o.orig, amount: o.amount}); }
    if (BANK && i.person === "ethan") { if (chance(0.3)) { latePay = {account: i.account, amount: o.amount, orig: o.orig}; report.latePay++; return; } t.exceptions.push({id: "x-" + i.id + "-" + o.orig + "-bankpaid-ethan", item: i.id, date: o.orig, action: "paid"}); }
    ledger[i.account] = B.round(ledger[i.account] + o.amount); }));
  db.transfers.forEach(tr => B.occurrences(db, tr, day, B.addDays(day, 1)).forEach(o => cashMove(tr.fromAccount, tr.toAccount, o.amount)));
  db.bills.forEach(b => B.occurrences(db, b, day, B.addDays(day, 1)).forEach(o => {
    if (b.id === "e-flexpay") {
      // the statement is everything owed the day before: paid from the Flex pot, it lowers what's owed
      const owed = flexOwed(); t.exceptions.push({id: BANK ? "x-" + b.id + "-" + o.orig + "-bank-ethan" : id("x"), item: b.id, date: o.orig, action: "amount", amount: owed}, {id: BANK ? "x-" + b.id + "-" + o.orig + "-bankpaid-ethan" : id("x"), item: b.id, date: o.orig, action: "paid"});
      ledger["e-flexpot"] = B.round(ledger["e-flexpot"] - owed); ledger["e-flex"] = B.round(ledger["e-flex"] + owed); return;
    }
    if (b.pool) return;   // a pooled bill's estimate isn't money: its real bills are
    if (b.toAccount) { if (BANK && b.person === "ethan") t.moves.push({id: "bk-" + id("ch"), date: day, person: "ethan", from: b.account, to: b.toAccount, amount: o.amount, key: "bank:" + ids, updated: tick()}); if (!o.moveId) cashMove(b.account, b.toAccount, o.amount); return; }
    if (BANK && b.person === "ethan") t.exceptions.push({id: "x-" + b.id + "-" + o.orig + "-bankpaid-ethan", item: b.id, date: o.orig, action: "paid"});
    ledger[b.account] = B.round(ledger[b.account] - o.amount);
  }));
  // --- Plan and Pots on payday: payday morning, once the pay is in and before anything is spent, what Plan says payday
  // puts into each pot that only pays for budgets (what it needs, less what's already in it) is the move Pots asks for
  // into it; and it's what Plan said for that pot the day before (planEst, below), when the moves had all been made
  ["ethan", "sophie"].forEach(p => { const dbP = B.load(t, day), per = B.periodAt(dbP, p, day); if (!per.pay || per.start !== day || per.opening) return;
    screens(p, day, "payday morning");
    const pc = B.potCheck(dbP, p, day); if (pc.waiting || pc.short > 0.004) return;
    const pl = B.planFor(dbP, p, per);
    pc.accounts.filter(r => r.role === "spend" && !r.payer && r.group === undefined && r.needs.length && r.needs.every(n => n.kind === "budget" || n.kind === "saved")).forEach(r => {
      const plan = planPut(pl, r.id), into = B.round(pc.moves.filter(m => m.to === r.id).reduce((n, m) => n + m.amount, 0) - pc.moves.filter(m => m.from === r.id).reduce((n, m) => n + m.amount, 0));
      report.planPots = (report.planPots || 0) + 1;
      ok("payday: what Plan puts into a pot is the move Pots asks for", near(plan, Math.max(0, into), 0.02), {day, p, pot: r.id, plan, pots: into, has: r.has, needs: r.needs, lines: pl.lines.filter(l => l.account === r.id)});
      const est = planEst[p + "|" + r.id + "|" + day];
      if (est !== undefined) { report.planEst = (report.planEst || 0) + 1; ok("payday: what Plan said the day before for a pot is what payday puts in", near(est, plan, 0.02), {day, p, pot: r.id, before: est, now: plan}); }
    });
  });
  // the real flat bills, paid from the bills pot (now and then from Main)
  if (chance(0.1)) { const acc = chance(0.8) ? "e-bills" : "e-main", amt = cash(25, 120); t.transactions.push({id: (BANK ? "bk-" : "") + id("fb"), bankId: BANK ? "b" + ids : "", date: day, person: "ethan", amount: amt, budget: "e-flat", account: acc, note: pick(["Octopus", "Water", "Council tax"]), updated: tick()}); ledger[acc] = B.round(ledger[acc] - amt); }
  // what the two of you spend
  ["ethan", "sophie"].forEach(p => { const n = Math.floor(rnd() * (p === "ethan" ? 4 : 2)); for (let j = 0; j < n; j++) { spend(p, day); report.txns++; } if (chance(0.04)) refund(p, day); });
  // now and then a big night out: everyday Fun goes over, and Unplanned covers it as far as it can
  if (chance(0.03)) { const x = spend("ethan", day, t.budgets.find(b => b.id === "e-fun")); const was = x.amount; x.amount = cash(60, 160); ledger[x.account] = B.round(ledger[x.account] + was - x.amount); report.sprees = (report.sprees || 0) + 1; }
  // the car: the loan from Ethan's dad lands in Main and the car is paid for from it (the rest from Main)
  if (day === CAR.day) {
    t.loans.push({id: "car", lender: "dad", borrower: "ethan", name: "Car", amount: CAR.loan, date: CAR.day, repay: CAR.repay, repayFrom: CAR.from, repayDay: "1"});
    t.transactions.push({id: (BANK ? "bk-" : "") + id("loanin"), bankId: BANK ? "b" + ids : "", date: day, person: "ethan", amount: -CAR.loan, account: "e-main", note: "Dad", updated: tick()}, {id: (BANK ? "bk-" : "") + id("car"), bankId: BANK ? "b" + ids : "", date: day, person: "ethan", amount: CAR.price, account: "e-main", note: "Car", updated: tick()});
    ledger["e-main"] = B.round(ledger["e-main"] + CAR.loan - CAR.price);
  }
  // the IOU repayment, on its day (sometimes a few days late)
  db = B.load(t, day);
  B.loans(db, "sophie", day).forEach(l => l.plan.forEach(r => { if (r.date <= day && (r.date === day ? chance(0.7) : chance(0.5))) { const amt = r.amount; t.settlements.push({id: id("st"), date: day, from: "sophie", to: "ethan", amount: amt, loan: l.id, key: r.key}); cashMove("s-main", "e-main", amt); } }));
  // the repayments to Ethan's dad, on their day (sometimes a few days late)
  { const l = t.loans.find(x => x.id === "car"); if (l) { const dbL = B.load(t, day); B.loans(dbL, "ethan", day).filter(x => x.id === "car").forEach(x => x.plan.forEach(r => { if (r.date <= day && (r.date === day ? chance(0.8) : chance(0.5))) { t.settlements.push({id: id("st"), date: day, from: "ethan", to: "dad", amount: r.amount, loan: "car", key: r.key}); ledger["e-main"] = B.round(ledger["e-main"] - r.amount); } })); } }
  // settling up split payments once a week
  if (new Date(day + "T00:00:00Z").getUTCDay() === 0) {
    db = B.load(t, day); const bt = B.between(db, "ethan", day);
    if (bt.owedToMe > 0.004) { t.settlements.push({id: id("st"), date: day, from: "sophie", to: "ethan", amount: bt.owedToMe}); cashMove("s-main", "e-main", bt.owedToMe); }
    if (bt.iOwe > 0.004) { t.settlements.push({id: id("st"), date: day, from: "ethan", to: "sophie", amount: bt.iOwe}); cashMove("e-main", "s-main", bt.iOwe); }
  }

  readBank(day);
  db = B.load(t, day);
  // the sheet records each bills month once it's over
  B.poolToFreeze(db, "ethan", day).forEach(f => t.settings.push({id: id("set"), person: "ethan", key: f.key, value: f.value}));
  db = B.load(t, day);
  // --- the Lifetime ISA: what's gone in this tax year
  { const ty = B.taxYearStart(day), mine = B.round(t.moves.filter(m => m.to === "e-lisa" && m.date >= ty && m.date <= day).reduce((n, m) => n + m.amount, 0)), L = B.lisa(db, "e-lisa", day);
    ok("LISA paid this tax year is what went in", near(L.paidThisYear, mine), {day, engine: L.paidThisYear, mine});
    ok("LISA bonus is 25% of what went in, up to £1,000", near(L.bonusThisYear, B.round(Math.min(1000, mine * 0.25))), {day, bonus: L.bonusThisYear, mine});
    ok("no more than £4,000 goes into the LISA in a tax year", mine <= 4000.005, {day, mine, ty});
    ok("LISA allowance left", near(L.allowanceLeft, B.round(Math.max(0, 4000 - mine))), {day, left: L.allowanceLeft, mine}); }
  // --- money is conserved: Budgie's balances are the ledger
  const bal = B.balances(db, day);
  Object.keys(ledger).forEach(a => ok("balance matches the ledger: " + a, near(bal[a], ledger[a]), {day, account: a, budgie: bal[a], ledger: ledger[a]}));
  // --- budgets
  ["ethan", "sophie"].forEach(p => {
    const per = B.periodAt(db, p, day), st = B.budgetState(db, p, per), mine = myBudgets(db, p, per);
    Object.keys(mine).forEach(bid => {
      const s = st[bid], m = mine[bid];
      if (!s) { ok("budget state exists", false, {day, bid}); return; }
      if (s.covered) report.covered++;
      ok("spent is the sum of its payments", near(s.spent, m.spent), {day, p, bid, engine: s.spent, mine: m.spent});
      ok("amount for the pay period", near(s.amount, m.amount), {day, p, bid, per: per.start, engine: s.amount, mine: m.amount});
      ok("carried in is what the last period carried on", near(s.carryIn, m.carryIn), {day, p, bid, per: per.start, engine: s.carryIn, mine: m.carryIn});
      ok("left = amount + carried in - spent (+ covered)", near(s.left, B.round(s.amount + s.carryIn - s.spent + (s.covered || 0) - (s.absorbed || 0))) && near(s.left, m.left), {day, p, bid, s: [s.amount, s.carryIn, s.spent, s.covered, s.left], mine: m.left});
      ok("carry on within the cap", near(s.carryOut, m.carryOut), {day, p, bid, per: per.start, engine: s.carryOut, mine: m.carryOut, s: [s.amount, s.carryIn, s.spent, s.left], m: [m.amount, m.carryIn, m.spent, m.left], am: t.amounts.filter(a => a.item === bid)});
    });
  });
  // --- between the two of you, worked out here: half of each split payment (refunds the same way back), Sophie's £450 of
  // the rent against her rent share once each calendar month is over, half the flat bills' estimate then too, each flat bills month's half of what it came to
  // against half the estimate once it's over, less what's been settled
  {
    const ms = day.slice(0, 8) + "01"; let owed = 0;
    t.transactions.forEach(x => { if (x.date > day) return; const o = x.refundOf ? t.transactions.find(z => z.id === x.refundOf) : x; if (!o.split) return; const h = Math.sign(x.amount) * B.round(Math.abs(x.amount) / 2); owed += x.person === "ethan" ? h : -h; });
    db.bills.filter(b => b.id === "e-rent").forEach(b => B.occurrences(db, b, START, B.addDays(ms, 10)).forEach(o => { if ((o.sched || o.date) < ms) owed += 450; }));
    // (the flat bills' estimate is a shared bill too: half of it once its calendar month is over; the bills month then
    // settles the difference)
    db.bills.filter(b => b.id === "e-flat").forEach(b => B.occurrences(db, b, START, B.addDays(ms, 10)).forEach(o => { if ((o.sched || o.date) < ms) owed += B.round(o.amount / 2); }));
    db.transfers.forEach(tr => B.occurrences(db, tr, START, ms).forEach(o => { owed -= o.amount; }));
    B.poolMonths(db, db.byId["e-flat"], "2000-01-01", B.addDays(day, 1)).forEach(m => { if (m.next > day || !B.poolCounts(db, m)) return; const act = B.round(t.transactions.filter(x => x.budget === "e-flat" && x.date >= m.start && x.date < m.next).reduce((n, x) => n + x.amount, 0)); owed += B.round(act / 2) - B.round(m.estimate / 2); });
    t.settlements.forEach(x => { if (x.loan || x.date > day) return; owed += x.from === "ethan" ? x.amount : -x.amount; });
    const bt = B.between(db, "ethan", day), bs = B.between(db, "sophie", day);
    ok("between you two is what the payments, bills and settling up say", near(bt.net, B.round(owed), 0.02), {day, engine: bt.net, mine: B.round(owed)});
    ok("and the two phones agree", near(bt.net, -bs.net), {day, ethan: bt.net, sophie: bs.net});
  }
  // --- two phones: each one, working only on what it's sent, says what the whole sheet says about its owner (what's owed
  // between you, balances, budgets, what's left to spend, the IOU and the moves Pots asks for)
  if (new Date(day + "T00:00:00Z").getUTCDay() === 3 || ["ethan", "sophie"].some(p => { const pp = B.periodAt(db, p, day); return pp.pay && pp.start === day; })) ["ethan", "sophie"].forEach(p => {
    const v = B.load(viewOf(p), day), mineOf = d => { const per = B.periodAt(d, p, day), st = B.budgetState(d, p, per), bal = B.balances(d, day), pc = B.potCheck(d, p, day), T = B.today(d, p, day);
      return {owed: B.between(d, p, day).net, per: per.start + ">" + per.next, bal: own[p].map(a => B.round(bal[a] || 0)), budgets: Object.keys(st).sort().map(k => [k, st[k].spent, st[k].left]),
        tiles: T.tiles.map(x => [x.name, x.left, x.notThere || 0]), loans: B.loans(d, p, day).map(l => [l.id, l.left, l.plan.length]), moves: pc.waiting ? "waiting" : pc.moves.map(m => [m.from, m.to, m.amount]), short: pc.short || 0}; };
    const a = mineOf(v), b = mineOf(db);
    Object.keys(b).forEach(k => ok("two phones: " + p + "'s phone says what the whole sheet says: " + k, JSON.stringify(a[k]) === JSON.stringify(b[k]), {day, p, phone: a[k], sheet: b[k]}));
  });
  // --- budgets on and off: the ones the engine has for each pay period are the ones on by their dates
  ["ethan", "sophie"].forEach(p => { const per = B.periodAt(db, p, day), on = t.budgets.filter(b => b.person === p && onIn(b, per)).map(b => b.id).sort(), eng = B.budgetsOf(db, p, per).map(b => b.id).sort();
    ok("the budgets on in a pay period are the ones on by their dates", JSON.stringify(on) === JSON.stringify(eng), {day, p, mine: on, engine: eng});
    const pc = B.potCheck(db, p, day), ended = t.budgets.filter(b => b.person === p && !onIn(b, per)).map(b => b.id);
    ok("a budget that's ended (or not started) isn't kept in any pot", pc.accounts.every(r => r.needs.every(n => ended.indexOf(n.item) < 0)), {day, p, ended, needs: pc.accounts.map(r => r.needs.filter(n => ended.indexOf(n.item) >= 0))});
    ok("and isn't on Home", B.today(db, p, day).tiles.every(x => ended.indexOf(x.id) < 0), {day, p, ended}); });
  // --- the car loan from Ethan's dad: paid back + still owed = what was lent; the repayments still to come are the
  // schedule's, less what's been paid (earliest first); and the pot check keeps in Main what's due before payday
  { const l = B.loans(db, "ethan", day).find(x => x.id === "car");
    if (l) {
      const paid = B.round(t.settlements.filter(x => x.loan === "car").reduce((n, x) => n + x.amount, 0));
      ok("car loan: paid + left = what was lent", near(l.paid, paid) && near(l.paid + l.left, CAR.loan), {day, l: [l.paid, l.left], paid});
      let credit = paid; const mine = carSchedule.map(r => { const c = Math.min(r.amount, credit); credit = B.round(credit - c); return {date: r.date, left: B.round(r.amount - c)}; }).filter(r => r.left > 0.004);
      ok("car loan: the repayments still to come are the schedule's", JSON.stringify(mine.map(r => [r.date, r.left])) === JSON.stringify(l.plan.map(r => [r.date, r.amount])), {day, mine, engine: l.plan});
      const per = B.periodAt(db, "ethan", day), pc = B.potCheck(db, "ethan", day);
      if (!pc.waiting) { const want = B.round(mine.filter(r => r.date < per.next).reduce((n, r) => n + r.left, 0)), got = B.round(pc.accounts.find(r => r.id === "e-main").needs.filter(n => n.item === "car").reduce((n, x) => n + x.amount, 0));
        ok("car loan: Main keeps what's due to Ethan's dad before payday", near(want, got), {day, want, got, per: per.start + ">" + per.next}); }
    } }
  // --- the IOU
  B.loans(db, "ethan", day).forEach(l => {
    const paid = B.round(t.settlements.filter(x => x.loan === l.id && x.date <= day).reduce((n, x) => n + x.amount, 0));
    ok("IOU paid + left = total", near(l.paid + l.left, l.amount) && l.left > -0.005 && near(l.paid, paid), {day, l: [l.paid, l.left, l.amount], paid});
    // what's still to pay, payment by payment, adds up to what's left, the last one smaller
    const rest = B.round(l.plan.reduce((n, r) => n + r.amount, 0));
    ok("IOU: the payments still to come add up to what's left", near(rest, l.left), {day, rest, left: l.left, plan: l.plan});
  });
  // --- the monthly check: with the bank reading Ethan's accounts, the pay month just ended has no difference to look into
  // in any of them (everything the ledger moved is something Budgie knows about, the rent share from Sophie included)
  if (BANK) { const perE = B.periodAt(db, "ethan", day); if (perE.pay && perE.start === day) { const pv = B.prevPeriod(db, "ethan", perE); if (pv.start > START) B.reconcile(db, "ethan", B.addDays(pv.next, -1), pv).accounts.forEach(a => { if (bankRead(a.id) && a.difference !== undefined) ok("the monthly check finds no difference in an account the bank reads", Math.abs(a.difference) < 0.011, {day, account: a.id, period: pv.start, difference: a.difference, expected: a.expected, open: a.open, close: a.close}); }); } }
  // --- the pot check and its moves, for each of you
  ["ethan", "sophie"].forEach(p => {
    const per = B.periodAt(db, p, day), pc = B.potCheck(db, p, day);
    if (pc.waiting) return;
    const main = B.mainOf(db, p), has = {}; pc.accounts.forEach(r => has[r.id] = r.has);
    // a move from a pot never takes more than it has; Main never pays out more than it has and gets
    let mainAfter = has[main];
    pc.moves.forEach(m => { if (m.from !== main) ok("a move from a pot never takes more than it has", m.amount <= has[m.from] + 0.005, {day, p, m, has: has[m.from]}); mainAfter += m.from === main ? -m.amount : m.amount; });
    ok("moves never overdraw Main", mainAfter > Math.min(0, has[main]) - 0.005, {day, p, mainAfter: B.round(mainAfter), short: pc.short, moves: pc.moves.map(m => [m.from, m.to, m.amount])});
    // do them: always on payday, some days straight away, else later
    const doIt = (per.pay && per.start === day) || chance(0.35);
    if (!doIt || !pc.moves.length) return;
    report.moveDays++;
    const viaBank = BANK && p === "ethan";
    pc.moves.forEach((m, i) => { t.moves.push(viaBank ? {id: "bk-" + id("mv"), date: day, person: p, from: m.from, to: m.to, amount: m.amount, key: "bank:" + ids, updated: tick()} : {id: id("mv"), date: day, person: p, from: m.from, to: m.to, amount: m.amount, key: "check:" + day + ":" + m.from + ":" + m.to, batch: "b" + ids}); cashMove(m.from, m.to, m.amount); report.moves++; });
    if (viaBank) readBank(day);
    const db2 = B.load(t, day), pc2 = B.potCheck(db2, p, day);
    ok("after the moves, no more moves are asked for", pc2.moves.length === 0, {day, p, before: pc.moves.map(m => [m.from, m.to, m.amount]), after: pc2.moves.map(m => [m.from, m.to, m.amount, m.why.map(w => w.what).join("; ")])});
    pc2.accounts.forEach(r => { if (r.needs.some(n => n.kind === "budget") && r.role !== "main") ok("a pot that pays for a budget has what's left of it after the moves, or the shortfall is said", r.has >= B.round(r.needs.filter(n => n.kind === "budget").reduce((x, n) => x + n.amount, 0)) - 1 || pc2.short > 0, {day, p, id: r.id, role: r.role, has: r.has, needs: r.needs}); });
    pc2.accounts.forEach(r => { if (r.role === "spend" || r.role === "bills" || r.payer) ok("after the moves every pot covers what it needs, or the shortfall is said", r.status !== "short" || pc2.short > 0, {day, p, id: r.id, has: r.has, need: r.need, short: pc2.short}); });
    if (pc2.short) report.short++;
    // with every pot holding what it needs, what Home says is left to spend is all really there
    if (!pc2.short && !pc2.moves.length) B.today(db2, p, day).tiles.forEach(x => ok("after the moves, what's left to spend is really there", !(x.notThere > 0.01), {day, p, tile: x.name, left: x.left, notThere: x.notThere, planLeft: x.planLeft}));
    if (pc.moves.some(m => m.from === B.fallbackOf(db, p))) report.fallbackMoves++;
    if (p === "ethan" && flexOwed() > 0) report.flexOwed++;
    if (p === "ethan" && !pc2.short) { const fp = pc2.accounts.find(r => r.id === "e-flexpot"); ok("the Flex pot holds what's owed on Flex", near(fp.has, flexOwed(), 1.001), {day, flexPot: fp.has, owed: flexOwed(), needs: fp.needs}); }
  });
  // (the day before payday, with every move made: what Plan says the next payday puts into each pot, for the check above.
  // Only for a pot whose budgets carry over all that's left in them: what a budget that doesn't carry has left can still
  // be spent until payday, so Plan keeps it, and on payday it's free)
  ["ethan", "sophie"].forEach(p => { const dbE = B.load(t, day), per = B.periodAt(dbE, p, day); if (per.next !== B.addDays(day, 1)) return;
    const pc = B.potCheck(dbE, p, day); if (pc.waiting || pc.moves.length || pc.short > 0.004) return;
    const nx = B.nextPeriod(dbE, p, per); if (!nx.pay) return;
    const pl = B.planFor(dbE, p, nx), st = B.budgetState(dbE, p, per);
    pc.accounts.forEach(r => { if (Object.keys(st).some(id => { const x = st[id], b = x.budget; return b && (b.account === r.id) && b.mode !== "saving" && x.left > (x.carryOut || 0) + 0.005; })) return; planEst[p + "|" + r.id + "|" + nx.start] = planPut(pl, r.id); });
  });
  ["ethan", "sophie"].forEach(p => { if (nearPayday(p, day)) screens(p, day, "end of the day"); });
  if (k % 60 === 0) process.stderr.write(day + " ");
}
process.stderr.write("\n");
const names = Object.keys(fails);
console.log(JSON.stringify(report));
console.log("seed " + SEED + ", " + DAYS + " days, " + report.txns + " payments, " + report.moves + " moves on " + report.moveDays + " days, " + checks + " checks");
names.forEach(n => console.log("FAIL x" + fails[n] + ": " + n + "\n   first: " + JSON.stringify(examples[n]).slice(0, 1500)));
if (names.length) process.exit(1); else console.log("All simulation invariants held.");
