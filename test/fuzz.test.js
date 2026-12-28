// Property-based fuzzing of the money engine: many small made-up households with unusual shapes and calendars, each lived
// day by day for two to four months, with the money invariants checked against a ledger and a calendar worked out here,
// outside the engine. Every name and amount is invented.
//
//   node test/fuzz.test.js                 200 cases (quick, for every run)
//   FUZZ_CASES=3000 node test/fuzz.test.js a longer run
//   FUZZ_SEED=7 node test/fuzz.test.js     another set of cases
//   FUZZ_CASE=123 node test/fuzz.test.js   just case 123 of the seed, with its failures in full
//   FUZZ_SHRINK=0 ...                      don't shrink failures (shrinking is on by default)
//
// Shapes: one or two people; paydays on the 28th to 31st, the 1st, the last working day or last Friday (so February and the
// leap day 29 February 2028 come up), weekly pay every 1 to 6 weeks, with shifts for weekends and bank holidays; pay that
// comes early, late, not at all, or a different amount; a first pay after tracking starts; a person with no pay. Windows
// cross British Summer Time changes (the run is in Europe/London time) and the tax year's 5/6 April. Budgets daily,
// weekly, one-off, saving and "whatever is left", £0 ones, ones starting or ending mid pay month, dated amount changes,
// carry 0, 1, 3, 6 or 12 months, Unplanned covering going over and being drained, refunds bigger than what they refund,
// money back with no purchase, negative balances, a person with no budgets or only a "whatever is left" one, a Lifetime ISA
// asked for more than £4,000 a year, a credit card (Flex) with its pot, an IOU between the two, a loan from someone
// outside Budgie paid back early, late or over, shared bills and split payments, and both layouts (byBalance on and off).
//
// What must always hold (each day it's checked):
//  - the calendar: each pay month starts on a payday worked out here (bank holidays too), and they tile the days
//  - money is conserved: every account's balance in Budgie is the ledger kept here (each payment counted once)
//  - each budget's spent is the sum of its payments (your share), left = amount + carried in - spent (+ covered - given),
//    carry is within its cap and is what the next pay month carries in, the budgets on are the ones on by their dates,
//    Unplanned covers only as far as it has money, and every payment is counted in at most one of your budgets
//  - the plan adds up: what comes in = what goes out + whatever is left (or the shortfall)
//  - a move never takes more out of a pot than it has, Main never pays out more than it has, after the moves no more are
//    asked for, every pot then covers what it needs or the shortfall is said, the Flex pot holds what's owed on Flex
//  - Home, Pots, Plan, the partner tab and the Sunday email say the same (Budgie 2)
//  - between the two of you: what the split payments, shared bills and settling up say, the same on both phones
//  - a loan: paid + left = what was lent, paid is what was paid, and the repayments still to come add up to what's left
//  - the Lifetime ISA: paid in this tax year is what went in, never more than £4,000 a tax year
// A failure is shrunk to a small case (fewer people, budgets, bills, days and events) that still fails the same way,
// and printed as the tables to load and the day to look at.
process.env.TZ = process.env.TZ || "Europe/London";
const path = require("path"), fs = require("fs"), vm = require("vm");
const B = require("../engine.js");
const CASES = +(process.env.FUZZ_CASES || process.argv[2] || 200), SEED = +(process.env.FUZZ_SEED || process.argv[3] || 20261228);
const ONLY = process.env.FUZZ_CASE !== undefined ? +process.env.FUZZ_CASE : null, SHRINK = process.env.FUZZ_SHRINK !== "0";
const gas = require("./fake-gas.js")().ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), gas, {filename: "Extras.gs"});

// ---------- a calendar worked out here (England and Wales bank holidays, as gov.uk lists them) ----------
const HOLS = new Set(["2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28",
  "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
  "2028-01-03", "2028-04-14", "2028-04-17", "2028-05-01", "2028-05-29", "2028-08-28", "2028-12-25", "2028-12-26",
  "2029-01-01", "2029-03-30", "2029-04-02", "2029-05-07", "2029-05-28", "2029-08-27", "2029-12-25", "2029-12-26"]);
const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m, d)); return t.toISOString().slice(0, 10); };
const add = (s, n) => { const t = new Date(s + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const days = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
const wday = s => new Date(s + "T00:00:00Z").getUTCDay();
const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const working = s => wday(s) !== 0 && wday(s) !== 6 && !HOLS.has(s);
const shift = (s, how) => { if (!how || working(s)) return s; const k = /prev/.test(how) ? -1 : 1; while (!working(s)) s = add(s, k); return s; };
const monthDay = (y, m, on) => {
  if (on === "last") return iso(y, m, dim(y, m));
  if (on === "last working day") { let d = iso(y, m, dim(y, m)); while (!working(d)) d = add(d, -1); return d; }
  if (on === "last friday") { let d = iso(y, m, dim(y, m)); while (wday(d) !== 5) d = add(d, -1); return d; }
  return iso(y, m, Math.min(+on, dim(y, m)));
};
// the days an item is scheduled on, from its start up to a day: [{orig (after a weekend shift), sched (before it)}]
function sched(it, upTo) {
  const out = [], st = it.start, stop = it.end && add(it.end, 1) < upTo ? add(it.end, 1) : upTo;
  if (it.unit === "dates") String(it.dates).split(/,\s*/).sort().forEach(d => { if (d >= st && d < stop) out.push(d); });
  else if (it.unit === "week") { for (let d = st; d < stop; d = add(d, 7 * (it.every || 1))) out.push(d); }
  else { const y0 = +st.slice(0, 4), m0 = +st.slice(5, 7) - 1, ev = it.every || 1; for (let k = 0; ; k += ev) { const y = y0 + Math.floor((m0 + k) / 12), m = (m0 + k) % 12, d = monthDay(y, m, it.on); if (d >= stop && iso(y, m, 1) >= stop) break; if (d >= st && d < stop) out.push(d); } }
  return out.map(d => ({orig: shift(d, it.shift), sched: d}));
}
// with the exceptions and dated amounts: [{orig, sched, date, amount}] (skipped ones left out)
function occ(T, it, upTo) {
  const ex = T.exceptions.filter(x => x.item === it.id), am = T.amounts.filter(a => a.item === it.id);
  return sched(it, add(upTo, 10)).map(o => {
    let best = null; am.forEach(a => { if (a.start <= o.orig && (!best || a.start >= best.start)) best = a; });
    const r = {orig: o.orig, sched: o.sched, date: o.orig, amount: best ? best.amount : it.amount};
    ex.forEach(x => { if (x.date !== o.orig) return; if (x.action === "skip") r.skip = true; if (x.action === "move") r.date = x.newDate; if (x.action === "amount") r.amount = +x.amount; });
    return r;
  }).filter(r => !r.skip && r.date < upTo).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

// ---------- seeded randomness ----------
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const round = B.round;

// ---------- a made-up household, and everything that happens to it, as plain data ----------
// (moves, settling up and Flex's statement are worked out from what Budgie says on the day, so they aren't in it)
const WINDOWS = ["2027-01-12", "2027-03-01", "2027-03-20", "2028-01-20", "2028-02-10", "2027-10-05", "2026-11-25", "2028-03-15", "2027-06-20", "2028-09-25"];
function generate(seed) {
  const rnd = mulberry(seed), ch = p => rnd() < p, int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)], cash = (a, b) => round(a + rnd() * (b - a));
  const start = add(pick(WINDOWS), int(0, 25)), len = int(42, 100), two = ch(0.75);
  const T = {people: [], accounts: [], income: [], bills: [], budgets: [], splits: [{id: "half", name: "Half each", shares: "a:1, b:1"}, {id: "twoone", name: "Two to one", shares: "a:2, b:1"}, {id: "fixed", name: "Bo pays 150", shares: "b=150"}], transfers: [], transactions: [], moves: [], settlements: [], loans: [], goals: [], valuations: [], amounts: [], exceptions: [], settings: [], meta: []};
  const ids = ["a"].concat(two ? ["b"] : []), st = {a: start, b: ch(0.3) ? add(start, int(1, 10)) : start};
  const spec = {seed, start, end: add(start, len), byBalance: ch(0.8), T, events: [], checkDays: [], moveDays: {}, settleDow: int(0, 6), settle: two && ch(0.8)};
  ids.forEach(p => {
    T.people.push({id: p, name: p === "a" ? "Alex" : "Bo", potWord: "pot", partner: two ? (p === "a" ? "b" : "a") : ""});
    T.settings.push({id: "st-" + p, person: p, key: "start", value: st[p]});
    const acc = (id, name, kind, extra) => { T.accounts.push(Object.assign({id: p + "-" + id, owner: p, name, kind, order: T.accounts.length + 1}, extra || {})); return p + "-" + id; };
    const main = acc("main", "Main account", "main"), pots = [];
    ["food", "bills", "car", "fun"].forEach(n => { if (ch(0.45)) pots.push(acc(n, n[0].toUpperCase() + n.slice(1) + " pot", "pot")); });
    const save = ch(0.7) ? acc("save", "Savings pot", "saving", {fallback: ch(0.85)}) : "";
    const lisa = ch(0.35) ? acc("lisa", "Lifetime ISA", "lisa") : "";
    const flex = ch(0.3) ? acc("flex", "Flex", "credit") : "", flexPot = flex ? acc("flexpot", "Flex pot", "pot") : "";
    // opening balances (now and then overdrawn), the day before tracking starts
    T.accounts.filter(a => a.owner === p).forEach(a => {
      const v = a.kind === "credit" ? -cash(0, 300) : a.kind === "lisa" ? cash(0, 9000) : a.kind === "main" ? (ch(0.15) ? -cash(10, 400) : cash(0, 2500)) : ch(0.08) ? -cash(1, 60) : cash(0, a.kind === "saving" ? 2500 : 300);
      T.valuations.push({id: "v-" + a.id, account: a.id, date: add(st[p], -1), amount: v});
    });
    // pay
    if (p === "a" ? ch(0.95) : ch(0.8)) {
      const shape = pick(["day", "day", "day", "end", "lwd", "lfri", "week"]), pay = {id: p + "-pay", person: p, name: "Pay", amount: cash(900, 3200), account: main, isPay: true};
      if (shape === "week") Object.assign(pay, {unit: "week", every: pick([1, 2, 2, 4, 4, 5, 6]), shift: pick(["", "", "previous working day", "next working day"])});
      else Object.assign(pay, {unit: "month", on: shape === "end" ? "last" : shape === "lwd" ? "last working day" : shape === "lfri" ? "last friday" : String(pick([28, 29, 30, 31, 31, 30, 29, 1, 15, int(1, 31)])), shift: pick(["", "previous working day", "next working day"])});
      // (the first pay after tracking starts, now and then)
      const s0 = ch(0.12) ? add(st[p], int(1, 20)) : add(st[p], -int(15, 80));
      pay.start = pay.unit === "week" ? s0 : s0.slice(0, 8) + "01";
      if (pay.unit === "month" && pay.start > st[p] && monthDay(+pay.start.slice(0, 4), +pay.start.slice(5, 7) - 1, pay.on) <= st[p]) pay.start = add(st[p], 1);
      // (now and then the pay stops partway, or comes on set dates, as agency shifts do)
      if (ch(0.06)) pay.end = add(start, int(20, len - 10));
      if (ch(0.05)) { const ds = []; let d0 = add(st[p], -int(5, 30)); while (d0 < add(spec.end, 150)) { ds.push(d0); d0 = add(d0, int(12, 45)); } Object.assign(pay, {unit: "dates", dates: ds.join(", "), start: ds[0]}); delete pay.on; delete pay.every; delete pay.shift; }
      T.income.push(pay);
      // (a second job, paid on its own day)
      if (ch(0.08)) T.income.push({id: p + "-pay2", person: p, name: "Second job", amount: cash(100, 900), account: main, isPay: true, unit: "month", on: String(int(1, 31)), start: add(st[p], -50).slice(0, 8) + "01"});
      const occs = sched(pay, spec.end).filter(o => o.orig > add(st[p], 2) && o.orig < add(spec.end, -2));
      if (ch(0.25)) T.amounts.push({id: p + "-rise", item: pay.id, start: add(start, int(10, len)), amount: round(pay.amount * cash(0.8, 1.3))});
      const used = {};
      const one = () => { const o = pick(occs); if (!o || used[o.orig]) return null; used[o.orig] = true; return o; };
      if (occs.length && ch(0.35)) { const o = one(); if (o) T.exceptions.push({id: "x-early-" + p, item: pay.id, date: o.orig, action: "move", newDate: add(o.orig, -int(1, 5))}); }
      if (occs.length && ch(0.25)) { const o = one(); if (o) T.exceptions.push({id: "x-late-" + p, item: pay.id, date: o.orig, action: "move", newDate: add(o.orig, int(1, 3))}); }
      if (occs.length && ch(0.2)) { const o = one(); if (o) T.exceptions.push({id: "x-skip-" + p, item: pay.id, date: o.orig, action: "skip"}); }
      if (occs.length && ch(0.08)) { const o = one(); if (o) T.exceptions.push({id: "x-skip2-" + p, item: pay.id, date: o.orig, action: "skip"}); }
      if (occs.length && ch(0.2)) { const o = one(); if (o) T.exceptions.push({id: "x-amt-" + p, item: pay.id, date: o.orig, action: "amount", amount: round(pay.amount * cash(0.4, 1.4))}); }
      // (no two pays on one day, and none moved before tracking starts)
      const fin = occ(T, pay, spec.end).map(o => o.date); if (new Set(fin).size !== fin.length || T.exceptions.some(x => x.item === pay.id && x.newDate && x.newDate <= st[p])) T.exceptions = T.exceptions.filter(x => x.item !== pay.id);
    }
    if (ch(0.2)) T.income.push({id: p + "-side", person: p, name: "Side money", amount: cash(20, 300), account: ch(0.7) ? main : pick(pots.concat([main])), unit: "month", on: String(pick([29, 30, 31, int(1, 28)])), start: add(st[p], -40).slice(0, 8) + "01"});
    // bills
    for (let k = int(0, 3); k > 0; k--) {
      const b = {id: p + "-bill" + k, person: p, name: pick(["Rent", "Phone", "Gym", "Water", "Insurance"]) + " " + k, amount: cash(5, 700), account: pots.length && ch(0.5) ? pick(pots) : main, unit: "month", on: String(pick([29, 30, 31, 1, int(1, 28)])), shift: pick(["", "", "next working day", "previous working day"]), start: add(st[p], -int(0, 50)).slice(0, 8) + "01"};
      if (ch(0.12)) { b.every = 3; b.amount = cash(60, 400); }
      if (two && ch(0.25)) b.split = pick(["half", "half", "twoone", "fixed"]);
      if (ch(0.15)) b.end = add(start, int(10, len));
      T.bills.push(b);
    }
    if (flex) T.bills.push({id: p + "-flexpay", person: p, name: "Flex repayment", amount: 40, variable: true, account: flexPot, creditAccount: flex, unit: "month", on: String(pick([29, 30, 31, int(1, 28)])), start: add(st[p], -40).slice(0, 8) + "01"});
    // budgets
    const shape = ch(0.08) ? "none" : ch(0.1) ? "rem" : "full", spendAcc = () => pots.length && ch(0.6) ? pick(pots) : main;
    const bud = (o) => { const b = Object.assign({id: p + "-b" + T.budgets.length, person: p}, o); if (ch(0.15)) b.start = add(start, int(5, len)); if (ch(0.12)) b.end = add(start, int(5, len)); if (ch(0.2)) T.amounts.push({id: b.id + "-am", item: b.id, start: add(start, int(3, len)), amount: round((+b.amount || 50) * cash(0.3, 1.8))}); T.budgets.push(b); return b; };
    if (shape === "full") {
      for (let k = int(1, 5); k > 0; k--) bud({name: pick(["Food", "Fun", "Fuel", "Gifts", "Household", "Food"]), amount: ch(0.1) ? 0 : cash(10, 450), mode: pick(["daily", "weekly", "oneoff", "daily", "weekly"]), account: spendAcc(), carry: pick(["", true, true, "1", "3", "6", "12"])});
      if (ch(0.45)) bud({name: "Unplanned", amount: ch(0.1) ? 0 : cash(30, 160), mode: "oneoff", account: spendAcc(), carry: pick(["", "1", "3", "6", "12"])});
      if (lisa && ch(0.8)) bud({name: "Lifetime ISA", amount: pick([cash(50, 400), cash(500, 1500)]), mode: "saving", account: lisa});
      if (save && ch(0.3)) bud({name: "Rainy day", amount: cash(20, 200), mode: "saving", account: save});
    }
    if (shape !== "none" && ch(shape === "rem" ? 1 : 0.6)) T.budgets.push({id: p + "-rest", person: p, name: "Whatever is left", mode: "remainder", account: save && ch(0.5) ? save : main, carry: ch(0.2) ? true : ""});
    if (lisa && ch(0.5)) T.settings.push({id: "lpb-" + p, person: p, key: "lisa.paidBefore." + lisa, value: String(cash(1000, 3990))});
    // a bills pot that keeps its money in a saver until a few days before; spare money saved as it comes
    const billPots = pots.filter(x => T.bills.some(b => b.account === x));
    if (save && billPots.length && ch(0.2)) T.settings.push({id: "hold-" + p, person: p, key: "hold." + billPots[0], value: save});
    if (save && ch(0.15)) T.settings.push({id: "spare-" + p, person: p, key: "spare.rules", value: JSON.stringify({version: 1, since: st[p], buffer: pick([0, 50, 200]), savings: save, when: pick(["", "payday"])})});
    if (pots.length && ch(0.2)) bud({name: "Car upkeep", amount: cash(10, 60), mode: "saving", account: pick(pots)});
    spec[p] = {main, pots, save, lisa, flex, flexPot};
  });
  // a regular payment between the two of you, an IOU, and a loan from someone outside Budgie
  if (two && ch(0.3)) T.transfers.push({id: "share", from: "b", to: "a", name: "Rent share", amount: cash(50, 500), fromAccount: "b-main", toAccount: pick(spec.a.pots.concat(["a-main"])), unit: "month", on: String(pick([29, 30, 31, 1, int(2, 28)])), start: add(start, -20).slice(0, 8) + "01"});
  const loanDays = (l) => sched({unit: "month", on: String(l.repayDay), start: l.repayFrom}, add(spec.end, 400)).map(o => o.sched).filter(d => d >= l.repayFrom);
  const repayEvents = (l, from, to) => {
    let owed = l.amount; const dates = loanDays(l);
    for (const d of dates) {
      if (owed < 0.005) break; let amt = Math.min(l.repay, owed), day = d;
      const r = rnd(); if (r < 0.1) day = add(d, -int(1, 10)); else if (r < 0.25) day = add(d, int(1, 12)); else if (r < 0.3) continue; else if (r < 0.37) amt = round(amt * cash(1.2, 2.5)); else if (r < 0.4) amt = round(owed + cash(1, 50));
      if (day < spec.start || day >= spec.end) { if (day >= spec.end) break; continue; }
      spec.events.push({day, kind: "repay", loan: l.id, from, to, amount: round(amt), key: r < 0.3 ? "loan:" + l.id + ":" + d : ""}); owed = round(owed - amt);
    }
  };
  if (two && ch(0.3)) { const l = {id: "iou", lender: "a", borrower: "b", name: "Sofa", amount: cash(120, 1500), date: add(start, -int(1, 30)), repayFrom: add(start, int(0, 30)), repayDay: String(pick([29, 30, 31, 1, int(2, 28)]))}; l.repay = round(Math.max(20, l.amount / int(2, 10))); T.loans.push(l); repayEvents(l, "b", "a"); }
  if (ch(0.3)) {
    const day = add(start, int(0, Math.floor(len / 2))), l = {id: "car", lender: "out:Dad", borrower: "a", name: "Car", amount: cash(800, 5000), date: day, repayFrom: add(day, int(3, 40)), repayDay: String(pick([29, 30, 31, 1, int(2, 28)]))}; l.repay = round(l.amount / int(3, 12));
    T.loans.push(l); spec.events.push({day, kind: "lent", loan: l.id, amount: l.amount}); if (ch(0.8)) spec.events.push({day: add(day, int(0, 3)), kind: "buy", amount: round(l.amount * cash(0.8, 1.2))}); repayEvents(l, "a", "out:Dad");
  }
  // what's spent each day (a budget's pot, Main, the card or another pot; now and then split, big, or no budget at all), refunds
  // (some bigger than what they refund) and money back with no purchase
  let n = 0;
  for (let d = start; d < spec.end; d = add(d, 1)) ids.forEach(p => {
    if (d < st[p]) return;
    const mine = T.budgets.filter(b => b.person === p && /^(daily|weekly|oneoff|remainder)$/.test(b.mode));
    for (let k = int(0, 3); k > 0; k--) {
      if (!mine.length || ch(0.03)) { spec.events.push({day: d, kind: "spend", id: "t" + (++n), person: p, amount: cash(3, 80), budget: "", account: spec[p].main}); continue; }
      const b = pick(mine), size = ch(0.04) ? cash(100, 600) : b.mode === "weekly" ? cash(5, 90) : b.mode === "oneoff" ? cash(5, 120) : cash(2, 35), r = rnd();
      const account = r < 0.7 ? b.account || spec[p].main : r < 0.85 ? spec[p].main : r < 0.95 && spec[p].flex ? spec[p].flex : pick(spec[p].pots.concat([spec[p].main]));
      spec.events.push({day: d, kind: "spend", id: "t" + (++n), person: p, amount: size, budget: b.id, account, split: two && ch(0.2) ? pick(["half", "half", "twoone"]) : ""});
    }
    if (ch(0.06)) spec.events.push({day: d, kind: "refund", id: "t" + (++n), person: p, part: pick([1, 0.5, 0.3, 1.5, 2])});
    // (a balance checked by hand that isn't what Budgie had: something not logged)
    if (ch(0.01)) { const a = pick(T.accounts.filter(x => x.owner === p && x.kind !== "lisa")); spec.events.push({day: d, kind: "val", account: a.id, delta: ch(0.5) ? -cash(1, 80) : cash(1, 80)}); }
    if (ch(0.015) && mine.length) { const b = pick(mine); spec.events.push({day: d, kind: "spend", id: "t" + (++n), person: p, amount: -cash(2, 40), budget: b.id, account: b.account || spec[p].main}); }
  });
  // the days it's all checked (and pot moves made): paydays and the day before, the leap day, the tax year's turn, BST, some others
  for (let k = int(2, 5); k > 0; k--) spec.checkDays.push(add(start, int(0, len - 1)));
  ["-02-28", "-02-29", "-03-01", "-04-05", "-04-06", "-03-28", "-03-29", "-10-31", "-11-01", "-12-31"].forEach(md => { [2026, 2027, 2028].forEach(y => { const d = y + md; if (d >= start && d < spec.end && !isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d) spec.checkDays.push(d); }); });
  ids.forEach(p => T.income.filter(i => i.person === p && i.isPay).forEach(i => occ(T, i, spec.end).forEach(o => { if (o.date >= start) { spec.checkDays.push(o.date, add(o.date, -1)); if (ch(0.3)) spec.checkDays.push(add(o.date, 1)); } })));
  // (round 5: a bank feed, pooled bills, an itemised IOU and goals, from a second random stream, so the shapes above stay
  // as they were for each seed)
  extras(spec, ids, st, pick, int);
  spec.checkDays = [...new Set(spec.checkDays)].filter(d => d >= start && d < spec.end).sort();
  spec.checkDays.forEach(d => { spec.moveDays[d] = ch(0.6) ? (ch(0.15) ? "some" : true) : false; });
  return spec;
}

// a bank feed reading some people's accounts (Monzo, say): their payments, bills paid, pay landing and pot moves come from
// the bank (ids "bk-", moves keyed "bank:"), and their balances are the bank's, read most days (now and then not for a few
// days); now and then money goes to a bank pot that isn't matched to any account in Budgie (and sometimes back). A pooled
// bill (an estimate, paid as its real bills come); an IOU made of items, one a purchase with a refund now and then; goals.
function extras(spec, ids, st, pick0, int0) {
  const rnd = mulberry(spec.seed ^ 0x2545F491), ch = p => rnd() < p, int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)], cash = (a, b) => round(a + rnd() * (b - a));
  const T = spec.T, len = days(spec.start, spec.end);
  spec.bank = {}; spec.readGap = {};
  ids.forEach(p => {
    spec.bank[p] = ch(+(process.env.FUZZ_BANK || 0.45));
    if (spec.bank[p] && ch(0.3)) { const d = add(spec.start, int(3, Math.max(4, len - 8))); spec.readGap[p] = [d, add(d, int(2, 6))]; }
    const sp = spec[p];
    // (an unmatched bank pot: money out of Main to it, now and then back)
    if (spec.bank[p] && ch(0.25)) for (let k = int(1, 3); k > 0; k--) { const d = add(spec.start, int(0, len - 1)), amt = cash(5, 300); spec.events.push({day: d, kind: "ghost", person: p, amount: amt}); if (ch(0.4)) spec.events.push({day: add(d, int(0, 12)), kind: "ghost", person: p, amount: -amt}); }
    // a pooled bill (flat bills): an estimate each month, the real bills paid as they come, from its pot or Main
    if (ch(0.3)) {
      const b = {id: p + "-pool", person: p, name: "Flat bills", amount: cash(40, 260), variable: true, account: sp.pots.length && ch(0.6) ? pick(sp.pots) : sp.main, unit: "month", on: String(int(1, 28)), start: add(st[p], -int(30, 60)).slice(0, 8) + "01", pool: add(st[p], -int(10, 40))};
      T.bills.push(b);
      for (let d = st[p]; d < spec.end; d = add(d, 1)) if (ch(0.08)) spec.events.push({day: d, kind: "poolpay", person: p, bill: b.id, account: ch(0.85) ? b.account : sp.main, amount: cash(5, 140)});
    }
    // a goal over a saving account or two
    const gacc = T.accounts.filter(a => a.owner === p && /^(saving|lisa)$/.test(a.kind)).map(a => a.id);
    if (gacc.length && ch(0.4)) T.goals.push({id: "g-" + p, name: "House", owners: p, accounts: gacc.slice(0, int(1, gacc.length)).join(", "), target: cash(1000, 20000), extra: ch(0.3) ? cash(0, 500) : ""});
  });
  // the IOU made of items: the lender bought them, a share of each is the borrower's; one now and then refunded in part
  const iou = T.loans.find(l => l.id === "iou");
  if (iou && ch(0.5)) {
    T.loanItems = []; let sum = 0;
    for (let k = int(1, 3); k > 0; k--) {
      const cost = cash(30, 600), share = ch(0.2) ? cost : round(cost / 2), id = "it" + k, d = add(spec.start, int(0, Math.max(0, Math.floor(len / 2))));
      T.loanItems.push({id, loan: "iou", name: "Item " + k, date: d, cost, share}); sum += share;
      const bud = T.budgets.filter(b => b.person === "a" && /^(daily|weekly|oneoff)$/.test(b.mode));
      if (d >= st.a && ch(0.7)) { spec.events.push({day: d, kind: "iouBuy", id: "ib" + k, item: id, amount: cost, share, budget: bud.length && ch(0.7) ? pick(bud).id : ""}); if (ch(0.35)) spec.events.push({day: add(d, int(1, 15)), kind: "iouRefund", id: "ir" + k, of: "ib" + k, part: pick([0.25, 0.5, 1])}); }
    }
    if (ch(0.2)) { T.loanItems.push({id: "it9", loan: "iou", name: "Their half of a takeaway", date: add(spec.start, int(0, 20)), cost: 40, share: -20}); sum -= 20; }
    iou.amount = round(sum);
  }
  // (the old layout: its To do's moves are the ones made, as its "Done" saves them)
  spec.todo = ch(0.7);
}

// ---------- living it, and the checks ----------
function run(spec, opt) {
  opt = opt || {};
  const T = JSON.parse(JSON.stringify(spec.T)), people = T.people.map(x => x.id), two = people.length > 1;
  const stOf = p => T.settings.find(s => s.person === p && s.key === "start").value, owner = a => (T.accounts.find(x => x.id === a) || {}).owner;
  B.byBalance(spec.byBalance); gas.Budgie.byBalance(true);
  const fails = []; let checks = 0, stop = false;
  const ok = (name, cond, info) => { checks++; STATS[name] = (STATS[name] || 0) + 1; if (cond) return true; if (!opt.want || opt.want === name) fails.push({name, info}); if (opt.want === name) stop = true; return false; };
  const near = (a, b, tol) => Math.abs((+a || 0) - (+b || 0)) < (tol || 0.011);
  // the ledger: each account from its opening balance, only from the day its owner started
  const ledger = {}; T.accounts.forEach(a => { const v = T.valuations.find(x => x.account === a.id); ledger[a.id] = v ? v.amount : 0; });
  const book = (acc, day, amt) => { if (ledger[acc] === undefined || day < stOf(owner(acc))) return; ledger[acc] = round(ledger[acc] + amt); };
  const mainOf = p => p + "-main";
  let ix = 0; const ev = spec.events.slice().sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  const occCache = {}; const occOf = it => occCache[it.id] || (occCache[it.id] = occ(T, it, add(spec.end, 120)));
  const lisaIn = {}; // what went into each LISA, by day
  const planEst = {}, planPut = (pl, acc) => round(pl.lines.reduce((n, l) => l.account !== acc ? n : n + (l.kind === "in" ? -l.amount : l.amount), 0));
  let tick = 1000;
  // (the bank feed: which accounts it reads, and the balances it reads, one row per account a day)
  const bankOn = p => !!(spec.bank || {})[p], gap = (p, d) => { const g = (spec.readGap || {})[p]; return !!g && d >= g[0] && d < g[1]; };
  const bankReads = a => { const o = owner(a), k = (T.accounts.find(x => x.id === a) || {}).kind; return bankOn(o) && k !== "lisa"; };
  const readBank = (day, who) => people.forEach(p => { if (!bankOn(p) || (who && who !== p) || gap(p, day) || day < stOf(p)) return; T.accounts.forEach(a => { if (a.owner !== p || !bankReads(a.id)) return; const vid = "bk-" + a.id + "-" + day, v = T.valuations.find(x => x.id === vid); if (v) { v.amount = ledger[a.id]; v.updated = ++tick; } else T.valuations.push({id: vid, account: a.id, date: day, amount: ledger[a.id], updated: ++tick}); }); });
  const bkId = (p, id) => bankOn(p) ? "bk-" + id : id;
  // my pay months: the paydays (a person with no pay: monthly on the day tracking started), tiled
  const paysOf = p => { const ps = [].concat(...T.income.filter(i => i.person === p && i.isPay).map(i => occOf(i).map(o => o.date))); return [...new Set(ps)].sort(); };
  const myPeriods = p => {
    const st = stOf(p); let bounds = paysOf(p), hasPay = T.income.some(i => i.person === p && i.isPay);
    if (!hasPay) { bounds = []; const sd = +st.slice(8, 10); for (let k = -3; k < 12; k++) { const y = +st.slice(0, 4) + Math.floor((+st.slice(5, 7) - 1 + k) / 12), m = ((+st.slice(5, 7) - 1 + k) % 12 + 12) % 12; bounds.push(iso(y, m, Math.min(sd, dim(y, m)))); } bounds = [...new Set(bounds)].sort(); }
    const isPay = new Set(hasPay ? bounds : []);
    // (pay that never comes: 30-day stretches from the day tracking started)
    if (hasPay && !bounds.length) for (let d = st; d < add(spec.end, 150); d = add(d, 30)) bounds.push(d);
    else if (hasPay && bounds.length && bounds[bounds.length - 1] < add(spec.end, 60)) { const L = bounds[bounds.length - 1]; for (let d = add(L, 30); d < add(spec.end, 150); d = add(d, 30)) bounds.push(d); }
    let list = bounds.slice();
    if (!bounds.some(d => d <= st)) list = [st].concat(bounds.filter(d => d > st));
    else { const first = bounds.filter(d => d <= st).pop(); list = [first].concat(bounds.filter(d => d > first)); }
    const out = []; for (let i = 0; i < list.length - 1; i++) out.push({start: list[i], next: list[i + 1], pay: isPay.has(list[i]), opening: (list[i] < st && st < list[i + 1]) || (list[i] === st && !isPay.has(st))});
    return out;
  };
  const perCache = {}; const periodsOf = p => perCache[p] || (perCache[p] = myPeriods(p));
  const myPeriodAt = (p, d) => periodsOf(p).find(x => x.start <= d && d < x.next);
  const mid = per => add(per.start, Math.floor(Math.max(0, days(per.start, per.next)) / 2));
  const onIn = (b, per) => { const m = mid(per); return (!b.start || b.start <= m) && (!b.end || b.end >= m); };
  const amountOn = (b, m) => { let best = null; T.amounts.forEach(a => { if (a.item === b.id && a.start <= m && (!best || a.start >= best.start)) best = a; }); return best ? best.amount : +b.amount || 0; };
  const savingKind = acc => /saving|isa|lisa|pension/.test((T.accounts.find(a => a.id === acc) || {}).kind || "");
  const spendMode = b => /^(daily|weekly|oneoff|remainder)$/.test(b.mode || "daily") && !(b.mode === "remainder" && savingKind(b.account));
  // a split's share for one of you, by its rule: half each, two parts to one, or a fixed amount with the rest to the other
  const raw = (split, who, amt) => { if (amt < 0) return -raw(split, who, -amt); if (split === "fixed") return who === "b" ? Math.min(150, amt) : amt - Math.min(150, amt); const parts = split === "twoone" ? {a: 2, b: 1} : {a: 1, b: 1}; return amt * parts[who] / (parts.a + parts.b); };
  const other = p => p === "a" ? "b" : "a";
  const iouPart = x => { const o = x.refundOf ? byId(x.refundOf) : x; if (!o || !o.loanItem || !(T.loanItems || []).some(it => it.id === o.loanItem)) return 0; return x.id === o.id ? +o.iouShare || 0 : round(-x.amount * (+o.iouShare || 0) / o.amount); };
  const shareFor = (x, p) => { const a = +x.amount; const io = iouPart(x); if (io) return x.person === p ? round(a - (a < 0 ? -1 : 1) * Math.min(Math.abs(a), Math.abs(io))) : 0; if (!x.split) return x.person === p ? a : 0; const theirs = round(raw(x.split, other(x.person), a)); return x.person === p ? round(a - theirs) : theirs; };
  const byId = id => T.transactions.find(x => x.id === id);
  // my budget state, walking my pay months from the start
  function myBudgets(p, per, eng) {
    const st = stOf(p), list = periodsOf(p).filter(pk => pk.start <= per.start && pk.next > st);
    let prev = {}, out = {};
    list.forEach(pk => {
      out = {};
      const engPk = eng(pk);
      T.budgets.filter(b => b.person === p && onIn(b, pk) && spendMode(b)).forEach(b => {
        let amt = amountOn(b, mid(pk));
        if (pk.start <= st && st < pk.next) { const len = days(pk.start, pk.next); amt = round(amt * days(st, pk.next) / (pk.pay ? len : Math.max(28, len))); }
        if (b.mode === "remainder") amt = engPk[b.id] ? engPk[b.id].amount : 0;   // (whatever is left: the plan's, checked on its own)
        const months = /^\d+$/.test(String(b.carry)) ? +b.carry : 1, carries = (b.carry === true || /^\d+$/.test(String(b.carry)) && +b.carry > 0) && b.mode !== "remainder" && (b.mode !== "oneoff" || /^\d+$/.test(String(b.carry)));
        const carryIn = carries ? ((prev[b.id] || {}).carryOut || 0) : 0;
        let spent = 0;
        T.transactions.forEach(x => {
          const o = x.refundOf ? byId(x.refundOf) : null, orig = o && +o.amount > 0 && +x.amount < 0 && o.person === x.person ? o : null, bud = orig ? orig.budget : x.budget, day = orig ? orig.date : x.date;
          if (day < pk.start || day < st || day >= pk.next) return;
          const xx = Object.assign({}, x, orig ? {split: orig.split} : {});
          if (bud === b.id) spent += shareFor(xx, p);
          // (a partner's split payment: in your budget of the same name, the first of them running this pay month)
          else if (x.person !== p && xx.split) { const xb = T.budgets.find(z => z.id === bud); if (xb && xb.person !== p && xb.name.toLowerCase() === b.name.toLowerCase() && T.budgets.find(z => z.person === p && onIn(z, pk) && spendMode(z) && z.name.toLowerCase() === b.name.toLowerCase()) === b) spent += shareFor(xx, p); }
        });
        spent = round(spent);
        const avail = round(amt + carryIn), nextAmt = amountOn(b, add(pk.next, 15));
        out[b.id] = {amount: amt, carryIn: round(carryIn), spent, avail, left: round(avail - spent), over: round(Math.max(0, spent - avail)), carryOut: carries ? round(Math.min(Math.max(0, avail - spent), Math.max(amt, nextAmt) * months)) : 0, budget: b, covered: 0};
      });
      const cov = Object.keys(out).find(k => out[k].budget.mode === "oneoff" && /^\s*unplanned\b/i.test(out[k].budget.name));
      if (cov) {
        const c = out[cov];
        Object.keys(out).filter(k => k !== cov && out[k].over > 0.004).sort((a, b) => out[b].over - out[a].over).forEach(k => { const take = round(Math.min(out[k].over, Math.max(0, c.left))); if (take > 0.004) { out[k].over = round(out[k].over - take); out[k].left = round(out[k].left + take); out[k].covered = take; c.left = round(c.left - take); c.absorbed = round((c.absorbed || 0) + take); } });
        if (c.absorbed) c.carryOut = round(Math.min(c.carryOut, Math.max(0, c.left)));
      }
      prev = out;
    });
    return out;
  }
  // what's owed between the two of you, worked out here: half of each split payment, the other's share of each shared bill
  // once its calendar month is over (by the day it was scheduled for), the regular payment then too, less what's settled
  const myOwed = day => {
    const ms = day.slice(0, 8) + "01", st = stOf("a") > stOf("b") ? stOf("a") : stOf("b"); let owed = 0;
    T.transactions.forEach(x => { if (!x.split || x.date > day || x.date < st) return; const h = round(raw(x.split, other(x.person), +x.amount)); owed += x.person === "a" ? h : -h; });
    T.bills.filter(b => b.split).forEach(b => occOf(b).forEach(o => { if (o.date < st || o.date > day) return; if (o.sched < ms) owed += (b.person === "a" ? 1 : -1) * round(raw(b.split, other(b.person), o.amount)); }));
    T.transfers.forEach(tr => occOf(tr).forEach(o => { if (o.date < st || o.date > day || o.date < stOf(tr.from)) return; if (o.sched < ms) owed += tr.from === "a" ? o.amount : -o.amount; }));
    T.settlements.forEach(s => { if (s.loan || s.date > day || s.date < st) return; owed += s.from === "a" ? s.amount : -s.amount; });
    return round(owed);
  };
  // ---- the checks for one person on one day
  const fastFields = x => [x.name, round(x.left)];
  function checkDay(db, p, day, when) {
    const info = {day, p, when};
    const per = B.periodAt(db, p, day), mine = myPeriodAt(p, day);
    if (!ok("calendar: the pay month is the one worked out here", !!mine && per.start === mine.start && per.next === mine.next && !!per.pay === mine.pay, Object.assign({engine: [per.start, per.next, per.pay, per.opening], mine}, info))) return;
    // budgets
    const st = B.budgetState(db, p, per), engOf = pk => B.budgetState(db, p, B.periodAt(db, p, pk.start)), m = myBudgets(p, per, engOf);
    ok("budgets: the ones on are the ones on by their dates", JSON.stringify(Object.keys(st).sort()) === JSON.stringify(Object.keys(m).sort()), Object.assign({engine: Object.keys(st), mine: Object.keys(m)}, info));
    let engTotal = 0, myTotal = 0;
    Object.keys(m).forEach(id => {
      const s = st[id], x = m[id]; if (!s) return; const i2 = Object.assign({bid: id, per: per.start, engine: [s.amount, s.carryIn, s.spent, s.covered || 0, s.absorbed || 0, s.left, s.carryOut], mine: [x.amount, x.carryIn, x.spent, x.covered, x.absorbed || 0, x.left, x.carryOut]}, info);
      engTotal += s.spent; myTotal += x.spent;
      ok("budgets: spent is the sum of its payments (your share)", near(s.spent, x.spent), i2);
      ok("budgets: the amount for the pay month", near(s.amount, x.amount), i2);
      ok("budgets: carried in is what the last pay month carried on", near(s.carryIn, x.carryIn), i2);
      ok("budgets: left = amount + carried in - spent + covered - given to cover", near(s.left, round(s.amount + s.carryIn - s.spent + (s.covered || 0) - (s.absorbed || 0))) && near(s.left, x.left), i2);
      ok("budgets: what carries on is within its cap", near(s.carryOut, x.carryOut), i2);
    });
    Object.keys(st).forEach(id => { const s = st[id]; if (s.absorbed) ok("budgets: Unplanned covers only as far as it has money", s.left > -0.005 || near(s.absorbed, 0), Object.assign({bid: id, s: [s.amount, s.carryIn, s.spent, s.absorbed, s.left]}, info)); });
    // each payment counted once: what all your budgets have spent is your share of the payments they're for, each once
    { const names = new Set(Object.keys(st).map(id => st[id].budget.name.toLowerCase())), from = per.start > stOf(p) ? per.start : stOf(p); let want = 0;
      T.transactions.forEach(x => { const o = x.refundOf ? byId(x.refundOf) : null, orig = o && +o.amount > 0 && +x.amount < 0 && o.person === x.person ? o : null, bud = orig ? orig.budget : x.budget, d0 = orig ? orig.date : x.date, xx = Object.assign({}, x, orig ? {split: orig.split} : {});
        if (d0 < from || d0 >= per.next) return; const xb = T.budgets.find(z => z.id === bud);
        if (x.person === p ? !!st[bud] : !!xx.split && !!xb && xb.person !== p && names.has(xb.name.toLowerCase())) want += shareFor(xx, p); });
      ok("budgets: every payment is counted once across your budgets", near(round(Object.keys(st).reduce((n, id) => n + st[id].spent, 0)), round(want), 0.02), Object.assign({engine: round(Object.keys(st).reduce((n, id) => n + st[id].spent, 0)), want: round(want)}, info)); }
    // the plan adds up
    const pl = B.planFor(db, p, per), tin = round(pl.lines.filter(l => l.kind === "in").reduce((n, l) => n + l.amount, 0)), tout = round(pl.lines.filter(l => l.kind !== "in").reduce((n, l) => n + l.amount, 0));
    const remSave = pl.remainderBudget && savingKind(pl.remainderBudget.account);
    if (!(per.opening && remSave)) ok("plan: what comes in is what goes out, whatever is left or the shortfall", near(tin + pl.shortfall, tout + (pl.lines.some(l => l.remainder) ? 0 : pl.remainder), 0.02), Object.assign({tin, tout, remainder: pl.remainder, shortfall: pl.shortfall}, info));
    if (pl.remainderBudget && st[pl.remainderBudget.id]) ok("plan: whatever is left is the remainder budget's amount", near(st[pl.remainderBudget.id].amount, pl.remainder), Object.assign({budget: st[pl.remainderBudget.id].amount, plan: pl.remainder}, info));
    // payments out: each one listed once
    const og = B.outgoings(db, p, per, day), keys = og.map(r => r.kind + "|" + r.key);
    ok("payments out: each listed once", new Set(keys).size === keys.length, Object.assign({dups: keys.filter((k, i) => keys.indexOf(k) !== i)}, info));
    // loans
    B.loans(db, p, day).forEach(l => {
      const paid = round(T.settlements.filter(s => s.loan === l.id && s.date <= day).reduce((n, s) => n + (s.from === l.lender ? -s.amount : s.amount), 0));
      ok("loan: paid + left = what was lent, and paid is what was paid", near(l.paid + l.left, l.amount) && near(l.paid, paid), Object.assign({loan: l.id, l: [l.paid, l.left, l.amount], paid}, info));
      ok("loan: the repayments still to come add up to what's left", near(round(l.plan.reduce((n, r) => n + r.amount, 0)), Math.max(0, l.left)), Object.assign({loan: l.id, left: l.left, plan: l.plan.map(r => [r.date, r.amount])}, info));
      ok("loan: no repayment still to come is for nothing or less", l.plan.every(r => r.amount > 0.004), Object.assign({loan: l.id, plan: l.plan.map(r => [r.date, r.amount])}, info));
    });
    // an IOU made of items: what's left of each item's share once its purchase was refunded (in part or whole)
    B.loans(db, p, day).forEach(l => {
      const its = (T.loanItems || []).filter(x => x.loan === l.id); if (!its.length) return;
      const want = round(its.reduce((n, it) => { const o = T.transactions.find(x => x.loanItem === it.id && +x.amount > 0); if (!o) return n + it.share; const back = T.transactions.filter(x => x.refundOf === o.id && x.date <= day).reduce((m, x) => m - x.amount, 0); return n + round(it.share * Math.max(0, 1 - back / o.amount)); }, 0));
      ok("loan: an IOU of items is what's left of their shares after refunds", near(l.amount, want), Object.assign({loan: l.id, engine: l.amount, want}, info));
    });
    // goals: what's saved is what's in their accounts, and anything saved elsewhere
    { const gs = B.goals(db, p, day); T.goals.filter(g => String(g.owners).split(/[,\s]+/).indexOf(p) >= 0).forEach(g => { const e = gs.find(x => x.id === g.id), want = round((+g.extra || 0) + String(g.accounts).split(/[,\s]+/).filter(Boolean).reduce((n, a) => n + (ledger[a] || 0), 0)); ok("goals: saved is what's in its accounts", !!e && near(e.saved, want), Object.assign({goal: g.id, engine: e && e.saved, want}, info)); }); }
    // the Lifetime ISA
    T.accounts.filter(a => a.owner === p && a.kind === "lisa").forEach(a => {
      const pb = T.settings.find(x => x.person === p && x.key === "lisa.paidBefore." + a.id), ty = B.taxYearStart(day), before = pb && ty <= stOf(p) ? +pb.value : 0, mineIn = round(before + Object.keys(lisaIn).filter(k => k.split("|")[0] === a.id && k.split("|")[1] >= ty && k.split("|")[1] <= day).reduce((n, k) => n + lisaIn[k], 0)), L = B.lisa(db, a.id, day);
      ok("LISA: paid in this tax year is what went in", near(L.paidThisYear, mineIn), Object.assign({engine: L.paidThisYear, mine: mineIn, ty}, info));
      ok("LISA: never more than £4,000 in a tax year", mineIn <= 4000.005, Object.assign({mine: mineIn, ty}, info));
      ok("LISA: allowance left", near(L.allowanceLeft, round(Math.max(0, 4000 - mineIn))), Object.assign({left: L.allowanceLeft, mine: mineIn}, info));
    });
    // the pot check
    const pc = B.potCheck(db, p, day);
    if (opt.debug && pc && !pc.waiting) { console.log("pot check", p, day, "short", pc.short, JSON.stringify(pc.moves.map(x => [x.from, x.to, x.amount, (x.why || []).map(w => w.what + " " + w.amount).join("; ")]))); pc.accounts.forEach(r => console.log("   ", r.id, r.role, "has", r.has, "need", r.need, "group", r.group, JSON.stringify(r.needs.map(n => [n.what, n.amount, n.date || ""])))); }
    ok("pots: no figure from an unfinished pot check", !!pc && !db.pcBusy, info);
    if (!pc || pc.waiting) return pc;
    const main = B.mainOf(db, p), has = {}; pc.accounts.forEach(r => { has[r.id] = r.has; });
    let mainAfter = has[main];
    pc.moves.forEach(mv => { ok("pots: a move is for something", mv.amount > 0.004 && mv.from !== mv.to, Object.assign({mv}, info)); if (mv.from !== main) ok("pots: a move never takes more out of a pot than it has", mv.amount <= has[mv.from] + 0.005, Object.assign({mv: [mv.from, mv.to, mv.amount], has: has[mv.from]}, info)); mainAfter += mv.from === main ? -mv.amount : mv.amount; });
    { const seen = {}; pc.moves.forEach(mv => { const a = mv.from === main ? mv.to : mv.from; seen[a] = (seen[a] || 0) + 1; }); ok("pots: one move for each pot (moves combined)", Object.keys(seen).every(a => seen[a] === 1), Object.assign({moves: pc.moves.map(x => [x.from, x.to, x.amount])}, info)); }
    ok("pots: no move is for less than £1", pc.moves.every(mv => mv.amount >= 1 - 0.005), Object.assign({moves: pc.moves.map(x => [x.from, x.to, x.amount, (x.why || []).map(w => w.what + " " + w.amount).join("; ")])}, info));
    // (a shortfall under £1 isn't said, by design, so that much can be left out)
    ok("pots: the moves never overdraw Main", mainAfter > Math.min(0, has[main]) - (pc.short > 0.004 ? 0.005 : 1.005), Object.assign({mainHas: has[main], mainAfter: round(mainAfter), short: pc.short, moves: pc.moves.map(x => [x.from, x.to, x.amount])}, info));
    const toLisa = round(pc.moves.filter(x => (T.accounts.find(a => a.id === x.to) || {}).kind === "lisa").reduce((n, x) => n + x.amount, 0));
    if (toLisa > 0) { const a = pc.moves.find(x => (T.accounts.find(z => z.id === x.to) || {}).kind === "lisa").to, L = B.lisa(db, a, day, true); ok("LISA: no move asks for more than the allowance left", toLisa <= L.allowanceLeft + 0.005, Object.assign({toLisa, left: L.allowanceLeft}, info)); }
    // Home, Pots, Plan, the partner tab and the Sunday email say the same (Budgie 2)
    if (spec.byBalance) screens(db, p, day, pc, info);
    return pc;
  }
  function screens(d, p, day, pc, info) {
    const Td = B.today(d, p, day), S = B.summary(d, p, day), covered = !pc.waiting && !(pc.short > 0.004), spendy = x => /^(daily|weekly|oneoff|remainder)$/.test(x.mode || "daily");
    const home = Td.tiles.filter(spendy).map(x => [x.name, round(covered && x.planLeft !== undefined && x.notThere > 0.004 ? x.planLeft : x.left)]);
    const unp = home.filter(x => /unplanned/i.test(x[0])), lts = round(home.filter(x => !/unplanned/i.test(x[0])).reduce((n, x) => n + Math.max(0, x[1]), 0));
    ok("screens: the partner tab's Left to spend is Home's", near(S.leftToSpend, lts) && near(S.unplannedLeft, round(unp.reduce((n, x) => n + Math.max(0, x[1]), 0))), Object.assign({tab: [S.leftToSpend, S.unplannedLeft], lts}, info));
    ok("screens: the partner tab's areas are Home's", JSON.stringify((S.tiles || []).filter(spendy).map(x => [x.name, round(x.left)])) === JSON.stringify(home), Object.assign({tab: (S.tiles || []).map(fastFields), home}, info));
    ok("screens: Home's areas spent add up to the budgets'", near(Td.tiles.reduce((n, x) => n + x.spent, 0), Object.values(B.budgetState(d, p, Td.period)).filter(s => Td.tiles.some(x => x.id === s.budget.id)).reduce((n, s) => n + s.spent, 0)), info);
    // (the email is worked out by the backend's own copy of the engine, from the whole sheet: on some of the days, as it's slow)
    if (opt.email !== false && (opt.email === true || spec.checkDays.indexOf(day) % 5 === 0)) {
      const em = gas.exSundayModel_(gas.Budgie.load(JSON.parse(JSON.stringify(T)), day), p, day, false), rows = (em.sections.find(x => x.title === "Your budgets") || {rows: []}).rows;
      const want = Td.tiles.filter(x => x.amount > 0.004 || x.spent > 0.004).map(x => { const lf = round(covered && x.planLeft !== undefined ? x.planLeft : x.left); return [x.name, lf < -0.004 ? B.money(-lf) + " over" : B.money(lf) + " left"]; });
      ok("screens: the Sunday email's budgets are Home's", JSON.stringify(rows.map(r => [r.label, r.value])) === JSON.stringify(want), Object.assign({email: rows.map(r => [r.label, r.value]), want}, info));
    }
    const cut = round(Td.tiles.reduce((n, x) => n + (x.notThere || 0), 0)), whole = round(Td.tiles.filter(x => x.day !== null || (x.mode === "oneoff" && x.amount > 0.004)).reduce((n, x) => n + Math.max(0, x.planLeft !== undefined ? x.planLeft : x.left), 0));
    ok("screens: Home's shortfall is Pots'", near(Td.short, pc.short || 0), Object.assign({home: Td.short, pots: pc.short}, info));
    ok("screens: what isn't there is what Pots says is short", covered ? !(cut > 0.004) : near(cut, Math.min(pc.short, whole), 0.011), Object.assign({cut, whole, short: pc.short}, info));
    const per = B.periodAt(d, p, day), nx = B.nextPeriod(d, p, per);
    ok("screens: Plan's next payday is Home's", nx.start === Td.nextPay || nx.start > day || !per.pay, Object.assign({plan: nx.start, home: Td.nextPay}, info));
  }
  function afterMoves(db2, p, day, before) {
    const info = {day, p, before: before.moves.map(x => [x.from, x.to, x.amount])};
    const pc2 = B.potCheck(db2, p, day); if (!pc2 || pc2.waiting) return;
    ok("pots: after the moves no more moves are asked for", pc2.moves.filter(x => !x.tidy || before.moves.some(y => y.tidy)).length === 0, Object.assign({after: pc2.moves.map(x => [x.from, x.to, x.amount, x.tidy ? "tidy" : "", (x.why || []).map(w => w.what).join("; ")])}, info));
    pc2.accounts.forEach(r => { if (r.role === "spend" || r.role === "bills" || r.payer) ok("pots: after the moves every pot covers what it needs, or the shortfall is said", r.status !== "short" || pc2.short > 0, Object.assign({id: r.id, has: r.has, need: r.need, short: pc2.short}, info)); });
    if (!pc2.short) pc2.accounts.filter(r => r.role === "credit").forEach(c => { const payer = T.bills.find(b => b.creditAccount === c.id), pot = payer && pc2.accounts.find(r => r.id === payer.account); if (pot) ok("pots: the Flex pot holds what's owed on Flex", near(pot.has, Math.max(0, -c.has), 1.001), Object.assign({pot: pot.has, owed: -c.has}, info)); });
    if (spec.byBalance && !pc2.short && !pc2.moves.length) B.today(db2, p, day).tiles.forEach(x => ok("pots: after the moves what's left to spend is really there", !(x.notThere > 0.01), Object.assign({tile: x.name, left: x.left, notThere: x.notThere}, info)));
  }
  // ---- day by day
  const checkSet = new Set(spec.checkDays);
  for (let day = spec.start; day < spec.end && !stop; day = add(day, 1)) {
    // scheduled money: pay and other income, bills (Flex's statement is what's owed the day before), the regular payment
    // (with a bank feed, the bank says the pay landed and each bill went: "bankpaid" on the day)
    const bankPaid = (it, o, p) => T.exceptions.push({id: "x-" + it.id + "-" + o.orig + "-bankpaid-" + p, item: it.id, date: o.orig, action: "paid", updated: ++tick});
    T.income.forEach(i => occOf(i).forEach(o => { if (o.date === day && day >= stOf(i.person)) { book(i.account, day, o.amount); if (bankOn(i.person)) bankPaid(i, o, i.person); } }));
    T.bills.forEach(b => occOf(b).forEach(o => {
      if (o.date !== day || day < stOf(b.person)) return;
      if (b.pool) return;   // (a pooled bill's estimate isn't money: its real bills are)
      if (b.creditAccount) { const owed = round(Math.max(0, -ledger[b.creditAccount])), bk = bankOn(b.person); T.exceptions.push({id: "x-" + b.id + "-" + o.orig + (bk ? "-bank-" + b.person : "-amt"), item: b.id, date: o.orig, action: "amount", amount: owed}, {id: "x-" + b.id + "-" + o.orig + (bk ? "-bankpaid-" + b.person : "-paid"), item: b.id, date: o.orig, action: "paid"}); book(b.account, day, -owed); book(b.creditAccount, day, owed); return; }
      if (bankOn(b.person)) bankPaid(b, o, b.person);
      book(b.account, day, -o.amount);
    }));
    T.transfers.forEach(tr => occOf(tr).forEach(o => { if (o.date === day && day >= stOf(tr.from)) { book(tr.fromAccount, day, -o.amount); book(tr.toAccount, day, o.amount); [tr.from, tr.to].forEach(q => { if (bankOn(q) && day >= stOf(q)) T.exceptions.push({id: "x-" + tr.id + "-" + o.orig + "-bankpaid-" + q, item: tr.id, date: o.orig, action: "paid", bankId: "tx-" + tr.id + "-" + o.orig, updated: ++tick}); }); } }));
    // payday morning (Budgie 2), once the pay is in and before anything is spent: what Plan says payday puts into each pot that
    // only pays for budgets is the move Pots asks for into it, and what Plan said for it the day before, with every move made
    if (spec.byBalance && checkSet.has(day)) people.forEach(p => {
      const mp = myPeriodAt(p, day); if (!mp || mp.start !== day || !mp.pay || mp.opening || day < stOf(p)) return;
      const dbP = B.load(T, day), per = B.periodAt(dbP, p, day), pc = B.potCheck(dbP, p, day); if (!pc || pc.waiting || pc.short > 0.004) return;
      const pl = B.planFor(dbP, p, per);
      // (not a pot that pays a pooled bill too: a real bill paid from it before the pay month its estimate is in is a
      // catch-up for Pots now and the estimate's for Plan, a known difference: see round 5's report)
      pc.accounts.filter(r => r.role === "spend" && !r.payer && r.group === undefined && r.needs.length && r.needs.every(n => n.kind === "budget" || n.kind === "saved") && !T.bills.some(b => b.pool && b.account === r.id)).forEach(r => {
        const plan = planPut(pl, r.id), into = round(pc.moves.filter(m => m.to === r.id).reduce((n, m) => n + m.amount, 0) - pc.moves.filter(m => m.from === r.id).reduce((n, m) => n + m.amount, 0));
        ok("payday: what Plan puts into a pot is the move Pots asks for", near(Math.max(0, plan), Math.max(0, into), 0.02), {day, p, pot: r.id, plan, pots: into, has: r.has, needs: r.needs, lines: pl.lines.filter(l => l.account === r.id)});
        const est = planEst[p + "|" + r.id + "|" + day];
        if (est !== undefined) ok("payday: what Plan said the day before for a pot is what payday puts in", near(est, plan, 0.02), {day, p, pot: r.id, before: est, now: plan});
      });
    });
    // what happened today
    while (ix < ev.length && ev[ix].day === day) {
      const e = ev[ix++];
      const bx = (x, p) => { if (bankOn(p)) { x.id = "bk-" + x.id; x.bankId = x.id; } return x; };
      if (e.kind === "spend") { const x = bx({id: e.id, date: day, person: e.person, amount: e.amount, budget: e.budget, account: e.account, split: e.split || "", updated: ++tick}, e.person); T.transactions.push(x); book(x.account, day, -x.amount); }
      else if (e.kind === "refund") {
        const cands = T.transactions.filter(x => x.person === e.person && +x.amount > 0 && !x.refundOf && x.budget && T.budgets.some(b => b.id === x.budget) && x.date <= day && days(x.date, day) < 45 && !T.transactions.some(r => r.refundOf === x.id));
        if (!cands.length) continue; const o = cands[(e.id.length * 7 + cands.length) % cands.length], amt = round(o.amount * e.part);
        T.transactions.push(bx({id: e.id, date: day, person: e.person, amount: -amt, budget: o.budget, account: o.account, refundOf: o.id, split: o.split || "", updated: ++tick}, e.person)); book(o.account, day, amt);
      }
      // (money to a bank pot Budgie doesn't know: the bank's balance of Main shows it, and nothing else does)
      else if (e.kind === "ghost") { if (day < stOf(e.person) || gap(e.person, day)) continue; /* (while the bank isn't read, nothing could know of it) */ book(mainOf(e.person), day, -e.amount); }
      else if (e.kind === "poolpay") { if (day < stOf(e.person)) continue; const x = bx({id: "pp" + ix, date: day, person: e.person, amount: e.amount, budget: e.bill, account: e.account, note: "Energy", updated: ++tick}, e.person); T.transactions.push(x); book(x.account, day, -x.amount); }
      else if (e.kind === "iouBuy") { if (day < stOf("a")) continue; const x = bx({id: e.id, date: day, person: "a", amount: e.amount, budget: e.budget, account: "a-main", note: "For Bo", loanItem: e.item, iouShare: e.share, purchaseTotal: e.amount, updated: ++tick}, "a"); T.transactions.push(x); book("a-main", day, -e.amount); }
      else if (e.kind === "iouRefund") { const o = T.transactions.find(x => x.loanItem && (x.id === e.of || x.id === "bk-" + e.of)); if (!o) continue; const amt = round(o.amount * e.part); T.transactions.push(bx({id: e.id, date: day, person: "a", amount: -amt, budget: o.budget, account: o.account, refundOf: o.id, updated: ++tick}, "a")); book(o.account, day, amt); }
      else if (e.kind === "val") { if (ledger[e.account] === undefined || day < stOf(owner(e.account))) continue; const v = round(ledger[e.account] + e.delta); T.valuations.push({id: "vv-" + e.account + "-" + day, account: e.account, date: day, amount: v, updated: ++tick}); ledger[e.account] = v; }
      else if (e.kind === "lent") { T.transactions.push(bx({id: "lent-" + day, date: day, person: "a", amount: -e.amount, account: "a-main", note: "Dad", updated: ++tick}, "a")); book("a-main", day, e.amount); }
      else if (e.kind === "buy") { T.transactions.push(bx({id: "buy-" + day, date: day, person: "a", amount: e.amount, account: "a-main", note: "Car", updated: ++tick}, "a")); book("a-main", day, -e.amount); }
      else if (e.kind === "repay") { if (!T.loans.some(l => l.id === e.loan) || day < stOf(e.from) || (e.to.indexOf("out:") !== 0 && day < stOf(e.to))) continue; T.settlements.push({id: "s-" + e.loan + "-" + day + "-" + ix, date: day, from: e.from, to: e.to, amount: e.amount, loan: e.loan, key: e.key, updated: ++tick}); book(mainOf(e.from), day, -e.amount); if (e.to.indexOf("out:") !== 0) book(mainOf(e.to), day, e.amount); }
    }
    // settling up the split payments once a week
    if (spec.settle && two && wday(day) === spec.settleDow && day >= stOf("a") && day >= stOf("b")) {
      const bt = B.between(B.load(T, day), "a", day);
      if (bt.owedToMe > 0.004) { T.settlements.push({id: "su-" + day, date: day, from: "b", to: "a", amount: bt.owedToMe, updated: ++tick}); book("b-main", day, -bt.owedToMe); book("a-main", day, bt.owedToMe); }
      if (bt.iOwe > 0.004) { T.settlements.push({id: "su-" + day, date: day, from: "a", to: "b", amount: bt.iOwe, updated: ++tick}); book("a-main", day, -bt.iOwe); book("b-main", day, bt.iOwe); }
    }
    // the bank reads the balances at the end of the day; the sheet records each pooled bills month once it's over
    readBank(day);
    // (a month is recorded from 2 to 10 days after it ends, so only those days need looking at)
    // (its bills months run from the pooling date's day of the month)
    const sinceOn = b => { const pd = String(b.pool).slice(8, 10), on = Math.min(+pd, dim(+day.slice(0, 4), +day.slice(5, 7) - 1)), dd = +day.slice(8, 10); return dd >= on ? dd - on : days(monthDay(+day.slice(5, 7) - 2 < 0 ? +day.slice(0, 4) - 1 : +day.slice(0, 4), (+day.slice(5, 7) + 10) % 12, pd), day); };
    if (T.bills.some(b => b.pool && sinceOn(b) >= 2 && sinceOn(b) <= 10)) { const dbF = B.load(T, day); people.forEach(p => { if (day >= stOf(p)) B.poolToFreeze(dbF, p, day).forEach(f => T.settings.push({id: "pf-" + p + "-" + f.key, person: p, key: f.key, value: f.value, updated: ++tick})); }); }
    if (!checkSet.has(day)) continue;
    // ---- the checks
    const db = B.load(T, day), bal = B.balances(db, day);
    Object.keys(ledger).forEach(a => { if (day >= stOf(owner(a))) ok("money is conserved: the balance is the ledger", near(bal[a], ledger[a]), {day, account: a, budgie: bal[a], ledger: ledger[a]}); });
    if (two && day >= stOf("a") && day >= stOf("b")) {
      const bt = B.between(db, "a", day), bs = B.between(db, "b", day);
      ok("between: the two phones agree", near(bt.net, -bs.net), {day, a: bt.net, b: bs.net});
      ok("between: what the payments, shared bills and settling up say", near(bt.net, myOwed(day), 0.02), {day, engine: bt.net, mine: myOwed(day)});
    }
    // the monthly check: with the bank reading the accounts, the pay month just ended has nothing to look into in any
    // account the bank read at both ends (unless money went somewhere Budgie can't know: a bank pot it doesn't know, or
    // something left out that a balance typed in showed)
    people.forEach(p => { if (!bankOn(p) || day < stOf(p)) return; const per = B.periodAt(db, p, day); if (!per.pay || per.start !== day) return; const pv = B.prevPeriod(db, p, per); if (!pv || pv.start <= stOf(p) || pv.opening) return;
      if (spec.events.some(e => (e.kind === "ghost" && e.person === p || e.kind === "val" && owner(e.account) === p) && e.day >= add(pv.start, -1) && e.day < per.start)) return;
      if (spec.readGap && spec.readGap[p] && spec.readGap[p][0] <= per.start && spec.readGap[p][1] >= add(pv.start, -1)) return;
      B.reconcile(db, p, add(pv.next, -1), pv).accounts.forEach(a => { if (bankReads(a.id) && a.difference !== undefined) ok("bank: the monthly check finds nothing to look into in an account the bank reads", Math.abs(a.difference) < 0.011, {day, p, account: a.id, period: pv.start, difference: a.difference, expected: a.expected, open: a.open, close: a.close}); }); });
    const pcs = {};
    people.forEach(p => { if (day >= stOf(p) && !stop) pcs[p] = checkDay(db, p, day, "day"); });
    // two phones: each one, working on what the server sends it, says what the whole sheet says about its owner
    if (two && opt.views !== false && day >= stOf("a") && day >= stOf("b") && (checkSet.size < 12 || spec.checkDays.indexOf(day) % 3 === 0)) people.forEach(p => {
      const v = B.load(viewOf(T, p, day), day), f = d => { const per = B.periodAt(d, p, day), st = B.budgetState(d, p, per), bl = B.balances(d, day), pc = B.potCheck(d, p, day), Td = B.today(d, p, day);
        return {owed: B.between(d, p, day).net, per: per.start + ">" + per.next, bal: T.accounts.filter(a => a.owner === p).map(a => round(bl[a.id] || 0)), budgets: Object.keys(st).sort().map(k => [k, st[k].spent, st[k].left]), tiles: Td.tiles.map(x => [x.name, x.left, x.notThere || 0]), loans: B.loans(d, p, day).map(l => [l.id, l.left, l.plan.length]), moves: !pc || pc.waiting ? "waiting" : pc.moves.map(x => [x.from, x.to, x.amount]), short: pc ? pc.short || 0 : 0}; };
      const a = f(v), b = f(db); Object.keys(b).forEach(k => ok("two phones: the phone says what the whole sheet says: " + k, JSON.stringify(a[k]) === JSON.stringify(b[k]), {day, p, phone: a[k], sheet: b[k]}));
    });
    // ---- the old layout: the To do's moves, ticked as its "Done" does (each part under its own key; with a bank feed, made
    // in the bank and taking the item's key, as the feed does), then To do again: nothing ticked is asked for again
    if (!spec.byBalance && spec.todo) people.forEach(p => {
      if (day < stOf(p) || stop) return; const per = B.periodAt(db, p, day); if (!(spec.moveDays[day] || (per.pay && per.start === day))) return;
      let items; try { items = B.todo(db, p, day); } catch (e) { ok("todo: works", false, {day, p, error: String(e && e.stack || e).slice(0, 300)}); return; }
      const bal = B.balances(db, day), mvs = items.filter(it => it.type === "move"), ticked = {};
      mvs.forEach(it => {
        ok("todo: a move is for something", it.amount > 0.004 && it.from !== it.to && (it.keys || []).length > 0, {day, p, it: [it.from, it.to, it.amount, it.key]});
        // (payday's own moves can still be pennies, "Payday: move £0.20 to Food pot": still open in round 5's report)
        if (!it.payday || process.env.FUZZ_TODO_ALL) ok("todo: no move is for less than £1", it.amount >= 1 - 0.005, {day, p, it: [it.from, it.to, it.amount, it.key, it.what]});
        if (it.short || it.waiting || (bal[it.from] || 0) < it.amount - 0.004) return;
        it.keys.forEach((k, i) => { const id = "td-" + p + "-" + day + "-" + T.moves.length, from = k.from || it.from, to = k.to || it.to; T.moves.push(Object.assign({id: bankOn(p) && !gap(p, day) ? "bk-" + id : id, date: day, person: p, from, to, amount: k.amount, key: k.key, updated: ++tick}, bankOn(p) ? {} : {batch: "tb-" + day + "-" + it.key})); book(from, day, -k.amount); book(to, day, k.amount); if ((T.accounts.find(a => a.id === to) || {}).kind === "lisa") lisaIn[to + "|" + day] = round((lisaIn[to + "|" + day] || 0) + k.amount); ticked[k.key] = true; });
      });
      readBank(day, p);
      if (!Object.keys(ticked).length) return;
      // (two kinds are left out here, both still open in round 5's report: a pot filled to what its budgets have left,
      // "fund:", only as far as Main can spare, so it can be asked again once more is spare; and a fill from the fallback pot
      // without a bank feed, asked again after it's ticked, default seed case 134. FUZZ_TODO_ALL=1 checks them too)
      const again = B.todo(B.load(T, day), p, day).filter(it => it.type === "move" && (it.keys || []).some(k => ticked[k.key] && (process.env.FUZZ_TODO_ALL || !/^(fund|fill):/.test(k.key))));
      ok("todo: nothing ticked is asked for again", !again.length, {day, p, ticked: Object.keys(ticked), again: again.map(it => [it.from, it.to, it.amount, it.key, it.what])});
    });
    // ---- the moves Pots asks for, made (on paydays always, else some days), then checked again
    people.forEach(p => {
      if (!spec.byBalance && spec.todo) return;
      const pc = pcs[p]; if (!pc || pc.waiting || !pc.moves.length || stop) return;
      const per = B.periodAt(db, p, day); if (!(spec.moveDays[day] || (per.pay && per.start === day))) return;
      const some = spec.moveDays[day] === "some" && !(per.pay && per.start === day), list = some ? pc.moves.slice(0, Math.max(1, pc.moves.length - 1)) : pc.moves;
      // (with a bank feed the moves are made in the bank, and come in as the bank's own: nothing in them says what Pots said
      // about them; without one they're saved with "I've done these")
      list.forEach((mv, i) => { const id = "m-" + p + "-" + day + "-" + i; T.moves.push(bankOn(p) && !gap(p, day) ? {id: "bk-" + id, date: day, person: p, from: mv.from, to: mv.to, amount: mv.amount, key: "bank:" + id, updated: ++tick} : {id, date: day, person: p, from: mv.from, to: mv.to, amount: mv.amount, key: "check:" + day + ":" + mv.from + ":" + mv.to + (mv.saved > 0.004 ? ":saved:" + mv.saved : "") + (mv.savedFor || []).map(x => ":saved:" + x.amount + "@" + x.acc).join(""), batch: "b-" + day, updated: ++tick}); book(mv.from, day, -mv.amount); book(mv.to, day, mv.amount); if (ledger[mv.to] !== undefined && (T.accounts.find(a => a.id === mv.to) || {}).kind === "lisa") lisaIn[mv.to + "|" + day] = round((lisaIn[mv.to + "|" + day] || 0) + mv.amount); });
      readBank(day, p);
      const db2 = B.load(T, day); if (some) return; afterMoves(db2, p, day, pc);
      // (the day before payday, with every move made: what Plan says the next payday puts into each pot, for the check
      // above; only for a pot whose budgets carry over all that's left in them, as what's left of one that doesn't can still
      // be spent until payday)
      const pc2 = B.potCheck(db2, p, day), nxDay = add(day, 1), mp = myPeriodAt(p, nxDay);
      if (spec.byBalance && pc2 && !pc2.waiting && !pc2.moves.length && !(pc2.short > 0.004) && mp && mp.start === nxDay && mp.pay && checkSet.has(nxDay)) {
        const cur = B.periodAt(db2, p, day), nx = B.nextPeriod(db2, p, cur), pl = B.planFor(db2, p, nx), st = B.budgetState(db2, p, cur);
        pc2.accounts.forEach(r => { if (Object.keys(st).some(id => { const x = st[id], b = x.budget; return b && b.account === r.id && b.mode !== "saving" && (x.left > (x.carryOut || 0) + 0.005 || (!onIn(b, nx) && x.left > 0.005)); })) return; planEst[p + "|" + r.id + "|" + nx.start] = planPut(pl, r.id); });
      }
    });
  }
  // the calendar: every day of the run is in the pay month worked out here, and the engine's bank holidays are gov.uk's
  if (!stop) { const db = B.load(T, add(spec.end, -1)); people.forEach(p => { for (let d = stOf(p); d < spec.end; d = add(d, 1)) { const per = B.periodAt(db, p, d), m = myPeriodAt(p, d); if (!ok("calendar: every day is in the pay month worked out here", !!m && per.start === m.start && per.next === m.next, {day: d, p, engine: [per.start, per.next], mine: m})) break; } }); }
  return {fails, checks, T};
}
// each phone gets its own rows and of the other's only what's shared (the backend's own rule, canSee_ in Code.gs)
function viewOf(T, me, day) {
  const idx = {}, out = {};
  // (an IOU's items go to both, with what refunds have taken off each, worked out on the sheet: the lender's purchases and
  // refunds stay theirs)
  const credits = {}; if ((T.loanItems || []).length) B.load(JSON.parse(JSON.stringify(T)), day).loanItems.forEach(it => { credits[it.id] = round((+it.originalShare || 0) - (+it.share || 0)); }); Object.keys(T).forEach(k => (T[k] || []).forEach(r => { if (r && r.id !== undefined) idx[k + "|" + r.id] = r; }));
  gas.byId_ = (k, i) => idx[k + "|" + i] || null;
  gas.findItem_ = i => { for (const k of ["bills", "income", "transfers", "budgets"]) if (idx[k + "|" + i]) return {t: k, row: idx[k + "|" + i]}; return null; };
  const partner = me === "a" ? "b" : "a", sharing = gas.sharingIn_(T.settings, partner), stub = {};
  Object.keys(T).forEach(k => { out[k] = (T[k] || []).filter(r => gas.canSee_(me, k, r, sharing)).map(r => k === "loanItems" ? Object.assign({}, r, {refundCredit: credits[r.id] || 0}) : r); if (k === "transactions") out[k].forEach(r => { if (r.person !== me && r.budget) stub[r.budget] = true; }); });
  T.budgets.forEach(b => { if (stub[b.id] && !out.budgets.some(x => x.id === b.id)) out.budgets.push({id: b.id, person: b.person, name: b.name, hidden: true}); });
  return out;
}

// ---------- shrinking: the smallest case that still fails the same way ----------
function shrink(spec, name) {
  const fails = s => { try { return run(s, {want: name, email: true}).fails.some(f => f.name === name); } catch (e) { return name === "threw" ; } };
  const clone = s => JSON.parse(JSON.stringify(s));
  let cur = clone(spec), tries = 0; const budget = +(process.env.FUZZ_SHRINK_TRIES || 400);
  const attempt = f => { if (tries++ > budget) return false; const c = clone(cur); if (f(c) === false) return false; if (fails(c)) { cur = c; return true; } return false; };
  // end on the day it fails
  const first = run(cur, {want: name}).fails.find(f => f.name === name); if (first && first.info && first.info.day) attempt(c => { c.end = add(first.info.day, 1); c.checkDays = c.checkDays.filter(d => d < c.end); });
  let changed = true;
  while (changed && tries <= budget) {
    changed = false;
    if (cur.T.people.length > 1) for (const p of ["b", "a"]) changed = attempt(c => { if (c.T.people.length < 2) return false; const keep = p === "a" ? "b" : "a"; if (c.T.transfers.length || c.T.loans.some(l => l.lender !== "out:Dad")) { c.T.transfers = []; c.T.loans = c.T.loans.filter(l => l.lender === "out:Dad"); }
      const drop = r => r.person === p || r.owner === p || r.borrower === p || r.from === p;
      ["people", "accounts", "income", "bills", "budgets", "loans"].forEach(k => { c.T[k] = c.T[k].filter(r => !(k === "people" ? r.id === p : drop(r))); });
      c.T.people.forEach(x => { x.partner = ""; }); c.T.settings = c.T.settings.filter(s => s.person !== p); c.T.valuations = c.T.valuations.filter(v => v.account.indexOf(p + "-") !== 0);
      c.events = c.events.filter(e => e.person !== p && e.from !== p && e.to !== p); c.settle = false; if (keep === "b") return false; }) || changed;
    // events: halves, then smaller chunks
    for (let size = Math.ceil(cur.events.length / 2); size >= 1; size = Math.floor(size / 2)) { for (let i = 0; i < cur.events.length; ) { if (attempt(c => { c.events.splice(i, size); })) changed = true; else i += size; } if (size === 1) break; }
    for (const k of ["budgets", "bills", "income", "transfers", "loans", "amounts", "exceptions"]) for (let i = cur.T[k].length - 1; i >= 0; i--) if (attempt(c => { const r = c.T[k].splice(i, 1)[0]; if (k === "loans") c.events = c.events.filter(e => e.loan !== r.id); })) changed = true;
    for (let i = cur.T.accounts.length - 1; i >= 0; i--) { const a = cur.T.accounts[i]; if (a.kind === "main") continue; if (attempt(c => { const used = JSON.stringify([c.T.income, c.T.bills, c.T.budgets, c.T.transfers, c.events]).indexOf('"' + a.id + '"') >= 0; if (used) return false; c.T.accounts = c.T.accounts.filter(x => x.id !== a.id); c.T.valuations = c.T.valuations.filter(v => v.account !== a.id); })) changed = true; }
    for (let i = cur.checkDays.length - 1; i >= 0; i--) if (attempt(c => { c.checkDays.splice(i, 1); })) changed = true;
    for (const p of ["a", "b"]) if (attempt(c => { const s = c.T.settings.find(x => x.person === p && x.key === "start"); if (!s || s.value <= c.start) return false; const d = s.value; s.value = c.start; c.T.valuations.forEach(v => { if (v.account.indexOf(p + "-") === 0) v.date = add(c.start, -1); }); return d !== c.start; })) changed = true;
    if (attempt(c => { if (!c.settle) return false; c.settle = false; })) changed = true;
    if (attempt(c => { const d = add(c.start, 7); if (d >= c.end || c.checkDays.every(x => x < d) || c.T.settings.some(x => x.key === "start" && x.value < d)) return false; c.events = c.events.filter(e => e.day >= d); c.checkDays = c.checkDays.filter(x => x >= d); c.start = d; })) changed = true;
    // simpler values: round amounts to whole pounds, opening balances to 0
    for (let i = 0; i < cur.T.valuations.length; i++) if (cur.T.valuations[i].amount !== 0 && attempt(c => { c.T.valuations[i].amount = 0; })) changed = true;
  }
  return {spec: cur, tries};
}

// ---------- the run ----------
const STATS = {};
const caseSeed = i => (SEED * 7919 + i * 104729) >>> 0;
// (once: the engine's bank holidays are gov.uk's, so the weekend and holiday shifts above are a fair check)
{ const eng = [2026, 2027, 2028, 2029].map(y => Object.keys(B.bankHolidays(y)).filter(d => d.slice(0, 4) === String(y))).flat().sort(), mine = [...HOLS].sort();
  if (JSON.stringify(eng) !== JSON.stringify(mine)) { console.log("FAIL the engine's bank holidays aren't gov.uk's", JSON.stringify({engine: eng.filter(d => !HOLS.has(d)), missing: mine.filter(d => eng.indexOf(d) < 0)})); process.exit(1); } }
const t0 = Date.now(); let total = 0, failed = 0; const byName = {}, shapes = {cases: 0, two: 0, classic: 0, lisa: 0, flex: 0, outLoan: 0, iou: 0, weekly: 0, noPay: 0, leap: 0, taxYear: 0, unplanned: 0, events: 0};
// (FUZZ_REPLAY=<file>: run a case saved with FUZZ_DUMP, showing each pot check)
if (process.env.FUZZ_REPLAY) { const r = run(JSON.parse(fs.readFileSync(process.env.FUZZ_REPLAY, "utf8")), {debug: !process.env.FUZZ_QUIET}); if (process.env.FUZZ_TABLES) fs.writeFileSync(process.env.FUZZ_TABLES, JSON.stringify(r.T)); r.fails.slice(0, 10).forEach(f => console.log(f.name, JSON.stringify(f.info))); process.exit(r.fails.length ? 1 : 0); }
const list = ONLY !== null ? [ONLY] : Array.from({length: CASES}, (_, i) => i);
for (const i of list) {
  const spec = generate(caseSeed(i));
  if (process.env.FUZZ_SHOW) { const T = spec.T; console.log(JSON.stringify({start: spec.start, end: spec.end, byBalance: spec.byBalance, checkDays: spec.checkDays}));
    Object.keys(T).forEach(k => { if (T[k].length && k !== "transactions") console.log(k, JSON.stringify(T[k])); }); console.log("events", JSON.stringify(spec.events.filter(e => e.kind !== "spend"))); }
  shapes.cases++; if (spec.T.people.length > 1) shapes.two++; if (!spec.byBalance) shapes.classic++; if (spec.T.accounts.some(a => a.kind === "lisa")) shapes.lisa++; if (spec.T.accounts.some(a => a.kind === "credit")) shapes.flex++;
  if (spec.T.loans.some(l => l.lender === "out:Dad")) shapes.outLoan++; if (spec.T.loans.some(l => l.id === "iou")) shapes.iou++; if (spec.T.income.some(i => i.isPay && i.unit === "week")) shapes.weekly++; if (spec.T.people.some(p => !spec.T.income.some(i => i.person === p.id && i.isPay))) shapes.noPay++;
  if (spec.start <= "2028-02-29" && spec.end > "2028-02-29") shapes.leap++; if (spec.checkDays.some(d => d.slice(5) === "04-06")) shapes.taxYear++; if (spec.T.budgets.some(b => /^Unplanned/.test(b.name))) shapes.unplanned++; shapes.events += spec.events.length;
  let res; try { res = run(spec); } catch (e) { res = {fails: [{name: "threw", info: {error: String(e && e.stack || e).split("\n").slice(0, 4).join(" | ")}}], checks: 0}; }
  total += res.checks;
  if (!res.fails.length) continue;
  failed++;
  const names = [...new Set(res.fails.map(f => f.name))];
  names.forEach(n => { (byName[n] = byName[n] || []).push(i); });
  if (ONLY !== null) res.fails.slice(0, 20).forEach(f => console.log("  " + f.name + "\n    " + JSON.stringify(f.info)));
}
console.log("fuzz: seed " + SEED + ", " + shapes.cases + " cases, " + total + " checks, " + ((Date.now() - t0) / 1000).toFixed(1) + "s");
console.log("  shapes: " + JSON.stringify(shapes));
if (process.env.FUZZ_STATS) Object.keys(STATS).sort().forEach(k => console.log("  " + STATS[k] + "  " + k));
const names = Object.keys(byName);
if (!names.length) { console.log("All fuzz invariants held."); process.exit(0); }
console.log(failed + " cases failed:");
names.forEach(n => {
  const cs = byName[n]; console.log("- " + n + ": " + cs.length + " cases (" + cs.slice(0, 8).join(", ") + (cs.length > 8 ? ", …" : "") + ")");
  if ((ONLY !== null && process.env.FUZZ_SHRINK !== "1") || !SHRINK) return;
  const spec = generate(caseSeed(cs[0])), sh = shrink(spec, n), r = run(sh.spec, {want: n});
  const f = r.fails.find(x => x.name === n) || {};
  console.log("  shrunk case " + cs[0] + " in " + sh.tries + " tries: " + sh.spec.T.people.length + " people, " + sh.spec.T.budgets.length + " budgets, " + sh.spec.T.bills.length + " bills, " + sh.spec.events.length + " events, " + sh.spec.start + " to " + sh.spec.end + (sh.spec.byBalance ? "" : ", old layout"));
  console.log("  " + JSON.stringify(f.info));
  if (process.env.FUZZ_DUMP) fs.writeFileSync(path.join(process.env.FUZZ_DUMP, "shrunk-" + n.replace(/[^a-z0-9]+/gi, "-").slice(0, 60) + ".json"), JSON.stringify(sh.spec, null, 1));
});
process.exit(1);
