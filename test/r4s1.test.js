// Run with: node test/r4s1.test.js
// Round 4 sweep 1: the bugs the engine fuzzer (test/fuzz.test.js) found, each as a small case of its own.
// Made-up household only.
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
B.byBalance(true);

// DUPNAME. Your partner's split payment counts in your budget of the same name, once: with two of yours of that name running
// in the same pay month (an old Food ending as a new one starts), only the first has it. Before, both did, so your share
// was counted twice (spent, Home, Pots' keep for both, and the Sunday email).
{
  const t = fixture();
  t.budgets.push({id: "s-food2", person: "sophie", name: "Food", amount: 60, mode: "oneoff", account: "s-main", start: "2027-01-01"});
  t.transactions.push({id: "dup-1", date: "2027-01-05", person: "ethan", amount: 40, note: "Shop", budget: "e-food-b", account: "e-food", split: "half"});
  const day = "2027-01-06", db = B.load(t, day), per = B.periodAt(db, "sophie", day), st = B.budgetState(db, "sophie", per);
  ok("DUPNAME: both of Sophie's Food budgets run this pay month", !!st["s-food"] && !!st["s-food2"], Object.keys(st));
  ok("DUPNAME: her half of Ethan's split shop counts once, in the first", st["s-food"].spent === 20 && st["s-food2"].spent === 0, [st["s-food"].spent, st["s-food2"].spent]);
  ok("DUPNAME: the rule is the engine's own, for the screens and the email", B.sameBudget(db, db.byId["s-food"], db.transactions.find(x => x.id === "dup-1")) && !B.sameBudget(db, db.byId["s-food2"], db.transactions.find(x => x.id === "dup-1")));
  const home = B.today(db, "sophie", day).tiles.filter(x => /^Food$/.test(x.name)), spent = home.reduce((n, x) => n + x.spent, 0);
  ok("DUPNAME: Home's Food areas have £20 spent between them", B.round(spent) === 20, home.map(x => [x.id, x.spent]));
  // (and with only one Food, it's that one's, as before)
  const t2 = fixture(); t2.transactions.push({id: "dup-2", date: "2027-01-05", person: "ethan", amount: 40, note: "Shop", budget: "e-food-b", account: "e-food", split: "half"});
  const db2 = B.load(t2, day), st2 = B.budgetState(db2, "sophie", B.periodAt(db2, "sophie", day));
  ok("DUPNAME: one Food: it has her £20", st2["s-food"].spent === 20, st2["s-food"].spent);
}

// PAYGAP. Pay that doesn't come for two months running (unpaid leave, say): the pay month runs from the last payday to the
// next one, whichever day you ask about. Before, a day more than ten weeks from either payday got a made-up 30-day month
// (or one starting on the day tracking started), so two days of the same stretch were in different pay months, and the
// budgets, the plan and Pots disagreed from one day to the next.
{
  const t = fixture();
  t.exceptions.push({id: "gap1", item: "s-pay", date: "2027-01-28", action: "skip"}, {id: "gap2", item: "s-pay", date: "2027-02-26", action: "skip"});
  // (28 March 2027 is a Sunday and Friday 26 March is Good Friday, so that pay comes on Thursday 25 March)
  const db = B.load(t, "2027-03-20"), want = ["2026-12-24", "2027-03-25"], seen = {};
  for (let d = "2026-12-24"; d < "2027-03-25"; d = B.addDays(d, 1)) { const per = B.periodAt(db, "sophie", d); seen[per.start + ">" + per.next] = (seen[per.start + ">" + per.next] || 0) + 1; }
  ok("PAYGAP: every day from 24 December to 24 March is in one pay month", JSON.stringify(Object.keys(seen)) === JSON.stringify([want.join(">")]), seen);
  const per = B.periodAt(db, "sophie", "2027-03-10");
  ok("PAYGAP: it's a pay month that started on payday", per.pay && !per.opening && !per.noPayday, per);
  ok("PAYGAP: the next pay month starts on the next payday", B.nextPeriod(db, "sophie", per).start === "2027-03-25", B.nextPeriod(db, "sophie", per));
  ok("PAYGAP: the pay month before is the usual one", B.prevPeriod(db, "sophie", per).start === "2026-11-27", B.prevPeriod(db, "sophie", per));
  // (tracking that starts long after the last payday still has its opening pay month start on that payday)
  const t2 = fixture(); t2.settings.forEach(s => { if (s.person === "sophie") s.value = "2027-03-01"; });
  t2.exceptions.push({id: "gap3", item: "s-pay", date: "2027-01-28", action: "skip"}, {id: "gap4", item: "s-pay", date: "2027-02-26", action: "skip"});
  const db2 = B.load(t2, "2027-03-05"), p2 = B.periodAt(db2, "sophie", "2027-03-05");
  ok("PAYGAP: tracking started in the gap: the opening pay month is the stretch", p2.start === "2026-12-24" && p2.next === "2027-03-25" && p2.opening, p2);
}

// SHORT0. Budgie 2: Home's shortfall is Pots' even when every area is used up. Before, with nothing left to spend, today()
// kept its own cash model's figure (£5,100 here against Pots' £2,920), so the engine had two "short before payday" figures.
{
  const t = fixture(), day = "2027-01-04";
  ["e-main", "e-bills", "e-food", "e-car", "e-emergency"].forEach((a, i) => t.valuations.push({id: "sh0-" + i, account: a, date: "2027-01-02", amount: a === "e-emergency" ? 100 : 0}));
  [["e-food-b", "e-food", 900], ["e-fuel", "e-car", 400], ["e-fun", "e-main", 700]].forEach(([b, a, n], i) => t.transactions.push({id: "sh0-t" + i, date: "2027-01-03", person: "ethan", amount: n, budget: b, account: a}));
  const db = B.load(t, day), pc = B.potCheck(db, "ethan", day), T = B.today(db, "ethan", day);
  ok("SHORT0: every area is used up", T.tiles.every(x => x.left <= 0), T.tiles.map(x => [x.name, x.left]));
  ok("SHORT0: Pots is short", pc.short > 100, pc.short);
  ok("SHORT0: Home's shortfall is Pots'", T.short === pc.short && T.status === "Short", [T.short, pc.short, T.status]);
  // (the old layout keeps its own model)
  B.byBalance(false); const dbC = B.load(t, day), TC = B.today(dbC, "ethan", day); B.byBalance(true);
  ok("SHORT0: the old layout is unchanged", TC.short === 3200, TC.short);
}

// tiny households of one, built here: a person, their accounts with opening balances, and whatever else the case needs
const tiny = (accounts, more) => Object.assign({
  people: [{id: "a", name: "Alex", potWord: "pot"}],
  accounts: accounts.map((a, i) => Object.assign({owner: "a", order: i + 1}, a)), income: [], bills: [], budgets: [], splits: [], transfers: [],
  transactions: [], moves: [], settlements: [], loans: [], goals: [], amounts: [], exceptions: [], meta: [],
  valuations: accounts.map(a => ({id: "v-" + a.id, account: a.id, date: "2027-03-01", amount: a.open || 0})),
  settings: [{id: "st-a", person: "a", key: "start", value: "2027-03-02"}]}, more || {});

// HOLDFB. Money a bills pot takes from the pot keeping it only passes through Main, so it isn't counted as Main's own
// spending: when Main is short, the fallback pot covers what Main lacks and no more. Before, it was asked for the bills
// pot's money on top (£400 out of savings for a £200 gap), and when the fallback pot was that keeper too, more than it had
// (£1,986.88 out of £1,715.76).
{
  const t0 = tiny([{id: "a-main", name: "Main account", kind: "main", open: 300}, {id: "a-bills", name: "Bills pot", kind: "pot"}, {id: "a-keep", name: "Bills saver", kind: "saving", open: 500}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 1000}], {
    bills: [{id: "phone", person: "a", name: "Phone", amount: 500, account: "a-main", unit: "month", on: "31", start: "2027-01-01"}, {id: "ins", person: "a", name: "Insurance", amount: 200, account: "a-bills", unit: "month", on: "30", start: "2027-01-01"}]});
  t0.settings.push({id: "hold0", person: "a", key: "hold.a-bills", value: "a-keep"});
  const pc0 = B.potCheck(B.load(t0, "2027-03-29"), "a", "2027-03-29"), mv = (f, to) => (pc0.moves.find(m => m.from === f && m.to === to) || {}).amount || 0;
  ok("HOLDFB: Main £200 short: the fallback gives £200", mv("a-save", "a-main") === 200 && pc0.short === 0, pc0.moves.map(m => [m.from, m.to, m.amount]));
  ok("HOLDFB: and the bills pot's £200 comes from the pot keeping it", mv("a-keep", "a-main") === 200 && mv("a-main", "a-bills") === 200, pc0.moves.map(m => [m.from, m.to, m.amount]));
}
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main"}, {id: "a-bills", name: "Bills pot", kind: "pot"}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 1715.76}], {
    bills: [{id: "phone", person: "a", name: "Phone", amount: 585.96, account: "a-main", unit: "month", on: "31", start: "2027-01-01"}, {id: "ins", person: "a", name: "Insurance", amount: 203.74, account: "a-bills", unit: "month", on: "30", start: "2027-01-01"}]});
  t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-save"});
  const day = "2027-03-30", db = B.load(t, day), pc = B.potCheck(db, "a", day), out = pc.moves.filter(m => m.from === "a-save").reduce((n, m) => n + m.amount, 0);
  ok("HOLDFB: the fallback pot gives no more than it has", out <= 1715.76 + 0.005, pc.moves.map(m => [m.from, m.to, m.amount]));
  ok("HOLDFB: what it can't cover is said as short", B.round(pc.short) === B.round(585.96 + 203.74 - 1715.76 > 0 ? 585.96 + 203.74 - 1715.76 : 0) || pc.short === 0, pc.short);
  // made: nothing more is asked, and it's all there
  pc.moves.forEach((m, i) => t.moves.push({id: "hm" + i, date: day, person: "a", from: m.from, to: m.to, amount: m.amount, key: "check:" + day + ":" + m.from + ":" + m.to, batch: "hb"}));
  const db2 = B.load(t, day), pc2 = B.potCheck(db2, "a", day), bal = B.balances(db2, day);
  ok("HOLDFB: after the moves no pot is below nothing", Object.keys(bal).every(a => bal[a] > -0.005), bal);
  ok("HOLDFB: after the moves no more are asked for", pc2.moves.length === 0, pc2.moves.map(m => [m.from, m.to, m.amount]));
  // (the same with the fallback short of both: what's short is said, and the fallback is emptied, not overdrawn)
  const t3 = JSON.parse(JSON.stringify(t)); t3.moves = []; t3.valuations.find(v => v.account === "a-save").amount = 600;
  const pc3 = B.potCheck(B.load(t3, day), "a", day), out3 = pc3.moves.filter(m => m.from === "a-save").reduce((n, m) => n + m.amount, 0);
  ok("HOLDFB: a fallback with less: it gives what it has, and the rest is short", B.round(out3) === 600 && B.round(pc3.short) === B.round(585.96 + 203.74 - 600), [out3, pc3.short]);
}

// ENDCARRY. A budget that has ended carries nothing into the next pay month, so Plan doesn't keep its carry-over in the pot.
// Before, Plan's next payday still held Treats' £60 in the Food pot ("Already in Food pot" £60 too small), so what Plan said
// payday puts in (£148.52) wasn't Pots' move (£88.52).
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 500}, {id: "a-food", name: "Food pot", kind: "pot"}], {
    income: [{id: "pay", person: "a", name: "Pay", amount: 1500, account: "a-main", isPay: true, unit: "month", on: "28", shift: "previous working day", start: "2027-01-01"}],
    budgets: [{id: "food", person: "a", name: "Food", amount: 200, mode: "weekly", account: "a-food", carry: true}, {id: "treats", person: "a", name: "Treats", amount: 60, mode: "daily", account: "a-food", carry: true, end: "2027-05-05"}],
    transactions: [{id: "ec1", date: "2027-04-02", person: "a", amount: 150, budget: "food", account: "a-food"}, {id: "ec2", date: "2027-04-03", person: "a", amount: 20, budget: "treats", account: "a-food"}]});
  B.potCheck(B.load(t, "2027-03-26"), "a", "2027-03-26").moves.forEach((m, i) => t.moves.push({id: "ec-m" + i, date: "2027-03-26", person: "a", from: m.from, to: m.to, amount: m.amount, key: "check:2027-03-26:" + m.from + ":" + m.to}));
  const day = "2027-04-28", db = B.load(t, day), per = B.periodAt(db, "a", day), pl = B.planFor(db, "a", per), pc = B.potCheck(db, "a", day);
  const put = B.round(pl.lines.filter(l => l.account === "a-food").reduce((n, l) => n + (l.kind === "in" ? -l.amount : l.amount), 0)), into = B.round(pc.moves.filter(m => m.to === "a-food").reduce((n, m) => n + m.amount, 0));
  ok("ENDCARRY: Treats has ended by this pay month", !B.budgetState(db, "a", per).treats, Object.keys(B.budgetState(db, "a", per)));
  ok("ENDCARRY: what Plan says payday puts in the Food pot is Pots' move", put === into && into === 88.52, [put, into]);
}

// NETSAVE. A saving that goes into a pot giving money in the same moves (the pot keeping a bills pot's money, with a saving
// budget of its own) is netted into one move; once that move is ticked on Pots, the saving counts as made. Before, the move
// alone didn't say a saving went in, so Pots asked for the saving again straight after ("Main to Bills saver £50").
{
  const run = (keep, rent) => {
    const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 0}, {id: "a-bills", name: "Bills pot", kind: "pot"}, {id: "a-keep", name: "Bills saver", kind: "saving", open: keep}], {
      income: [{id: "pay", person: "a", name: "Pay", amount: 1500, account: "a-main", isPay: true, unit: "month", on: "28", shift: "previous working day", start: "2027-01-01"}],
      bills: [{id: "rent", person: "a", name: "Rent", amount: rent, account: "a-bills", unit: "month", on: "30", start: "2027-01-01"}],
      budgets: [{id: "fund", person: "a", name: "Bills fund", amount: 50, mode: "saving", account: "a-keep"}]});
    t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-keep"});
    // (tracking starts on payday, 28 April)
    t.settings.find(x => x.key === "start").value = "2027-04-28"; t.valuations.forEach(v => { v.date = "2027-04-27"; });
    const day = "2027-04-28", pc = B.potCheck(B.load(t, day), "a", day);
    pc.moves.forEach((m, i) => t.moves.push({id: "ns" + i, date: day, person: "a", from: m.from, to: m.to, amount: m.amount, key: "check:" + day + ":" + m.from + ":" + m.to + (m.saved > 0.004 ? ":saved:" + m.saved : "") + (m.savedFor || []).map(x => ":saved:" + x.amount + "@" + x.acc).join(""), batch: "nsb"}));
    const db2 = B.load(t, day), pc2 = B.potCheck(db2, "a", day);
    return {pc, pc2, bal: B.balances(db2, day)};
  };
  // the saver gives the bills pot £400 for Monday's rent and takes the £50 saving: one move of £350 out of it
  const r = run(1000, 400), out = r.pc.moves.find(m => m.from === "a-keep");
  ok("NETSAVE: one move out of the saver, the saving netted in", !!out && out.amount === 350 && out.saved === 50, r.pc.moves.map(m => [m.from, m.to, m.amount, m.saved]));
  ok("NETSAVE: once it's ticked, the saving isn't asked for again", r.pc2.moves.length === 0, r.pc2.moves.map(m => [m.from, m.to, m.amount]));
  ok("NETSAVE: and the money is where it should be", r.bal["a-bills"] === 400 && r.bal["a-keep"] === 650 && r.bal["a-main"] === 1450, r.bal);
  // (the other way: the saving bigger than what the saver gives, one move into it)
  const r2 = run(1000, 30), in2 = r2.pc.moves.find(m => m.to === "a-keep");
  ok("NETSAVE: a move into the saver for the saving less what it gives", !!in2 && in2.amount === 20 && in2.saved === 50, r2.pc.moves.map(m => [m.from, m.to, m.amount, m.saved]));
  ok("NETSAVE: once it's ticked, nothing more", r2.pc2.moves.length === 0, r2.pc2.moves.map(m => [m.from, m.to, m.amount]));
  // (and when what the saver gives and the saving cancel out, to nothing or to less than £1, no move into or out of it is
  // asked for: the saving rides on the bills pot's move, so it still counts once that's ticked)
  for (const keep of [50, 50.5]) {
    const r3 = run(keep, 400);
    ok("NETSAVE: saver with £" + keep + ": no move into or out of it", !r3.pc.moves.some(m => m.from === "a-keep" || m.to === "a-keep"), r3.pc.moves.map(m => [m.from, m.to, m.amount, m.savedFor]));
    ok("NETSAVE: saver with £" + keep + ": the bills pot's move carries the saving", JSON.stringify((r3.pc.moves.find(m => m.to === "a-bills") || {}).savedFor) === JSON.stringify([{acc: "a-keep", amount: 50}]), r3.pc.moves.map(m => [m.from, m.to, m.amount, m.savedFor]));
    ok("NETSAVE: saver with £" + keep + ": once ticked, nothing more", r3.pc2.moves.length === 0, r3.pc2.moves.map(m => [m.from, m.to, m.amount]));
  }
}

// FBKEEP. The fallback pot that keeps a bills pot's money for a bill a few days off isn't raided for Main: that money is
// the bill's. Before, Pots took it to cover Main (£200 of the gym's £684), and the gym's pot was then short on the day.
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 300}, {id: "a-fun", name: "Gym pot", kind: "pot"}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 684}], {
    bills: [{id: "phone", person: "a", name: "Phone", amount: 500, account: "a-main", unit: "month", on: "31", start: "2027-01-01"}, {id: "gym", person: "a", name: "Gym", amount: 684, account: "a-fun", unit: "month", on: "1", start: "2027-01-01"}]});
  t.settings.push({id: "hold", person: "a", key: "hold.a-fun", value: "a-save"});
  const day = "2027-03-27", pc = B.potCheck(B.load(t, day), "a", day);
  ok("FBKEEP: nothing is taken from the money kept for the gym", !pc.moves.some(m => m.from === "a-save"), pc.moves.map(m => [m.from, m.to, m.amount]));
  ok("FBKEEP: Main's £200 gap is said as short", pc.short === 200, pc.short);
  // (with more in it than the gym needs, the rest covers Main)
  t.valuations.find(v => v.account === "a-save").amount = 784;
  const pc2 = B.potCheck(B.load(t, day), "a", day);
  ok("FBKEEP: what's more than the gym's covers Main", (pc2.moves.find(m => m.from === "a-save") || {}).amount === 100 && pc2.short === 100, [pc2.moves.map(m => [m.from, m.to, m.amount]), pc2.short]);
}

// LATERIN. "Whatever is left" counts the money still to come in before payday (side money, a regular payment from your
// partner); that part of it is only needed once the money lands, so Pots doesn't call the pay month short. Before, the
// made-up Sophie was "£160 short before payday" on payday (Fun cut to £717.50) and "£135 short" on her repayment day,
// until her £200 side money came in on the last working day; the Sunday email said so too.
{
  for (const [day, inDay] of [["2026-11-27", "2026-11-30"], ["2026-12-28", "2026-12-31"]]) {
    const db = B.load(fixture(), day), pc = B.potCheck(db, "sophie", day), T = B.today(db, "sophie", day), fun = T.tiles.find(x => x.mode === "remainder");
    ok("LATERIN: " + day + ": not short", !(pc.short > 0.004) && T.status !== "Short", [pc.short, T.status]);
    ok("LATERIN: " + day + ": all of Fun is there to spend", !(fun.notThere > 0.004), fun);
    const part = pc.accounts.find(r => r.id === "s-main").needs.find(n => n.lands);
    ok("LATERIN: " + day + ": the part the side money pays for is needed from when it lands", !!part && part.date === inDay && part.amount === 200, pc.accounts.find(r => r.id === "s-main").needs);
  }
  // (once it has landed, nothing's left waiting for it)
  const db = B.load(fixture(), "2026-11-30"), need = B.potCheck(db, "sophie", "2026-11-30").accounts.find(r => r.id === "s-main").needs;
  ok("LATERIN: once it's in, Fun's left is one need again", need.filter(n => /^Fun left/.test(n.what)).length === 1 && !need.some(n => n.lands), need);
  // (and a real shortfall is still said: a £135 boiler part paid from Main)
  const t = fixture(); t.transactions.push({id: "li-boiler", date: "2026-12-27", person: "sophie", amount: 135, note: "Boiler part", account: "s-main"});
  ok("LATERIN: a real shortfall is still said", B.potCheck(B.load(t, "2026-12-28"), "sophie", "2026-12-28").short === 135);
}

// LISATY. A pay month that starts before 6 April, with its Lifetime ISA move made after it: once the move is made, Pots
// doesn't ask for the same again. Before, the move (now in the new tax year) counted as already in on top of the old tax
// year's room, so the plan's LISA line grew by it and Pots asked for £447.60 a second time.
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main"}, {id: "a-lisa", name: "Lifetime ISA", kind: "lisa"}], {
    income: [{id: "pay", person: "a", name: "Pay", amount: 3100, account: "a-main", isPay: true, unit: "week", every: 2, start: "2027-01-08"}],
    budgets: [{id: "lisa", person: "a", name: "Lifetime ISA", amount: 1200, mode: "saving", account: "a-lisa"}]});
  t.settings.find(x => x.key === "start").value = "2027-02-02"; t.valuations.forEach(v => { v.date = "2027-02-01"; });
  t.settings.push({id: "lpb", person: "a", key: "lisa.paidBefore.a-lisa", value: "3552.40"});
  const day = "2027-04-06", pc = B.potCheck(B.load(t, day), "a", day), mv = pc.moves.find(m => m.to === "a-lisa");
  ok("LISATY: the pay month started on Friday 2 April, in the old tax year, with £447.60 of its room left", B.periodAt(B.load(t, day), "a", day).start === "2027-04-02" && !!mv && mv.amount === 447.6, pc.moves.map(m => [m.from, m.to, m.amount]));
  pc.moves.forEach((m, i) => t.moves.push({id: "lt" + i, date: day, person: "a", from: m.from, to: m.to, amount: m.amount, key: "check:" + day + ":" + m.from + ":" + m.to, batch: "ltb"}));
  const db2 = B.load(t, day), pc2 = B.potCheck(db2, "a", day);
  ok("LISATY: once it's made, nothing more is asked for", pc2.moves.length === 0, pc2.moves.map(m => [m.from, m.to, m.amount]));
  ok("LISATY: and the plan's LISA line stays what was asked", B.planFor(db2, "a", B.periodAt(db2, "a", day)).lines.find(l => l.account === "a-lisa").amount === 447.6);
  ok("LISATY: the new tax year has £447.60 paid in", B.lisa(db2, "a-lisa", day).paidThisYear === 447.6, B.lisa(db2, "a-lisa", day).paidThisYear);
}

// KEEPCUT. When Main can't pay for everything, the moves out of it stop at what it has; a pot keeping a bills pot's money
// still gives the bills pot's money (through Main). Before, cutting the keeper's own top-up to nothing dropped its whole
// move, so Main was asked to pay the bills pot £94.72 it didn't have (it had £1.42).
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main", open: 1.42}, {id: "a-bills", name: "Bills pot", kind: "pot"}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 778.92}], {
    bills: [{id: "rent", person: "a", name: "Rent", amount: 397.25, account: "a-bills", unit: "month", on: "1", shift: "next working day", start: "2028-08-01"}, {id: "water", person: "a", name: "Water", amount: 290.44, account: "a-bills", unit: "month", on: "14", start: "2028-08-01"}],
    transactions: [{id: "kc1", date: "2028-10-28", person: "a", amount: 94.72, note: "Hardware shop", account: "a-bills"}],
    // (paid on the last Friday, but not on 27 October: payday is 24 November, so both bills come before it)
    income: [{id: "pay", person: "a", name: "Pay", amount: 2150, account: "a-main", isPay: true, unit: "month", on: "last friday", start: "2028-08-01"}],
    exceptions: [{id: "kc-skip", item: "pay", date: "2028-10-27", action: "skip"}]});
  t.settings.find(x => x.key === "start").value = "2028-10-06"; t.valuations.forEach(v => { v.date = "2028-10-27"; });
  t.settings.push({id: "hold", person: "a", key: "hold.a-bills", value: "a-save"}, {id: "spare", person: "a", key: "spare.rules", value: JSON.stringify({version: 1, since: "2028-10-06", buffer: 50, savings: "a-save"})});
  const day = "2028-10-28", pc = B.potCheck(B.load(t, day), "a", day);
  const mainAfter = B.round(1.42 + pc.moves.reduce((n, m) => n + (m.to === "a-main" ? m.amount : m.from === "a-main" ? -m.amount : 0), 0));
  ok("KEEPCUT: the moves never take Main below nothing", mainAfter > -0.005, {mainAfter, moves: pc.moves.map(m => [m.from, m.to, m.amount])});
  ok("KEEPCUT: the bills pot still gets its £94.72, from the pot keeping its money", (pc.moves.find(m => m.to === "a-bills") || {}).amount === 94.72 && (pc.moves.find(m => m.from === "a-save") || {}).amount >= 94.72 - 3.5, pc.moves.map(m => [m.from, m.to, m.amount]));
  ok("KEEPCUT: and the rest is said as short", pc.short > 0, pc.short);
}

// KEEPTOP. A pot keeping a bills pot's money that gives it more than Main puts back into it (for the bills it keeps money
// for later): what Main puts back is Main's money too. Before, only a pot's net move into it counted as Main's, so Main
// was asked for £130.52 it didn't have ("never overdraw Main"), or the fallback was asked for it only after the moves.
{
  const t = tiny([{id: "a-main", name: "Main account", kind: "main"}, {id: "a-food", name: "Food pot", kind: "pot"}, {id: "a-save", name: "Savings pot", kind: "saving", fallback: true, open: 659.32}], {
    bills: [{id: "gym", person: "a", name: "Gym", amount: 327.43, account: "a-food", unit: "month", on: "30", start: "2028-02-01"}],
    transactions: [{id: "kt1", date: "2028-03-10", person: "a", amount: 462.41, note: "Big shop", account: "a-food"}]});
  t.settings.find(x => x.key === "start").value = "2028-03-01"; t.valuations.forEach(v => { v.date = "2028-02-29"; });
  t.settings.push({id: "hold", person: "a", key: "hold.a-food", value: "a-save"});
  const day = "2028-03-11", pc = B.potCheck(B.load(t, day), "a", day);
  const mainAfter = B.round(pc.moves.reduce((n, m) => n + (m.to === "a-main" ? m.amount : m.from === "a-main" ? -m.amount : 0), 0));
  ok("KEEPTOP: the moves never take Main below nothing", mainAfter > -0.005, {mainAfter, moves: pc.moves.map(m => [m.from, m.to, m.amount])});
  ok("KEEPTOP: what the pots can't cover is said as short", pc.short === 130.52, pc.short);
}

// PENNY. When Pots is short, what comes off each area adds up to the shortfall to the penny, so "£X short before payday" and
// Left to spend always differ by exactly £X. Before, each area's part was rounded on its own: £421.72 short, £421.73 cut.
{
  const mk = main => tiny([{id: "a-main", name: "Main account", kind: "main", open: main}], {
    budgets: [["Household", "oneoff", 206.28], ["Food", "weekly", 162.37], ["Gifts", "weekly", 122.54], ["Fuel", "daily", 52.5], ["Fun", "daily", 378.17]].map(([n, m, a], i) => ({id: "pb" + i, person: "a", name: n, mode: m, amount: a, account: "a-main"}))});
  for (const main of [500.14, 500.28, 781.95]) {
    const t = mk(main); t.valuations[0].date = "2027-02-28"; t.settings.find(x => x.key === "start").value = "2027-03-01";
    const day = "2027-03-01", db = B.load(t, day), pc = B.potCheck(db, "a", day), T = B.today(db, "a", day), cut = B.round(T.tiles.reduce((n, x) => n + (x.notThere || 0), 0));
    ok("PENNY: £" + main + " in Main: the areas' cuts add up to the shortfall", pc.short > 0 && cut === pc.short, [pc.short, cut, T.tiles.map(x => x.notThere)]);
    ok("PENNY: £" + main + " in Main: each area's left and cut add up to what it had", T.tiles.every(x => B.round(x.left + (x.notThere || 0)) === x.planLeft), T.tiles.map(x => [x.left, x.notThere, x.planLeft]));
  }
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
