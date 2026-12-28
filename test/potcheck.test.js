// Run with: node test/potcheck.test.js
// The pot check (Budgie 2): what each account has against what it has to cover until payday, and the moves that put it
// right. Made-up household only (test/fixture.js).
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
const near = (a, b) => Math.abs(a - b) < 0.011;
const D = "2026-12-04";   // inside the pay period 26 Nov to 24 Dec (more than a week after payday, so the pay isn't "on its way")
// every account read by the bank on day D, with these balances
const bank = (t, bal, date) => Object.keys(bal).forEach((acc, i) => t.valuations.push({id: "bk-" + acc + "-" + (date || D), account: acc, date: date || D, amount: bal[acc], updated: 1 + i}));
const run = (mut, p, date) => { const t = fixture(); if (mut) mut(t); const db = B.load(t, date || D); return {db, pc: B.potCheck(db, p || "ethan", date || D)}; };
const acc = (pc, id) => pc.accounts.filter(a => a.id === id)[0];
const move = (pc, from, to) => pc.moves.filter(m => m.from === from && m.to === to)[0];
const left = (db, id) => { const per = B.periodAt(db, "ethan", D); return B.budgetState(db, "ethan", per)[id].left; };

// --- a spending pot with more than its budget has left gives the rest back to Main; one with less is topped up
{
  const base = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0, "e-emergency": 400}));
  const food = left(base.db, "e-food-b"), fuel = left(base.db, "e-fuel");
  const {pc} = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": food + 20, "e-car": fuel - 30, "e-emergency": 400}));
  ok("extra in a spending pot goes back to Main", move(pc, "e-food", "e-main") && near(move(pc, "e-food", "e-main").amount, 20), pc.moves);
  ok("a short spending pot is filled from Main", move(pc, "e-main", "e-car") && near(move(pc, "e-main", "e-car").amount, 30), pc.moves);
  ok("the food pot says it has extra, the car pot that it's short", acc(pc, "e-food").status === "extra" && acc(pc, "e-car").status === "short", [acc(pc, "e-food").status, acc(pc, "e-car").status]);
  // (Main has plenty here, so the food pot's extra is only tidying up: it's marked tidy and comes after the moves that matter)
  ok("money into Main comes first, unless it's only tidying up (then last)", pc.moves[pc.moves.length - 1].to === "e-main" && pc.moves[pc.moves.length - 1].tidy === true && pc.moves.filter(m => !m.tidy).every(m => m.kind === "out"), pc.moves.map(m => m.from + ">" + m.to + (m.tidy ? " tidy" : "")));
  ok("every move goes through Main", pc.moves.every(m => m.from === "e-main" || m.to === "e-main"), pc.moves);
}
// --- a spending pot's give-back is tidy only when Main has everything it needs without it
{
  const base = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0, "e-emergency": 400}));
  const food = left(base.db, "e-food-b"), fuel = left(base.db, "e-fuel");
  const plenty = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": food + 20, "e-car": fuel, "e-emergency": 400})).pc;
  const g = move(plenty, "e-food", "e-main");
  ok("TIDY: Main has plenty, so giving the food pot's extra back is tidy", g && g.tidy === true && near(g.amount, 20) && !plenty.short, plenty.moves);
  ok("TIDY: the other moves aren't", plenty.moves.filter(m => m !== g).every(m => !m.tidy), plenty.moves);
  // Main short without the give-back: it's needed (and it isn't tidy), nothing else changes
  const mainNeed = acc(plenty, "e-main").need;
  const tight = run(t => bank(t, {"e-main": mainNeed - 10, "e-bills": 2000, "e-food": food + 20, "e-car": fuel, "e-emergency": 400})).pc;
  const g2 = move(tight, "e-food", "e-main");
  ok("TIDY: Main needs it, so the give-back is a move to make", g2 && !g2.tidy && near(g2.amount, 20) && !tight.short, tight.moves);
  // spare saved as it comes: the saving move is paid for with the give-back, so it's needed too
  const rules = t => t.settings.push({person: "ethan", key: "spare.rules", value: JSON.stringify({version: 1, since: "2026-10-26", buffer: 25, savings: "e-isa", when: "soon"})});
  const saving = run(t => { rules(t); bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": food + 20, "e-car": fuel, "e-emergency": 400}); }).pc;
  const g3 = move(saving, "e-food", "e-main");
  ok("TIDY: with spare saved as it comes, the give-back pays for it, so it isn't tidy", g3 && !g3.tidy && saving.saved > 0, saving.moves);
}
// --- nothing to do when everything has what it needs (and differences under £1 are left)
{
  const base = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}));
  const food = left(base.db, "e-food-b"), fuel = left(base.db, "e-fuel");
  const {pc} = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": food + 0.6, "e-car": fuel - 0.4}));
  ok("pennies out aren't worth a move", !move(pc, "e-food", "e-main") && !move(pc, "e-main", "e-car"), pc.moves);
  ok("so the pots are all right", acc(pc, "e-food").status === "ok" && acc(pc, "e-car").status === "ok", pc.accounts.map(a => a.id + ":" + a.status));
}
// --- bills: only what's still to go before payday, and money your partner pays in first covers it
{
  const {pc} = run(t => bank(t, {"e-main": 5000, "e-bills": 0, "e-food": 0, "e-car": 0}));
  const b = acc(pc, "e-bills"), rent = b.needs.filter(n => n.what === "Rent")[0], share = b.needs.filter(n => /rent share/.test(n.what))[0];
  ok("the rent before payday is needed in the bills pot", rent && rent.amount === 1200, b.needs);
  ok("the partner's rent share, landing before the rent, counts against it", share && share.amount === -500, b.needs);
  ok("so the bills pot needs the rent less the share, plus the other bills", near(b.need, b.needs.reduce((s, n) => s + n.amount, 0)), b);
  ok("and Main fills it", move(pc, "e-main", "e-bills") && near(move(pc, "e-main", "e-bills").amount, b.need), pc.moves);
}
// --- money due in after a bill doesn't count for it (the most the pot has to hold on any one day)
{
  const {pc} = run(t => { bank(t, {"e-main": 5000, "e-bills": 0, "e-food": 0, "e-car": 0}); t.transfers[0].on = "20"; });
  const b = acc(pc, "e-bills");
  ok("a share that lands after the rent doesn't make the rent smaller", b.need >= 1200, b);
}
// --- a bill's money kept in another pot until a few days before it goes
{
  const hold = t => { t.accounts.push({id: "e-hold", owner: "ethan", name: "Rent savings pot", kind: "pot", order: 2.5}); t.settings.push({person: "ethan", key: "hold.e-bills", value: "e-hold"}); };
  const far = run(t => { hold(t); bank(t, {"e-main": 5000, "e-bills": 0, "e-hold": 3000, "e-food": 0, "e-car": 0}); });
  ok("the rent 11 days off: its money stays in the pot keeping it", acc(far.pc, "e-hold").needs.some(n => n.what === "Rent") && !acc(far.pc, "e-bills").needs.some(n => n.what === "Rent"), [acc(far.pc, "e-hold").needs, acc(far.pc, "e-bills").needs]);
  ok("only the next few days' bills (and one not seen yet) move across", near((move(far.pc, "e-main", "e-bills") || {}).amount || 0, acc(far.pc, "e-bills").need), [far.pc.moves, acc(far.pc, "e-bills")]);
  ok("together they're enough", acc(far.pc, "e-hold").group >= 0, acc(far.pc, "e-hold"));
  const soon = run(t => { hold(t); bank(t, {"e-main": 5000, "e-bills": 0, "e-hold": 3000, "e-food": 0, "e-car": 0}, "2026-12-13"); }, "ethan", "2026-12-13");
  const toBills = move(soon.pc, "e-main", "e-bills"), fromHold = move(soon.pc, "e-hold", "e-main");
  ok("the rent 2 days off: its money moves across, through Main", toBills && fromHold && near(toBills.amount, fromHold.amount), soon.pc.moves);
  ok("as much as the bills pot needs for the next few days", toBills && near(toBills.amount, acc(soon.pc, "e-bills").need), [toBills, acc(soon.pc, "e-bills")]);
}
// --- a credit card: the pot that pays it off holds what's owed, no more and no less
{
  const card = (t, owed, pot) => {
    t.accounts.push({id: "e-card", owner: "ethan", name: "Credit card", kind: "credit", order: 7}, {id: "e-cardpot", owner: "ethan", name: "Card pot", kind: "pot", order: 6});
    t.bills.push({id: "e-cardbill", person: "ethan", name: "Card statement", amount: 0, account: "e-cardpot", creditAccount: "e-card", unit: "month", on: "6", start: "2026-11-01"});
    bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0, "e-card": -owed, "e-cardpot": pot});
  };
  const a = run(t => card(t, 50, 0)).pc, b = run(t => card(t, 50, 80)).pc, c = run(t => card(t, 50, 50)).pc;
  ok("£50 owed and an empty pot: £50 into it", move(a, "e-main", "e-cardpot") && near(move(a, "e-main", "e-cardpot").amount, 50), a.moves);
  ok("£80 in the pot for £50 owed: £30 back", move(b, "e-cardpot", "e-main") && near(move(b, "e-cardpot", "e-main").amount, 30), b.moves);
  ok("the same: nothing", !c.moves.some(m => m.from === "e-cardpot" || m.to === "e-cardpot"), c.moves);
}
// --- an account no bank reads: a bill already due is in its balance, so it isn't counted again
{
  const {pc} = run();
  ok("no bank: past bills aren't needed twice", !acc(pc, "e-bills").needs.some(n => n.kind === "bill" && n.date <= D), acc(pc, "e-bills").needs);
  ok("no bank: nothing is called late", !pc.accounts.some(a => a.needs.some(n => n.late)), pc.accounts.map(a => a.needs.filter(n => n.late)));
}
// --- a bank read since a bill's day that didn't see it go: it's still to pay
{
  const {pc} = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}));
  const phone = acc(pc, "e-bills").needs.filter(n => n.what === "Phone")[0];
  ok("the phone bill (5 Dec) isn't due yet on 4 Dec", phone && !phone.late, acc(pc, "e-bills").needs);
  const later = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}, "2026-12-07"), "ethan", "2026-12-07").pc;
  const p2 = acc(later, "e-bills").needs.filter(n => n.what === "Phone")[0];
  ok("on 7 Dec, read that day and not seen: still to pay, and said so", p2 && p2.late, acc(later, "e-bills").needs);
}
// --- short everywhere: the fallback pot, and then it says how short
{
  const {pc} = run(t => bank(t, {"e-main": 0, "e-bills": 0, "e-food": 0, "e-car": 0, "e-emergency": 100}));
  ok("the fallback pot is used when nothing else can", move(pc, "e-emergency", "e-main") && near(move(pc, "e-emergency", "e-main").amount, 100), pc.moves);
  ok("and what's still missing is said", pc.short > 5, pc.short);
  ok("the fallback move says why: Main hasn't enough until payday", /Main doesn't have enough for everything until payday/.test(((move(pc, "e-emergency", "e-main") || {}).why || []).map(w => w.what).join(" ")), move(pc, "e-emergency", "e-main"));
  const small = run(t => { bank(t, {"e-main": 0, "e-bills": 0, "e-food": 0, "e-car": 0, "e-emergency": 100}); t.budgets = t.budgets.filter(b => b.person !== "ethan"); t.bills = t.bills.filter(b => b.person !== "ethan"); t.transfers = []; t.loans = []; t.budgets.push({id: "e-tiny", person: "ethan", name: "Tiny", amount: 3, mode: "oneoff", account: "e-main"}); }).pc;
  ok("a few pounds short isn't worth raiding the fallback pot for", !move(small, "e-emergency", "e-main"), small);
  ok("but it's still said", small.short > 0 && small.short < 5, small.short);
}
// --- spare money: what Main has after everything, saved if you save it as it comes
{
  const rules = t => t.settings.push({person: "ethan", key: "spare.rules", value: JSON.stringify({version: 1, since: "2026-10-26", buffer: 25, savings: "e-isa", when: "soon"})});
  const base = run(t => { rules(t); bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}); }).pc;
  const mainNeed = acc(base, "e-main").need, fills = base.moves.filter(m => m.from === "e-main" && m.to !== "e-isa" && m.to !== "e-lisa").reduce((s, m) => s + m.amount, 0);
  ok("spare is Main less what it needs and what it sends to the pots", near(base.spare, 5000 - mainNeed - fills), [base.spare, mainNeed, fills]);
  ok("the buffer is part of what Main needs", acc(base, "e-main").needs.some(n => n.kind === "buffer" && n.amount === 25), acc(base, "e-main").needs);
  ok("and the spare goes to savings", move(base, "e-main", "e-isa") && move(base, "e-main", "e-isa").amount >= base.spare - 0.01, base.moves);
  const payday = run(t => { t.settings.push({person: "ethan", key: "spare.rules", value: JSON.stringify({version: 1, since: "2026-10-26", buffer: 25, savings: "e-isa", when: "payday"})}); bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}); }).pc;
  ok("saving what's spare on payday only: not mid-month", !payday.moves.some(m => m.to === "e-isa" && /Spare/.test((m.why[0] || {}).what || "")), payday.moves);
}
// --- payday, before the pay lands: nothing is asked for
{
  const {pc} = run(t => bank(t, {"e-main": 20, "e-bills": 0, "e-food": 0, "e-car": 0}, "2026-12-24"), "ethan", "2026-12-24");
  ok("waiting for the pay: no moves", pc.waiting && pc.moves.length === 0, pc);
}
// --- Sophie's side works the same way (a Space for bills, no pots of her own budgets)
{
  const {pc} = run(t => bank(t, {"s-main": 3000, "s-rent": 0, "s-savings": 0}, "2026-12-05"), "sophie", "2026-12-05");
  const r = acc(pc, "s-rent");
  ok("her bills Space needs her shares before payday", r && r.need > 0 && r.role === "bills", r);
  ok("and Main fills it", move(pc, "s-main", "s-rent") && near(move(pc, "s-main", "s-rent").amount, r.need - r.has), pc.moves);
}

// --- next month's pay, in early: kept for next month, not called spare
{
  const rules = t => t.settings.push({person: "ethan", key: "spare.rules", value: JSON.stringify({version: 1, since: "2026-10-26", buffer: 25, savings: "e-isa", when: "soon"})});
  const day = "2026-12-18";
  const base = run(t => { rules(t); bank(t, {"e-main": 3000, "e-bills": 2000, "e-food": 400, "e-car": 200}, day); }, "ethan", day).pc;
  const early = run(t => { rules(t); bank(t, {"e-main": 5400, "e-bills": 2000, "e-food": 400, "e-car": 200}, day); t.transactions.push({id: "bk-early", date: day, person: "ethan", amount: -2400, account: "e-main", note: "Employer", bankId: "x"}); }, "ethan", day).pc;
  ok("pay-sized money in days before payday is held, not spare", acc(early, "e-main").needs.some(n => n.kind === "early" && n.amount === -(-2400)), acc(early, "e-main").needs);
  ok("so the spare is what it was without it", near(early.spare, base.spare), [early.spare, base.spare]);
  const no = run(t => { rules(t); bank(t, {"e-main": 5400, "e-bills": 2000, "e-food": 400, "e-car": 200}, day); t.transactions.push({id: "bk-early", date: day, person: "ethan", amount: -2400, account: "e-main", note: "Employer", bankId: "x"}); t.settings.push({person: "ethan", key: "earlypay.no.bk-early", value: "1"}); }, "ethan", day).pc;
  ok("once you've said it isn't your pay, it's spare like any money in", no.spare > base.spare + 2000, [no.spare, base.spare]);
}

// --- after the moves: every account's balance once they're made; Main is judged on what it keeps for itself (the saving
// that waits in it goes out in the moves)
{
  const {pc} = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0, "e-emergency": 400}));
  const m = acc(pc, "e-main"), net = pc.moves.reduce((s, x) => s + (x.to === "e-main" ? x.amount : x.from === "e-main" ? -x.amount : 0), 0);
  ok("Main after the moves is what it has plus what comes in less what goes out", near(m.after, m.has + net), [m.after, m.has, net]);
  pc.accounts.filter(a => a.id !== "e-main").forEach(a => { const mv = pc.moves.filter(x => x.from === a.id || x.to === a.id).reduce((s, x) => s + (x.to === a.id ? x.amount : -x.amount), 0); ok(a.id + " after the moves adds up", near(a.after, a.has + mv), [a.after, a.has, mv]); });
  const saving = m.needs.filter(n => n.kind === "save").reduce((s, n) => s + n.amount, 0);
  ok("Main's keep leaves out the saving that goes out in the moves", saving > 0 && m.keep <= m.need - saving + 0.011, [m.keep, m.need, saving]);
  ok("and once the moves are made Main has at least what it keeps", m.after >= m.keep - 1 || pc.short > 0, [m.after, m.keep, pc.short]);
  ok("a pot's keep is its need", pc.accounts.filter(a => a.role !== "main").every(a => a.keep === a.need));
}

// --- Unplanned (a once-a-month budget that carries over, up to a number of months' worth): what isn't spent builds up
{
  const t = fixture();
  t.budgets.push({id: "e-unpl", person: "ethan", name: "Unplanned", amount: 100, mode: "oneoff", account: "e-main", carry: 3, start: "2026-10-01"});
  t.budgets.push({id: "e-old", person: "ethan", name: "Old style", amount: 50, mode: "oneoff", account: "e-main", carry: true, start: "2026-10-01"});
  const db = B.load(t, "2027-06-01");
  let per = B.periodAt(db, "ethan", "2026-12-04"); const st1 = B.budgetState(db, "ethan", per);
  const nx = B.nextPeriod(db, "ethan", per), st2 = B.budgetState(db, "ethan", nx);
  ok("Unplanned carries what wasn't spent into the next month", st2["e-unpl"].carryIn > 0 && near(st2["e-unpl"].carryIn, Math.min(300, st1["e-unpl"].left)) && near(st2["e-unpl"].avail, st2["e-unpl"].carryIn + 100), [st1["e-unpl"], st2["e-unpl"]]);
  let p2 = nx; for (let i = 0; i < 6; i++) p2 = B.nextPeriod(db, "ethan", p2);
  const st9 = B.budgetState(db, "ethan", p2);
  ok("and builds up to three months' worth on top of this month's, no more", near(st9["e-unpl"].avail, 400), st9["e-unpl"]);
  ok("a once-a-month budget marked carry: yes still starts fresh each month, as before", near(st2["e-old"].carryIn, 0) && near(st2["e-old"].avail, 50), st2["e-old"]);
  // spending from it counts, and the next month only carries what's left
  const t2 = fixture(); t2.budgets.push({id: "e-unpl", person: "ethan", name: "Unplanned", amount: 100, mode: "oneoff", account: "e-main", carry: 6, start: "2026-10-01"});
  const db2a = B.load(t2, "2027-06-01"), perA = B.periodAt(db2a, "ethan", "2026-12-04");
  t2.transactions.push({id: "x-tools", date: perA.start, person: "ethan", amount: 60, budget: "e-unpl", account: "e-main", note: "Tools"});
  const db2 = B.load(t2, "2027-06-01"), sA = B.budgetState(db2, "ethan", perA)["e-unpl"], sB = B.budgetState(db2, "ethan", B.nextPeriod(db2, "ethan", perA))["e-unpl"];
  ok("tools bought from Unplanned come off it, and only what's left carries", near(sA.spent, 60) && near(sB.carryIn, sA.left), [sA, sB]);
}

// --- a repayment to your partner due today, with no bank reading the account: it isn't in the balance until it's paid
// (balances only have a repayment once it's recorded), so it's still needed on the day, and the day after, until it is
{
  const sophie = (date, mut) => { const t = fixture(); if (mut) mut(t); const db = B.load(t, date); return {db, pc: B.potCheck(db, "sophie", date), t: B.today(db, "sophie", date)}; };
  const before = sophie("2026-12-27"), on = sophie("2026-12-28"), after = sophie("2026-12-29");
  const need = (r) => acc(r.pc, "s-main").needs.filter(n => /back/i.test(n.what) || n.kind === "bill" && n.date === "2026-12-28").reduce((a, n) => a + n.amount, 0);
  ok("repayment due today: Main still needs it", near(need(on), 200), acc(on.pc, "s-main").needs);
  ok("repayment due today: short and spare don't change on the day nothing happened", near(on.pc.short, before.pc.short) && near(on.pc.spare, before.pc.spare) && near(after.pc.short, before.pc.short), [before.pc.short, on.pc.short, after.pc.short, before.pc.spare, on.pc.spare]);
  ok("repayment due today: Home's money matches the Money tab's (nothing over what's really there)", on.t.tiles.every(x => !(x.notThere > 0.004)) || on.pc.short > 0.004, on.t.tiles);
  const paid = sophie("2026-12-28", t => t.settlements.push({id: "rp1", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28", fromAccount: "s-main", toAccount: "e-main"}));
  ok("repayment paid: it's out of Main's balance and no longer needed", near(B.balances(paid.db, "2026-12-28")["s-main"], B.balances(on.db, "2026-12-28")["s-main"] - 200) && near(need(paid), 0), acc(paid.pc, "s-main").needs);
  ok("repayment paid: the pot check is the same as before it was paid", near(paid.pc.short, on.pc.short) && near(paid.pc.spare, on.pc.spare), [paid.pc.short, on.pc.short, paid.pc.spare, on.pc.spare]);
}

// --- Main never pays out more than it has: short, the moves out of it stop at what it has, bills first
{
  const {pc} = run(t => bank(t, {"e-main": 60, "e-bills": 0, "e-food": 0, "e-car": 0, "e-emergency": 0}));
  const out = pc.moves.filter(m => m.from === "e-main").reduce((s, m) => s + m.amount, 0), into = pc.moves.filter(m => m.to === "e-main").reduce((s, m) => s + m.amount, 0);
  ok("short: the shortfall is said", pc.short > 0, pc.short);
  ok("short: the moves out of Main are no more than it has", out <= 60 + into + 0.005, pc.moves.map(m => [m.from, m.to, m.amount]));
  ok("short: what Main has goes to the bills first", move(pc, "e-main", "e-bills") && near(move(pc, "e-main", "e-bills").amount, 60) && !move(pc, "e-main", "e-food"), pc.moves.map(m => [m.from, m.to, m.amount]));
  ok("short: Main is never below nothing after the moves", acc(pc, "e-main").after > -0.005, acc(pc, "e-main").after);
}

// --- a bills pot's money taken from the pot keeping it only passes through Main: it isn't cut to pay something else
{
  const {pc} = run(t => {
    t.accounts.push({id: "e-billsave", owner: "ethan", name: "Bills saver", kind: "saving", order: 6}, {id: "e-flexpot", owner: "ethan", name: "Flex pot", kind: "pot", order: 7}, {id: "e-flex", owner: "ethan", name: "Flex", kind: "credit", order: 8});
    t.bills.push({id: "e-flexpay", person: "ethan", name: "Flex repayment", amount: 0, variable: true, account: "e-flexpot", creditAccount: "e-flex", unit: "month", on: "20", start: "2026-11-01"});
    t.settings.push({person: "ethan", key: "hold.e-bills", value: "e-billsave"});
    bank(t, {"e-main": 0, "e-bills": 0, "e-billsave": 1300, "e-food": 0, "e-car": 0, "e-emergency": 0, "e-flexpot": 0, "e-flex": -600});
  });
  const fromSaver = move(pc, "e-billsave", "e-main"), toBills = move(pc, "e-main", "e-bills");
  ok("short: what the bills saver sends through Main all goes on to the bills pot", pc.short > 0 && fromSaver && toBills && near(toBills.amount, fromSaver.amount) && !move(pc, "e-main", "e-flexpot"), pc.moves.map(m => [m.from, m.to, m.amount]));
}

// --- a Lifetime ISA's saving is only asked for up to the £4,000 a tax year
{
  const base = run(t => bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}));
  const full = base.pc.accounts.find(a => a.id === "e-main").needs.find(n => n.kind === "save" && n.to === "e-lisa");
  const {pc} = run(t => { bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}); t.settings.push({person: "ethan", key: "lisa.paidBefore.e-lisa", value: 3900}); });
  const capped = pc.accounts.find(a => a.id === "e-main").needs.find(n => n.kind === "save" && n.to === "e-lisa");
  ok("LISA: the whole saving is asked for with room", full && near(full.amount, 300), full);
  ok("LISA: only the £100 of allowance left is asked for", capped && near(capped.amount, 100) && move(pc, "e-main", "e-lisa") && near(move(pc, "e-main", "e-lisa").amount, 100), [capped, pc.moves]);
  const {pc: pc2} = run(t => { bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0}); t.settings.push({person: "ethan", key: "lisa.paidBefore.e-lisa", value: 4000}); });
  ok("LISA: nothing is asked for once the £4,000 is in", !move(pc2, "e-main", "e-lisa"), pc2.moves);
}

// --- a pot that pays for a budget is looked after as that, even with a saving budget building up in it (car upkeep in the
// Car pot): an empty one is filled for its fuel and the saving, and what's saved in it isn't given back
{
  const withUpkeep = t => t.budgets.push({id: "e-carup", person: "ethan", name: "Car upkeep", amount: 25, mode: "saving", account: "e-car"});
  const empty = run(t => { withUpkeep(t); bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 400, "e-car": 0, "e-emergency": 400}); });
  const car = acc(empty.pc, "e-car"), fuel = car.needs.find(n => n.item === "e-fuel");
  ok("car pot with upkeep: still a spending pot, on the Pots screen", car.role === "spend", car.role);
  ok("car pot with upkeep: filled for what's left of fuel and the saving", fuel && move(empty.pc, "e-main", "e-car") && near(move(empty.pc, "e-main", "e-car").amount, car.need) && car.need >= fuel.amount + 25 - 0.005, [car.needs, empty.pc.moves]);
  const full = run(t => { withUpkeep(t); bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 400, "e-car": car.need, "e-emergency": 400}); });
  ok("car pot with upkeep: with what it needs, nothing is moved either way", !move(full.pc, "e-car", "e-main") && !move(full.pc, "e-main", "e-car"), full.pc.moves);
}

// --- payday's moves made with "I've done these" on Pots (no bank reads the accounts) are made: the next payday's plan is
// the same as if they'd been ticked, whenever in the pay period they were done
{
  const next = (key, off) => {
    const t = fixture(); t.loans = []; t.transfers = [];
    ["2026-10-29", "2026-11-26"].forEach(d => { const db0 = B.load(t, d), per = B.periodAt(db0, "ethan", d), pd = B.payday(db0, "ethan", per);
      pd.moves.forEach((m, i) => t.moves.push({id: "m" + d + i, person: "ethan", date: B.addDays(per.start, off), from: m.from, to: m.to, amount: m.amount, key: key(m, per)})); });
    const db = B.load(t, "2026-12-23"), pl = B.planFor(db, "ethan", B.periodAt(db, "ethan", "2026-12-24"));
    return {remainder: pl.remainder, catchUp: pl.lines.filter(l => l.catchup).map(l => l.name + " " + l.amount)};
  };
  const ticked = next((m, per) => "pay:" + per.start + ":" + m.to, 0);
  [0, 9].forEach(off => { const done = next((m, per) => "check:" + B.addDays(per.start, off) + ":" + m.from + ":" + m.to, off);
    ok("I've done these, " + off + " days after payday: next payday's plan is as if ticked", near(done.remainder, ticked.remainder) && done.catchUp.length === 0, [done, ticked]); });
}

// --- the Flex pot holds what's owed on Flex, once: a monthly Flex repayment with an amount is part of it, not more
{
  [0, 100, 300].forEach(instalment => {
    const {pc} = run(t => {
      t.accounts.push({id: "e-flexpot", owner: "ethan", name: "Flex pot", kind: "pot", order: 7}, {id: "e-flex", owner: "ethan", name: "Flex", kind: "credit", order: 8});
      t.bills.push({id: "e-flexpay", person: "ethan", name: "Flex repayment", amount: instalment, variable: true, account: "e-flexpot", creditAccount: "e-flex", unit: "month", on: "20", start: "2026-11-01"});
      bank(t, {"e-main": 5000, "e-bills": 2000, "e-food": 400, "e-car": 160, "e-emergency": 400, "e-flexpot": 0, "e-flex": -300});
    });
    ok("Flex repayment of £" + instalment + ": the Flex pot needs the £300 owed, no more", near(acc(pc, "e-flexpot").need, 300) && move(pc, "e-main", "e-flexpot") && near(move(pc, "e-main", "e-flexpot").amount, 300), [acc(pc, "e-flexpot").needs, pc.moves]);
  });
}

// --- what payday leaves for "whatever is left" (the Cash ISA) and nobody has moved is spare, not spoken for: it never
// makes a spending budget's money look not there (Pots leaves it in Main as spare)
{
  const t = fixture(); t.loans = [];
  t.exceptions.push({id: "x-big", item: "e-pay", date: "2026-11-26", action: "amount", amount: 4000});
  ["2026-10-29", "2026-11-26"].forEach(d => { const db0 = B.load(t, d), per = B.periodAt(db0, "ethan", d), pd = B.payday(db0, "ethan", per);
    pd.moves.filter(m => m.to !== "e-isa").forEach((m, i) => t.moves.push({id: "c" + d + i, person: "ethan", date: d, from: m.from, to: m.to, amount: m.amount, key: "check:" + d + ":" + m.from + ":" + m.to})); });
  t.transactions.push({id: "car-fix", date: "2026-12-01", person: "ethan", amount: 1500, account: "e-main", note: "Car repair"});
  const db = B.load(t, D), T = B.today(db, "ethan", D), pc = B.potCheck(db, "ethan", D), fun = T.tiles.find(x => x.id === "e-fun");
  ok("remainder not moved: Pots is all set with money spare", !pc.short && pc.spare > 300, [pc.short, pc.spare]);
  ok("remainder not moved: all of Fun's £300 is there to spend", near(fun.left, 300) && !(fun.notThere > 0.004), fun);
}

// --- O3: when Pots says every pot has what it needs (nothing short), what's left to spend is all there in the engine too,
// whatever older moves the classic To do still lists (here: a food shop on Flex, its classic "pay it back" move and
// payday's classic moves, none of them made that way). Cooldown, "Can I buy this?" and the daily allowances read it.
{
  const t = fixture(); t.loans = [];
  t.accounts.push({id: "e-flexpot", owner: "ethan", name: "Flex pot", kind: "pot", order: 7}, {id: "e-flex", owner: "ethan", name: "Flex", kind: "credit", order: 8});
  t.bills.push({id: "e-flexpay", person: "ethan", name: "Flex repayment", amount: 0, variable: true, account: "e-flexpot", creditAccount: "e-flex", unit: "month", on: "20", start: "2026-11-01"});
  t.transactions.push({id: "f1", date: "2026-12-02", person: "ethan", amount: 120, budget: "e-food-b", account: "e-flex", note: "Big shop"});
  t.valuations.push({id: "bk-e-main-0", account: "e-main", date: "2026-12-03", amount: 6000, updated: 1}, {id: "bk-e-bills-0", account: "e-bills", date: "2026-12-03", amount: 2000, updated: 1});
  let db = B.load(t, D); const p0 = B.potCheck(db, "ethan", D), want = {};
  p0.accounts.forEach(a => want[a.id] = a.has);
  p0.moves.forEach(m => { want[m.from] = B.round(want[m.from] - m.amount); want[m.to] = B.round(want[m.to] + m.amount); });
  // the bank reads every pot just as Pots wants it, and Main with £5 more than it needs
  const keep = B.round(p0.accounts.find(a => a.id === "e-main").need + 5);
  Object.keys(want).forEach((a, i) => { if (/isa/.test(a)) return; t.valuations.push({id: "bk-" + a + "-" + D, account: a, date: D, amount: a === "e-main" ? keep : want[a], updated: 10 + i}); });
  db = B.load(t, D);
  const pc = B.potCheck(db, "ethan", D), T = B.today(db, "ethan", D), st = B.budgetState(db, "ethan", B.periodAt(db, "ethan", D));
  ok("O3: Pots is all set (only the saving still to go)", !pc.short && pc.moves.every(m => m.from === "e-main" && /isa/.test(m.to)), pc.moves);
  ok("O3: every area's left is its budget's left, nothing 'not there'", T.tiles.every(x => near(x.left, st[x.id].left) && !(x.notThere > 0.004)), T.tiles.map(x => [x.name, x.left, x.notThere]));
  ok("O3: and nothing arrives with the moves (they only take money out)", T.tiles.every(x => !(x.arriving > 0.004)), T.tiles);
  const al = B.dailyAllowances(db, "ethan", D, T);
  ok("O3: the daily allowances aren't cut by the classic To do", !al.cashLimited && near(al.available, al.builtUp), al);
  ok("O3: and the status isn't 'Short'", T.status !== "Short" && !(T.short > 0.004), [T.status, T.short]);
}

// --- O7: the monthly check for a pot the bank reads: a regular payment from your partner (the rent share) that the bank
// shows arriving is expected there, not a difference; one that never came is
{
  const mk = arrived => { const t = fixture(); t.loans = [];
    // the bills pot read by the bank the day before payday and on 20 December; between them the bills (paid, as the feed
    // marks them) and the partner's two shares, £140 on 1 December and £500 on 13 December (the bank only shows those in
    // the balance)
    t.valuations.push({id: "bk-e-bills-2026-11-25", account: "e-bills", date: "2026-11-25", amount: 1000, updated: 1});
    [["e-flat", "2026-12-01"], ["e-phone", "2026-12-05"], ["e-rent", "2026-12-15"]].forEach(([b, d]) => t.exceptions.push({id: "x-" + b + "-" + d + "-bankpaid-ethan", item: b, date: d, action: "paid"}));
    t.valuations.push({id: "bk-e-bills-2026-12-20", account: "e-bills", date: "2026-12-20", amount: B.round(1000 - 420 + 140 - 20 - 1200 + (arrived ? 500 : 0)), updated: 2});
    const db = B.load(t, "2026-12-20"); return B.reconcile(db, "ethan", "2026-12-20").accounts.find(a => a.id === "e-bills"); };
  const yes = mk(true), no = mk(false);
  ok("O7: the rent share the bank shows arriving isn't a difference", yes.status === "Balances agree" && near(yes.difference, 0), yes);
  ok("O7: one that never arrived is", near(no.difference, -500), no);
}

// --- a payment logged for a day still to come (before payday): what's left in its budget already has it taken off, but
// the money hasn't gone, so it waits in the pot it'll be paid from; the pot check never asks for it back
{
  const bal = {"e-main": 5000, "e-bills": 2000, "e-food": 0, "e-car": 0, "e-emergency": 400};
  const base = run(t => bank(t, bal)), food = left(base.db, "e-food-b");
  const fut = t => { bank(t, Object.assign({}, bal, {"e-food": food})); t.transactions.push({id: "fut1", person: "ethan", date: "2026-12-10", amount: 60, budget: "e-food-b", account: "e-food", note: "Big shop"}); };
  const {db, pc} = run(fut), f = acc(pc, "e-food");
  ok("FUT: the budget counts it", near(left(db, "e-food-b"), food - 60), left(db, "e-food-b"));
  ok("FUT: no move takes it back out of the pot", !move(pc, "e-food", "e-main"), pc.moves);
  ok("FUT: the pot still needs it, by its day", near(f.need, food) && f.needs.some(n => n.kind === "future" && n.date === "2026-12-10" && near(n.amount, 60)), f);
  // (one on a card waits with what's owed on it; one dated today or before is in the balance as usual)
  const {pc: pc2} = run(t => { bank(t, Object.assign({}, bal, {"e-food": food})); t.transactions.push({id: "now1", person: "ethan", date: D, amount: 60, budget: "e-food-b", account: "e-food", note: "Shop"}); });
  ok("FUT: one dated today is just spent", acc(pc2, "e-food").needs.every(n => n.kind !== "future"), acc(pc2, "e-food").needs);
}

// --- the monthly check for an account the bank reads at both ends: the bank's balances are the truth, so a move ticked
// in the app (payday's, say) that the bank's own moves already cover isn't counted on top (sweep 5: ten false differences)
{
  const t = fixture(); t.loans = [];
  t.valuations.push({id: "bk-e-food-2026-11-25", account: "e-food", date: "2026-11-25", amount: 0, updated: 1});
  // the bank moved £300 in on payday and the app's tick says £300 too (a different amount from what the bank feed would
  // pair it with, so it isn't marked as the same move); £120 was spent from the pot
  t.moves.push({id: "bkm1", person: "ethan", date: "2026-11-26", from: "e-main", to: "e-food", amount: 300, key: "bank:monzo:tx1"});
  t.moves.push({id: "tick1", person: "ethan", date: "2026-11-26", from: "e-main", to: "e-food", amount: 280, key: "pay:2026-11-26:e-food"});
  t.transactions.push({id: "bk-monzo-tx2", person: "ethan", date: "2026-12-02", amount: 120, budget: "e-food-b", account: "e-food", note: "Shop", bankId: "tx2"});
  t.valuations.push({id: "bk-e-food-2026-12-20", account: "e-food", date: "2026-12-20", amount: 180, updated: 2});
  const db = B.load(t, "2026-12-20"), r = B.reconcile(db, "ethan", "2026-12-20").accounts.find(a => a.id === "e-food");
  ok("RECON: a bank-read pot agrees with the bank, the app's tick not counted on top", r.status === "Balances agree" && near(r.difference, 0), r);
  // (one the bank never showed, and nothing else explains, is still a difference: £50 spent that the bank didn't take)
  const t2 = fixture(); t2.loans = []; t2.valuations.push({id: "bk-e-food-2026-11-25", account: "e-food", date: "2026-11-25", amount: 200, updated: 1});
  t2.transactions.push({id: "cash1", person: "ethan", date: "2026-12-02", amount: 50, budget: "e-food-b", account: "e-food", note: "Logged"});
  t2.valuations.push({id: "bk-e-food-2026-12-20", account: "e-food", date: "2026-12-20", amount: 200, updated: 2});
  const r2 = B.reconcile(B.load(t2, "2026-12-20"), "ethan", "2026-12-20").accounts.find(a => a.id === "e-food");
  ok("RECON: a payment the bank never took still shows", near(r2.difference, 50), r2);
  // (a move the bank feed itself recorded under a payday or To do key, pay:, net: or back:, is the bank's own move, not a
  // tick in the app: it counts. Before, any key but bank: was taken for a tick, so this pay month's payday moves, which
  // the feed saves under their payday keys, all showed as differences)
  const t3 = fixture(); t3.loans = [];
  t3.valuations.push({id: "bk-e-food-2026-11-25", account: "e-food", date: "2026-11-25", amount: 0, updated: 1});
  t3.moves.push({id: "bk-monzo-tx9", person: "ethan", date: "2026-11-26", from: "e-main", to: "e-food", amount: 300, key: "pay:2026-11-26:e-food", by: "bank"});
  t3.moves.push({id: "bk-monzo-tx10", person: "ethan", date: "2026-11-30", from: "e-food", to: "e-main", amount: 40, key: "back:e-food-b:2026-11-26:e-main", by: "bank"});
  t3.transactions.push({id: "bk-monzo-tx11", person: "ethan", date: "2026-12-02", amount: 120, budget: "e-food-b", account: "e-food", note: "Shop", bankId: "tx11"});
  t3.valuations.push({id: "bk-e-food-2026-12-20", account: "e-food", date: "2026-12-20", amount: 140, updated: 2});
  const r3 = B.reconcile(B.load(t3, "2026-12-20"), "ethan", "2026-12-20").accounts.find(a => a.id === "e-food");
  ok("RECON: the bank feed's own payday and To do moves count", r3.status === "Balances agree" && near(r3.difference, 0), r3);
}

// --- PLAN (round 3): Budgie 2's Plan goes by the balances, as Pots does. On payday, what Plan says payday puts into each
// pot (what it needs, less what's in it) is the move Pots asks for; before payday, the next payday starts from where the
// money will be once Pots' moves are made, so nothing is "Already in" a pot, or to "Catch up" in Main, because of the old
// To do's payday moves (round 2's open item 1). The old layout's plan is as it was.
{
  const put = (pl, a) => B.round(pl.lines.reduce((n, l) => l.account !== a ? n : n + (l.kind === "in" ? -l.amount : l.amount), 0));
  const was = B.byBalance();
  B.byBalance(true);
  const db = B.load(fixture(), "2026-12-24"), pc = B.potCheck(db, "ethan", "2026-12-24"), pl = B.planFor(db, "ethan", B.periodAt(db, "ethan", "2026-12-24"));
  ok("PLAN: the pot check on payday has moves (the made-up pots are short)", !pc.waiting && pc.moves.length >= 3 && !pc.short, pc.moves);
  pc.moves.forEach(m => ok("PLAN: on payday, what Plan puts into " + m.to + " is Pots' move", near(put(pl, m.to), m.amount), {plan: put(pl, m.to), pots: m.amount, lines: pl.lines.filter(l => l.account === m.to)}));
  ok("PLAN: nothing is 'Already in' a pot that Pots says is short", !pl.lines.some(l => l.already && pc.accounts.some(r => r.id === l.account && r.status === "short")), pl.lines.filter(l => l.already));
  const d2 = B.load(fixture(), "2026-12-28"), pc2 = B.potCheck(d2, "ethan", "2026-12-28"), nx = B.nextPeriod(d2, "ethan", pc2.period), pl2 = B.planFor(d2, "ethan", nx);
  ok("PLAN: next payday has nothing to catch up (Pots covers everything once its moves are made)", !pc2.short && !pl2.lines.some(l => l.catchup), pl2.lines.filter(l => l.catchup || l.already || l.leftover));
  const lo = pl2.lines.find(l => l.leftover);
  ok("PLAN: what's left in Main next payday is what Pots says is spare", lo && near(lo.amount, pc2.spare), {leftover: lo, spare: pc2.spare});
  // (and the old layout's plan still counts its own To do's payday moves as made)
  B.byBalance(false);
  const d3 = B.load(fixture(), "2026-12-28"), pl3 = B.planFor(d3, "ethan", B.periodAt(d3, "ethan", "2026-12-28"));
  ok("PLAN: the old layout's plan is unchanged", pl3.lines.some(l => l.already && l.account === "e-food" && near(l.amount, 200)), pl3.lines.filter(l => l.already || l.leftover || l.catchup));
  B.byBalance(was);
}

// --- SHORT (round 3): when Pots is short before payday, Home's shortfall and its "Left to spend" are one model: what's
// short comes off what's left. The made-up Sophie on her repayment day, with a £135 boiler part paid from Main: Pots
// £135 short, and Home cuts what's left by that, not by a cash model of its own. The old layout keeps its own model.
// (round 4: without the boiler part she isn't short at all: round 3's "£135 short" was the side money still to come in
// on 31 December, which pays for that part of her Fun)
{
  const was = B.byBalance();
  B.byBalance(true);
  const boiler = () => { const t = fixture(); t.transactions.push({id: "boiler", date: "2026-12-27", person: "sophie", amount: 135, note: "Boiler part", account: "s-main"}); return t; };
  ok("SHORT: without it, she isn't short (the side money still to come pays for that part of Fun)", !(B.potCheck(B.load(fixture(), "2026-12-28"), "sophie", "2026-12-28").short > 0.004));
  const db = B.load(boiler(), "2026-12-28"), pc = B.potCheck(db, "sophie", "2026-12-28"), T = B.today(db, "sophie", "2026-12-28"), S = B.summary(db, "sophie", "2026-12-28");
  const whole = B.round(T.tiles.reduce((n, x) => n + Math.max(0, x.planLeft !== undefined ? x.planLeft : x.left), 0)), left = B.round(T.tiles.reduce((n, x) => n + Math.max(0, x.left), 0));
  ok("SHORT: the made-up day is short before payday", pc.short > 0.004 && !pc.waiting, pc.short);
  ok("SHORT: Home's shortfall is Pots'", near(T.short, pc.short) && T.status === "Short", [T.short, pc.short, T.status]);
  ok("SHORT: Left to spend is what's left less what's short", near(left, whole - pc.short), {left, whole, short: pc.short});
  ok("SHORT: the partner tab says the same", near(S.leftToSpend + S.unplannedLeft, left), [S.leftToSpend, S.unplannedLeft, left]);
  B.byBalance(false);
  const d3 = B.load(boiler(), "2026-12-28"), T3 = B.today(d3, "sophie", "2026-12-28");
  ok("SHORT: the old layout keeps its own model", T3.tiles.some(x => near(x.notThere || 0, 335)), T3.tiles.map(x => [x.name, x.notThere]));
  B.byBalance(was);
}

// --- EARLY (round 3): pay that looks like it came early (not said to be the pay yet) is next pay month's. Pots keeps it in
// Main; Plan's next payday counted it twice, as the pay and again as "Left in Main account from last month £2,400"
{
  const was = B.byBalance(); B.byBalance(true);
  const mk = early => { const t = fixture(); t.loans = [];
    const bal = {"e-main": 900, "e-bills": 1700, "e-food": 120, "e-car": 40, "e-emergency": 400};
    Object.keys(bal).forEach((a, i) => t.valuations.push({id: "bk-" + a + "-2026-12-21", account: a, date: "2026-12-21", amount: bal[a], updated: 10 + i}));
    if (early) t.transactions.push({id: "bk-monzo-early", bankId: "early", person: "ethan", date: "2026-12-22", amount: -2400, account: "e-main", note: "ACME LTD"});
    return B.load(t, "2026-12-22"); };
  const plan = db => { const pc = B.potCheck(db, "ethan", "2026-12-22"); return {pc, pl: B.planFor(db, "ethan", B.nextPeriod(db, "ethan", pc.period))}; };
  const a = plan(mk(false)), b = plan(mk(true));
  ok("EARLY: Pots keeps the early pay in Main", acc(b.pc, "e-main").needs.some(n => n.kind === "early" && near(n.amount, 2400)) && near(b.pc.spare, a.pc.spare), acc(b.pc, "e-main").needs);
  ok("EARLY: Plan's next payday counts the pay once", near(b.pl.left === undefined ? B.kinds(b.pl.lines).left : b.pl.left, a.pl.left === undefined ? B.kinds(a.pl.lines).left : a.pl.left) && !b.pl.lines.some(l => l.leftover && l.amount > 2000), b.pl.lines.filter(l => l.kind === "in").map(l => [l.name, l.amount]));
  const rem = pl => (pl.lines.find(l => l.remainder) || {}).amount;
  ok("EARLY: and whatever is left is the same as without it", near(rem(b.pl), rem(a.pl)), [rem(a.pl), rem(b.pl)]);
  B.byBalance(was);
}

// --- FLEXPLAN (combine 3): a card's repayment due before the next payday (Monzo Flex's) takes what's owed on the card,
// which is what Pots has its pot hold now, so Plan's next payday has no "Catch up Flex pot £2.37" from the repayment's
// £40 estimate. Made-up household; no bank, so the pay counts on its day.
{
  const was = B.byBalance(); B.byBalance(true);
  const mk = owed => { const t = fixture();
    t.accounts.push({id: "e-flexpot", owner: "ethan", name: "Flex pot", kind: "pot", order: 7}, {id: "e-flex", owner: "ethan", name: "Flex", kind: "credit", order: 8});
    t.bills.push({id: "e-flexpay", person: "ethan", name: "Flex repayment", amount: 40, variable: true, account: "e-flexpot", creditAccount: "e-flex", unit: "month", on: "20", start: "2026-11-01"});
    t.valuations.push({id: "fx-1", account: "e-flex", date: "2026-12-28", amount: -owed}, {id: "fx-2", account: "e-flexpot", date: "2026-12-28", amount: owed});
    return B.load(t, "2026-12-28"); };
  [37.63, 52.1].forEach(owed => {
    const db = mk(owed), pc = B.potCheck(db, "ethan", "2026-12-28"), nx = B.nextPeriod(db, "ethan", pc.period), pl = B.planFor(db, "ethan", nx);
    const fp = acc(pc, "e-flexpot");
    ok("FLEXPLAN: Pots has the Flex pot hold what's owed (" + owed + ")", !pc.short && near(fp.has, owed) && !pc.moves.some(m => m.to === "e-flexpot" || m.from === "e-flexpot"), {fp, moves: pc.moves});
    ok("FLEXPLAN: Plan's next payday has nothing to catch up in the Flex pot (" + owed + ")", !pl.lines.some(l => l.account === "e-flexpot" && (l.catchup || l.already)), pl.lines.filter(l => l.account === "e-flexpot"));
  });
  B.byBalance(was);
}

// --- LENT (combine 3): money lent by someone outside Budgie (a made-up £3,600 car loan from Dad) is for what it was lent
// for. Until its first repayment it's kept in Main, so spare-money rules never sweep it to savings and Plan's next payday
// doesn't count it as left over for "whatever is left"; only as far as Main has it spare (nothing is made short), and
// what's paid out of Main since that isn't in a budget or a bill (the car) is taken to be what it was for.
{
  const was = B.byBalance(); B.byBalance(true);
  const mk = (loan, rules, extra) => { const t = fixture();
    if (rules) t.settings.push({person: "ethan", key: "spare.rules", value: JSON.stringify({version: 1, since: "2026-12-01", savings: "e-emergency"})});
    t.transactions.push({id: "dad-in", date: "2026-12-26", person: "ethan", amount: -3600, account: "e-main", note: "From Dad"});
    if (loan) t.loans.push({id: "car", lender: "out:Dad", borrower: "ethan", name: "Car", amount: 3600, date: "2026-12-26", repay: 300, repayFrom: "2027-02-15", repayDay: "15"});
    (extra || []).forEach(x => t.transactions.push(x));
    return t; };
  const run = (t, day) => { const d = B.load(t, day), pc = B.potCheck(d, "ethan", day), pl = B.planFor(d, "ethan", B.nextPeriod(d, "ethan", pc.period)); return {d, pc, pl, swept: B.round(pc.moves.filter(m => m.to === "e-emergency").reduce((n, m) => n + m.amount, 0)), lo: (pl.lines.find(l => l.leftover) || {}).amount || 0}; };
  const base = run(mk(false, true), "2026-12-28"), lent = run(mk(true, true), "2026-12-28");
  ok("LENT: without a loan the £3,600 in is spare, and the rule saves it", base.swept > 3600, base.swept);
  ok("LENT: lent by Dad, it isn't swept to savings", near(lent.swept, base.swept - 3600) && !lent.pc.short, {swept: lent.swept, base: base.swept});
  ok("LENT: Main keeps it, for what it was lent for", near(lent.pc.lent, 3600) && acc(lent.pc, "e-main").needs.some(n => n.kind === "lent" && near(n.amount, 3600) && /Dad/.test(n.what)), acc(lent.pc, "e-main").needs);
  const pb = run(mk(false, false), "2026-12-28"), pl = run(mk(true, false), "2026-12-28");
  ok("LENT: Plan's next payday doesn't count it as left over", near(pl.lo, pb.lo - 3600), {lent: pl.lo, base: pb.lo});
  // (the car bought from Main: that much of it is spent, and Main's own spare is saved again)
  const bought = run(mk(true, true, [{id: "carbuy", date: "2027-01-05", person: "ethan", amount: 3500, account: "e-main", note: "Car"}]), "2027-01-06");
  ok("LENT: once the car is bought, only what's left of the loan is kept", near(bought.pc.lent, 100) && !bought.pc.short, {lent: bought.pc.lent, short: bought.pc.short});
  // (Main short of it: nothing is made short by keeping it)
  const tight = run(mk(true, true, [{id: "big", date: "2026-12-27", person: "ethan", amount: 9000, account: "e-main", note: "Holiday", budget: "e-fun"}]), "2026-12-28");
  ok("LENT: kept only as far as Main has it spare, never making anything short", tight.pc.lent <= 3600 && near(tight.pc.short, run(mk(false, true, [{id: "big", date: "2026-12-27", person: "ethan", amount: 9000, account: "e-main", note: "Holiday", budget: "e-fun"}]), "2026-12-28").pc.short), {lent: tight.pc.lent, short: tight.pc.short});
  // (from the first repayment, it's no longer kept)
  const later = run(mk(true, true), "2027-02-16");
  ok("LENT: from the first repayment it isn't kept", !(later.pc.lent > 0.004));
  // (a loan between the two of you isn't this: the fixture's Sofa IOU keeps nothing)
  ok("LENT: an IOU between you two keeps nothing", !B.lentFor(base.d, "sophie", "2026-12-28").length && !B.lentFor(base.d, "ethan", "2026-12-28").length);
  B.byBalance(was);
}

// --- TOPUP (combine 3): in Budgie 2, money Pots took out of the fallback pot is put back on the next payday ("Top up
// Emergency pot") whether the bank made the move or it was ticked on Home with "I've done these" (no bank): the plan was
// different with a bank and without one (round 3 sweep 1's open item 3). The old layout is as it was.
{
  const was = B.byBalance();
  const top = (bb, key) => { B.byBalance(bb); const t = fixture(); t.moves.push({id: "tu-1", date: "2026-12-30", person: "ethan", from: "e-emergency", to: "e-main", amount: 100, key: key + ":2026-12-30:e-emergency:e-main"});
    const d = B.load(t, "2027-01-05"), pl = B.planFor(d, "ethan", B.nextPeriod(d, "ethan", B.periodAt(d, "ethan", "2027-01-05"))); return B.round(pl.lines.filter(l => l.kind === "topup").reduce((n, l) => n + l.amount, 0)); };
  ok("TOPUP: made by the bank, it's put back", near(top(true, "bank"), 100));
  ok("TOPUP: ticked on Home without a bank, it's put back too", near(top(true, "check"), 100), top(true, "check"));
  ok("TOPUP: the old layout is unchanged", near(top(false, "bank"), 100) && near(top(false, "check"), 0));
  B.byBalance(was);
}

console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
process.exit(fails ? 1 : 0);
