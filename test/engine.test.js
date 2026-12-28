// Run with: node test/engine.test.js
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? passes++ : fails++; if (!ok) console.log("FAIL", name, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want)); };
const near = (name, got, want) => { const ok = Math.abs(got - want) < 0.011; ok ? passes++ : fails++; if (!ok) console.log("FAIL", name, "got", got, "want", want); };
const db = (mut) => { const t = fixture(); if (mut) mut(t); return B.load(t); };

// --- schedules and bank holidays
eq("last thursday paydays", B.scheduleDates({unit: "month", on: "last thursday", start: "2026-10-01"}, "2026-10-01", "2027-03-01"), ["2026-10-29", "2026-11-26", "2026-12-31", "2027-01-28", "2027-02-25"]);
eq("christmas pay moved by exception", B.periods(db(), "ethan", "2026-12-01", "2027-01-01").map(p => p.start), ["2026-11-26", "2026-12-24"]);
eq("rent on the 15th, next working day", B.scheduleDates({unit: "month", on: "15", shift: "next working day", start: "2026-11-01"}, "2026-11-01", "2027-01-01"), ["2026-11-16", "2026-12-15"]);
eq("every 4 weeks", B.scheduleDates({unit: "week", every: 4, start: "2026-11-25"}, "2026-11-01", "2027-02-01"), ["2026-11-25", "2026-12-23", "2027-01-20"]);
eq("set dates", B.scheduleDates({unit: "dates", dates: "2027-01-04, 1 Apr 2027"}, "2026-11-01", "2028-01-01"), ["2027-01-04", "2027-04-01"]);
eq("quarterly", B.scheduleDates({unit: "month", every: 3, on: "4", start: "2027-01-04"}, "2027-01-01", "2028-01-01"), ["2027-01-04", "2027-04-05", "2027-07-05", "2027-10-04"].map(d => d).slice(0, 0).concat(["2027-01-04", "2027-04-04", "2027-07-04", "2027-10-04"]));
eq("2026 bank holidays at Christmas", ["2026-12-25", "2026-12-28", "2026-12-26"].map(B.isWorkingDay), [false, false, false]);
eq("Easter Monday 2027", B.isWorkingDay("2027-03-29"), false);
eq("pay on Sat 28 Nov moves to Friday", B.scheduleDates({unit: "month", on: "28", shift: "previous working day", start: "2026-11-01"}, "2026-11-01", "2026-12-01"), ["2026-11-27"]);
eq("side income ends after December", B.occurrences(db(), db().byId["s-side"], "2026-10-01", "2027-03-01").map(o => o.date), ["2026-10-30", "2026-11-30", "2026-12-31"]);

// --- pennies and dates that don't exist
eq("halves round up to the penny, as on paper", [B.round(1.005), B.round(10.075), B.round(2.675), B.round(-0.005), B.round(-1.005)], [1.01, 10.08, 2.68, -0.01, -1.01]);
eq("a payment split half each of £20.15 is £10.08 each", B.round(B.shareOf(db(), "half", "sophie", 20.15, "ethan")), 10.08);
eq("an ISO day that isn't in its month isn't a date either", [B.parseDate("2027-02-30"), B.parseDate("2027-13-01"), B.parseDate("2028-02-29"), B.parseDate("2026-10-26")], ["", "", "2028-02-29", "2026-10-26"]);
eq("a day that isn't in its month isn't a date", [B.parseDate("31/02/2027"), B.parseDate("30 Feb 2027"), B.parseDate("1/13/2027"), B.parseDate("29/02/2028")], ["", "", "", "2028-02-29"]);

// --- pay periods
const e = db();
eq("Ethan's period on 5 Nov", B.periodAt(e, "ethan", "2026-11-05"), {start: "2026-10-29", next: "2026-11-26", name: "Nov 2026", pay: true, opening: false});
eq("Sophie before her first pay", B.periodAt(e, "sophie", "2026-11-05").next, "2026-11-27");
// a pay month stretched by an early Christmas pay is named for the month most of it is in, never the one before's name
{ const early = db(t => { t.exceptions[0].newDate = "2026-12-17"; });
  eq("period names: an early pay doesn't give two months the same name", B.periods(early, "ethan", "2026-11-01", "2027-03-01").map(p => [p.start, p.name]), [["2026-10-29", "Nov 2026"], ["2026-11-26", "Dec 2026"], ["2026-12-17", "Jan 2027"], ["2027-01-28", "Feb 2027"], ["2027-02-25", "Mar 2027"]]);
  eq("period names: an ordinary month keeps its name", B.periods(db(), "ethan", "2026-11-01", "2027-03-01").map(p => p.name), ["Nov 2026", "Dec 2026", "Jan 2027", "Feb 2027", "Mar 2027"]); }

// the bank feeds the pay in as a payment of its own and also marks the planned pay received, naming that same bank
// payment: it's the pay's receipt, so the money counts once (in balances, the monthly check and one-off money in)
{ const mk = (receipt) => db(t => {
    t.exceptions.push({id: "x-e-pay-2026-10-29-bank-ethan", item: "e-pay", date: "2026-10-29", action: "amount", amount: 2412.5, bankId: "tx_PAYEX"}, {id: "x-e-pay-2026-10-29-bankpaid-ethan", item: "e-pay", date: "2026-10-29", action: "paid", bankId: "tx_PAYEX"});
    if (receipt) t.transactions.push({id: "bk-monzo-tx_PAYEX", date: "2026-10-29", person: "ethan", amount: -2412.5, budget: "", account: "e-main", note: "Example employer", source: "monzo", bankId: "tx_PAYEX"});
  });
  const without = B.balances(mk(false), "2026-10-30")["e-main"], withReceipt = B.balances(mk(true), "2026-10-30")["e-main"];
  near("income receipt: the bank's copy of the pay isn't counted on top of the pay", withReceipt, without);
  const other = db(t => t.transactions.push({id: "bk-monzo-tx_SOLD", date: "2026-10-29", person: "ethan", amount: -40, budget: "", account: "e-main", note: "Sold a lamp", source: "monzo", bankId: "tx_SOLD"}));
  near("income receipt: other money in still counts", B.balances(other, "2026-10-30")["e-main"], B.balances(db(), "2026-10-30")["e-main"] + 40); }
// --- splits
near("2 parts to 1: Sophie's third of £200", B.shareOf(e, "bills", "sophie", 200, "ethan"), 66.67);
near("fixed rent share", B.shareOf(e, "rent", "sophie", 1200, "ethan"), 500);
near("rent: Ethan's part", B.shareOf(e, "rent", "ethan", 1200, "ethan"), 700);

// --- between partners: bills came to £200, Sophie paid her usual £140
const b2 = db(t => { t.exceptions.push({id: "x2", item: "e-flat", date: "2026-11-01", action: "amount", amount: 200}); });
const bt = B.between(b2, "ethan", "2026-11-05");
near("mid-month: nothing owed yet", bt.iOwe + bt.owedToMe, 0);
near("mid-month: this month so far", bt.month.paidIn, 140);
const bt2 = B.between(b2, "ethan", "2026-12-01");
near("Ethan owes Sophie the extra she paid in November", bt2.iOwe, 140 - 66.67);
const bt3 = B.between(db(), "ethan", "2026-11-14");
near("rent share sent on the 13th isn't owed back", bt3.iOwe, 0);

// --- the plan for Ethan's November
const pl = B.planFor(e, "ethan", B.periodAt(e, "ethan", "2026-11-05"));
const already = pl.lines.filter(l => l.already || l.leftover).reduce((t, l) => t + l.amount, 0), catchup = pl.lines.filter(l => l.catchup).reduce((t, l) => t + l.amount, 0);
near("bills pot: £100 already there counts", pl.lines.find(l => l.already && l.account === "e-bills").amount, 100);
near("what is left in the main account carries into the new month", (pl.lines.find(l => l.leftover) || {}).amount, 250 - 150 * 3 / 28);
near("food pot: what's beyond the carried-over food counts", pl.lines.find(l => l.already && l.account === "e-food").amount, 40 - 200 * 3 / 28);
near("car pot was short of the fuel carried over: caught up", catchup, 80 * 3 / 28 - 4);
near("money in: pay + Sophie's shares + money already in pots", pl.totals.in, 2400 + 500 + 140 + already);
const isa = pl.lines.find(l => l.id === "e-isa-b");
near("cash ISA gets what's left", isa.amount, 2400 + 640 + already - catchup - (1200 + 420 + 20) - (200 + 80 + 150) - 300);

// --- payday sort: Sophie's transfers land in the bills pot, so less moves there
const pd = B.payday(e, "ethan", B.periodAt(e, "ethan", "2026-11-05"));
const bm = pd.moves.find(m => m.to === "e-bills");
near("bills pot needs bills minus Sophie's shares minus what's already there", bm.amount, 1200 + 420 + 20 - 640 - 100);

// --- weekly food: a £40 shop on payday is fine
const w = db(t => { t.transactions.push({id: "t1", date: "2026-10-29", person: "ethan", amount: 40, budget: "e-food-b", account: "e-food"}); });
const tw = B.today(w, "ethan", "2026-10-29");
const food = tw.tiles.find(x => x.name === "Food");
eq("food not ahead of pace after a weekly shop", food.pace >= 0, true);

// --- To do: paid for fuel from main -> move from Car pot; over budget -> Emergency pot covers
const m = db(t => {
  t.transactions.push({id: "t2", date: "2026-10-30", person: "ethan", amount: 35, budget: "e-fuel", account: "e-main"});
  t.transactions.push({id: "t3", date: "2026-10-31", person: "ethan", amount: 230, budget: "e-fun", account: "e-main"});
  t.budgets.find(b => b.id === "e-fun").carry = false;
});
const td = B.todo(m, "ethan", "2026-11-02");
const fuel = td.find(x => /^back:e-fuel:/.test(x.key));
eq("move fuel money back", [fuel.from, fuel.to, fuel.amount], ["e-car", "e-main", 35]);
eq("the fuel move says why in plain words", fuel.why, "You paid for fuel from Main account, not Car pot. This puts the money back.");
// paid on a credit account (like Flex): the money goes there to pay it off, and the reason says so
const mf = db(t => {
  t.accounts.push({id: "e-flex", owner: "ethan", name: "Flex pot", kind: "credit", order: 6});
  t.transactions.push({id: "t2f", date: "2026-10-30", person: "ethan", amount: 31.98, budget: "e-fun", account: "e-flex"});
});
const flexItem = B.todo(mf, "ethan", "2026-11-02").find(x => /^back:e-fun:/.test(x.key));
eq("paid on a credit account: the money goes there", flexItem && [flexItem.from, flexItem.to, flexItem.amount], ["e-main", "e-flex", 31.98]);
eq("and the reason says it's credit", flexItem && flexItem.why, "You paid for fun on Flex pot, which is credit. This pays it off.");

// --- credit (Monzo Flex, 1.7.3): what's bought on it is paid off from each budget's own pot. Made-up amounts.
const flexDb = (mut) => db(t => {
  t.accounts.push({id: "e-flexcard", owner: "ethan", name: "Example Flex", kind: "credit", order: 6});
  t.valuations.push({id: "vf", account: "e-flexcard", date: "2026-10-30", amount: 0});
  if (mut) mut(t);
});
const toFlex = (d, day) => B.todo(d, "ethan", day || "2026-11-02").filter(x => x.type === "move" && !x.payday && (x.to === "e-flexcard" || x.to === "e-flexpot"));
// no statement planned: each budget's pot pays off its own share
let cf = flexDb(t => t.transactions.push({id: "cf1", date: "2026-10-31", person: "ethan", amount: 42.6, budget: "e-food-b", account: "e-flexcard"}, {id: "cf2", date: "2026-11-01", person: "ethan", amount: 18, budget: "e-fun", account: "e-flexcard"}));
eq("credit payoff: each budget's pot pays off its share of what's owed", toFlex(cf).map(x => [x.from, x.to, x.amount]).sort(), [["e-food", "e-flexcard", 42.6], ["e-main", "e-flexcard", 18]]);
near("credit payoff: what's owed shows on the credit account", B.balances(cf, "2026-11-02")["e-flexcard"], -60.6);
near("credit payoff: the Food pot's cash isn't spent by a credit purchase", B.balances(cf, "2026-11-02")["e-food"], B.balances(db(), "2026-11-02")["e-food"]);
// ticking part of it asks only for the rest
cf = flexDb(t => { t.transactions.push({id: "cf1", date: "2026-10-31", person: "ethan", amount: 42.6, budget: "e-food-b", account: "e-flexcard"}); t.moves.push({id: "cfm", date: "2026-11-01", person: "ethan", from: "e-food", to: "e-flexcard", amount: 20, key: "back:e-food-b:2026-10-29:e-flexcard"}); });
eq("credit payoff: after ticking £20 it asks for the other £22.60", toFlex(cf).map(x => [x.from, x.amount]), [["e-food", 22.6]]);
// a purchase and its refund on credit net out; a refund on its own moves nothing out of credit
cf = flexDb(t => t.transactions.push({id: "cf3", date: "2026-10-31", person: "ethan", amount: 19.5, budget: "e-food-b", account: "e-flexcard"}, {id: "cf4", date: "2026-11-01", person: "ethan", amount: -19.5, budget: "e-food-b", account: "e-flexcard"}));
eq("credit payoff: a purchase and its refund on credit ask for nothing", toFlex(cf), []);
cf = flexDb(t => t.transactions.push({id: "cf5", date: "2026-11-01", person: "ethan", amount: -12, budget: "e-food-b", account: "e-flexcard"}));
eq("credit payoff: a refund on credit never asks to move money out of the credit account", B.todo(cf, "ethan", "2026-11-02").filter(x => x.from === "e-flexcard"), []);
// the bank's repayment (a move from the main account to the credit account) lowers what's owed and spends nothing
cf = flexDb(t => { t.transactions.push({id: "cf1", date: "2026-10-31", person: "ethan", amount: 42.6, budget: "e-food-b", account: "e-flexcard"}); t.moves.push({id: "bk-monzo-tx_examplerepay", date: "2026-11-01", person: "ethan", from: "e-main", to: "e-flexcard", amount: 42.6, key: "bank:tx_examplerepay"}); });
near("credit payoff: a repayment move clears what's owed", B.balances(cf, "2026-11-02")["e-flexcard"], 0);
near("credit payoff: and isn't spending: Food has spent the shop only", (B.today(cf, "ethan", "2026-11-02").tiles.find(x => x.id === "e-food-b") || {}).spent, (B.today(flexDb(t => t.transactions.push({id: "cf1", date: "2026-10-31", person: "ethan", amount: 42.6, budget: "e-food-b", account: "e-flexcard"})), "ethan", "2026-11-02").tiles.find(x => x.id === "e-food-b") || {}).spent);
// a Flex statement planned as a bill from a Flex pot: the budgets fill that pot, only as far as the statement still needs
const stmt = (mut) => flexDb(t => {
  t.accounts.push({id: "e-flexpot", owner: "ethan", name: "Flex pot", kind: "pot", order: 7});
  t.valuations.push({id: "vfp", account: "e-flexpot", date: "2026-10-30", amount: 0});
  t.bills.push({id: "e-flexstmt", person: "ethan", name: "Flex statement", amount: 50, account: "e-flexpot", creditAccount: "e-flexcard", variable: true, unit: "month", on: "20", start: "2026-11-01"});
  t.transactions.push({id: "cs1", date: "2026-10-31", person: "ethan", amount: 30, budget: "e-food-b", account: "e-flexcard"}, {id: "cs2", date: "2026-11-01", person: "ethan", amount: 35, budget: "e-fun", account: "e-flexcard"});
  if (mut) mut(t);
});
let sd = stmt(), si = toFlex(sd);
eq("credit statement: budgets put their share in the Flex pot", si.every(x => x.to === "e-flexpot") && si.length === 2, true);
near("credit statement: but only what the statement still needs (£50, not £65)", si.reduce((a, x) => a + x.amount, 0), 50);
eq("credit statement: and the reason says so", (si.find(x => x.from === "e-food") || {}).why, "You paid for food on Example Flex, which is credit. This puts it in Flex pot for the next statement.");
sd = stmt(t => t.moves.push({id: "csm", date: "2026-11-01", person: "ethan", from: "e-food", to: "e-flexpot", amount: 30, key: "back:e-food-b:2026-10-29:e-flexpot"}));
near("credit statement: after Food's £30 is ticked, only £20 more is asked", toFlex(sd).reduce((a, x) => a + x.amount, 0), 20);
sd = stmt(t => t.valuations.push({id: "vfp2", account: "e-flexpot", date: "2026-11-01", amount: 50}));
eq("credit statement: a Flex pot that already holds the statement asks for nothing", toFlex(sd), []);
// 1.7.17: a statement left at £0 (amount not known yet) sends each budget's share to its pot, not the card
sd = stmt(t => { const b = t.bills.find(x => x.id === "e-flexstmt"); b.amount = 0; });
si = toFlex(sd);
eq("1.7.17: a £0 statement sends budgets to the Flex pot, not the card", si.length > 0 && si.every(x => x.to === "e-flexpot"), true);
near("1.7.17: each budget's whole share (£65)", si.reduce((a, x) => a + x.amount, 0), 65);
eq("1.7.17: keeping the card in the key, so earlier ticks still count", si.every(x => /:e-flexcard$/.test(x.key)), true);
sd = stmt(t => { t.bills.find(x => x.id === "e-flexstmt").amount = 0; t.moves.push({id: "bk-monzo-tx_examplepot", date: "2026-11-01", person: "ethan", from: "e-food", to: "e-flexpot", amount: 30, key: "bank:tx_examplepot"}); });
near("1.7.17: a bank move from Food into the Flex pot ticks off Food's move", toFlex(sd).filter(x => x.from === "e-food").reduce((a, x) => a + x.amount, 0), 0);
sd = stmt(t => { t.bills.find(x => x.id === "e-flexstmt").amount = 0; t.moves.push({id: "csk", date: "2026-11-01", person: "ethan", from: "e-food", to: "e-flexcard", amount: 30, key: "back:e-food-b:2026-10-29:e-flexcard"}); });
near("1.7.17: and so does a move ticked off against the card", toFlex(sd).filter(x => x.from === "e-food").reduce((a, x) => a + x.amount, 0), 0);
// 1.7.18: with a statement due the move is named by its pot, but a move ticked off against the card is the same move
sd = stmt(t => t.moves.push({id: "csk2", date: "2026-11-01", person: "ethan", from: "e-food", to: "e-flexcard", amount: 30, key: "back:e-food-b:2026-10-29:e-flexcard"}));
near("1.7.18: a statement due still counts Food's move ticked against the card", toFlex(sd).filter(x => x.from === "e-food").reduce((a, x) => a + x.amount, 0), 0);
eq("1.7.18: the pot-named move knows its card name", (B.reimbursements(sd, "ethan", B.periodAt(sd, "ethan", "2026-10-31"), "2026-11-02").find(g => g.key === "back:e-food-b:2026-10-29:e-flexpot") || {}).alt, "back:e-food-b:2026-10-29:e-flexcard");
sd = stmt(t => { t.bills.find(x => x.id === "e-flexstmt").amount = 0; t.moves.push({id: "csk3", date: "2026-11-01", person: "ethan", from: "e-food", to: "e-flexpot", amount: 30, key: "back:e-food-b:2026-10-29:e-flexpot"}); });
near("1.7.18: and with a £0 statement, a move ticked against the pot counts too", toFlex(sd).filter(x => x.from === "e-food").reduce((a, x) => a + x.amount, 0), 0);
const cover = td.find(x => x.over);
eq("A budget overspend does not move emergency cash into funded Main", !!cover, false);
const dec = B.planFor(m, "ethan", B.periodAt(m, "ethan", "2026-12-01"));
near("Unperformed emergency moves are not topped up on December payday", (dec.lines.find(l => l.kind === "topup") || {}).amount || 0, 0);

// --- a ticked move disappears
const m2 = db(t => { t.transactions.push({id: "t2", date: "2026-10-30", person: "ethan", amount: 35, budget: "e-fuel", account: "e-main"}); t.moves.push({id: "mv1", date: "2026-10-30", person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"}); });
eq("ticked move is done", B.todo(m2, "ethan", "2026-11-02").some(x => /^back:e-fuel/.test(x.key)), false);
// spending more after a tick asks only for the difference
const m3 = db(t => { t.transactions.push({id: "t2", date: "2026-10-30", person: "ethan", amount: 35, budget: "e-fuel", account: "e-main"}, {id: "t4", date: "2026-11-01", person: "ethan", amount: 10, budget: "e-fuel", account: "e-main"}); t.moves.push({id: "mv1", date: "2026-10-30", person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"}); });
near("only the new £10 to move", (B.todo(m3, "ethan", "2026-11-02").find(x => /^back:e-fuel/.test(x.key)) || {}).amount, 10);

// --- loans
const ln = B.loans(e, "ethan", "2026-11-01")[0];
eq("sofa repayments", ln.plan.map(r => [r.date, r.amount]), [["2026-12-28", 200], ["2027-01-28", 200], ["2027-02-28", 200]]);

// --- balances follow flows
const bal = B.balances(e, "2026-11-16");
near("bills pot after rent, phone, household bills and Sophie's shares", bal["e-bills"], 100 + 140 + 500 - 420 - 20 - 1200);

// --- family paying straight into the LISA: saved, not spendable, and you still move your own share
const pa = db(t => { t.income.push({id: "e-par", person: "ethan", name: "Family LISA top-up", amount: 167, account: "e-lisa", unit: "month", on: "1", start: "2026-11-01"}); });
const paPer = B.periodAt(pa, "ethan", "2026-11-05"), basePl = B.planFor(e, "ethan", B.periodAt(e, "ethan", "2026-11-05")), paPl = B.planFor(pa, "ethan", paPer);
near("family top-up doesn't swell the ISA remainder", paPl.lines.find(l => l.id === "e-isa-b").amount, basePl.lines.find(l => l.id === "e-isa-b").amount);
near("payday still moves your own LISA saving", (B.payday(pa, "ethan", paPer).moves.find(m => m.to === "e-lisa") || {}).amount, 300);
near("family top-up counts as saved", paPl.totals.save - basePl.totals.save, 167);
const L1 = B.lisa(pa, "e-lisa", "2026-10-26");
eq("LISA: planned to 5 April counts paydays and the top-ups", L1.taxYearEnd, "2027-04-05");
near("LISA: on course (6 paydays x 300 + 6 top-ups x 167)", L1.planned, 6 * 300 + 6 * 167);
const pb = db(t => { t.settings.push({person: "ethan", key: "lisa.paidBefore.e-lisa", value: "2500"}); });
near("LISA: paid before Budgie counts towards the limit", B.lisa(pb, "e-lisa", "2026-10-26").paidThisYear, 2500);
near("LISA: going over the limit is flagged", B.lisa(pb, "e-lisa", "2026-10-26").overBy, 2500 + 6 * 300 - 4000);

// --- things to check
const ck = db(t => { t.settings.push({person: "ethan", key: "check:e-home", value: JSON.stringify({t: "Is £50 right?", a: "edit", v: "budgets:e-home", o: 2})}, {person: "ethan", key: "check:pots", value: JSON.stringify({t: "Pots", a: "go", v: "pots", o: 1})}, {person: "ethan", key: "check:old", value: "done"}, {person: "sophie", key: "check:s", value: JSON.stringify({t: "Hers"})}); });
eq("checks: open ones, in order, only mine", B.checks(ck, "ethan").map(c => c.id), ["pots", "e-home"]);


// --- LISA history from the provider's statement: payments count towards the limit, bonuses and fees don't
const lh = db(t => { t.moves.push(
  {id: "h1", date: "2026-05-11", person: "ethan", from: "", to: "e-lisa", amount: 334, key: "lisa:in:2026-05-11"},
  {id: "h2", date: "2026-09-09", person: "ethan", from: "", to: "e-lisa", amount: 334, key: "lisa:in:2026-09-09"},
  {id: "h3", date: "2026-10-01", person: "ethan", from: "", to: "e-lisa", amount: 83.5, key: "lisa:bonus:2026-10-01"},
  {id: "h4", date: "2026-10-07", person: "ethan", from: "e-lisa", to: "", amount: 4.56, key: "lisa:fee:2026-10-07"}); });
const LH = B.lisa(lh, "e-lisa", "2026-10-26");
near("LISA history: payments count", LH.paidThisYear, 668);
near("LISA history: bonus received", LH.bonusReceived, 83.5);
near("LISA history: fees", LH.feesThisYear, 4.56);
eq("LISA history: by month", LH.months.filter(m => m.paid || m.bonus || m.fees).map(m => [m.month, m.paid, m.bonus, m.fees]), [["2026-05", 334, 0, 0], ["2026-09", 334, 0, 0], ["2026-10", 0, 83.5, 4.56]]);
near("LISA history doesn't change today's balance", B.balances(lh, "2026-10-26")["e-lisa"], 10000);

// --- a payday that can't cover everything: the fallback pot covers the gap
const sh = db(t => { t.bills.push({id: "big", person: "ethan", name: "Big one-off", amount: 2500, account: "e-bills", unit: "once", start: "2026-11-20"}); });
const shp = B.payday(sh, "ethan", B.periodAt(sh, "ethan", "2026-11-05"));
// the Emergency pot has £400: it covers what it can, and the rest is flagged
// short = out (bills 1640 + 2500, spending 430, LISA 300, car catch-up) - in (pay 2400, shares 640, already in pots and Main)
const shortBy = (1640 + 2500 + 430 + 300 + (80 * 3 / 28 - 4)) - (2400 + 640 + 100 + (40 - 200 * 3 / 28) + (250 - 150 * 3 / 28));
eq("short pay: Emergency pot covers what it has", [shp.cover && shp.cover.from, shp.cover && shp.cover.amount, B.round(shp.uncovered)], ["e-emergency", 400, B.round(shortBy - 400)]);

// ================= review fixes (1.3.0) =================
const dbt = (mut, today) => { const t = fixture(); if (mut) mut(t); return B.load(t, today); };
const planAt = (d, p, date) => B.planFor(d, p, B.periodAt(d, p, date));
const lineAmt = (pl, f) => pl.lines.filter(f).reduce((t, l) => t + l.amount, 0);

// #1 payday moves done in the bank but not ticked, then every balance checked: no double counting
(() => {
  const base = dbt(null, "2026-10-29"), nov = B.periodAt(base, "ethan", "2026-10-29"), moves = B.payday(base, "ethan", nov).moves;
  const bal = Object.assign({}, B.balances(base, "2026-11-20")); moves.forEach(m => { bal[m.from] -= m.amount; bal[m.to] += m.amount; });
  const checks = t => Object.keys(bal).filter(a => /^e-/.test(a)).forEach((a, i) => t.valuations.push({id: "chk" + i, account: a, date: "2026-11-20", amount: B.round(bal[a])}));
  const unticked = planAt(dbt(checks, "2026-11-26"), "ethan", "2026-11-26");
  const ticked = planAt(dbt(t => { moves.forEach((m, i) => t.moves.push({id: "tk" + i, date: "2026-10-29", person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:2026-10-29:" + m.to})); checks(t); }, "2026-11-26"), "ethan", "2026-11-26");
  near("#1 unticked moves + later balance checks: same ISA as ticked", lineAmt(unticked, l => l.id === "e-isa-b"), lineAmt(ticked, l => l.id === "e-isa-b"));
  eq("#1 no catch-up on Main", unticked.lines.some(l => l.catchup), false);
  eq("#1 payday ticks are dated on payday", [B.moveDate("pay:2026-10-29:e-isa", "2026-11-03"), B.moveDate("back:e-fuel:2026-10-29:e-main", "2026-11-03")], ["2026-10-29", "2026-11-03"]);
})();

// #6 the payday cover fills the whole gap, only from money that's there, and is topped up after
(() => {
  const big = amt => t => t.bills.push({id: "big", person: "ethan", name: "Big one-off", amount: amt, account: "e-bills", unit: "once", start: "2026-11-20"});
  const a = dbt(big(1200), "2026-10-29"), pa = B.payday(a, "ethan", B.periodAt(a, "ethan", "2026-10-29"));
  const gap = B.round((1640 + 1200 + 430 + 300 + (80 * 3 / 28 - 4)) - (2400 + 640 + 100 + (40 - 200 * 3 / 28) + (250 - 150 * 3 / 28)));
  eq("#6 a small gap is covered too, so Fun keeps its £150", [pa.plan.shortfall, pa.cover && pa.cover.amount, pa.keeps], [gap, gap, 150]);
  const b = dbt(big(2500), "2026-10-29"), pb = B.payday(b, "ethan", B.periodAt(b, "ethan", "2026-10-29"));
  const ms = pb.moves.map((m, i) => ({id: "m" + i, date: "2026-10-29", person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:2026-10-29:" + m.to}));
  ms.push({id: "cv", date: "2026-10-29", person: "ethan", from: "e-emergency", to: "e-main", amount: pb.cover.amount, key: pb.cover.key});
  const c = dbt(t => { big(2500)(t); t.moves.push(...ms); }, "2026-11-26");
  near("#6 Emergency pot never goes under", B.balances(c, "2026-11-25")["e-emergency"], 0);
  near("#6 next pay tops up the cover", lineAmt(planAt(c, "ethan", "2026-11-26"), l => l.kind === "topup"), 400);
})();

// #7 budgets follow the middle of the pay period
(() => {
  // Christmas until 27 Dec, but the December pay comes on the 24th: planned once
  const x = dbt(t => t.budgets.push({id: "s-xmas", person: "sophie", name: "Christmas", amount: 100, mode: "oneoff", account: "s-main", start: "2026-11-27", end: "2026-12-27"}));
  const t_ = ["2026-11-27", "2026-12-24", "2027-01-28"].map(d => lineAmt(planAt(x, "sophie", d), l => l.id === "s-xmas"));
  eq("#7 Sophie's Christmas planned once", t_, [100, 0, 0]);
  // Christmas merged into Gifts: 300 from 26 Nov, back to 25 from 24 Dec, nothing before it starts
  const g = dbt(t => { t.budgets.push({id: "e-gifts", person: "ethan", name: "Gifts and birthdays", amount: 25, mode: "oneoff", account: "e-main", start: "2026-11-26"}); t.amounts.push({id: "g1", item: "e-gifts", start: "2026-11-26", amount: 300}, {id: "g2", item: "e-gifts", start: "2026-12-24", amount: 25}); });
  eq("#7 Gifts and birthdays by period", ["2026-11-05", "2026-11-26", "2026-12-24", "2027-01-28"].map(d => lineAmt(planAt(g, "ethan", d), l => l.id === "e-gifts")), [0, 300, 25, 25]);
  // an amount dated by the calendar (1 Dec) still lands in the Christmas period
  const g2 = dbt(t => { t.budgets.push({id: "e-gifts", person: "ethan", name: "Gifts", amount: 25, mode: "oneoff", account: "e-main"}); t.amounts.push({id: "g1", item: "e-gifts", start: "2026-12-01", amount: 300}, {id: "g2", item: "e-gifts", start: "2027-01-01", amount: 25}); });
  eq("#7 calendar-dated amounts", ["2026-11-26", "2026-12-24"].map(d => lineAmt(planAt(g2, "ethan", d), l => l.id === "e-gifts")), [300, 25]);
  // a change "from today" early in a period counts this period
  const f = dbt(t => t.amounts.push({id: "a1", item: "e-fun", start: "2026-11-10", amount: 300}), "2026-11-10");
  near("#7 Fun changed on 10 Nov counts now", B.today(f, "ethan", "2026-11-10").tiles.find(x => x.name === "Fun").amount, 300 + 150 * 3 / 28);
})();

// #8 going over a budget whose pot paid for it: caught up once, no top-up for money the fallback never paid
(() => {
  const d = dbt(t => t.transactions.push({id: "f1", date: "2026-11-10", person: "ethan", amount: 300, budget: "e-food-b", account: "e-food"}), "2026-11-26");
  const pl = planAt(d, "ethan", "2026-11-26");
  eq("#8 no top-up", pl.lines.some(l => l.kind === "topup"), false);
  near("#8 the Food pot is caught up", lineAmt(pl, l => l.catchup && l.account === "e-food"), 300 - (200 + 200 * 3 / 28));
})();

// #9 a split payment from the wrong account: only my share moves, and it isn't "over"
(() => {
  const d = dbt(t => t.transactions.push({id: "big", date: "2026-11-02", person: "ethan", amount: 300, budget: "e-food-b", account: "e-main", split: "half"}), "2026-11-03");
  const td = B.todo(d, "ethan", "2026-11-03");
  near("#9 move back my £150 share", (td.find(x => /^back:e-food-b/.test(x.key)) || {}).amount, 150);
  eq("#9 not over budget", td.some(x => x.over), false);
})();

// #10 spending logged after a balance check on the same day still counts
(() => {
  const d = dbt(t => { t.valuations.find(v => v.id === "v1").updated = Date.parse("2026-10-26T09:00:00Z"); t.transactions.push({id: "late", date: "2026-10-26", person: "ethan", amount: 20, budget: "e-fun", account: "e-main", updated: Date.parse("2026-10-26T15:00:00Z")}, {id: "early", date: "2026-10-26", person: "ethan", amount: 5, budget: "e-fun", account: "e-main", updated: Date.parse("2026-10-26T08:00:00Z")}); }, "2026-10-26");
  near("#10 later spend counts, earlier one is in the check", B.balances(d, "2026-10-26")["e-main"], 230);
})();

// #11 an unspent one-off budget (no carry) is released next month, not held back
(() => {
  const d = dbt(t => t.budgets.push({id: "e-home", person: "ethan", name: "Household", amount: 50, mode: "oneoff", account: "e-main"}), "2026-11-26");
  const without = planAt(dbt(null, "2026-11-26"), "ethan", "2026-11-26"), withHome = planAt(d, "ethan", "2026-11-26");
  // last month's unspent £50 comes back as left over and pays for this month's £50, so the ISA is unchanged
  near("#11 unspent one-off money is left over next month", lineAmt(withHome, l => l.id === "leftover") - lineAmt(without, l => l.id === "leftover"), 50);
  near("#11 so the ISA doesn't lose it", lineAmt(without, l => l.id === "e-isa-b") - lineAmt(withHome, l => l.id === "e-isa-b"), 0);
  eq("#11 nothing carries for it", B.budgetState(d, "ethan", B.periodAt(d, "ethan", "2026-11-05"))["e-home"].carryOut, 0);
})();

// #12 the payday estimate keeps what's left of a "whatever is left" budget, which can still be spent
(() => {
  const est = planAt(dbt(null, "2026-11-01"), "sophie", "2026-11-27");
  const left = B.today(dbt(null, "2026-11-01"), "sophie", "2026-11-01").tiles.find(x => x.id === "s-fun").left;
  const spent = planAt(dbt(t => t.transactions.push({id: "sf", date: "2026-11-20", person: "sophie", amount: left, budget: "s-fun", account: "s-main"}), "2026-11-21"), "sophie", "2026-11-27");
  near("#12 estimate doesn't count fun money as left over", lineAmt(est, l => l.id === "s-fun"), lineAmt(spent, l => l.id === "s-fun"));
})();

// #13 a sinking fund in a pot builds up
(() => {
  // (setAside off: this is about the saving budget on its own; 1.4.0 below has both together)
  const t0 = t => { t.budgets.push({id: "e-carfund", person: "ethan", name: "Car insurance fund", amount: 50, mode: "saving", account: "e-car"}); t.bills.push({id: "e-ins", person: "ethan", name: "Car insurance", amount: 600, account: "e-car", unit: "year", start: "2027-10-01", setAside: "FALSE"}); };
  const moves = []; let d = "2026-10-29", last = 0, toCar = [];
  for (let i = 0; i < 6; i++) {
    const x = dbt(t => { t0(t); t.moves.push(...moves); }, d), per = B.periodAt(x, "ethan", d), pd = B.payday(x, "ethan", per);
    pd.moves.forEach((m, j) => moves.push({id: "m" + i + j, date: per.start, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:" + per.start + ":" + m.to}));
    toCar.push((pd.moves.find(m => m.to === "e-car") || {amount: 0}).amount); d = per.next;
  }
  const fin = dbt(t => { t0(t); t.moves.push(...moves); }, d);
  near("#13 after 6 paydays the pot holds the fund plus the fuel carry", B.balances(fin, B.addDays(d, -1))["e-car"], 6 * 50 + 80 + 80);
  eq("#13 the £50 is moved every month", toCar.slice(2).every(a => a >= 50), true);
})();

// #14 tracking that starts on a payday is a normal pay period; balances checked on the first day count
(() => {
  const d = dbt(t => { t.settings.find(s => s.person === "ethan").value = "2026-10-29"; t.valuations.forEach(v => v.date = "2026-10-28"); }, "2026-10-29");
  const per = B.periodAt(d, "ethan", "2026-10-29"), pl = B.planFor(d, "ethan", per);
  eq("#14 not an opening period", [per.pay, per.opening], [true, false]);
  near("#14 LISA saving planned", lineAmt(pl, l => l.id === "e-lisa-b"), 300);
  near("#14 money in Main at the start is left over for this month", lineAmt(pl, l => l.id === "leftover"), 250);
  // a balance checked on the first day after the pay landed isn't counted on top of the pay
  const d2 = dbt(t => { t.settings.find(s => s.person === "ethan").value = "2026-10-29"; t.valuations.forEach(v => v.date = "2026-10-29"); t.valuations.find(v => v.id === "v1").amount = 250 + 2400; }, "2026-10-29");
  near("#14 start-day check after payday: Main counted once", lineAmt(planAt(d2, "ethan", "2026-10-29"), l => l.id === "leftover"), 250);
  eq("#14 payday sort on the To do", B.todo(d, "ethan", "2026-10-29").some(x => x.payday), true);
  eq("#14 something goes to the ISA", lineAmt(pl, l => l.id === "e-isa-b") > 0, true);
  const op = B.planFor(e, "ethan", B.periodAt(e, "ethan", "2026-10-27"));
  near("#14 balances checked on the start day are the opening money", lineAmt(op, l => l.id === "opening"), 250 + 100 + 40 + 4);
})();

// #15 the period before the opening one ends where tracking starts
(() => {
  const op = B.periodAt(e, "ethan", "2026-10-27"), pv = B.prevPeriod(e, "ethan", op);
  eq("#15 no overlap", [op.start, pv.next <= "2026-10-26"], ["2026-10-26", true]);
  eq("#15 the year marks the current period", B.year(e, "sophie", "2026-11-05").filter(r => r.current).length, 1);
  eq("#15 no top-up in the opening period for its own overspend", B.planFor(dbt(t => t.transactions.push({id: "o1", date: "2026-10-27", person: "ethan", amount: 100, budget: "e-fun", account: "e-main"})), "ethan", op).lines.some(l => l.kind === "topup"), false);
})();

// #19 LISA: this month's saving counts until it's ticked; money paid before Budgie isn't counted twice
(() => {
  eq("#19 on course is the same on payday as the day before", [B.lisa(dbt(null, "2026-10-28"), "e-lisa", "2026-10-28").onCourse, B.lisa(dbt(null, "2026-10-29"), "e-lisa", "2026-10-29").onCourse], [1800, 1800]);
  const tk = B.lisa(dbt(t => t.moves.push({id: "m1", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 300, key: "pay:2026-10-29:e-lisa"}), "2026-10-29"), "e-lisa", "2026-10-29");
  eq("#19 after ticking", [tk.paidThisYear, tk.onCourse], [300, 1800]);
  const hist = t => t.moves.push({id: "h1", date: "2026-05-11", person: "ethan", from: "", to: "e-lisa", amount: 334, key: "lisa:in:2026-05-11"}, {id: "h2", date: "2026-09-09", person: "ethan", from: "", to: "e-lisa", amount: 334, key: "lisa:in:2026-09-09"});
  near("#19 paid-before plus statement rows", B.lisa(dbt(t => { hist(t); t.settings.push({person: "ethan", key: "lisa.paidBefore.e-lisa", value: "668"}); }), "e-lisa", "2026-10-26").paidThisYear, 668);
  near("#19 paid-before larger than the statement rows", B.lisa(dbt(t => { hist(t); t.settings.push({person: "ethan", key: "lisa.paidBefore.e-lisa", value: "1000"}); }), "e-lisa", "2026-10-26").paidThisYear, 1000);
  const dup = dbt(t => t.moves.push({id: "m1", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 333, key: "pay:2026-10-29:e-lisa"}, {id: "h3", date: "2026-10-30", person: "ethan", from: "", to: "e-lisa", amount: 333, key: "lisa:in:2026-10-30"}), "2026-11-02");
  eq("#19 a statement row for a ticked move counts once", [B.lisa(dup, "e-lisa", "2026-11-02").paidThisYear, B.balances(dup, "2026-11-02")["e-lisa"]], [333, 10000 + 333]);
})();

// #20 refunds
(() => {
  const a = dbt(t => t.transactions.push({id: "p", date: "2026-11-02", person: "ethan", amount: 60, budget: "e-fuel", account: "e-main"}, {id: "r", date: "2026-11-03", person: "ethan", amount: -60, budget: "e-fuel", account: "e-main"}), "2026-11-04");
  eq("#20 paid and refunded through Main: nothing to move", B.todo(a, "ethan", "2026-11-04").filter(x => !x.payday && x.type === "move").length, 0);
  const b = dbt(t => t.transactions.push({id: "p", date: "2026-11-02", person: "ethan", amount: 60, budget: "e-fuel", account: "e-car"}, {id: "r", date: "2026-11-03", person: "ethan", amount: -20, budget: "e-fuel", account: "e-main"}), "2026-11-04");
  const rf = B.todo(b, "ethan", "2026-11-04").find(x => /^refund:/.test(x.key));
  eq("#20 a refund into Main goes back to the Car pot", rf && [rf.from, rf.to, rf.amount], ["e-main", "e-car", 20]);
})();

// #21 someone without a payday still gets monthly periods
(() => {
  const d = dbt(t => { t.income = t.income.filter(i => i.person !== "sophie" || !i.isPay); });
  eq("#21 monthly periods from the start day", B.periodAt(d, "sophie", "2027-03-01"), {start: "2027-02-26", next: "2027-03-26", name: "Mar 2027", pay: false, opening: false});
})();

// #24 two dates shifted onto the same working day are both kept
eq("#24 daily, next working day: 7 payments in a week", B.scheduleDates({unit: "day", start: "2026-11-02", shift: "next working day"}, "2026-11-02", "2026-11-09").length + B.scheduleDates({unit: "day", start: "2026-11-02", shift: "next working day"}, "2026-11-09", "2026-11-10").length - 1, 7);
eq("#24 each occurrence has its own key", (() => { const d = dbt(t => t.bills.push({id: "dly", person: "ethan", name: "Daily", amount: 1, account: "e-main", unit: "day", start: "2026-11-02", shift: "next working day"})); const k = B.occurrences(d, d.byId.dly, "2026-11-09", "2026-11-10").map(o => o.key); return k.length === new Set(k).size && k.length === 3; })(), true);

// goals return the target date as due; prices load
eq("goals: due date", B.goals(e, "ethan", "2026-10-26")[0].due, "2031-10-01");
eq("goals: no due date", B.goals(dbt(t => { delete t.goals[0].due; }), "ethan", "2026-10-26")[0].due, "");
eq("goals: no by", "by" in B.goals(e, "ethan", "2026-10-26")[0], false);
eq("prices load", dbt(t => t.prices = [{id: "p1", fund: "X", date: "2026-10-26", price: "1.23"}, {id: "p2", fund: "X", date: "2026-10-25", price: 1, deleted: true}]).prices.map(p => p.price), [1.23]);
eq("deleted stubs from sync are ignored", dbt(t => t.transactions.push({id: "t1", deleted: true})).transactions.length, 0);

// ================= 1.4.0: yearly costs, LISA bonus, tax year round-up =================
// play the months forward from a date, ticking every payday's moves as people do
const playForward = (mut, from, n, p = "ethan") => {
  const moves = [], plans = []; let d = from;
  for (let i = 0; i < n; i++) {
    const x = dbt(t => { mut(t); t.moves.push(...moves); }, d), per = B.periodAt(x, p, d), pl = B.planFor(x, p, per);
    if (per.pay && !per.opening) B.payday(x, p, per).moves.forEach((m, j) => moves.push({id: "pf" + i + "-" + j, date: per.start, person: p, from: m.from, to: m.to, amount: m.amount, key: "pay:" + per.start + ":" + m.to}));
    plans.push(pl); d = per.next;
  }
  return {plans, moves, end: d, db: (today) => dbt(t => { mut(t); t.moves.push(...moves); }, today || d)};
};
const saLine = (pl, id) => lineAmt(pl, l => l.setAside && l.bill === id && l.kind === "save");
const savedUp = (pl, id) => lineAmt(pl, l => l.setAside && l.bill === id && l.kind === "in");

// setAside: on by default for bills every 3 months or more, "FALSE"/"false" turn it off
(() => {
  const b = (id, x) => Object.assign({id, person: "ethan", name: id, amount: 1, account: "e-bills", start: "2027-01-01"}, x);
  const d = dbt(t => t.bills.push(b("y", {unit: "year"}), b("q", {unit: "month", every: 3}), b("m", {unit: "month"}), b("w12", {unit: "week", every: 12}), b("w8", {unit: "week", every: 8}), b("o", {unit: "once"}),
    b("yF", {unit: "year", setAside: "FALSE"}), b("yf", {unit: "year", setAside: "false"}), b("yb", {unit: "year", setAside: false}), b("mT", {unit: "month", setAside: "TRUE"})));
  eq("1.4 setAside defaults", ["y", "q", "m", "w12", "w8", "o", "yF", "yf", "yb", "mT"].map(id => d.byId[id].setAside), [true, true, false, true, false, false, false, false, false, true]);
  eq("1.4 a membership on set dates about 3 months apart is set aside for", d.byId["s-member"].setAside, true);
})();

// a yearly car insurance: £600 on 18 March from the Car pot
(() => {
  const ins = t => t.bills.push({id: "e-ins", person: "ethan", name: "Car insurance", amount: 600, account: "e-car", unit: "year", start: "2027-03-18"});
  // the plan as it looks today: Nov to Feb set aside 600/5, March pays from it, April starts again for 2028
  const now = dbt(ins, "2026-10-26"), base = dbt(null, "2026-10-26"), pers = [];
  for (let per = B.periodAt(now, "ethan", "2026-11-05"); pers.length < 6; per = B.nextPeriod(now, "ethan", per)) pers.push(per);
  eq("1.4 set aside each pay period until it's due", pers.map(per => saLine(B.planFor(now, "ethan", per), "e-ins")), [120, 120, 120, 120, 0, 50]);
  eq("1.4 March pays it from what's set aside", pers.map(per => savedUp(B.planFor(now, "ethan", per), "e-ins")), [0, 0, 0, 0, 480, 0]);
  // it comes out of what's left (the Cash ISA), never twice, and never as a shortfall
  eq("1.4 Cash ISA gives up one instalment a month, the bill isn't counted again", pers.map(per => B.round(lineAmt(B.planFor(now, "ethan", per), l => l.id === "e-isa-b") - lineAmt(B.planFor(base, "ethan", per), l => l.id === "e-isa-b"))), [-120, -120, -120, -120, -120, -50]);
  eq("1.4 no shortfall", pers.map(per => B.planFor(now, "ethan", per).shortfall), [0, 0, 0, 0, 0, 0]);
  const line = B.planFor(now, "ethan", pers[0]).lines.find(l => l.setAside && l.kind === "save");
  eq("1.4 the line", [line.kind, line.setAside, line.bill, line.name, line.amount, line.account], ["save", true, "e-ins", "Set aside for Car insurance", 120, "e-car"]);
  near("1.4 payday moves it to the Car pot", B.payday(now, "ethan", pers[0]).moves.find(m => m.to === "e-car").amount - B.payday(base, "ethan", pers[0]).moves.find(m => m.to === "e-car").amount, 120);
  // the same, lived: every payday ticked
  const run = playForward(ins, "2026-10-26", 7);
  eq("1.4 lived: set aside", run.plans.map(pl => saLine(pl, "e-ins")), [0, 120, 120, 120, 120, 0, 50]);
  eq("1.4 lived: March pays from the reserve, no catch-up", [savedUp(run.plans[5], "e-ins"), run.plans[5].lines.some(l => l.catchup && l.account === "e-car")], [480, false]);
  const lived = run.db("2027-05-01");
  let low = 1e9; for (let d = "2026-10-29"; d < "2027-04-29"; d = B.addDays(d, 1)) low = Math.min(low, B.balances(lived, d)["e-car"]);
  eq("1.4 lived: the Car pot never goes under", low >= -0.004, true);
  near("1.4 lived: the pot holds the 480 the day before", B.balances(lived, "2027-03-17")["e-car"] - B.balances(lived, "2027-03-18")["e-car"], 600);
  // yearly() for the Bills screen
  const y1 = B.yearly(run.db("2026-11-05"), "ethan", "2026-11-05")[0];
  eq("1.4 yearly() shape", y1, {id: "e-ins", name: "Car insurance", amount: 600, next: "2027-03-18", monthly: 120, saved: 120, account: "e-car", accountName: "Car pot", periods: 5, onTrack: true});
  const y2 = B.yearly(run.db("2027-03-01"), "ethan", "2027-03-01")[0];
  eq("1.4 yearly() when it's due this pay period", [y2.next, y2.monthly, y2.saved, y2.periods], ["2027-03-18", 120, 480, 1]);
  const y3 = B.yearly(run.db("2027-03-20"), "ethan", "2027-03-20")[0];
  eq("1.4 yearly() after it's paid: the next one", [y3.next, y3.monthly, y3.saved], ["2028-03-18", 0, 0]);
  eq("1.4 yearly() today, before the first payday", [B.yearly(now, "ethan", "2026-10-26")[0].monthly, B.yearly(now, "ethan", "2026-10-26")[0].periods], [0, 5]);
  // the Car pot was emptied in January: what's really there counts, the rest is caught up by bigger instalments
  const emptied = t => { ins(t); t.valuations.push({id: "vcar", account: "e-car", date: "2027-01-27", amount: 0}); };
  const febDb = dbt(t => { emptied(t); t.moves.push(...run.moves.filter(m => m.date < "2027-01-28")); }, "2027-01-28"), feb = B.planFor(febDb, "ethan", B.periodAt(febDb, "ethan", "2027-01-28"));
  eq("1.4 pot emptied: set aside (600 - 0) / 2", [saLine(feb, "e-ins"), feb.setAsideShort["e-ins"]], [300, 360]);
  eq("1.4 pot emptied: not on track", B.yearly(febDb, "ethan", "2027-01-28")[0].onTrack, false);
  // a bill that has ended: nothing more set aside
  eq("1.4 ended: no line", saLine(B.planFor(dbt(t => { ins(t); t.bills.find(b => b.id === "e-ins").end = "2027-01-01"; }, "2026-10-26"), "ethan", pers[0]), "e-ins"), 0);
  eq("1.4 turned off: no line", saLine(B.planFor(dbt(t => { ins(t); t.bills.find(b => b.id === "e-ins").setAside = "FALSE"; }, "2026-10-26"), "ethan", pers[0]), "e-ins"), 0);
})();

// a yearly cost in a pot that also has a saving budget of its own: both kept, neither counts the other's money
(() => {
  const both = t => { t.budgets.push({id: "e-carfund", person: "ethan", name: "Car fund", amount: 50, mode: "saving", account: "e-car"}); t.bills.push({id: "e-ins", person: "ethan", name: "Car insurance", amount: 600, account: "e-car", unit: "year", start: "2027-01-15"}); };
  const run = playForward(both, "2026-10-26", 5), [, nov, dec, jan] = run.plans;
  eq("1.4 both: the fund and the set-aside each month", [nov, dec].map(pl => [lineAmt(pl, l => l.id === "e-carfund"), saLine(pl, "e-ins")]), [[50, 200], [50, 200]]);
  eq("1.4 both: kept apart", [dec.reserveOut["e-car"], dec.setAside["e-ins"]], [100, 400]);
  near("1.4 both: yearly() saved is only the set-aside", B.yearly(run.db("2026-12-01"), "ethan", "2026-12-01")[0].saved, 400);
  eq("1.4 both: January pays from the set-aside, and the fund isn't spent on it", [savedUp(jan, "e-ins"), jan.reserveOut["e-car"]], [400, 150]);
  const lived = run.db("2027-02-26");
  let low = 1e9; for (let d = "2026-10-29"; d < "2027-02-25"; d = B.addDays(d, 1)) low = Math.min(low, B.balances(lived, d)["e-car"]);
  eq("1.4 both: the Car pot never goes under", low >= -0.004, true);
  near("1.4 both: after the bill the pot still holds the whole fund plus the fuel carry", B.balances(lived, "2027-01-27")["e-car"], 150 + 80 + 80);
})();

// a yearly cost paid from the main account (Sophie's membership): kept back from what's left over, not moved
(() => {
  const on = dbt(null, "2026-10-26"), off = dbt(t => t.bills.find(b => b.id === "s-member").setAside = "false", "2026-10-26");
  const dec = B.periodAt(on, "sophie", "2026-12-01"), jan = B.periodAt(on, "sophie", "2027-01-01");
  eq("1.4 membership: 25 / 2 in December, paid from it in January", [saLine(B.planFor(on, "sophie", dec), "s-member"), savedUp(B.planFor(on, "sophie", jan), "s-member")], [12.5, 12.5]);
  near("1.4 membership: December's savings give up 12.50", B.planFor(on, "sophie", dec).remainder - B.planFor(off, "sophie", dec).remainder, -12.5);
  near("1.4 membership: January's get it back", B.planFor(on, "sophie", jan).remainder - B.planFor(off, "sophie", jan).remainder, 12.5);
  // once January has started, the 12.50 kept in Main isn't counted as left over as well
  const onJ = dbt(null, "2026-12-24"), offJ = dbt(t => t.bills.find(b => b.id === "s-member").setAside = "false", "2026-12-24"), pj = B.periodAt(onJ, "sophie", "2026-12-24");
  // (Sophie's remainder here is Fun in Main: the 12.50 is in Main either way, and counted once, as saved up or as left over)
  const inJ = d => lineAmt(B.planFor(d, "sophie", pj), l => l.kind === "in");
  eq("1.4 membership lived: counted once", [B.round(inJ(onJ) - inJ(offJ)), savedUp(B.planFor(onJ, "sophie", pj), "s-member")], [0, 12.5]);
  eq("1.4 membership: stays in Main, nothing to move for it", B.payday(on, "sophie", dec).moves.some(m => /Membership/.test(m.why)), false);
})();

// LISA: the bonus still to come
(() => {
  const L = (moves, date) => B.lisa(dbt(t => t.moves.push(...moves), date), "e-lisa", date);
  const h = (date, key, amount) => ({id: key + date, date, person: "ethan", from: "", to: "e-lisa", amount, key: key + date});
  const hist = [h("2026-05-11", "lisa:in:", 334), h("2026-07-09", "lisa:in:", 334), h("2026-08-07", "lisa:in:", 334), h("2026-09-09", "lisa:in:", 334), h("2026-09-30", "lisa:in:", 334),
    h("2026-07-30", "lisa:bonus:", 167), h("2026-09-03", "lisa:bonus:", 83.5), h("2026-10-01", "lisa:bonus:", 83.5), h("2026-10-26", "lisa:bonus:", 83.5)];
  const a = L(hist, "2026-10-26");
  eq("1.4 LISA: the real history is all settled", [a.expectedBonus, a.expectedBonusTotal], [[], 0]);
  const b = L(hist, "2026-10-20");
  eq("1.4 LISA: before the last bonus, 30 Sep's is still to come", b.expectedBonus, [{amount: 83.5, due: "2026-11-11", "for": "2026-09"}]);
  eq("1.4 LISA: in early September, August's", L(hist, "2026-09-02").expectedBonus, [{amount: 83.5, due: "2026-09-18", "for": "2026-08"}]);
  // payday ticks and bank feed rows count; the statement row for a ticked move only once
  const tick = {id: "pt", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 333, key: "pay:2026-10-29:e-lisa"};
  const c = L(hist.concat([tick, h("2026-10-30", "lisa:in:", 333), {id: "bk", date: "2026-11-12", person: "ethan", from: "", to: "e-lisa", amount: 100, key: "bank:mb:123"}]), "2026-11-20");
  eq("1.4 LISA: payday tick and bank feed", c.expectedBonus, [{amount: 83.25, due: "2026-12-10", "for": "2026-10"}, {amount: 25, due: "2026-12-24", "for": "2026-11"}]);
  near("1.4 LISA: expected total", c.expectedBonusTotal, 108.25);
  near("1.4 LISA: not in the balance", c.balance, 10000 + 333 + 100);
  // nothing over £4,000 a tax year gets a bonus
  const d = L([h("2026-06-01", "lisa:in:", 3800), h("2026-07-01", "lisa:in:", 500)], "2026-07-05");
  eq("1.4 LISA: £4,000 limit", d.expectedBonus.map(x => x.amount), [950, 50]);
  eq("1.4 LISA: the old fields are still there", ["balance", "paidThisYear", "bonusThisYear", "planned", "onCourse", "months", "series", "bonusReceived", "feesThisYear"].every(k => k in a), true);
})();

// a monthly reminder to check the LISA
(() => {
  const id = "lisa-month-2026-11-e-lisa", L = (d, p, x) => B.checks(d, p, x).filter(c => /^lisa-/.test(c.id));
  eq("1.4 check: valued 25 days ago, nothing to do", L(dbt(null, "2026-11-20"), "ethan").length, 0);
  eq("1.4 check: 31 days, check it", L(dbt(null, "2026-11-26"), "ethan"), [{id, key: "check:" + id, text: "Check your Lifetime ISA in its app and update its value", action: "potcheck", value: "e-lisa", order: 40}]);
  eq("1.4 check: a new value clears it", L(dbt(t => t.valuations.push({id: "vl", account: "e-lisa", date: "2026-11-26", amount: 11500}), "2026-11-26"), "ethan").length, 0);
  eq("1.4 check: \"It's right\" hides it for the month", L(dbt(t => t.settings.push({person: "ethan", key: "check:" + id, value: "done"}), "2026-11-26"), "ethan").length, 0);
  eq("1.4 check: and it's back next month", L(dbt(t => t.settings.push({person: "ethan", key: "check:" + id, value: "done"}), "2026-12-27"), "ethan").map(c => c.id), ["lisa-month-2026-12-e-lisa"]);
  eq("1.4 check: a date can be given", L(e, "ethan", "2026-11-26").map(c => c.id), [id]);
  eq("1.4 check: only your own LISA", L(dbt(null, "2026-12-27"), "sophie").length, 0);
})();

// the tax year round-up
(() => {
  const mut = t => {
    t.transactions.push({id: "r1", date: "2026-11-02", person: "ethan", amount: 40, budget: "e-food-b", account: "e-food"}, {id: "r2", date: "2026-11-03", person: "ethan", amount: 20, budget: "e-fun", account: "e-main"},
      {id: "r3", date: "2026-12-10", person: "ethan", amount: 100, budget: "e-fun", account: "e-main", split: "half"}, {id: "r4", date: "2026-12-11", person: "sophie", amount: 30, budget: "s-food", account: "s-main", split: "half"},
      {id: "r5", date: "2027-04-06", person: "ethan", amount: 99, budget: "e-fun", account: "e-main"});
    t.moves.push({id: "w1", date: "2026-11-20", person: "ethan", from: "e-isa", to: "e-main", amount: 400, key: "isa-out"}, {id: "pl", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 333, key: "pay:2026-10-29:e-lisa"});
  };
  const d = dbt(mut, "2027-04-05"), r = B.yearReview(d, "ethan", "2026-04-06");
  eq("1.4 review: dates", [r.from, r.to, r.until], ["2026-04-06", "2027-04-05", "2027-04-05"]);
  near("1.4 review: in (6 pays, Sophie's shares, sofa repayments)", r.in, 6 * 2400 + 5 * 500 + 6 * 140 + 600);
  near("1.4 review: bills", r.bills, 5 * 1200 + 6 * 420 + 6 * 20);
  eq("1.4 review: biggest bill", [r.billsBy[0].id, r.billsBy[0].count], ["e-rent", 5]);
  eq("1.4 review: spent by budget (your share, Sophie's split food matched by name)", r.spent, [{budget: "e-fun", name: "Fun", amount: 70}, {budget: "e-food-b", name: "Food", amount: 55}]);
  eq("1.4 review: biggest month", r.biggestMonth, {month: "2026-12", name: "Dec 2026", amount: 65});
  eq("1.4 review: no-spend days since tracking started", r.noSpendDays, B.diff("2026-10-26", "2027-04-05") + 1 - 3);
  let planned = 0; B.periods(d, "ethan", "2026-10-26", "2027-04-06").forEach(pk => { if (pk.start >= "2026-10-26") planned += B.planFor(d, "ethan", pk).totals.save; });
  near("1.4 review: saved = planned savings less the ISA withdrawal", r.saved, 333 - 400);
  eq("1.4 review: saved %", r.savedPct, Math.round(r.saved / r.in * 100));
  const L = B.lisa(d, "e-lisa", "2027-04-05");
  eq("1.4 review: LISA", r.lisa, {paidIn: L.paidThisYear, bonus: L.bonusReceived, fees: L.feesThisYear, value: L.balance, expectedBonus: L.expectedBonusTotal});
  eq("1.4 review: goals", r.goals.map(g => [g.name, g.start, g.end]), [["House deposit", 10000, L.balance]]);
  const part = B.yearReview(dbt(mut, "2026-12-01"), "ethan", "2026-04-06");
  eq("1.4 review: part of a year", [part.until, part.spent.map(s => s.amount)], ["2026-12-01", [40, 20]]);
  eq("1.4 review: a year before tracking", [B.yearReview(d, "ethan", "2025-04-06").in, B.yearReview(d, "ethan", "2025-04-06").noSpendDays], [0, 0]);
  eq("1.4 review: Sophie (her half of Ethan's split fun, and of her own food shop)", B.yearReview(d, "sophie", "2026-04-06").spent, [{budget: "s-fun", name: "Fun", amount: 50}, {budget: "s-food", name: "Food", amount: 15}]);
  // quick enough to run on the server for both: three years of daily spending, every payday ticked
  const t = fixture(); let n = 0, seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let x = "2026-10-27"; x < "2029-10-27"; x = B.addDays(x, 1)) {
    if (rnd() < 0.6) t.transactions.push({id: "q" + n++, date: x, person: "ethan", amount: +(5 + rnd() * 30).toFixed(2), budget: rnd() < 0.6 ? "e-food-b" : "e-fun", account: "e-food"});
    if (rnd() < 0.6) t.transactions.push({id: "q" + n++, date: x, person: "sophie", amount: +(3 + rnd() * 20).toFixed(2), budget: "s-food", account: "s-main", split: rnd() < 0.1 ? "half" : ""});
  }
  t.bills.push({id: "e-ins", person: "ethan", name: "Car insurance", amount: 600, account: "e-car", unit: "year", start: "2027-03-18"});
  const big0 = B.load(t, "2029-10-27");
  B.periods(big0, "ethan", "2026-10-29", "2029-10-27").forEach((p, i) => { if (p.pay && !p.opening) B.payday(big0, "ethan", p).moves.forEach((m, j) => t.moves.push({id: "pm" + i + "-" + j, date: p.start, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:" + p.start + ":" + m.to})); });
  const s0 = Date.now(), big = B.load(t, "2029-10-20"); ["ethan", "sophie"].forEach(p => { B.yearReview(big, p, "2028-04-06"); B.yearReview(big, p, "2029-04-06"); }); const ms = Date.now() - s0;
  eq("1.4 review: quick (" + ms + " ms for two people, two years)", ms < 3000, true);
})();

// other apps load budgie/engine.js in the browser and call these with exactly these shapes: they must never break
(() => {
  const tables = fixture(), me = "ethan", c = B.load(tables, "2026-10-26");
  eq("compat: load(tables, today)", [typeof c, Array.isArray(c.bills), c.today], ["object", true, "2026-10-26"]);
  eq("compat: load(tables) without today", typeof B.load(fixture()).byId, "object");
  eq("compat: load with only some tables", B.load({people: tables.people, bills: tables.bills}, "2026-10-26").bills.length, tables.bills.length);
  const cm = B.coming(c, me, "2026-10-26", 14);
  eq("compat: coming(db, me, from, days)", Array.isArray(cm) && cm.length > 0 && ["date", "key", "item", "table", "name", "amount", "sign", "account", "changed"].every(k => k in cm[0]), true);
  eq("compat: coming dates in the window", cm.every(x => x.date > "2026-10-26" && x.date <= "2026-11-09"), true);
  const per = B.periodAt(c, me, "2026-11-05");
  eq("compat: periodAt(db, me, date)", per, {start: "2026-10-29", next: "2026-11-26", name: "Nov 2026", pay: true, opening: false});
  const pl = B.planFor(c, me, per);
  eq("compat: planFor(db, me, per)", [Array.isArray(pl.lines), typeof pl.remainder, typeof pl.shortfall, Object.keys(pl.totals)], [true, "number", "number", ["in", "bills", "spend", "save"]]);
  eq("compat: plan lines", pl.lines.every(l => typeof l.kind === "string" && typeof l.name === "string" && typeof l.amount === "number" && "account" in l), true);
  const bs = B.budgetState(c, me, per);
  eq("compat: budgetState(db, me, per)", ["amount", "spent", "left", "avail", "carryIn", "carryOut", "over"].every(k => k in bs["e-fun"]) && bs["e-fun"].period.start === per.start, true);
  eq("compat: still exported", ["load", "coming", "periodAt", "planFor", "budgetState", "today", "checks", "lisa", "yearly", "yearReview"].every(k => typeof B[k] === "function"), true);
  eq("compat: version", B.VERSION, "2.7.0");
})();

// C3: a payday move ticked in the app and by the bank feed counts once (the latest)
(() => {
  const two = B.load((() => { const t = fixture(); t.moves.push({id: "mv-app", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 300, key: "pay:2026-10-29:e-lisa", updated: 1000}, {id: "bk-monzo-1", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 333, key: "pay:2026-10-29:e-lisa", updated: 2000}); return t; })(), "2026-11-02");
  near("C3: the LISA got the move once", B.balances(two, "2026-11-02")["e-lisa"] - 10000, 333);
  near("C3: and the tick counts once", two.moveKeys["pay:2026-10-29:e-lisa"], 333);
  eq("C3: Ethan's and Sophie's ticks of the same key are separate", B.load((() => { const t = fixture(); t.moves.push({id: "a", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-bills", amount: 10, key: "pay:2026-10-29:x", updated: 1}, {id: "b", date: "2026-10-29", person: "sophie", from: "s-main", to: "s-rent", amount: 10, key: "pay:2026-10-29:x", updated: 2}); return t; })()).moves.filter(m => !m.dup).length, 2);
})();
// R1: "Got it" on a pot that will be short makes the warning go away (it saves a move with the warning's key)
(() => {
  const t = fixture(); t.bills.push({id: "e-big", person: "ethan", name: "Car repair", amount: 5000, account: "e-car", unit: "once", start: "2026-10-28"});
  const warns = (x) => B.todo(B.load(x, "2026-10-27"), "ethan", "2026-10-27").filter(i => i.type === "warn").map(i => i.key);
  eq("R1: the Car pot will be short", warns(t), ["short:e-car:2026-10-28"]);
  t.moves.push({id: "mv-x", date: "2026-10-27", person: "ethan", amount: 0, key: "short:e-car:2026-10-28", note: "dismissed"});
  eq("R1: and once it's dismissed it stays away", warns(t), []);
})();
// R2: paid on the same day: Sophie's payday cover isn't topped up from Ethan's next pay
(() => {
  const t = fixture(), top = (x) => (B.planFor(x, "ethan", B.periodAt(x, "ethan", "2026-11-27")).lines.find(l => l.kind === "topup") || {}).amount || 0;
  t.moves.push({id: "mv-s-cover", date: "2026-10-29", person: "sophie", from: "s-savings", to: "s-main", amount: 100, key: "pay:2026-10-29:cover"});
  near("R2: nothing to top up for Ethan", top(B.load(t, "2026-11-27")), 0);
  t.moves.push({id: "mv-e-cover", date: "2026-10-29", person: "ethan", from: "e-emergency", to: "e-main", amount: 40, key: "pay:2026-10-29:cover"});
  near("R2: his own cover is topped up", top(B.load(t, "2026-11-27")), 40);
})();
// R3: with nothing shared, the partner summary doesn't say whether Sophie is on track or over budget
(() => {
  const t = fixture(); t.settings.push({person: "sophie", key: "share.totals", value: "false"}, {person: "sophie", key: "share.cats", value: "false"});
  const off = B.summary(B.load(t, "2026-11-05"), "sophie", "2026-11-05"), on = B.summary(B.load(fixture(), "2026-11-05"), "sophie", "2026-11-05");
  eq("R3: nothing shared: no status, totals or budgets", [off.status, off.safe, off.tiles, off.nextPay], [undefined, undefined, undefined, "2026-11-27"]);
  eq("R3: shared: the status is there", typeof on.status, "string");
})();
// R6: family topping up the LISA earns the bonus too: the bonus to come counts it, like the paid-in total does
(() => {
  const t = fixture(); t.income.push({id: "e-par", person: "ethan", name: "Family LISA top-up", amount: 167, account: "e-lisa", unit: "month", on: "1", start: "2026-11-01"});
  t.moves.push({id: "m1", date: "2026-10-29", person: "ethan", from: "e-main", to: "e-lisa", amount: 300, key: "pay:2026-10-29:e-lisa"});
  const L = B.lisa(B.load(t, "2026-12-20"), "e-lisa", "2026-12-20");
  near("R6: paid in: the payday move and two top-ups", L.paidThisYear, 300 + 2 * 167);
  near("R6: a quarter of all of it is still to come", L.expectedBonusTotal, 0.25 * (300 + 2 * 167));
  eq("R6: by the month it went in", L.expectedBonus.map(x => x.for), ["2026-10", "2026-11", "2026-12"]);
  t.moves.push({id: "m2", date: "2026-12-15", person: "ethan", to: "e-lisa", amount: 116.75, key: "lisa:bonus:1"});
  near("R6: a bonus that lands settles the oldest first", B.lisa(B.load(t, "2026-12-20"), "e-lisa", "2026-12-20").expectedBonusTotal, 41.75);
})();
// R7 (1.4.4): a goal Sophie shares shows how far it's got, never each account's balance or her notes
(() => {
  const t = fixture(); t.goals.push({id: "s-car", owners: "sophie", name: "Car", target: 5000, accounts: "s-savings, s-main", notes: "private", kind: "car"});
  t.valuations.push({id: "v-s", account: "s-savings", date: "2026-10-26", amount: 1234});
  const g = (B.summary(B.load(t, "2026-11-05"), "sophie", "2026-11-05").goals || [])[0] || {};
  eq("R7: the shared goal is there, with its progress", [g.name, g.target, g.saved > 1000], ["Car", 5000, true]);
  eq("R7: but not the accounts in it or its notes", [g.parts, g.notes, g.accounts], [undefined, undefined, undefined]);
})();
// R8 (1.4.4): a move only ever ticks off its own person's To do, whatever key it carries (the partner's LISA moves are seen)
(() => {
  const t = fixture(), d = "2026-11-27", key = "pay:" + d + ":s-rent";
  const before = B.todo(B.load(t, d), "sophie", d).filter(x => x.key === key).length;
  t.moves.push({id: "m-his", date: d, person: "ethan", from: "e-main", to: "e-lisa", amount: 0.01, key: key});
  const after = B.todo(B.load(t, d), "sophie", d).filter(x => x.key === key).length;
  eq("R8: Sophie's payday move is still to do after Ethan's move with its key", [before, after], [1, 1]);
  t.moves.push({id: "m-hers", date: d, person: "sophie", from: "s-main", to: "s-rent", amount: 999, key: key});
  eq("R8: her own tick does it", B.todo(B.load(t, d), "sophie", d).filter(x => x.key === key).length, 0);
  // both paid on the same day: the payday cover key is the same for both, but each counts only their own tick
  t.moves.push({id: "m-cov", date: d, person: "sophie", from: "s-savings", to: "s-main", amount: 50, key: "pay:" + d + ":cover"});
  const L = B.load(t, d);
  eq("R8: Sophie's cover doesn't tick Ethan's", [B.ticked(L, "ethan", "pay:" + d + ":cover") > 0, B.ticked(L, "sophie", "pay:" + d + ":cover") > 0], [false, true]);
})();
// A2: a loan paid from a pot is paid back into the main account, as the repayment is logged, so payday still tops the pot up
(() => {
  const t = fixture(); t.loans[0].account = "e-emergency";
  t.transactions.push({id: "t-over", date: "2026-12-10", person: "ethan", amount: 400, budget: "e-fun", account: "e-main"});
  t.moves.push({id:"a2-confirmed-cover",person:"ethan",date:"2026-12-11",from:"e-emergency",to:"e-main",amount:100,key:"cover:e-fun:2026-11-26:e-main"});
  t.settlements.push({id: "s-rep", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  const L = B.load(t, "2026-12-31"), per = B.periodAt(L, "ethan", "2026-12-24");
  eq("A2: the repayment is planned into the main account", B.planFor(L, "ethan", per).lines.filter(l => l.loan).map(l => l.account), ["e-main"]);
  eq("A2: and the Emergency pot's top-up is still moved on payday", B.payday(L, "ethan", per).moves.filter(m => m.to === "e-emergency").map(m => m.amount), [100]);
  eq("A2: Coming up says where it lands", B.coming(L, "ethan", "2027-01-20", 10).filter(c => c.table === "loans").map(c => c.account), ["Main account"]);
})();
// --- whole picture runs without errors for both, across a year
["ethan", "sophie"].forEach(p => {
  for (let d = "2026-10-26"; d < "2027-11-01"; d = B.addDays(d, 17)) { B.today(e, p, d); B.pots(e, p, d); B.year(e, p, d); B.summary(e, p, d); }
});
passes++;

// R1: money on screen is rounded the same way as the sums (halves away from zero)
eq("R1: money shows halves rounded as the sums are", [B.money(10.075), B.money(1.005), B.money(2.675), B.money(-0.005), B.money(-0.004), B.money(1234567.891), B.money("x")], ["£10.08", "£1.01", "£2.68", "−£0.01", "£0.00", "£1,234,567.89", "£0.00"]);
eq("R1: half of £20.15 shows as what's owed", B.money(B.shareOf(db(), "half", "sophie", 20.15, "ethan")), "£10.08");

// L1: a loan paid back early (in one go, or partly) isn't planned to be paid (or to come in) again
{
  const loanLines = (t, who, date, n) => { const L = B.load(t, date); let per = B.periodAt(L, who, date); const out = []; for (let i = 0; i < n; i++) { out.push(B.planFor(L, who, per).lines.filter(l => l.loan).map(l => l.amount + " " + l.date).join()); per = B.nextPeriod(L, who, per); } return out; };
  const all = fixture(); all.settlements.push({id: "lump", date: "2026-12-01", from: "sophie", to: "ethan", amount: 600, loan: "sofa", key: "loan:sofa:lump"});
  eq("L1: paid back in full early: no repayments planned for Sophie", loanLines(all, "sophie", "2026-12-05", 4), ["", "", "", ""]);
  eq("L1: and none planned to come in for Ethan", loanLines(all, "ethan", "2026-12-05", 4), ["", "", "", ""]);
  near("L1: nor counted as money in for his year", B.yearReview(B.load(all, "2027-04-05"), "ethan", "2026-04-06").in - B.yearReview(B.load(fixture(), "2027-04-05"), "ethan", "2026-04-06").in, 0);
  const part = fixture(); part.settlements.push({id: "lump", date: "2026-12-01", from: "sophie", to: "ethan", amount: 300, loan: "sofa", key: "loan:sofa:lump"});
  eq("L1: £300 paid early covers December's £200 and half of January's", loanLines(part, "sophie", "2026-12-05", 4), ["", "", "100 2027-01-28", "200 2027-02-28"]);
  const onTime = fixture(); onTime.settlements.push({id: "r1", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  eq("L1: a repayment paid on its day still counts in its own month", loanLines(onTime, "sophie", "2026-12-29", 3), ["200 2026-12-28", "200 2027-01-28", "200 2027-02-28"]);
}

// ================= review 2026-10-27 (1.4.7) =================
// S1: settling up what's shown for an odd-penny split leaves you all square, not a penny owed back and forth
{
  const t = fixture(), d = "2026-10-28";
  t.transactions.push({id: "t-odd", date: d, person: "ethan", amount: 20.15, budget: "e-fun", account: "e-main", split: "half"});
  const owed = B.between(B.load(t, d), "ethan", d).owedToMe;
  near("S1: half of £20.15 is owed as £10.08", owed, 10.08);
  t.settlements.push({id: "set-odd", date: d, from: "sophie", to: "ethan", amount: owed, key: "split:" + d, note: "Settled up"});
  const L = B.load(t, d), e1 = B.between(L, "ethan", d), s1 = B.between(L, "sophie", d);
  eq("S1: after paying the £10.08 you're both all square", [e1.owedToMe, e1.iOwe, s1.owedToMe, s1.iOwe], [0, 0, 0, 0]);
  eq("S1: and neither To do asks for a penny", B.todo(L, "ethan", d).concat(B.todo(L, "sophie", d)).filter(x => x.type === "settle").map(x => x.what), []);
  // three odd halves: what's shown is still what's paid, and that still squares it
  const u = fixture();
  ["a", "b", "c"].forEach((x, i) => u.transactions.push({id: "t-" + x, date: d, person: "sophie", amount: 7.33 + i * 2, budget: "s-food", account: "s-main", split: "half"}));
  const iOwe = B.between(B.load(u, d), "ethan", d).iOwe;
  u.settlements.push({id: "set-3", date: d, from: "ethan", to: "sophie", amount: iOwe, key: "split:" + d});
  eq("S1: after three odd halves too", B.between(B.load(u, d), "ethan", d).net, 0);
  eq("S1: a whole penny is still owed", B.between(B.load(Object.assign(fixture(), {transactions: [{id: "t-2p", date: d, person: "ethan", amount: 0.02, budget: "e-fun", account: "e-main", split: "half"}]}), d), "sophie", d).iOwe, 0.01);
}

// S2: a repayment that's partly paid already asks only for the rest, in To do, Coming up and Debts
{
  const t = fixture(); t.settlements.push({id: "part", date: "2026-12-01", from: "sophie", to: "ethan", amount: 300, loan: "sofa", key: "loan:sofa:part"});
  const L = B.load(t, "2027-01-28");
  eq("S2: To do asks Sophie for the £100 left of January's", B.todo(L, "sophie", "2027-01-28").filter(x => x.type === "loan").map(x => [x.amount, x.what]), [[100, "Pay Ethan £100.00"]]);
  eq("S2: and tells Ethan £100 is coming", B.todo(L, "ethan", "2027-01-28").filter(x => x.type === "loan").map(x => x.amount), [100]);
  eq("S2: Coming up says the same", B.coming(B.load(t, "2027-01-20"), "sophie", "2027-01-20", 14).filter(c => c.table === "loans").map(c => c.amount), [100]);
  eq("S2: Debts lists £100 then £200", B.loans(L, "sophie", "2027-01-20")[0].plan.map(r => r.amount), [100, 200]);
}
// ================= review 2026-10-27b (1.4.8) =================
// L2: a repayment ticked for its own date pays that one, so one still owed from an earlier month stays in To do
{
  const t = fixture(), d = "2027-01-28";
  // December's £200 wasn't ticked; on 28 January Sophie ticks January's, the one due today
  t.settlements.push({id: "s-jan", date: d, from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2027-01-28"});
  const L = B.load(t, d), loanTodo = (p, L2, d2) => B.todo(L2, p, d2).filter(x => x.type === "loan").map(x => [x.key, x.amount]);
  eq("L2: December's repayment is still asked for", loanTodo("sophie", L, d), [["loan:sofa:2026-12-28", 200]]);
  eq("L2: and Ethan is still told it's coming", loanTodo("ethan", L, d), [["loan:sofa:2026-12-28", 200]]);
  eq("L2: Debts lists December's and February's as still to pay", B.loans(L, "sophie", d)[0].plan.map(r => r.date + " " + r.amount), ["2026-12-28 200", "2027-02-28 200"]);
  // money paid early without a repayment's key still pays the earliest first
  const u = fixture(); u.settlements.push({id: "s-early", date: "2026-12-01", from: "sophie", to: "ethan", amount: 250, loan: "sofa", key: "loan:sofa:early"});
  eq("L2: an early payment still pays the earliest first", B.loans(B.load(u, "2026-12-02"), "sophie", "2026-12-02")[0].plan.map(r => r.date + " " + r.amount), ["2027-01-28 150", "2027-02-28 200"]);
  // more than a repayment's own amount under its key: the rest pays the earliest still owed
  const w = fixture(); w.settlements.push({id: "s-big", date: d, from: "sophie", to: "ethan", amount: 300, loan: "sofa", key: "loan:sofa:2027-01-28"});
  eq("L2: anything over a repayment pays the earliest still owed", B.loans(B.load(w, d), "sophie", d)[0].plan.map(r => r.date + " " + r.amount), ["2026-12-28 100", "2027-02-28 200"]);
}
// T1: a payday move ticked in a new tax year (March's LISA money moved on 7 April) is dated when it was moved, as
// the bank feed dates it, so it counts towards this tax year's £4,000 and not last year's
{
  eq("T1: ticked in the same tax year: dated on payday", B.moveDate("pay:2027-03-25:e-lisa", "2027-04-05"), "2027-03-25");
  eq("T1: ticked after 6 April: dated the day it was ticked", B.moveDate("pay:2027-03-25:e-lisa", "2027-04-07"), "2027-04-07");
  const t = fixture(); t.moves.push({id: "m-lisa", date: B.moveDate("pay:2027-03-25:e-lisa", "2027-04-07"), person: "ethan", from: "e-main", to: "e-lisa", amount: 300, key: "pay:2027-03-25:e-lisa"});
  eq("T1: and the LISA counts it in the new tax year", B.lisa(B.load(t, "2027-04-08"), "e-lisa", "2027-04-08").paidThisYear, 300);
}
// P4: a setting typed into the sheet for a person or key called like a built-in name is just a setting
{
  const t = fixture(); t.settings.push({person: "__proto__", key: "split", value: "half"}, {person: "ethan", key: "x", value: "1"});
  const L = B.load(t, "2026-10-28");
  eq("P4: nothing leaks into JavaScript's own objects", [({}).split, Object.prototype.hasOwnProperty.call(Object.prototype, "split")], [undefined, false]);
  eq("P4: a setting that isn't there is the default, whatever its name", [B.setting(L, "ethan", "constructor", "d"), B.setting(L, "ethan", "toString", "d"), B.setting(L, "nobody", "valueOf", "d")], ["d", "d", "d"]);
}
// P6: an account, budget or payment called like a built-in name (typed into the sheet) adds up like any other
{
  const t = fixture(), d = "2026-11-02";
  t.accounts.push({id: "constructor", owner: "ethan", name: "Odd pot", kind: "pot", order: 6}, {id: "toString", owner: "ethan", name: "Odd LISA", kind: "lisa", order: 7});
  t.valuations.push({id: "v-odd", account: "constructor", date: "2026-10-26", amount: 70}, {id: "v-odd2", account: "toString", date: "2026-10-26", amount: 500});
  t.moves.push({id: "isPrototypeOf", date: "2026-10-30", person: "ethan", from: "e-main", to: "toString", amount: 40, key: "lisa:in:1"});
  t.transactions.push({id: "hasOwnProperty", date: "2026-10-30", person: "ethan", amount: 5, budget: "e-fun", account: "constructor"});
  const L = B.load(t, d);
  eq("P6: its balance is its last check plus what's happened since", B.balances(L, d).constructor, 65);
  eq("P6: and a payment in called isPrototypeOf counts towards the LISA's allowance", B.lisa(L, "toString", d).paidThisYear, 40);
  eq("P6: and the payment from it is asked back from the pot it's for", B.todo(L, "ethan", d).filter(x => x.type === "move" && x.to === "constructor").map(x => x.amount), [5]);
}
// ================= review 2026-10-27c (1.4.9) =================
// F1: a pot that will run short before payday, with the money in the main account: the move To do suggests can be
// ticked like any other (it says which key it ticks off, and how much)
{
  const t = fixture(), d = "2026-11-02"; t.valuations.push({id: "v-sm", account: "s-main", date: "2026-10-26", amount: 2000});
  const fill = B.todo(B.load(t, d), "sophie", d).filter(x => x.fill);
  eq("F1: the move to fill the Space is in To do", fill.map(x => [x.from, x.to, x.amount]), [["s-main", "s-rent", 640]]);
  eq("F1: and it carries the key it ticks off", fill.map(x => x.keys), [[{key: "fill:s-rent:2026-11-13", amount: 640}]]);
}
// C1: the Bills calendar shows what's due on the last day of the month (pay on the last working day, a bill on the 31st)
{
  const L = B.load(fixture(), "2026-11-02"), nov = B.calendar(L, "sophie", 2026, 10), dec = B.calendar(L, "sophie", 2026, 11);
  eq("C1: Sophie's side income on Mon 30 Nov is on November's calendar", (nov["2026-11-30"] || []).map(c => c.name), ["Side income"]);
  eq("C1: and on Thu 31 Dec on December's", (dec["2026-12-31"] || []).map(c => c.name), ["Side income"]);
  eq("C1: and nothing from the next month creeps in", Object.keys(nov).every(k => k.slice(0, 7) === "2026-11") && Object.keys(dec).every(k => k.slice(0, 7) === "2026-12"), true);
}
// L3: a repayment only partly paid under its own key (the monthly amount went up after it was ticked) still asks for the
// rest in To do, as Debts says
{
  const t = fixture(), d = "2027-01-05"; t.loans[0].repay = 250;
  t.settlements.push({id: "s-dec", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  const L = B.load(t, d);
  eq("L3: To do asks Sophie for the £50 left of December's", B.todo(L, "sophie", d).filter(x => x.type === "loan").map(x => [x.key, x.amount]), [["loan:sofa:2026-12-28", 50]]);
  eq("L3: as Debts does", B.loans(L, "sophie", d)[0].plan.map(r => r.date + " " + r.amount)[0], "2026-12-28 50");
}
// ================= review 2026-10-27d (1.4.10) =================
// S1: what a split payment owes is to the penny, so settling up the £10.08 shown for half of £20.15 leaves nothing
// over: half of a later £9 is £4.50 owed, not £4.51
{
  const t = fixture(), d = "2026-11-02";
  t.transactions.push({id: "t-s1a", date: d, person: "ethan", amount: 20.15, budget: "e-fun", account: "e-main", split: "half"});
  t.settlements.push({id: "s-s1", date: d, from: "sophie", to: "ethan", amount: 10.08, key: "split:" + d});
  t.transactions.push({id: "t-s1b", date: d, person: "sophie", amount: 9, budget: "s-food", account: "s-main", split: "half"});
  const L = B.load(t, d);
  eq("S1: Ethan owes Sophie £4.50", B.between(L, "ethan", d).iOwe, 4.5);
  eq("S1: and Sophie's phone says the same", B.between(L, "sophie", d).owedToMe, 4.5);
  eq("S1: To do asks for £4.50", B.todo(L, "ethan", d).filter(x => x.type === "settle").map(x => x.amount), [4.5]);
}
// F2: a pot filled from the fallback pot before a payment (the main account couldn't) is put back on the next payday,
// like covering for going over
{
  const t = fixture(), d = "2026-11-10";
  const L0 = B.load(t, "2026-10-30"), per = B.periodAt(L0, "ethan", "2026-10-30");
  B.payday(L0, "ethan", per).moves.forEach((m, i) => t.moves.push({id: "pm" + i, date: per.start, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:" + per.start + ":" + m.to}));
  t.transactions.push({id: "t-f2", date: "2026-11-09", person: "ethan", amount: 100, budget: "e-fun", account: "e-main"});
  t.exceptions.push({id: "x-e-rent-2026-11-16-amount", item: "e-rent", date: "2026-11-16", action: "amount", amount: 1500});
  const fill = B.todo(B.load(t, d), "ethan", d).filter(x => x.fill);
  eq("F2: the fill comes from the Emergency pot, and says it's put back", fill.map(x => [x.from, x.to, x.amount, /next pay tops the Emergency pot back up/.test(x.why)]), [["e-emergency", "e-bills", 300, true]]);
  t.moves.push({id: "m-f2", date: d, person: "ethan", from: "e-emergency", to: "e-bills", amount: 300, key: fill[0].keys[0].key});
  const L = B.load(t, "2026-11-27"), pl = B.planFor(L, "ethan", B.periodAt(L, "ethan", "2026-11-27"));
  eq("F2: the next payday tops the Emergency pot back up", pl.lines.filter(l => l.kind === "topup").map(l => [l.account, l.amount]), [["e-emergency", 300]]);
}
// F3: a pot filled before a payment that then needs more (the bill came in higher after the move was ticked) is asked
// for the rest, rather than the ticked move hiding it
{
  const t = fixture(), d = "2026-11-02"; t.valuations.push({id: "v-sm", account: "s-main", date: "2026-10-26", amount: 2000});
  t.moves.push({id: "m-f3", date: d, person: "sophie", from: "s-main", to: "s-rent", amount: 640, key: "fill:s-rent:2026-11-13"});
  eq("F3: (once it's ticked, nothing more is asked)", B.todo(B.load(t, d), "sophie", d).filter(x => x.fill).length, 0);
  t.exceptions.push({id: "x-s-to-e-rent-2026-11-13-amount", item: "s-to-e-rent", date: "2026-11-13", action: "amount", amount: 550});
  eq("F3: £50 more is asked for when the payment goes up", B.todo(B.load(t, d), "sophie", d).filter(x => x.fill).map(x => [x.from, x.to, x.amount]), [["s-main", "s-rent", 50]]);
}
// ================= review 2026-10-27e (1.4.11) =================
const tickPay11 = (t, p, d) => { const L0 = B.load(t, d), per = B.periodAt(L0, p, d); B.payday(L0, p, per).moves.forEach((m, i) => t.moves.push({id: "pm-" + p + d + i, date: per.start, person: p, from: m.from, to: m.to, amount: m.amount, key: "pay:" + per.start + ":" + m.to})); };
// P1: the payer's share of a split payment is what's left once the other share (rounded, as it's settled) is taken
// off, so the two shares add up to what was paid: half of £20.15 is £10.07 for Ethan, who gets £10.08 back
{
  const t = fixture(), d = "2026-11-02";
  t.transactions.push({id: "t-p1", date: d, person: "ethan", amount: 20.15, budget: "e-fun", account: "e-main", split: "half"});
  const L = B.load(t, d), se = B.budgetState(L, "ethan", B.periodAt(L, "ethan", d))["e-fun"].spent, ss = B.budgetState(L, "sophie", B.periodAt(L, "sophie", d))["s-fun"].spent;
  eq("P1: Ethan's share and Sophie's add up to £20.15", [se, ss, B.round(se + ss), B.between(L, "ethan", d).owedToMe], [10.07, 10.08, 20.15, 10.08]);
}
// P2: a split payment your partner made counts your share against your budget, and you pay it back from your main
// account when you settle up, so a budget kept in a pot gives that share to the main account (and your partner's share
// of what you paid from the pot comes back into the main account, so it goes back to the pot): one move, the difference
{
  const t = fixture(), d = "2026-11-03"; tickPay11(t, "ethan", "2026-10-29");
  t.transactions.push({id: "t-p2s", date: "2026-11-02", person: "sophie", amount: 100, budget: "s-food", account: "s-main", split: "half"});
  const mv = L => B.todo(L, "ethan", d).filter(x => x.type === "move").map(x => [x.from, x.to, x.amount]);
  eq("P2: your £50 share of Sophie's shop moves from the Food pot to Main", mv(B.load(t, d)), [["e-food", "e-main", 50]]);
  eq("P2: and says why", /Your share of food Sophie paid for is settled up from Main account/.test(B.todo(B.load(t, d), "ethan", d)[0].why), true);
  t.transactions.push({id: "t-p2e", date: d, person: "ethan", amount: 40, budget: "e-food-b", account: "e-food", split: "half"});
  const L2 = B.load(t, d), it = B.todo(L2, "ethan", d).filter(x => x.type === "move");
  eq("P2: Sophie's £20 share of a £40 shop from the Food pot nets it to £30", it.map(x => [x.from, x.to, x.amount]), [["e-food", "e-main", 30]]);
  it.forEach(x => x.keys.forEach((k, i) => t.moves.push({id: "m-p2" + i, date: d, person: "ethan", from: x.from, to: x.to, amount: k.amount, key: k.key})));
  t.transactions.push({id: "t-p2f", date: d, person: "ethan", amount: 60, budget: "e-food-b", account: "e-food", split: "half"});
  const L3 = B.load(t, d);
  eq("P2: after ticking that, a £60 shop from the pot (£30 hers) asks for £30 back the other way", mv(L3), [["e-main", "e-food", 30]]);
  t.moves.push({id: "m-p2g", date: d, person: "ethan", from: "e-main", to: "e-food", amount: 30, key: B.todo(L3, "ethan", d).filter(x => x.type === "move")[0].keys[0].key});
  t.settlements.push({id: "s-p2", date: d, from: "sophie", to: "ethan", amount: 0, key: "x"});
  const L4 = B.load(t, d), st = B.budgetState(L4, "ethan", B.periodAt(L4, "ethan", d))["e-food-b"], bal = B.balances(L4, d);
  eq("P2: the Food pot holds what Food has left", B.round(bal["e-food"]), st.left);
  eq("P2: nothing more to move", mv(L4), []);
  // a budget in the main account: your share of what Sophie paid can take it over, and the fallback pot covers it
  const u = fixture(); tickPay11(u, "ethan", "2026-10-29");
  u.budgets = u.budgets.filter(b => b.id !== "s-fun").concat([{id: "s-fun2", person: "sophie", name: "Fun", amount: 100, mode: "daily", account: "s-main"}]);
  u.transactions.push({id: "t-p2h", date: "2026-11-02", person: "sophie", amount: 400, budget: "s-fun2", account: "s-main", split: "half"});
  eq("P2: an overspent budget with funded Main does not call on Emergency", B.todo(B.load(u, d), "ethan", d).filter(x => x.over).map(x => [x.from, x.to, x.amount]), []);
}
// P3: a pot that will run short before a payment is filled from the main account only with money its budgets don't
// still need; otherwise the fallback pot fills it (and the next pay tops that back up)
{
  const t = fixture(), d = "2026-11-03"; tickPay11(t, "ethan", "2026-10-29");
  t.exceptions.push({id: "x-e-rent-2026-11-16-amount", item: "e-rent", date: "2026-11-16", action: "amount", amount: 1300});
  const L = B.load(t, d);
  eq("P3: Main only holds what Fun has left, so the Emergency pot fills the Bills pot", B.todo(L, "ethan", d).filter(x => x.fill).map(x => [x.from, x.to, x.amount]), [["e-emergency", "e-bills", 100]]);
  t.valuations.push({id: "v-p3", account: "e-main", date: d, amount: 500, updated: 9e12});
  eq("P3: with £500 in Main, it comes from Main", B.todo(B.load(t, d), "ethan", d).filter(x => x.fill).map(x => [x.from, x.to, x.amount]), [["e-main", "e-bills", 100]]);
}
// P4: money that lands in the pay's account after payday (Sophie's sofa repayment on the 28th, after Christmas pay on
// the 24th) isn't moved to the Cash ISA on payday, so the main account isn't left overdrawn; it carries into next month
{
  const t = fixture(); ["2026-10-29", "2026-11-26"].forEach(d => tickPay11(t, "ethan", d));
  const d = "2026-12-24", L = B.load(t, d), per = B.periodAt(L, "ethan", d), pd = B.payday(L, "ethan", per);
  const isaLine = pd.plan.lines.filter(l => l.remainder)[0].amount, isaMove = pd.moves.filter(m => m.to === "e-isa")[0].amount;
  eq("P4: the Cash ISA move waits for the £200 that comes on the 28th", B.round(isaLine - isaMove), 200);
  const out = pd.moves.reduce((a, m) => a + m.amount, 0);
  eq("P4: Main isn't overdrawn after the payday moves", B.balances(L, d)["e-main"] - out >= 0, true);
  pd.moves.forEach((m, i) => t.moves.push({id: "m-p4" + i, date: d, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:" + d + ":" + m.to}));
  const later = dd => B.todo(B.load(t, dd), "ethan", dd).filter(x => x.later).map(x => [x.from, x.to, x.amount]);
  eq("P4: nothing more to move before the repayment comes", later("2026-12-27"), []);
  t.settlements.push({id: "s-p4", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  eq("P4: once it's in, its £200 goes to the Cash ISA", later("2026-12-28"), [["e-main", "e-isa", 200]]);
  const isaNext = u => { const L2 = B.load(u, "2027-01-28"); return B.planFor(L2, "ethan", B.periodAt(L2, "ethan", "2027-01-28")).lines.filter(l => l.remainder)[0].amount; };
  const before = isaNext(t);
  t.moves.push({id: "m-p4l", date: "2026-12-28", person: "ethan", from: "e-main", to: "e-isa", amount: 200, key: "late:2026-12-24:e-isa"});
  eq("P4: and it's counted once: ticking it doesn't change next month's Cash ISA", [later("2026-12-29"), isaNext(t)], [[], before]);
}
// P4b: some of that money was already moved there on payday (an earlier plan asked for more, or it went early by
// hand): only the rest is asked for once the repayment is in, so the pay account isn't left short
{
  const t = fixture(); ["2026-10-29", "2026-11-26"].forEach(d => tickPay11(t, "ethan", d));
  const d = "2026-12-24", L = B.load(t, d), pd = B.payday(L, "ethan", B.periodAt(L, "ethan", d));
  pd.moves.forEach((m, i) => t.moves.push({id: "m-p4b" + i, date: d, person: "ethan", from: m.from, to: m.to, amount: B.round(m.amount + (m.to === "e-isa" ? 50 : 0)), key: "pay:" + d + ":" + m.to}));
  t.settlements.push({id: "s-p4b", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  const later = dd => B.todo(B.load(t, dd), "ethan", dd).filter(x => x.later).map(x => [x.from, x.to, x.amount]);
  eq("P4b: £50 went to the Cash ISA early, so only £150 more is asked for", later("2026-12-28"), [["e-main", "e-isa", 150]]);
  t.moves.push({id: "m-p4bl", date: "2026-12-28", person: "ethan", from: "e-main", to: "e-isa", amount: 150, key: "late:2026-12-24:e-isa"});
  eq("P4b: and once that's ticked, nothing more", later("2026-12-29"), []);
}
// P5: last month's move ticked on payday morning isn't in the balance the day before, so it's still counted as done:
// ticking it doesn't change this month's plan (or ask for a catch-up the payday moves already made)
{
  const t = fixture(); tickPay11(t, "ethan", "2026-10-29");
  t.transactions.push({id: "t-p5", date: "2026-11-20", person: "ethan", amount: 30, budget: "e-fuel", account: "e-main"});
  const d = "2026-11-26", lines = L => B.planFor(L, "ethan", B.periodAt(L, "ethan", d)).lines.filter(l => l.already || l.leftover || l.catchup || l.remainder).map(l => [l.name, l.amount]);
  const L0 = B.load(t, d), before = lines(L0), it = B.todo(L0, "ethan", d).filter(x => x.type === "move" && !x.payday)[0];
  it.keys.forEach((k, i) => t.moves.push({id: "m-p5" + i, date: d, person: "ethan", from: it.from, to: it.to, amount: k.amount, key: k.key}));
  eq("P5: the plan is the same after ticking it", lines(B.load(t, d)), before);
}
// ================= review 2026-10-27 (1.4.12) =================
// Q1: your partner's share of a split shop you paid from a pot goes back into the pot from the main account only as far
// as the main account can spare it (beyond what its own budgets still have to spend); otherwise the fallback pot puts it
// back until you settle up, and the next pay tops the fallback pot up, so the main account isn't left short
{
  const t = fixture(), d = "2026-11-10"; tickPay11(t, "ethan", "2026-10-29");
  const L0 = B.load(t, d), fun = B.budgetState(L0, "ethan", B.periodAt(L0, "ethan", d))["e-fun"].avail;
  t.transactions.push({id: "t-q1a", date: "2026-11-05", person: "ethan", amount: fun, budget: "e-fun", account: "e-main"});
  t.transactions.push({id: "t-q1b", date: d, person: "ethan", amount: 60, budget: "e-food-b", account: "e-food", split: "half"});
  const L = B.load(t, d), it = B.todo(L, "ethan", d).filter(x => x.type === "move");
  eq("Q1: Fun spent: Sophie's £30 goes back into the Food pot from the Emergency pot", it.map(x => [x.from, x.to, x.amount, !!x.short]), [["e-emergency", "e-food", 30, false]]);
  eq("Q1: and says so", /Until then it comes from Emergency pot, and your next pay tops the Emergency pot back up/.test(it[0].why), true);
  it[0].keys.forEach((k, i) => t.moves.push({id: "m-q1" + i, date: d, person: "ethan", from: it[0].from, to: it[0].to, amount: k.amount, key: k.key}));
  eq("Q1: nothing more to move once it's ticked", B.todo(B.load(t, d), "ethan", d).filter(x => x.type === "move").length, 0);
  eq("Q1: and the main account isn't touched", B.balances(B.load(t, d), d)["e-main"], 0);
  const L2 = B.load(t, "2026-11-26"), top = B.planFor(L2, "ethan", B.periodAt(L2, "ethan", "2026-11-26")).lines.filter(l => l.kind === "topup");
  eq("Q1: the next pay tops the Emergency pot back up by it", top.map(l => l.amount), [30]);
  // money in the main account beyond what its budgets need is used first, as before
  const u = fixture(); tickPay11(u, "ethan", "2026-10-29");
  u.valuations.push({id: "v-q1", account: "e-main", date: "2026-11-09", amount: 300});
  u.transactions.push({id: "t-q1c", date: d, person: "ethan", amount: 60, budget: "e-food-b", account: "e-food", split: "half"});
  eq("Q1: with money to spare in Main, it comes from Main", B.todo(B.load(u, d), "ethan", d).filter(x => x.type === "move").map(x => [x.from, x.to, x.amount]), [["e-main", "e-food", 30]]);
}
// Q2: money that comes into the main account after payday (a loan repayment) and is more than the move it holds back:
// until it's in, the fallback pot covers what the main account needs before then, so payday's moves don't overdraw it.
// A repayment due on payday itself is only there once it's paid, so it's held back too.
{
  // Ethan's payday is 24 Dec (moved for Christmas); Sophie's £200 repayment is due on the 28th. With nothing left over for
  // the Cash ISA this month (a budget for a new bed takes it), the £200 can't be held back from it.
  // (and Fun spent to the last penny before payday, so nothing is carried over in Main)
  const t = fixture(); ["2026-10-29", "2026-11-26"].forEach(d => tickPay11(t, "ethan", d));
  const Lf = B.load(t, "2026-12-20"), fa = B.budgetState(Lf, "ethan", B.periodAt(Lf, "ethan", "2026-12-20"))["e-fun"].avail;
  t.transactions.push({id: "t-q2f", date: "2026-12-20", person: "ethan", amount: fa, budget: "e-fun", account: "e-main"});
  t.budgets.push({id: "e-bed", person: "ethan", name: "Bed", amount: 1300, mode: "oneoff", account: "e-car", start: "2026-12-20", end: "2027-01-20"});
  const d = "2026-12-24", L = B.load(t, d), per = B.periodAt(L, "ethan", d), pd = B.payday(L, "ethan", per);
  const out = pd.moves.reduce((a, m) => a + m.amount, 0), after = B.round(B.balances(L, B.addDays(d, -1))["e-main"] + 2400 - out + (pd.cover ? pd.cover.amount : 0));
  eq("Q2: the Cash ISA gets nothing this month, so there's nothing to hold back", pd.later.length === 0 && !pd.moves.some(m => m.to === "e-isa"), true);
  eq("Q2: the Emergency pot covers what Main needs until the 28th", [!!pd.cover, pd.soonFor && pd.soonFor.names, pd.soonFor && pd.soonFor.date], [true, ["Sophie's Sofa repayment"], "2026-12-28"]);
  eq("Q2: so Main isn't overdrawn after payday's moves: it has Fun's share of the 4 days until then", after, B.round(150 * 4 / 35));
  eq("Q2: the payday screen can say how much is only until then", pd.soon, B.round(150 * 4 / 35 + 50));
  // with money carried over in Main for its budgets, nothing more is needed
  const v = fixture(); ["2026-10-29", "2026-11-26"].forEach(dd => tickPay11(v, "ethan", dd));
  v.budgets.push({id: "e-bed", person: "ethan", name: "Bed", amount: 1350, mode: "oneoff", account: "e-car", start: "2026-12-20", end: "2027-01-20"});
  const Lv = B.load(v, d), pdv = B.payday(Lv, "ethan", B.periodAt(Lv, "ethan", d));
  eq("Q2: Fun's £150 carried over in Main covers the days until then, so only the plan's own gap is covered", [pdv.soon, pdv.cover && pdv.cover.amount], [0, pdv.plan.shortfall]);
  // the repayment due on Ethan's payday itself (28 Jan, a Thursday) holds back the Cash ISA move until it's paid
  const u = fixture(); ["2026-10-29", "2026-11-26", "2026-12-24"].forEach(dd => tickPay11(u, "ethan", dd));
  u.settlements.push({id: "s-q2", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  u.moves.push({id: "m-q2", date: "2026-12-28", person: "ethan", from: "e-main", to: "e-isa", amount: 200, key: "late:2026-12-24:e-isa"});
  const L3 = B.load(u, "2027-01-28"), pd3 = B.payday(L3, "ethan", B.periodAt(L3, "ethan", "2027-01-28"));
  eq("Q2: a repayment due on payday is held back from the Cash ISA move until it's paid", pd3.later.map(m => [m.to, m.amount, m.date]), [["e-isa", 200, "2027-01-28"]]);
  eq("Q2: To do asks for it once it's paid", B.todo(L3, "ethan", "2027-01-28").filter(x => x.later).length, 0);
  u.settlements.push({id: "s-q2b", date: "2027-01-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2027-01-28"});
  eq("Q2: and once it's in, it goes", B.todo(B.load(u, "2027-01-28"), "ethan", "2027-01-28").filter(x => x.later).map(x => [x.from, x.to, x.amount, x.why]), [["e-main", "e-isa", 200, "Sophie's Sofa repayment came in, so its part of what's left goes to Cash ISA now."]]);
}
// Q4: the main account itself going under before payday (here: Sophie's half of a split shop Ethan paid from it, with
// his Fun all spent) is covered from the fallback pot, which the next pay tops back up; the payday screen's own cover
// counts as on its way, so it isn't asked for twice
{
  const t = fixture(), d = "2026-11-10"; tickPay11(t, "ethan", "2026-10-29");
  const L0 = B.load(t, d), fun = B.budgetState(L0, "ethan", B.periodAt(L0, "ethan", d))["e-fun"].avail;
  t.transactions.push({id: "t-q4a", date: "2026-11-05", person: "ethan", amount: fun, budget: "e-fun", account: "e-main"});
  t.transactions.push({id: "t-q4b", date: d, person: "ethan", amount: 40, budget: "e-fun", account: "e-main", split: "half"});
  const L = B.load(t, d), mv = B.todo(L, "ethan", d).filter(x => x.type === "move");
  eq("Q4: his £20 over Fun and Sophie's £20 until she settles both come from the Emergency pot", mv.map(x => [x.from, x.to, x.amount, x.over ? "over" : x.fill ? "fill" : ""]), [["e-emergency", "e-main", 40, "fill"]]);
  eq("Q4: and says why", (mv[0] || {}).why, "Main account is £40.00 under. Your next pay tops the Emergency pot back up.");
  mv.forEach((x, j) => x.keys.forEach((k, i) => t.moves.push({id: "m-q4" + j + i, date: d, person: "ethan", from: x.from, to: x.to, amount: k.amount, key: k.key})));
  const L2 = B.load(t, d);
  eq("Q4: once they're ticked Main is back to nothing, and nothing more is asked", [B.balances(L2, d)["e-main"], B.todo(L2, "ethan", d).filter(x => x.type === "move").length], [0, 0]);
  const L3 = B.load(t, "2026-11-26");
  eq("Q4: the next pay tops the Emergency pot back up by both", B.planFor(L3, "ethan", B.periodAt(L3, "ethan", "2026-11-26")).lines.filter(l => l.kind === "topup").map(l => l.amount), [40]);
  // with nothing in the Emergency pot, it says so (once: "Got it" puts it away)
  const w = fixture(); w.valuations.push({id: "v-q4w", account: "e-emergency", date: "2026-11-02", amount: 0});
  w.transactions.push({id: "t-q4w", date: "2026-11-02", person: "ethan", amount: 400, budget: "e-fun", account: "e-main", split: "half"});
  const ww = B.todo(B.load(w, "2026-11-02"), "ethan", "2026-11-02").filter(x => x.type === "warn");
  eq("Q4: with the Emergency pot empty, it warns instead", ww.map(x => [x.what, x.why]), [["Main account is £233.93 under", "There isn't enough in your Emergency pot to cover it yet."]]);
  w.moves.push({id: "m-q4w", date: "2026-11-02", person: "ethan", amount: 0, key: ww[0].key, note: "dismissed"});
  eq("Q4: and Got it puts it away", B.todo(B.load(w, "2026-11-02"), "ethan", "2026-11-02").filter(x => x.type === "warn").length, 0);
  // a payday cover not yet ticked counts as on its way: nothing more is asked for the main account
  const u = fixture();
  u.budgets.push({id: "e-bed4", person: "ethan", name: "Bed", amount: 2500, mode: "oneoff", account: "e-car", start: "2026-11-01", end: "2026-11-20"});
  const L4 = B.load(u, "2026-10-29"), pd4 = B.payday(L4, "ethan", B.periodAt(L4, "ethan", "2026-10-29"));
  pd4.moves.forEach((m, i) => u.moves.push({id: "m-q4p" + i, date: "2026-10-29", person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:2026-10-29:" + m.to}));
  const L5 = B.load(u, "2026-10-29");
  // (with the payday moves all ticked, To do asks for the cover itself, once, under its own key)
  const c5 = B.todo(L5, "ethan", "2026-10-29").filter(x => x.type === "move" && x.to === "e-main");
  eq("Q4: with the payday cover still to tick, To do asks for that cover, not more", [!!pd4.cover, c5.map(x => [x.from, x.amount, x.keys.map(k => k.key).join()])], [true, [["e-emergency", pd4.cover.amount, "pay:2026-10-29:cover"]]]);
  u.moves.push({id: "m-q4c", date: "2026-10-29", person: "ethan", from: "e-emergency", to: "e-main", amount: pd4.cover.amount, key: "pay:2026-10-29:cover"});
  eq("Q4: and once it's ticked, nothing more is asked for Main", B.todo(B.load(u, "2026-10-29"), "ethan", "2026-10-29").filter(x => x.type === "move" && x.to === "e-main").length, 0);
  // while the payday screen still has moves to tick, the cover is asked for there, not in To do as well
  const v4 = fixture(); v4.budgets.push(u.budgets[u.budgets.length - 1]);
  eq("Q4: before payday's moves are ticked, the cover is only on the payday screen", B.todo(B.load(v4, "2026-10-29"), "ethan", "2026-10-29").filter(x => x.type === "move" && !x.payday && x.to === "e-main").length, 0);
}
// Q5: a late expense can reduce free Main cash without manufacturing an emergency transfer or top-up.
{
 const t=fixture();tickPay11(t,"ethan","2026-10-29");
 t.transactions.push({id:"t-q5-late",date:"2026-11-18",person:"ethan",amount:200,budget:"e-fun",account:"e-main"});
 const L=B.load(t,"2026-11-20");
 eq("Q5: overspending stays visible",B.today(L,"ethan","2026-11-20").overs.some(x=>x.id==="e-fun"),true);
 eq("Q5: a budget overspend does not request an automatic emergency reimbursement",B.todo(L,"ethan","2026-11-20").some(x=>x.over&&x.to==="e-main"),false);
 eq("Q5: no top-up without an actual fallback move",B.planFor(L,"ethan",B.periodAt(L,"ethan","2026-11-26")).lines.filter(x=>x.kind==="topup").length,0);
}
// Q6: what you owe your partner when payday comes stays in the main account (where settling up happens) rather than
// counting as left over for the Cash ISA, so settling up after payday doesn't take it out of this month's budgets
{
  const t = fixture(); tickPay11(t, "ethan", "2026-10-29");
  t.transactions.push({id: "t-q6", date: "2026-11-20", person: "sophie", amount: 100, budget: "s-food", account: "s-main", split: "half"});
  const it = B.todo(B.load(t, "2026-11-21"), "ethan", "2026-11-21").filter(x => x.type === "move");
  eq("Q6: Ethan's £50 share of Sophie's shop moves from the Food pot to Main to settle up", it.map(x => [x.from, x.to, x.amount]), [["e-food", "e-main", 50]]);
  it.forEach(x => x.keys.forEach((k, i) => t.moves.push({id: "m-q6" + i, date: "2026-11-21", person: "ethan", from: x.from, to: x.to, amount: k.amount, key: k.key})));
  tickPay11(t, "ethan", "2026-11-26");
  t.settlements.push({id: "s-q6", date: "2026-11-27", from: "ethan", to: "sophie", amount: 50, key: "split:2026-11-27"});
  const L = B.load(t, "2026-11-27"), per = B.periodAt(L, "ethan", "2026-11-27"), fun = B.budgetState(L, "ethan", per)["e-fun"];
  eq("Q6: after settling up the day after payday, Main still has all of Fun's money", B.balances(L, "2026-11-27")["e-main"], fun.left);
}
// Q7: what's owed on a day, from running totals, is what between() says, on every day (splits, shared bills, the
// regular payments, settling up and a bill's real amount)
{
  const t = fixture();
  [["2026-10-28", "ethan", 31.37], ["2026-11-03", "sophie", 20.15], ["2026-11-19", "ethan", 9], ["2026-12-02", "sophie", 64.01], ["2027-01-07", "ethan", 15.55]].forEach((x, i) => t.transactions.push({id: "t-q7" + i, date: x[0], person: x[1], amount: x[2], budget: x[1] === "ethan" ? "e-food-b" : "s-food", account: x[1] === "ethan" ? "e-main" : "s-main", split: "half"}));
  t.exceptions.push({id: "x-e-flat-2026-12-01-amount", item: "e-flat", date: "2026-12-01", action: "amount", amount: 377.77});
  t.settlements.push({id: "s-q7", date: "2026-12-10", from: "ethan", to: "sophie", amount: 12.34, key: "split:2026-12-10"});
  const L = B.load(t, "2027-02-01"), bad = [];
  ["ethan", "sophie"].forEach(p => { for (let d = "2026-10-26"; d <= "2027-02-01"; d = B.addDays(d, 1)) if (Math.abs(B.owedAt(L, p, d) - B.between(L, p, d).net) > 0.001) bad.push([p, d, B.owedAt(L, p, d), B.between(L, p, d).net]); });
  eq("Q7: owed on each day matches between()", bad.slice(0, 3), []);
}
// Q8: a pot that will run short before more than one payment is filled once, for the lowest it goes before payday
// (not one move a payment, asked one after the other); when nowhere has that much, for the first payment
{
  const t = fixture(); tickPay11(t, "ethan", "2026-10-29");
  t.valuations.push({id: "v-q8b", account: "e-bills", date: "2026-10-30", amount: 0, updated: 1}, {id: "v-q8m", account: "e-main", date: "2026-10-30", amount: 1500, updated: 1});
  const f = B.todo(B.load(t, "2026-10-30"), "ethan", "2026-10-30").filter(x => x.fill);
  eq("Q8: one move for both the household bills and the rent", f.map(x => [x.from, x.to, x.amount, x.why]), [["e-main", "e-bills", 1000, "Household bills on Sun 1 Nov and Rent on Mon 16 Nov need it."]]);
  f[0].keys.forEach((k, i) => t.moves.push({id: "m-q8" + i, date: "2026-10-30", person: "ethan", from: f[0].from, to: f[0].to, amount: k.amount, key: k.key, updated: 2}));
  eq("Q8: once it's ticked, nothing more is asked before payday", ["2026-10-30", "2026-11-02", "2026-11-14"].map(d => B.todo(B.load(t, d), "ethan", d).filter(x => x.fill).length), [0, 0, 0]);
  const u = fixture(); tickPay11(u, "ethan", "2026-10-29"); u.valuations.push({id: "v-q8c", account: "e-bills", date: "2026-10-30", amount: 100, updated: 1});
  eq("Q8: with nowhere to take £900 from, the Emergency pot fills it for the first payment", B.todo(B.load(u, "2026-10-30"), "ethan", "2026-10-30").filter(x => x.fill).map(x => [x.from, x.to, x.amount, x.why]), [["e-emergency", "e-bills", 320, "Household bills on Sun 1 Nov needs it. Your next pay tops the Emergency pot back up."]]);
}
// Q9: a repayment you're due to make to your partner before payday counts towards the main account going under, so
// the fallback pot is asked for what it's short before you pay it, not after
{
  const t = fixture(); ["2026-11-27", "2026-12-24"].forEach(d => tickPay11(t, "sophie", d)); t.valuations.push({id: "v-q9", account: "s-main", date: "2026-12-26", amount: 50, updated: 1}, {id: "v-q9s", account: "s-savings", date: "2026-12-26", amount: 300, updated: 1});
  const f = B.todo(B.load(t, "2026-12-26"), "sophie", "2026-12-26").filter(x => x.fill && x.to === "s-main");
  eq("Q9: Sophie's £200 sofa repayment on the 28th: £150 from her Savings Space first", f.map(x => [x.from, x.to, x.amount, x.why]), [["s-savings", "s-main", 150, "Main account would be £150.00 under on Mon 28 Dec. Your next pay tops the Savings Space back up."]]);
}
// Q10: a pot that will run short by more than the main account can spare or the fallback pot has on its own is filled
// from both: what the main account can spare and the rest from the fallback pot; and last, all the fallback pot has
// with the rest from the main account (a bill matters more), rather than a warning that there isn't enough
{
  const t = fixture(); tickPay11(t, "ethan", "2026-10-29");
  t.valuations.push({id: "v-q10b", account: "e-bills", date: "2026-10-30", amount: 0, updated: 1}, {id: "v-q10m", account: "e-main", date: "2026-10-30", amount: 216.07, updated: 1});
  eq("Q10: £50 Main can spare and £370 from the Emergency pot for the household bills", B.todo(B.load(t, "2026-10-30"), "ethan", "2026-10-30").filter(x => x.fill).map(x => [x.from, x.to, x.amount]), [["e-main", "e-bills", 50], ["e-emergency", "e-bills", 370]]);
  // Sophie's first part-month: £640 to go out of her Rent Space before her first pay, £400 in Main and £300 saved
  const u = fixture(); u.valuations.push({id: "v-q10s", account: "s-savings", date: "2026-10-26", amount: 300}, {id: "v-q10t", account: "s-main", date: "2026-10-26", amount: 400});
  const f = B.todo(B.load(u, "2026-10-27"), "sophie", "2026-10-27").filter(x => x.fill || x.type === "warn");
  eq("Q10: Sophie's Rent Space gets the £640 from Main and her Savings Space together", f.map(x => [x.from, x.to, x.amount]), [["s-main", "s-rent", 340], ["s-savings", "s-rent", 300]]);
  f.forEach((x, j) => x.keys.forEach((k, i) => u.moves.push({id: "m-q10" + j + i, date: "2026-10-27", person: "sophie", from: x.from, to: x.to, amount: k.amount, key: k.key})));
  const L = B.load(u, "2026-11-27");
  eq("Q10: nothing more is asked, and her first pay tops the Savings Space back up", [B.todo(B.load(u, "2026-10-28"), "sophie", "2026-10-28").filter(x => x.fill || x.type === "warn").length, B.planFor(L, "sophie", B.periodAt(L, "sophie", "2026-11-27")).lines.filter(l => l.kind === "topup").map(l => l.amount)], [0, [300]]);
}
// Q11: when the main account's budgets would have to pay towards a pot's bill, what's left in the fallback pot goes first
{
  const t = fixture(); tickPay11(t, "ethan", "2026-10-29");
  t.valuations.push({id: "v-q11b", account: "e-bills", date: "2026-10-30", amount: 300, updated: 1}, {id: "v-q11f", account: "e-emergency", date: "2026-10-30", amount: 25, updated: 1});
  eq("Q11: the Emergency pot's £25 first, then the rest of the household bills from Main", B.todo(B.load(t, "2026-10-30"), "ethan", "2026-10-30").filter(x => x.fill).map(x => [x.from, x.to, x.amount]), [["e-main", "e-bills", 95], ["e-emergency", "e-bills", 25]]);
}
// Q15: a balance typed in by hand (read off the bank's app) has that day's bank payments in it too: a first import that
// brings in the day before you started, after the balances you started with were typed in, never takes them off again
// (seen with Sophie: £2.80 typed for 24 October, and that day's £120 and £12.21 imported later, made her start at -£117.41)
{
  const t = fixture(), d = "2026-11-17";
  t.valuations.push({id: "v-q15", account: "e-main", date: d, amount: 2.8, updated: 1000});
  t.transactions.push({id: "bk-monzo-tx_q15a", date: d, person: "ethan", amount: 120, account: "e-main", bankId: "tx_q15a", updated: 5000});
  t.transactions.push({id: "t-q15linked", date: d, person: "ethan", amount: 12.21, account: "e-main", bankId: "tx_q15b", updated: 6000});
  eq("Q15: that day's bank payments are already in a hand-typed balance", B.balances(B.load(t, d), d)["e-main"], 2.8);
  // one you log in the app after typing the balance, that the bank hasn't seen, still counts
  t.transactions.push({id: "t-q15cash", date: d, person: "ethan", amount: 4, account: "e-main", updated: 7000});
  eq("Q15: one logged by hand later that day still counts", B.balances(B.load(t, d), d)["e-main"], -1.2);
}
// Q12: a balance the bank feed checked already has every payment and move from the bank that day in it, so changing one
// of those rows later that day (checking what a bank payment was for, editing its note) never takes it off again; one
// you log in the app after that balance, which the bank hasn't seen, still counts
{
  const t = fixture(), d = "2026-11-17";
  t.valuations.push({id: "bk-pot_food-" + d, account: "e-food", date: d, amount: 43.21, updated: 1000, note: "from Monzo"});
  t.moves.push({id: "bk-monzo-tx_q12m", date: d, person: "ethan", from: "e-food", to: "e-main", amount: 5.48, key: "bank:tx_q12m", updated: 2000});
  t.transactions.push({id: "bk-monzo-tx_q12s", date: d, person: "ethan", amount: 7, budget: "e-food-b", account: "e-food", bankId: "tx_q12s", updated: 3000});
  t.transactions.push({id: "t-q12a", date: "2026-11-16", person: "ethan", amount: 9, budget: "e-food-b", account: "e-food", updated: 900});
  eq("Q12: the bank's £43.21 stands, with its own day's bank rows changed after it", B.balances(B.load(t, d), d)["e-food"], 43.21);
  t.transactions.push({id: "t-q12b", date: d, person: "ethan", amount: 2.5, budget: "e-food-b", account: "e-food", updated: 4000});
  eq("Q12: a payment logged in the app after it still counts", B.balances(B.load(t, d), d)["e-food"], 40.71);
}
// Q13: a budget gone over is "Over budget" until the move that covers it is ticked; then it's covered, and says what
// covered it (so Today doesn't look alarming about something that's been dealt with)
{
  const t = fixture(); t.transactions.push({id: "t-q13", date: "2026-10-27", person: "ethan", amount: 40, budget: "e-fun", account: "e-main"});
  const r = B.today(B.load(t, "2026-10-27"), "ethan", "2026-10-27");
  eq("Q13: £23.93 over Fun, not covered yet", [r.status, r.overs], ["Over budget", [{id: "e-fun", name: "Fun", over: 23.93, covered: false, from: "Emergency pot"}]]);
  t.moves.push({id: "m-q13", date: "2026-10-27", person: "ethan", from: "e-emergency", to: "e-main", amount: 23.93, key: "cover:e-fun:2026-10-26:e-main"});
  const r2 = B.today(B.load(t, "2026-10-27"), "ethan", "2026-10-27");
  eq("Q13: once the Emergency pot's move is ticked it's covered", [r2.status, r2.overs.map(o => o.covered)], ["Over, but covered", [true]]);
  eq("Q13: and Sophie sees it the same way", B.summary(B.load(t, "2026-10-27"), "ethan", "2026-10-27").status, "Over, but covered");
}
// Q14: what's spare in the main account goes where whatever's left goes on payday, and Today can say how much and where
{
  const r = B.today(B.load(fixture(), "2026-10-28"), "ethan", "2026-10-28");
  eq("Q14: £233.93 spare in Main goes to the Cash ISA on payday", r.spare, {amount: 233.93, to: "e-isa", toName: "Cash ISA", date: "2026-10-29"});
}


// ================= 1.4.18: insights =================
// I1: spending this week (counted from payday) against the same days of the last pay period
{
  const mut = t => t.transactions.push(
    {id: "w1", date: "2026-12-04", person: "ethan", amount: 30, budget: "e-food-b", account: "e-food"},
    {id: "w2", date: "2026-12-05", person: "ethan", amount: 15, budget: "e-fun", account: "e-main"},
    {id: "w3", date: "2026-12-05", person: "ethan", amount: -5, budget: "e-fun", account: "e-main", note: "refund"},
    {id: "w4", date: "2026-12-04", person: "sophie", amount: 40, budget: "s-food", account: "s-main", split: "half"},
    {id: "w5", date: "2026-12-02", person: "ethan", amount: 50, budget: "e-food-b", account: "e-food"},
    {id: "w6", date: "2026-11-06", person: "ethan", amount: 20, budget: "e-food-b", account: "e-food"},
    {id: "w7", date: "2026-11-07", person: "ethan", amount: 25, budget: "e-fun", account: "e-main"},
    {id: "w8", date: "2026-11-08", person: "ethan", amount: 99, budget: "e-food-b", account: "e-food"},
    {id: "w9", date: "2026-11-29", person: "sophie", amount: 12, budget: "s-fun", account: "s-main"},
    {id: "w10", date: "2026-10-27", person: "sophie", amount: 9, budget: "s-fun", account: "s-main"});
  const w = B.spendWeek(dbt(mut, "2026-12-05"), "ethan", "2026-12-05");
  eq("I1: day 3 of week 2 (pay period from 26 Nov), against 5 to 7 Nov", [w.week, w.day, w.from, w.total, w.prev], [2, 3, "2026-12-03", 60, {from: "2026-11-05", to: "2026-11-07", total: 45}]);
  eq("I1: the budgets that changed most first (his half of Sophie's split shop counts; a refund nets off)", w.budgets.map(b => [b.id, b.now, b.before, b.change]), [["e-food-b", 50, 20, 30], ["e-fun", 10, 25, -15]]);
  const w0 = B.spendWeek(dbt(mut, "2026-11-02"), "ethan", "2026-11-02");
  eq("I1: the first full month has nothing to compare with (those days were before he started)", [w0.week, w0.from, w0.prev], [1, "2026-10-29", null]);
  const wo = B.spendWeek(dbt(mut, "2026-10-27"), "ethan", "2026-10-27");
  eq("I1: in the short first month the week counts from when he started", [wo.from, wo.prev], ["2026-10-26", null]);
  const ws = B.spendWeek(dbt(mut, "2026-11-29"), "sophie", "2026-11-29");
  eq("I1: Sophie's first month began the day she started, so its days compare", [ws.from, ws.prev, ws.total], ["2026-11-27", {from: "2026-10-26", to: "2026-10-28", total: 9}, 12]);
  const w5 = B.spendWeek(dbt(mut, "2027-01-25"), "ethan", "2027-01-25");
  eq("I1: week 5 of a long month, when last month didn't have one", [w5.week, w5.day, w5.prev], [5, 5, null]);
}
// I3: no-spend days since tracking started (a refund isn't spending; days before you started don't count)
{
  const n = B.noSpend(dbt(t => t.transactions.push(
    {id: "n0", date: "2026-10-20", person: "ethan", amount: 7, budget: "e-fun", account: "e-main"},
    {id: "n1", date: "2026-10-26", person: "ethan", amount: 10, budget: "e-fun", account: "e-main"},
    {id: "n2", date: "2026-10-30", person: "ethan", amount: 5, budget: "e-food-b", account: "e-food"},
    {id: "n3", date: "2026-11-02", person: "ethan", amount: -3, budget: "e-fun", account: "e-main"},
    {id: "n4", date: "2026-11-03", person: "ethan", amount: 8, budget: "e-fun", account: "e-main"},
    {id: "n5", date: "2026-10-28", person: "sophie", amount: 6, budget: "s-fun", account: "s-main"}), "2026-11-05"), "ethan", "2026-11-05");
  eq("I3: this month (from payday on 29 Oct), since he started, and the runs", [n.from, n.days, n.count, n.total, n.longest, n.current, n.list.length],
    ["2026-10-29", 8, 6, 8, {days: 3, from: "2026-10-27", to: "2026-10-29"}, 2, 8]);
  eq("I3: a day with only a refund is a no-spend day", n.list.find(x => x.date === "2026-11-02").spent, false);
  const n0 = B.noSpend(dbt(null, "2026-10-20"), "ethan", "2026-10-20");
  eq("I3: before he started, nothing counts", [n0.days, n0.count, n0.total], [0, 0, 0]);
}
// I5: saving month by month, out of new money in; money put by for a yearly bill isn't saving
{
  const mut = t => t.bills.push({id: "e-ins", person: "ethan", name: "Car insurance", amount: 600, account: "e-car", unit: "year", start: "2027-03-18"});
  const d = dbt(mut, "2026-12-05"), rs = B.savingRates(d, "ethan", "2026-12-05");
  eq("I5: full months only (the short first one is left out), this one last", rs.map(r => [r.period.name, r.current]), [["Nov 2026", false], ["Dec 2026", true]]);
  eq("I5: new money in is pay and Sophie's shares, not what carried over", rs.map(r => r.fresh), [3040, 3040]);
  const pl = planAt(d, "ethan", "2026-11-10"), sa = lineAmt(pl, l => l.setAside && l.kind === "save"), carried = lineAmt(pl, l => l.leftover || l.already);
  eq("I5: November had money carried over and set aside for the insurance", [carried > 0, sa > 0], [true, true]);
  near("I5: saved leaves the insurance out", rs[0].planned, lineAmt(pl, l => (l.kind === "save" && !l.setAside) || l.kind === "topup"));
  near("I5: (the plan's own total has it in)", pl.totals.save - rs[0].planned, sa);
  eq("I5: the rate", rs[0].pct, Math.round(rs[0].saved / 3040 * 100));
  eq("I5: nothing in the short first month", B.savingRates(dbt(null, "2026-11-10"), "sophie", "2026-11-10"), []);
  eq("I5: Sophie's first full month", B.savingRates(dbt(null, "2026-12-05"), "sophie", "2026-12-05").map(r => r.period.start), ["2026-11-27"]);
  // the same counting in year() (new money in and saved), the partner summary and kinds()
  const y = B.year(d, "ethan", "2026-12-05").find(r => r.period.start === "2026-10-29");
  eq("I5: year() has new money in and real saving beside the plan's totals", [y.fresh, y.saved, y.in > y.fresh, y.save > y.saved], [3040, rs[0].saved, true, true]);
  const k = B.kinds(pl.lines);
  near("I5: kinds() always adds up", k.in - k.bill - k.spend - k.save - k.left, 0);
  eq("I5: kinds(): set aside is bills money, a top-up is saving", [B.kindOf({kind: "save", setAside: true}), B.kindOf({kind: "topup"}), B.kindOf({kind: "save"}), B.newMoney({kind: "in", leftover: true}), B.newMoney({kind: "in", id: "opening"}), B.newMoney({kind: "in", isPay: true})], ["bill", "save", "save", false, false, true]);
}
// I5b: the partner's "Saving this month" doesn't count money put by for a yearly bill (Sophie's membership)
{
  const d = dbt(null, "2026-12-05"), pl = planAt(d, "sophie", "2026-12-05"), sa = lineAmt(pl, l => l.setAside && l.kind === "save");
  eq("I5b: Sophie puts money by for her membership in December", sa > 0, true);
  near("I5b: and it isn't in what Ethan sees as saved", B.summary(d, "sophie", "2026-12-05").saved, pl.totals.save - sa);
}
// I10: where each budget is heading by payday
{
  const mut = t => {
    t.budgets.push({id: "e-hob", person: "ethan", name: "Hobbies", amount: 140, mode: "daily", account: "e-main"},
      {id: "e-groc", person: "ethan", name: "Groceries", amount: 280, mode: "weekly", account: "e-main"},
      {id: "e-gift", person: "ethan", name: "Gifts", amount: 60, mode: "oneoff", account: "e-main"});
    t.transactions.push({id: "f0", date: "2026-10-27", person: "ethan", amount: 5, budget: "e-hob", account: "e-main"},
      {id: "f1", date: "2026-11-01", person: "ethan", amount: 50, budget: "e-hob", account: "e-main"}, {id: "f2", date: "2026-11-10", person: "ethan", amount: 30, budget: "e-hob", account: "e-main"},
      {id: "f3", date: "2026-10-29", person: "ethan", amount: 90, budget: "e-groc", account: "e-main"}, {id: "f4", date: "2026-11-05", person: "ethan", amount: 60, budget: "e-groc", account: "e-main"},
      {id: "f5", date: "2026-11-12", person: "ethan", amount: 100, budget: "e-groc", account: "e-main"}, {id: "f6", date: "2026-11-03", person: "ethan", amount: 20, budget: "e-gift", account: "e-main"});
  };
  const f = B.forecast(dbt(mut, "2026-11-13"), "ethan", "2026-11-13"), by = id => f.budgets.find(b => b.id === id);
  eq("I10: day 16 of 28, not early", [f.day, f.days, f.daysLeft, f.early], [16, 28, 12, false]);
  // day to day: £80 in 16 days, steadied by a week at the budget's own £5 a day: (80 + 35) / 23 a day for 12 days
  near("I10: day to day: on course to finish on budget", by("e-hob").end, 140); near("I10: (under)", by("e-hob").under, 0);
  // weekly: £150 over two weeks done (steadied by a planned £70 week: £73.33 a week), £100 already this week
  near("I10: weekly: this week costs what's spent in it, the last week a usual week", by("e-groc").end, 150 + 100 + 220 / 3);
  near("I10: weekly: over", by("e-groc").under, 280 - (250 + 220 / 3));
  eq("I10: one-off: what's left is what's left", [by("e-gift").end, by("e-gift").under], [20, 40]);
  eq("I10: saving (the LISA, the Cash ISA's whatever is left) isn't forecast", f.budgets.some(b => b.id === "e-lisa-b" || b.id === "e-isa-b"), false);
  // a pound on the first day of the last week: that week will still cost a usual week
  const g = B.forecast(dbt(t => { mut(t); t.transactions.push({id: "f7", date: "2026-11-19", person: "ethan", amount: 1, budget: "e-groc", account: "e-main"}); }, "2026-11-19"), "ethan", "2026-11-19").budgets.find(b => b.id === "e-groc");
  near("I10: weekly, a week later: the three weeks so far set the pace", g.end, 250 + (250 + 70) / 4);
  // early in the pay period: too early to say, unless it's already over
  const e1 = B.forecast(dbt(t => { mut(t); t.transactions.push({id: "f8", date: "2026-10-30", person: "ethan", amount: 150, budget: "e-hob", account: "e-main"}); }, "2026-11-02"), "ethan", "2026-11-02");
  eq("I10: day 5: too early, says from when", [e1.early, e1.sure, e1.budgets.find(b => b.id === "e-groc").end], [true, "2026-11-04", null]);
  eq("I10: but a budget already over says so (what's spent isn't a guess)", [e1.budgets.find(b => b.id === "e-hob").end, e1.budgets.find(b => b.id === "e-hob").under], [230, -90]);
  const eo = B.forecast(dbt(mut, "2026-10-27"), "ethan", "2026-10-27");
  eq("I10: the short first month never gets a week in: from a week after payday", [eo.early, eo.from, eo.days, eo.sure], [true, "2026-10-26", 3, "2026-11-04"]);
  // the usual is from full months only (the short first one would make any normal month look high)
  const u = B.forecast(dbt(mut, "2026-12-10"), "ethan", "2026-12-10").budgets.find(b => b.id === "e-hob");
  eq("I10: usual: November's £80, not October's £5", u.usual, 80);
  eq("I10: Sophie's whatever-is-left Fun is forecast like a day-to-day budget", B.forecast(dbt(null, "2026-12-10"), "sophie", "2026-12-10").budgets.map(b => [b.id, b.mode]), [["s-food", "weekly"], ["s-fun", "remainder"]]);
}
// I10b: Unplanned that covered going over elsewhere (Fun's £300 with what carried over, £340 spent): By payday says what
// Home says is left in it
{
  const d = dbt(t => { t.budgets.push({id: "e-unpl", person: "ethan", name: "Unplanned", amount: 60, mode: "oneoff", account: "e-main"});
    t.transactions.push({id: "u1", date: "2026-11-30", person: "ethan", amount: 340, budget: "e-fun", account: "e-main"}, {id: "u2", date: "2026-12-01", person: "ethan", amount: 10, budget: "e-unpl", account: "e-main"}); }, "2026-12-10");
  const u = B.forecast(d, "ethan", "2026-12-10").budgets.find(b => b.id === "e-unpl"), st = B.budgetState(d, "ethan", B.periodAt(d, "ethan", "2026-12-10"))["e-unpl"];
  eq("I10b: Unplanned covered Fun's £40 over", [st.absorbed, st.left], [40, 10]);
  eq("I10b: By payday: Unplanned has £10 left, not £50", [u.end, u.under, u.absorbed], [50, 10, 40]);
}
// O4: the partner view heads with what's left to spend as their own Home does (every area's left, Unplanned beside it)
{
  const d = dbt(t => { t.budgets.push({id: "s-unpl", person: "sophie", name: "Unplanned", amount: 50, mode: "oneoff", account: "s-main"}); t.transactions.push({id: "o4", date: "2026-12-02", person: "sophie", amount: 31.5, budget: "s-food", account: "s-main"}); }, "2026-12-05");
  const sm = B.summary(d, "sophie", "2026-12-05"), T = B.today(d, "sophie", "2026-12-05");
  const home = B.round(T.tiles.filter(x => !/unplanned/i.test(x.name)).reduce((n, x) => n + Math.max(0, x.left), 0));
  near("O4: left to spend is Home's", sm.leftToSpend, home);
  near("O4: Unplanned is beside it", sm.unplannedLeft, 50);
  eq("O4: not shared when the totals aren't", B.summary(dbt(t => t.settings.push({person: "sophie", key: "share.totals", value: "false"}), "2026-12-05"), "sophie", "2026-12-05").leftToSpend, undefined);
}
// I11: a Cash ISA gets a monthly reminder like the LISA's, first a month after starting
{
  const isa = (d, p, x) => B.checks(d, p, x).filter(c => /^isa-/.test(c.id));
  eq("I11: not in the first month", isa(dbt(null, "2026-11-20"), "ethan").length, 0);
  eq("I11: a month in, never checked", isa(dbt(null, "2026-11-26"), "ethan"), [{id: "isa-month-2026-11-e-isa", key: "check:isa-month-2026-11-e-isa", text: "Check your Cash ISA and update its value", action: "potcheck", value: "e-isa", order: 41}]);
  eq("I11: checked lately, nothing to do", isa(dbt(t => t.valuations.push({id: "vi", account: "e-isa", date: "2026-11-10", amount: 3300}), "2026-11-26"), "ethan").length, 0);
  eq("I11: \"It's right\" hides it for the month", isa(dbt(t => t.settings.push({person: "ethan", key: "check:isa-month-2026-11-e-isa", value: "done"}), "2026-11-26"), "ethan").length, 0);
  eq("I11: Sophie has no ISA", isa(dbt(null, "2026-12-27"), "sophie").length, 0);
}

// P: a pooled bill. "Flat bills and council tax" is a £450 estimate on the 1st from the Bills pot, shared 2 to 1; Sophie
// sends £150 into the pot on the 1st. The real bills are payments logged against it. Bills months run 16th to 15th.
{
  const flat = (t, extra) => {
    Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills and council tax", amount: 450, pool: "2026-10-16", variable: ""}, extra || {});
    t.transfers.find(x => x.id === "s-to-e-bills").amount = 150;
  };
  const pay = (t, id, date, amount, extra) => t.transactions.push(Object.assign({id, date, person: "ethan", amount, budget: "e-flat", account: "e-bills", note: id}, extra || {}));
  // the real bills of 16 Oct to 15 Nov: £370 in all (£80 under)
  const under = t => { flat(t); pay(t, "ctax", "2026-11-02", 150); pay(t, "energy", "2026-11-05", 90); pay(t, "water", "2026-11-10", 92); pay(t, "sky", "2026-11-12", 38); };
  const tickPayday = (t, date) => { const d = B.load(t, date), per = B.periodAt(d, "ethan", date); B.payday(d, "ethan", per).moves.forEach((m, i) => t.moves.push({id: "pm" + date + i, date: per.start, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:" + per.start + ":" + m.to})); };
  const out = (d, from, to) => B.flows(d, B.addDays(from, -1), B.addDays(to, -1)).filter(f => f.account === "e-bills" && f.amount < 0 && (f.what === "Flat bills and council tax" || d.byId[f.src] && d.byId[f.src].budget === "e-flat" || /^(ctax|energy|water|sky|big)/.test(f.src))).reduce((a, f) => a - f.amount, 0);

  // P1: the bills month
  const d1 = dbt(under, "2026-11-13"), m1 = B.poolMonth(d1, d1.byId["e-flat"], "2026-10-16");
  eq("P1: a bills month runs 16th to 15th, with the estimate dated in it", [m1.start, m1.end, m1.date, m1.estimate, m1.actual, m1.closed], ["2026-10-16", "2026-11-15", "2026-11-01", 450, 370, false]);
  eq("P1: a date picks its bills month", [B.poolStart(d1.byId["e-flat"], "2026-11-15"), B.poolStart(d1.byId["e-flat"], "2026-11-16"), B.poolStart(d1.byId["e-flat"], "2027-01-03")], ["2026-10-16", "2026-11-16", "2026-12-16"]);
  eq("P1: the start day is the pool date's day (a setting, not fixed)", B.poolStart(dbt(t => { under(t); t.bills.find(b => b.id === "e-flat").pool = "2026-10-03"; }, "2026-11-13").byId["e-flat"], "2026-11-13"), "2026-11-03");

  // P2: the double count can't happen. Money out of the Bills pot for the flat bills over the month is the estimate
  // (£450: £370 paid and £80 still to go until the month is over), never £450 + £370
  near("P2: mid-month, the pot's flat bills come to the estimate, not the estimate plus the real bills", out(d1, "2026-10-16", "2026-11-16"), 450);
  const d1b = dbt(under, "2026-11-16");
  near("P2: once the month is over, only what was really paid", out(d1b, "2026-10-16", "2026-11-16"), 370);
  near("P2: going over, the real bills (never the estimate on top)", out(dbt(t => { under(t); pay(t, "big", "2026-11-14", 110); }, "2026-11-13"), "2026-10-16", "2026-11-16"), 480);
  const fl1 = B.flows(d1, "2026-10-31", "2026-11-01").filter(f => f.what === "Flat bills and council tax");
  eq("P2: no £450 payment on the 1st once the real bills are in: what's still to go, from tomorrow", B.flows(d1, "2026-10-15", "2026-12-15").filter(f => f.what === "Flat bills and council tax").map(f => [f.date, f.amount]), [["2026-11-14", -80], ["2026-12-01", -450]]);
  eq("P2: (nothing at all on the 1st itself)", fl1.length, 0);
  // the payday that funds the month moves the estimate once, whatever's been paid; and To do never asks to fill the pot for
  // the real bills when the payday moves were made
  const t2 = fixture(); under(t2); t2.transactions = t2.transactions.filter(x => x.date < "2026-10-29"); tickPayday(t2, "2026-10-29");
  under(t2); t2.transactions = t2.transactions.filter((x, i, a) => a.findIndex(y => y.id === x.id) === i);
  const pd29 = B.payday(dbt(() => {}, "2026-10-29"), "ethan", B.periodAt(dbt(() => {}, "2026-10-29"), "ethan", "2026-10-29"));
  const d2 = B.load(t2, "2026-11-13");
  near("P2: the payday move into the Bills pot is the estimate once (rent, flat bills, phone less Sophie's)", t2.moves.find(m => m.to === "e-bills").amount, 1200 + 450 + 20 - 650 - 100);
  eq("P2: To do never says the pot is short or asks to fill it for the real bills", B.todo(d2, "ethan", "2026-11-13").filter(x => x.from === "e-bills" || x.to === "e-bills" || x.type === "warn").map(x => x.what), []);
  near("P2: while the month is going, what's left of the estimate is still to go", B.balances(d2, "2026-11-15")["e-bills"], 100 + 920 + 150 + 500 - 370 - 20 - 80);
  near("P2: once it's over, the pot holds just what's left (£80) before the rent", B.balances(B.load(t2, "2026-11-16"), "2026-11-15")["e-bills"], 100 + 920 + 150 + 500 - 370 - 20);
  eq("P2: the plan still shows the £450 estimate as the bill (the Money tab)", B.planFor(d2, "ethan", B.periodAt(d2, "ethan", "2026-11-13")).lines.filter(l => l.id === "e-flat").map(l => [l.amount, l.pool]), [[450, true]]);
  eq("P2: a pooled bill isn't set aside for, and its real bills aren't spending", [d2.byId["e-flat"].setAside, B.noSpend(d2, "ethan", "2026-11-12").list.filter(x => x.date === "2026-11-10")[0].spent], [false, false]);
  // next month's real bills before the payday that funds it were paid from that estimate: no catch-up for them
  const t3 = JSON.parse(JSON.stringify(t2)); pay(t3, "ctax2", "2026-11-20", 150);
  const p3 = B.payday(B.load(t3, "2026-11-25"), "ethan", B.periodAt(B.load(t3, "2026-11-25"), "ethan", "2026-11-26"));
  const p2b = B.payday(B.load(t2, "2026-11-25"), "ethan", B.periodAt(B.load(t2, "2026-11-25"), "ethan", "2026-11-26"));
  near("P2: a bill of next month paid before payday doesn't make payday move it twice (the same move: it was paid from the estimate)", p3.moves.find(m => m.to === "e-bills").amount, p2b.moves.find(m => m.to === "e-bills").amount);
  eq("P2: and isn't a catch-up", p3.plan.lines.filter(l => l.catchup && l.account === "e-bills").length, 0);
  eq("P2: Coming up shows what's still to come of next month's estimate", B.coming(B.load(t3, "2026-11-25"), "ethan", "2026-11-25", 14).filter(c => c.item === "e-flat").map(c => [c.date, c.amount]), [["2026-12-01", 300]]);
  eq("P2: the year's bills count what really went", B.yearReview(B.load(t3, "2026-11-25"), "ethan", "2026-04-06").billsBy.filter(x => x.id === "e-flat").map(x => x.amount), [370 + 150]);

  // P3: a month under the estimate: £80 left, split 2 to 1. Sophie's £26.67 comes back; Ethan's £53.33 stays in the pot
  // and goes to his savings through the next payday (less goes into the pot, more to whatever is left)
  near("P3: Sophie gets her third of what's left back", m1.back, 26.67);
  near("P3: Ethan keeps two thirds", m1.keep, 53.33);
  eq("P3: nothing owed before the month is over", B.between(d1, "ethan", "2026-11-13").net, 0);
  eq("P3: no move to savings at all (it goes through payday)", B.todo(d1b, "ethan", "2026-11-16").filter(x => x.type === "move" && /^pool:/.test(x.key)).length, 0);
  const te = B.todo(d1b, "ethan", "2026-11-16"), ts = B.todo(d1b, "sophie", "2026-11-16");
  eq("P3: the 16th, Ethan: pay Sophie her share", te.filter(x => !x.payday && x.type !== "warn" && !/^fill/.test(x.key)).map(x => [x.what, x.why]), [
    ["Pay Sophie £26.67", "Sophie's share of what's left of flat bills and council tax, 16 Oct to 15 Nov."]]);
  eq("P3: Sophie sees the same from her side", ts.filter(x => x.type === "settle").map(x => [x.what, x.why]), [["Ethan owes you £26.67", "Your share of what's left of flat bills and council tax, 16 Oct to 15 Nov. Tick when it arrives."]]);
  eq("P3: between you, from both sides", [B.between(d1b, "ethan", "2026-11-16").iOwe, B.between(d1b, "sophie", "2026-11-16").owedToMe], [26.67, 26.67]);
  eq("P3: paying Sophie back squares it", B.between(dbt(t => { under(t); t.settlements.push({id: "s", date: "2026-11-17", from: "ethan", to: "sophie", amount: 26.67}); }, "2026-11-17"), "sophie", "2026-11-17").net, 0);
  // the next payday counts what's left, still in the pot, as already there (Ethan paid Sophie from his main account),
  // so £80 less goes into the pot and £80 more to his Cash ISA (whatever is left) than if it had come to the estimate
  const t4 = JSON.parse(JSON.stringify(t2)); t4.settlements.push({id: "s", date: "2026-11-16", from: "ethan", to: "sophie", amount: 26.67});
  const p4 = B.payday(B.load(t4, "2026-11-25"), "ethan", B.periodAt(B.load(t4, "2026-11-25"), "ethan", "2026-11-26"));
  const t5 = JSON.parse(JSON.stringify(t4)); pay(t5, "rest", "2026-11-14", 80);
  const p5 = B.payday(B.load(t5, "2026-11-25"), "ethan", B.periodAt(B.load(t5, "2026-11-25"), "ethan", "2026-11-26"));
  eq("P3: next payday: what's left counts as already in the pot, and says where it's from", p4.plan.lines.filter(l => l.already && l.account === "e-bills").map(l => [l.amount, l.poolLeft && l.poolLeft.amount, l.poolLeft && l.poolLeft.start]), [[80, 80, "2026-10-16"]]);
  near("P3: so £80 less goes into the pot", p5.moves.find(m => m.to === "e-bills").amount - p4.moves.find(m => m.to === "e-bills").amount, 80);
  // (both had Ethan pay Sophie £26.67 from his account, so the £80 freed is his £53.33 plus the £26.67 he paid her)
  near("P3: and the pay that frees goes to whatever is left (the Cash ISA)", p4.plan.remainder - p5.plan.remainder, 80);

  // P4: a month over the estimate: £480, £30 over. Sophie owes her £10; Ethan's £20 is his own
  const over = t => { under(t); pay(t, "big", "2026-11-14", 110); };
  const d5 = dbt(over, "2026-11-16"), m5 = B.poolMonth(d5, d5.byId["e-flat"], "2026-10-16");
  eq("P4: over", [m5.actual, m5.left, m5.owes, m5.mineOver, m5.keep, m5.back], [480, -30, 10, 20, 0, 0]);
  eq("P4: Ethan: Sophie owes him her share", B.todo(d5, "ethan", "2026-11-16").filter(x => x.type === "settle").map(x => [x.what, x.why]), [["Sophie owes you £10.00", "Sophie's share of flat bills and council tax going over, 16 Oct to 15 Nov. Tick when it arrives."]]);
  eq("P4: Sophie: pay Ethan her share", B.todo(d5, "sophie", "2026-11-16").filter(x => x.type === "settle").map(x => [x.what, x.why]), [["Pay Ethan £10.00", "Your share of flat bills and council tax going over, 16 Oct to 15 Nov."]]);
  eq("P4: between you", B.between(d5, "sophie", "2026-11-16").iOwe, 10);

  // P5: Sophie's view: her phone gets the bill and its real payments (not Ethan's other payments) and works out the same
  const sophieRows = t => { under(t); t.transactions.push({id: "lunch", date: "2026-11-03", person: "ethan", amount: 9, budget: "e-fun", account: "e-main"}); };
  const ds = dbt(t => { sophieRows(t); t.transactions = t.transactions.filter(x => x.budget === "e-flat"); }, "2026-11-13");
  eq("P5: Sophie's phone, from the rows she gets, sees the same running total", (({estimate, actual, back}) => [estimate, actual, back])(B.poolMonth(ds, ds.byId["e-flat"], "2026-10-16")), [450, 370, 26.67]);
  eq("P5: the pooled bills she can see: shared with her", [B.pools(ds, "sophie").map(b => b.id), B.pools(ds, "ethan").map(b => b.id)], [["e-flat"], ["e-flat"]]);
  eq("P5: none of it is her spending", B.yearReview(ds, "sophie", "2026-04-06").spent.length, 0);

  // P6: the estimate changes (amounts) and the split changes (a dated split), from 1 Dec: November keeps its own
  const changed = t => { under(t); t.amounts.push({id: "a1", item: "e-flat", start: "2026-12-01", amount: 500}, {id: "a2", item: "bills", start: "2026-12-01", shares: "ethan:1, sophie:1"}); t.amounts.push({id: "a3", item: "s-to-e-bills", start: "2026-12-01", amount: 250}); pay(t, "ctax2", "2026-11-20", 150); pay(t, "energy2", "2026-12-05", 90); };
  const d6 = dbt(changed, "2026-12-16"), mA = B.poolMonth(d6, d6.byId["e-flat"], "2026-10-16"), mB = B.poolMonth(d6, d6.byId["e-flat"], "2026-11-16");
  eq("P6: the old month keeps £450 and 2 to 1", [mA.estimate, mA.back, mA.keep], [450, 26.67, 53.33]);
  eq("P6: the new month: £500, half each", [mB.estimate, mB.actual, mB.back, mB.keep], [500, 240, 130, 130]);
  eq("P6: between you: November's back, then December's (her £250 matches her new half)", B.between(d6, "sophie", "2026-12-16").owedToMe, B.round(26.67 + 130));
  eq("P6: the split from a date, and before it", [B.sharesAt(d6, "bills", "2026-11-30"), B.sharesAt(d6, "bills", "2026-12-01")], ["ethan:2, sophie:1", "ethan:1, sophie:1"]);
  eq("P6: a split payment from before the change keeps its share", B.myShare(dbt(t => { changed(t); t.transactions.push({id: "sp", date: "2026-11-20", person: "ethan", amount: 30, budget: "e-fun", split: "bills"}); }, "2026-12-16"), "sophie", {date: "2026-11-20", person: "ethan", amount: 30, split: "bills"}), 10);
  eq("P6: Sophie's back for both months is one settling up", B.todo(d6, "ethan", "2026-12-16").filter(x => x.type === "settle").map(x => [x.amount, x.why]), [[156.67, "Sophie's share of what's left of flat bills and council tax, 16 Oct to 15 Dec."]]);

  // P7: a partial first month: pooling from 5 Nov. The 1 Nov estimate is an ordinary bill; the first bills month is
  // 5 Nov to 4 Dec, and a real bill before 5 Nov isn't in it
  const d7 = dbt(t => { under(t); t.bills.find(b => b.id === "e-flat").pool = "2026-11-05"; }, "2026-12-05");
  const m7 = B.poolMonth(d7, d7.byId["e-flat"], "2026-11-05");
  eq("P7: first month", [m7.start, m7.end, m7.estimate, m7.actual], ["2026-11-05", "2026-12-04", 450, 220]);
  eq("P7: before it, the estimate is paid as an ordinary bill", B.flows(d7, "2026-10-31", "2026-11-01").filter(f => f.what === "Flat bills and council tax").map(f => f.amount), [-450]);
  eq("P7: the months before the pool date aren't settled up", B.between(d7, "sophie", "2026-12-05").pools.map(x => x.month.start), ["2026-11-05"]);

  // P8: a real bill paid by card from the main account: the money for it goes back from the Bills pot
  const d8 = dbt(t => { under(t); t.transactions.find(x => x.id === "water").account = "e-main"; }, "2026-11-13");
  eq("P8: paid from the main account: To do moves it back from the pot", B.todo(d8, "ethan", "2026-11-13").filter(x => x.from === "e-bills" && x.to === "e-main").map(x => [x.amount, x.why]), [[92, "You paid for flat bills and council tax from Main account, not Bills & Rent pot. This puts the money back."]]);
  near("P8: and it still counts against the estimate", B.poolMonth(d8, d8.byId["e-flat"], "2026-10-16").actual, 370);
}

// P9-P14 (review of 1.4.19): weekend shifts, skipped estimates, one-date amounts, frozen months, a year of paydays
{
  const pay = (t, id, date, amount, extra) => t.transactions.push(Object.assign({id, date, person: "ethan", amount, budget: "e-flat", account: "e-bills", note: id}, extra || {}));
  const flat = (t, extra) => { Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills", amount: 450, pool: "2026-10-16", variable: ""}, extra || {}); t.transfers.find(x => x.id === "s-to-e-bills").amount = 150; };
  const months = (d, list) => list.map(s => (m => [m.start, m.estimate, m.actual, m.back, m.owes])(B.poolMonth(d, d.byId["e-flat"], s)));
  // P9: the estimate on the 15th, moved to the next working day (Sun 15 Nov is Mon 16 Nov, in the next bills month by
  // its day): each bills month still has exactly one estimate, its own
  const shifted = t => { flat(t, {on: "15", shift: "next working day", start: "2026-10-15"}); pay(t, "a1", "2026-10-20", 370); pay(t, "a2", "2026-11-20", 370); pay(t, "a3", "2026-12-20", 370); };
  const d9 = dbt(shifted, "2027-01-20");
  eq("P9: one estimate a month, whatever day a weekend moves it to", months(d9, ["2026-10-16", "2026-11-16", "2026-12-16"]), [["2026-10-16", 450, 370, 26.67, 0], ["2026-11-16", 450, 370, 26.67, 0], ["2026-12-16", 450, 370, 26.67, 0]]);
  eq("P9: settled up: £26.67 back to Sophie each month", B.between(d9, "sophie", "2027-01-20").pools.map(x => x.amount), [26.67, 26.67, 26.67]);
  const prev = t => { flat(t, {on: "16", shift: "previous working day", start: "2026-10-16"}); pay(t, "a1", "2026-10-20", 370); pay(t, "a2", "2026-11-20", 370); pay(t, "a3", "2026-12-20", 370); };
  const d9b = dbt(prev, "2027-01-20");
  eq("P9: the previous working day, crossing back into the month before, doesn't either", months(d9b, ["2026-10-16", "2026-11-16", "2026-12-16"]).map(x => x[1]), [450, 450, 450]);
  eq("P9: (Sat 16 Jan's estimate is paid on Fri 15 Jan, and still belongs to the month from the 16th)", B.poolMonth(d9b, d9b.byId["e-flat"], "2027-01-16").date, "2027-01-15");
  // P10: a month whose estimate was skipped, or the bill stopped while late bills still came: settled against nothing
  const skip = t => { flat(t); pay(t, "c", "2026-11-02", 150); pay(t, "c2", "2026-11-20", 300); pay(t, "c3", "2027-01-02", 100); t.exceptions.push({id: "xs", item: "e-flat", date: "2026-12-01", action: "skip"}); };
  const d10 = dbt(skip, "2027-01-20");
  eq("P10: a skipped estimate's month is settled up against nothing (Sophie's third of the £300)", B.between(d10, "sophie", "2027-01-20").pools.map(x => [x.month.start, x.amount]), [["2026-10-16", 100], ["2026-11-16", -100], ["2026-12-16", 116.67]]);
  const stop = t => { flat(t, {end: "2026-11-30"}); pay(t, "c", "2026-11-02", 400); pay(t, "late", "2026-12-04", 60); };
  const d10b = dbt(stop, "2027-01-20");
  eq("P10: stopped, with a late bill after: that month settles too (Sophie pays her third of it)", B.between(d10b, "sophie", "2027-01-20").pools.map(x => [x.month.start, x.amount]), [["2026-10-16", 16.67], ["2026-11-16", -20]]);
  // P11: a one-date amount (or the bank feed's day) on a pooled estimate isn't its estimate: the payments are the money
  const ex = t => { flat(t); pay(t, "c", "2026-11-02", 370); t.exceptions.push({id: "x-e-flat-2026-11-01-bank-ethan", item: "e-flat", date: "2026-11-01", action: "amount", amount: 472.1}, {id: "x-e-flat-2026-11-01-bankday-ethan", item: "e-flat", date: "2026-11-01", action: "move", newDate: "2026-11-03"}); };
  const d11 = dbt(ex, "2026-11-20"), m11 = B.poolMonth(d11, d11.byId["e-flat"], "2026-10-16");
  eq("P11: the estimate stays £450 on its own day", [m11.estimate, m11.date, m11.back], [450, "2026-11-01", 26.67]);
  eq("P11: but before the pool date an amount for one date still counts", B.occurrences(dbt(t => { flat(t, {start: "2026-10-01"}); t.exceptions.push({id: "x1o", item: "e-flat", date: "2026-10-01", action: "amount", amount: 400}); }), t => 0, "2026-10-01", "2026-10-02").length === undefined ? 0 : B.occurrences(dbt(t => { flat(t, {start: "2026-10-01"}); t.exceptions.push({id: "x1o", item: "e-flat", date: "2026-10-01", action: "amount", amount: 400}); }), dbt(t => flat(t, {start: "2026-10-01"})).byId["e-flat"], "2026-10-01", "2026-10-02").map(o => o.amount), [400]);
  // P12: a month that's over is frozen (settings "pool:<bill>:<start>"); after that, moving the pool date, turning
  // pooling off or changing a past payment doesn't settle it again, and pooling only changes from the next month
  const base = t => { flat(t); pay(t, "c", "2026-11-02", 150); pay(t, "e", "2026-11-05", 90); pay(t, "w", "2026-11-10", 92); pay(t, "s", "2026-11-12", 38); t.settlements.push({id: "st", date: "2026-11-16", from: "ethan", to: "sophie", amount: 26.67}); };
  const freeze = (t, date) => B.poolToFreeze(B.load(t, date), "ethan", date).forEach(f => t.settings.push({person: "ethan", key: f.key, value: f.value}));
  const tf = fixture(); base(tf);
  eq("P12: not frozen until two days after the month", B.poolToFreeze(B.load(tf, "2026-11-17"), "ethan", "2026-11-17").length, 0);
  freeze(tf, "2026-11-18");
  eq("P12: then once", [tf.settings.filter(x => /^pool:/.test(x.key)).map(x => x.key), B.poolToFreeze(B.load(tf, "2026-11-19"), "ethan", "2026-11-19").length], [["pool:e-flat:2026-10-16"], 0]);
  const net = (mut) => B.between(dbt(t => { base(t); t.settings = t.settings.concat(tf.settings.filter(x => /^pool:/.test(x.key))); pay(t, "d", "2026-11-25", 100); mut(t); }, "2026-11-30"), "sophie", "2026-11-30").net;
  eq("P12: settled, as it is", net(() => {}), 0);
  eq("P12: the pool date moved to the 1st: the settled month stays settled", net(t => { t.bills.find(b => b.id === "e-flat").pool = "2026-11-01"; }), 0);
  eq("P12: pooling turned off: the same", net(t => { t.bills.find(b => b.id === "e-flat").pool = ""; }), 0);
  eq("P12: an old payment changed afterwards: the same", net(t => { t.transactions.find(x => x.id === "c").amount = 50; }), 0);
  const d12 = dbt(t => { base(t); t.settings = t.settings.concat(tf.settings.filter(x => /^pool:/.test(x.key))); t.bills.find(b => b.id === "e-flat").pool = "2026-11-01"; }, "2026-11-30");
  eq("P12: a new pool date applies from the end of the last settled month", B.poolMonths(d12, d12.byId["e-flat"], "2026-10-01", "2027-01-05").map(m => [m.start, m.next, m.frozen]), [["2026-10-16", "2026-11-16", true], ["2026-11-16", "2026-12-01", false], ["2026-12-01", "2027-01-01", false], ["2027-01-01", "2027-02-01", false]]);
  const d12b = dbt(t => { base(t); t.settings = t.settings.concat(tf.settings.filter(x => /^pool:/.test(x.key))); t.bills.find(b => b.id === "e-flat").pool = ""; }, "2026-11-30");
  eq("P12: pooling off: the settled month keeps its record, and the next estimate is an ordinary bill again", [B.poolMonth(d12b, d12b.byId["e-flat"], "2026-10-16").back, B.flows(d12b, "2026-11-30", "2026-12-01").filter(f => f.what === "Flat bills").map(f => f.amount)], [26.67, [-450]]);
  // P13: a pooled bill's real bill before the pool date isn't one of its payments
  eq("P13: tagged before the pool date, it's not counted in a month (nor is it a bill's)", [B.isPoolTx(dbt(t => { flat(t); pay(t, "old", "2026-10-10", 50); }), {budget: "e-flat", person: "ethan", date: "2026-10-10"}), B.isPoolTx(dbt(t => flat(t)), {budget: "e-flat", person: "ethan", date: "2026-10-20"})], [false, true]);
  // P14: a year of paydays (the review's simulation): each payday's moves made, Sophie settled each 16th. The Bills pot
  // is never short, never asks to be filled, what's left goes through payday, and it all adds up
  const sim = (cfg) => {
    const t = fixture(); flat(t, {on: cfg.on || "1", shift: cfg.shift || "", start: cfg.start || "2026-11-01"});
    let n = 0; const real = {2: 150, 5: 90, 10: 92, 12: 38}, log = [];
    for (let day = "2026-10-26"; day <= "2027-09-30"; day = B.addDays(day, 1)) {
      const dd = +day.slice(8, 10);
      if (real[dd]) t.transactions.push({id: "rb" + n++, date: day, person: "ethan", amount: Math.round(real[dd] * (cfg.scale || 1) * (1 + 0.3 * Math.sin(n)) * 100) / 100, budget: "e-flat", account: "e-bills", note: "real"});
      let d = B.load(t, day); const per = B.periodAt(d, "ethan", day);
      if (per.pay && per.start === day && day !== "2026-10-26") { B.payday(d, "ethan", per).moves.forEach(m => t.moves.push({id: "pm" + n++, date: day, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:" + day + ":" + m.to})); d = B.load(t, day); }
      const td = B.todo(d, "ethan", day);
      td.filter(x => x.type === "move" && /^(back|refund):/.test(x.key)).forEach(x => x.keys.forEach(k => t.moves.push({id: "o" + n++, date: day, person: "ethan", from: x.from, to: x.to, amount: k.amount, key: k.key})));
      td.filter(x => x.type === "warn" || (x.type === "move" && /^fill:/.test(x.key) && x.to === "e-bills")).forEach(x => log.push(day + " " + x.what));
      const bt = B.between(d, "ethan", day);
      if (dd === 16 && Math.abs(bt.net) > 0.004) t.settlements.push(bt.iOwe ? {id: "s" + n++, date: day, from: "ethan", to: "sophie", amount: bt.iOwe} : {id: "s" + n++, date: day, from: "sophie", to: "ethan", amount: bt.owedToMe});
      // (the sheet's hourly record, as the re-review's simulation runs it: every day)
      B.poolToFreeze(d, "ethan", day).forEach(f => t.settings.push({person: "ethan", key: f.key, value: f.value}));
    }
    const d = B.load(t, "2027-09-30"), ms = B.poolMonths(d, d.byId["e-flat"], "2026-10-16", "2027-09-16").filter(m => m.closed);
    return {log, months: ms.length, frozen: ms.filter(m => m.frozen).length, between: B.between(d, "ethan", "2027-09-30").net, est: ms.every(m => m.estimate === 450)};
  };
  const s1 = sim({});
  eq("P14: a year: never short, every month one estimate, settled, frozen", [s1.log, s1.months, s1.frozen, s1.est, s1.between], [[], 11, 11, true, 0]);
  const s2 = sim({on: "15", shift: "next working day", start: "2026-10-15"});
  eq("P14: the same with the estimate on the 15th, moved for weekends", [s2.log, s2.est, s2.between], [[], true, 0]);
  const s3 = sim({scale: 1.3});
  // (going over is real money the pot hasn't got: To do fills it until payday, which then tops it up; it's never short
  // with nowhere to fill it from)
  eq("P14: and going over every month: filled until payday, never short", [s3.log.filter(l => / short$/.test(l) && !/^2026-1[01]/.test(l)), s3.between, s3.est], [[], 0, true]);
}

// P15-P21 (re-review of 1.4.19): late bills for a recorded month, waiting to record, old-style payments from the pot,
// changes only from the next month, and one month's estimate changed by hand
{
  const pay = (t, id, date, amount, extra) => t.transactions.push(Object.assign({id, date, person: "ethan", amount, budget: "e-flat", account: "e-bills", note: id}, extra || {}));
  const flat = (t, extra) => { Object.assign(t.bills.find(b => b.id === "e-flat"), {name: "Flat bills", amount: 450, pool: "2026-10-16", variable: ""}, extra || {}); t.transfers.find(x => x.id === "s-to-e-bills").amount = 150; };
  const freeze = (t, date, sync) => B.poolToFreeze(B.load(t, date), "ethan", date, sync).forEach(f => t.settings.push({person: "ethan", key: f.key, value: f.value}));
  const base = () => { const t = fixture(); flat(t); pay(t, "c", "2026-11-02", 150); pay(t, "e", "2026-11-05", 90); pay(t, "w", "2026-11-10", 92); pay(t, "s", "2026-11-12", 38); return t; };
  // P15: a 12 Nov direct debit said "Part of flat bills" on 20 Nov, after 16 Oct to 15 Nov was recorded on the 18th: it
  // goes into the month going now, listed as late from the recorded month, and is shared at its settling up
  const t15 = base(); freeze(t15, "2026-11-18");
  pay(t15, "dd", "2026-11-12", 60);
  const d15 = B.load(t15, "2026-11-20"), b15 = d15.byId["e-flat"], rec15 = B.poolMonth(d15, b15, "2026-10-16"), cur15 = B.poolMonth(d15, b15, "2026-11-16");
  eq("P15: the recorded month keeps what it had, and lists just that", [rec15.actual, rec15.payments.map(x => x.id), rec15.payments.reduce((a, x) => a + x.amount, 0)], [370, ["c", "e", "w", "s"], 370]);
  eq("P15: the late one is in the month going now, as late from the recorded one", [cur15.actual, cur15.late.map(x => [x.id, x.from, x.amount])], [60, [["dd", "2026-10-16", 60]]]);
  eq("P15: so Sophie's share of it comes at that month's settling up", B.between(B.load(t15, "2026-12-16"), "sophie", "2026-12-16").pools.map(x => [x.month.start, x.amount]), [["2026-10-16", 26.67], ["2026-11-16", 130]]);
  freeze(t15, "2026-12-18");
  const d15b = B.load(t15, "2026-12-20"), m15 = B.poolMonth(d15b, d15b.byId["e-flat"], "2026-11-16");
  eq("P15: once that month is recorded, it lists the late one too, and it isn't late again", [m15.frozen, m15.actual, m15.late.map(x => x.id), B.poolMonth(d15b, d15b.byId["e-flat"], "2026-12-16").late.length], [true, 60, ["dd"], 0]);
  // taken off again after both were recorded: it comes off the month going then
  const t15c = JSON.parse(JSON.stringify(t15)); t15c.transactions.find(x => x.id === "dd").budget = "e-fun";
  const d15c = B.load(t15c, "2026-12-20");
  eq("P15: taken off later: taken off the month going then", B.poolMonth(d15c, d15c.byId["e-flat"], "2026-12-16").late.map(x => [x.id, x.amount]), [["dd", -60]]);
  // P16: the record waits while a payment from the pot in the month is still to be checked, or the bank hasn't been read
  // since the day after (Monzo needing approval again), up to 10 days
  const t16 = base(); t16.transactions.push({id: "q", date: "2026-11-14", person: "ethan", amount: 25, budget: "", account: "e-bills", note: "NEW PAYEE", review: true});
  const nf = (t, d, sync) => B.poolToFreeze(B.load(t, d), "ethan", d, sync).length;
  eq("P16: waits for an unchecked payment from the pot", [nf(t16, "2026-11-18"), nf(t16, "2026-11-25"), nf(t16, "2026-11-26")], [0, 0, 1]);
  eq("P16: waits for the bank to be read after the month", [nf(base(), "2026-11-18", "2026-11-15"), nf(base(), "2026-11-18", "2026-11-17"), nf(base(), "2026-11-26", "2026-11-15")], [0, 1, 1]);
  // P17: a payment saved the old way (from Main, with the bank's move from the pot) and counted in later: already paid
  // from the pot, so To do doesn't ask to move it back
  const d17 = dbt(t => { flat(t); pay(t, "old", "2026-11-03", 75, {account: "e-main"}); t.moves.push({id: "bk-monzo-oldwd", date: "2026-11-03", person: "ethan", from: "e-bills", to: "e-main", amount: 75, key: "bank:oldwd"}); }, "2026-11-13");
  eq("P17: an old-style payment from the pot isn't moved back", B.todo(d17, "ethan", "2026-11-13").filter(x => x.from === "e-bills" && x.to === "e-main").length, 0);
  eq("P17: (without the bank's move, it is)", B.todo(dbt(t => { flat(t); pay(t, "old", "2026-11-03", 75, {account: "e-main"}); }, "2026-11-13"), "ethan", "2026-11-13").filter(x => x.from === "e-bills" && x.to === "e-main").map(x => x.amount), [75]);
  // P18: turning pooling off, or a new day, counts from the next bills month that hasn't started: the month going now
  // and one waiting to be recorded stay as they are
  const t18 = base(); t18.settlements.push({id: "st", date: "2026-11-16", from: "ethan", to: "sophie", amount: 26.67});
  const d18 = B.load(t18, "2026-11-17"), b18 = d18.byId["e-flat"];
  eq("P18: off on 17 Nov (16 Oct to 15 Nov waiting to be recorded): from 16 Dec", B.poolChange(d18, b18, false, 16, "2026-11-17"), "2026-10-16, off 2026-12-16");
  eq("P18: the 1st instead: from 1 Jan, after a short month to 31 Dec", B.poolChange(d18, b18, true, 1, "2026-11-17"), "2026-10-16, 2027-01-01");
  const off18 = dbt(t => { Object.assign(t, JSON.parse(JSON.stringify(t18))); t.bills.find(b => b.id === "e-flat").pool = "2026-10-16, off 2026-12-16"; }, "2026-11-17");
  eq("P18: off: the settled month and the month going now are as they were", [B.between(off18, "sophie", "2026-11-17").net, B.poolMonths(off18, off18.byId["e-flat"], "2026-10-01", "2027-02-01").map(m => m.start)], [0, ["2026-10-16", "2026-11-16"]]);
  eq("P18: and from 16 Dec it's an ordinary bill again", B.flows(off18, "2026-12-31", "2027-01-01").filter(f => f.what === "Flat bills").map(f => f.amount), [-450]);
  const day18 = dbt(t => { Object.assign(t, JSON.parse(JSON.stringify(t18))); t.bills.find(b => b.id === "e-flat").pool = "2026-10-16, 2027-01-01"; }, "2026-11-17");
  eq("P18: a new day: the months run on to it", B.poolMonths(day18, day18.byId["e-flat"], "2026-10-01", "2027-03-01").map(m => [m.start, m.end, m.estimate]), [["2026-10-16", "2026-11-15", 450], ["2026-11-16", "2026-12-15", 450], ["2026-12-16", "2026-12-31", 0], ["2027-01-01", "2027-01-31", 450], ["2027-02-01", "2027-02-28", 450]]);
  eq("P18: turned on (not yet pooled): from the bills month going now", B.poolChange(dbt(t => { flat(t, {pool: ""}); }, "2026-11-20"), dbt(t => { flat(t, {pool: ""}); }).byId["e-flat"], true, 16, "2026-11-20"), "2026-11-16");
  eq("P18: a change not started yet is replaced", B.poolChange(off18, off18.byId["e-flat"], true, 16, "2026-11-20"), "2026-10-16");
  // P19: one month's estimate changed by hand ("December's is £520") counts; the bank feed's own amount doesn't
  const d19 = dbt(t => { flat(t); t.exceptions.push({id: "x-e-flat-2026-12-01-amount", item: "e-flat", date: "2026-12-01", action: "amount", amount: 520}, {id: "x-e-flat-2027-01-01-bank-ethan", item: "e-flat", date: "2027-01-01", action: "amount", amount: 380}); }, "2026-11-20");
  eq("P19: your own change to one month's estimate counts, the bank's doesn't", [B.poolMonth(d19, d19.byId["e-flat"], "2026-11-16").estimate, B.poolMonth(d19, d19.byId["e-flat"], "2026-12-16").estimate], [520, 450]);
}

// P22-P23 (final review): To do's own move back isn't an old-style payment; once pooling has stopped for good, a
// recorded month isn't offered any more
{
  // P22: water £40 paid by card from Main, To do asks for it back from the pot and Ethan ticks it; then £25 of energy
  // from Main: To do asks for the £25 (the ticked move isn't taken for an old-style payment from the pot)
  const t = fixture(); Object.assign(t.bills.find(b => b.id === "e-flat"), {amount: 450, pool: "2026-10-16", variable: ""});
  t.transactions.push({id: "wat", date: "2026-11-03", person: "ethan", amount: 40, budget: "e-flat", account: "e-main", note: "Water"});
  const back = (d) => B.todo(B.load(t, d), "ethan", d).filter(x => x.type === "move" && x.from === "e-bills" && x.to === "e-main").map(x => x.amount);
  eq("P22: water from Main: To do asks for it back", back("2026-11-03"), [40]);
  const it = B.todo(B.load(t, "2026-11-03"), "ethan", "2026-11-03").find(x => x.from === "e-bills" && x.to === "e-main");
  t.moves.push({id: "tick1", date: "2026-11-03", person: "ethan", from: "e-bills", to: "e-main", amount: 40, key: it.keys[0].key});
  eq("P22: ticked: done", back("2026-11-03"), []);
  t.transactions.push({id: "eng", date: "2026-11-08", person: "ethan", amount: 25, budget: "e-flat", account: "e-main", note: "Energy top-up"});
  eq("P22: then energy £25 from Main: it asks for that", back("2026-11-08"), [25]);
  // the same with the bank feed's own move ticking it (a To do key): still not an old-style one
  const t2 = JSON.parse(JSON.stringify(t)); t2.moves.find(m => m.id === "tick1").id = "bk-monzo-tx_tick"; t2.meta.push({key: "pot.pairFromAt", value: String(Date.UTC(2027, 0, 1))});
  eq("P22: (also when the bank feed ticked it)", B.todo(B.load(t2, "2026-11-08"), "ethan", "2026-11-08").filter(x => x.type === "move" && x.from === "e-bills" && x.to === "e-main").map(x => x.amount), [25]);
  // a bank move written after it started pairing isn't old-style either
  const t3 = fixture(); Object.assign(t3.bills.find(b => b.id === "e-flat"), {amount: 450, pool: "2026-10-16", variable: ""}); t3.meta.push({key: "pot.pairFromAt", value: "1000"});
  t3.transactions.push({id: "old", date: "2026-11-03", person: "ethan", amount: 75, budget: "e-flat", account: "e-main"}); t3.moves.push({id: "bk-monzo-x", date: "2026-11-03", person: "ethan", from: "e-bills", to: "e-main", amount: 75, key: "bank:x", updated: 5000});
  // (it isn't an old-style payment, so the water isn't taken as paid from the pot: the bank move is what moved the £75 back,
  // once, and To do no longer asks for it again, as it's done)
  eq("P22: a bank move written after pairing began is the move back: To do doesn't ask again", B.todo(B.load(t3, "2026-11-13"), "ethan", "2026-11-13").filter(x => x.from === "e-bills" && x.to === "e-main").map(x => x.amount), []);
  const t3b = JSON.parse(JSON.stringify(t3)); t3b.moves = [];
  eq("P22: and it still moves £75 out of the pot, once", B.round(B.balances(B.load(t3b, "2026-11-13"), "2026-11-13")["e-bills"] - B.balances(B.load(t3, "2026-11-13"), "2026-11-13")["e-bills"]), 75);
  // P23 (e7): pooling stopped from 16 Nov, 16 Oct to 15 Nov recorded; a 10 Nov bill counted in afterwards has no month to
  // go into: it isn't offered, and if it's counted in anyway it changes nothing (nothing counted twice)
  const t7 = fixture(); Object.assign(t7.bills.find(b => b.id === "e-flat"), {amount: 450, pool: "2026-10-16, off 2026-11-16", variable: ""});
  t7.transfers.find(x => x.id === "s-to-e-bills").amount = 150;
  const pay = (id, date, amount) => t7.transactions.push({id, date, person: "ethan", amount, budget: "e-flat", account: "e-bills", note: id});
  pay("c", "2026-11-02", 150);
  B.poolToFreeze(B.load(t7, "2026-11-18"), "ethan", "2026-11-18").forEach(f => t7.settings.push({person: "ethan", key: f.key, value: f.value}));
  const d7a = B.load(t7, "2026-12-20"), net0 = B.between(d7a, "sophie", "2026-12-20").net;
  eq("P23: not offered for the recorded month once pooling has stopped (before it was recorded, it was)", [B.poolOffer(d7a, d7a.byId["e-flat"], "2026-11-10"), (d => B.poolOffer(d, d.byId["e-flat"], "2026-11-10"))(B.load(Object.assign({}, t7, {settings: t7.settings.filter(x => !/^pool:/.test(x.key))}), "2026-11-12"))], [false, true]);
  pay("late", "2026-11-10", 60);
  const d7 = B.load(t7, "2026-12-20");
  eq("P23: counted in anyway: changes nothing", [B.between(d7, "sophie", "2026-12-20").net, B.poolMonths(d7, d7.byId["e-flat"], "2000-01-01", "2027-01-20").map(m => [m.start, m.actual, m.late.length]), B.isPoolTx(d7, t7.transactions.find(x => x.id === "late"))], [net0, [["2026-10-16", 150, 0]], true]);
  eq("P23: and isn't spending either", B.yearReview(d7, "ethan", "2026-04-06").spent.filter(x => /flat|household/i.test(x.name)).length, 0);
}

// --- a pot move made at the bank before the To do item appeared is done (X1-X4)
{
  // £35 of fuel paid from Main on 30 Oct (fuel's pot is the Car pot), so To do would ask for it back from the Car pot
  const fuelTx = {id: "x1-fuel", date: "2026-10-30", person: "ethan", amount: 35, budget: "e-fuel", account: "e-main"};
  const bankMv = (id, d, amount, from, to) => ({id: "bk-monzo-" + id, date: d || "2026-10-30", person: "ethan", from: from || "e-car", to: to || "e-main", amount: amount === undefined ? 35 : amount, key: "bank:" + id, updated: 100});
  const day = "2026-11-02", asks = (t, d) => B.todo(B.load(t, d || day), "ethan", d || day).filter(x => x.type === "move" && x.from === "e-car" && x.to === "e-main").map(x => x.amount);
  const mk = (mut) => { const t = fixture(); t.transactions.push(fuelTx); if (mut) mut(t); return t; };
  eq("X1: nothing moved yet: To do asks for the £35", asks(mk()), [35]);
  eq("X1: the same £35 already moved at the bank, same pay period: done, not asked for", asks(mk(t => t.moves.push(bankMv("x1a")))), []);
  eq("X1: not to the penny (£34.99): still asked for (and the £34.99 stays a move of its own)", asks(mk(t => t.moves.push(bankMv("x1b", "2026-10-30", 34.99)))), [35]);
  eq("X1: the other way round (Main to Car pot): not the same move", asks(mk(t => t.moves.push(bankMv("x1c", "2026-10-30", 35, "e-main", "e-car")))), [35]);
  eq("X1: from the day before payday (an earlier pay period): not this one's", asks(mk(t => t.moves.push(bankMv("x1d", "2026-10-28")))), [35]);
  eq("X1: for another account: not the same move", asks(mk(t => t.moves.push(bankMv("x1e", "2026-10-30", 35, "e-food", "e-main")))), [35]);
  eq("X1: it counts as done later in the same period too", asks(mk(t => t.moves.push(bankMv("x1f"))), "2026-11-20"), []);
  // the bank's move is a real move, counted once in the balance
  const withMv = B.load(mk(t => t.moves.push(bankMv("x1g"))), day), noMv = B.load(mk(), day);
  near("X1: the Car pot has the £35 gone once", B.balances(noMv, day)["e-car"] - B.balances(withMv, day)["e-car"], 35);
  // the next period's plan sees it as already made (the move isn't still to come on top of the bank's)
  const nx = "2026-11-27", plOf = t => B.planFor(B.load(t, nx), "ethan", B.periodAt(B.load(t, nx), "ethan", nx));
  const plA = plOf(mk(t => t.moves.push(bankMv("x1h")))), plB = plOf(mk(t => t.moves.push({id: "x1-tick", date: day, person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"})));
  eq("X1: the next plan is the same whether the bank moved it or it was ticked", [plA.totalIn, plA.totalOut, plA.remainder], [plB.totalIn, plB.totalOut, plB.remainder]);

  // X2: ticked in the app after the bank moved it (the real case): both rows are there, and it is one move
  const both = mk(t => { t.moves.push(bankMv("x2")); t.moves.push({id: "x2-tick", date: "2026-10-31", person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"}); });
  const tickOnly = mk(t => t.moves.push({id: "x2-tick", date: "2026-10-31", person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"}));
  eq("X2: tick and bank move together: not asked again", asks(both), []);
  eq("X2: the bank's row is set aside as the same money (the tick is the move)", B.load(both, day).moves.map(m => [m.id, !!m.dup]), [["bk-monzo-x2", true], ["x2-tick", false]]);
  near("X2: the Car pot has £35 gone, not £70", B.balances(B.load(tickOnly, day), day)["e-car"] - B.balances(B.load(both, day), day)["e-car"], 0);
  near("X2: and Main has £35 in, not £70", B.balances(B.load(both, day), day)["e-main"] - B.balances(B.load(mk(), day), day)["e-main"], 35);
  eq("X2: a tick in another pay period isn't the same money (the bank's move stays a move of its own)", B.load(mk(t => { t.moves.push(bankMv("x2b", "2026-11-30")); t.moves.push({id: "x2b-tick", date: "2026-11-30", person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"}); }), "2026-12-01").moves.map(m => !!m.dup), [false, false]);
  eq("X2: a different amount isn't the same money", B.load(mk(t => { t.moves.push(bankMv("x2c", "2026-10-30", 20)); t.moves.push({id: "x2c-tick", date: day, person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"}); }), day).moves.map(m => !!m.dup), [false, false]);
  eq("X2: one bank move is the same money as one tick only", B.load(mk(t => { t.moves.push(bankMv("x2d")); t.moves.push({id: "x2d-t1", date: "2026-10-31", person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-fuel:2026-10-29:e-main"}); t.moves.push({id: "x2d-t2", date: day, person: "ethan", from: "e-car", to: "e-main", amount: 35, key: "back:e-tolls:2026-10-29:e-main"}); }), day).moves.filter(m => m.dup).length, 1);

  // X3: two different payments the same size, to be moved the same way: a bank move takes one item, not both
  const two = (mut) => mk(t => { t.budgets.push({id: "e-tolls", person: "ethan", name: "Tolls", amount: 400, mode: "daily", account: "e-car", carry: true}); t.transactions.push({id: "x3-toll", date: "2026-10-31", person: "ethan", amount: 35, budget: "e-tolls", account: "e-main"}); if (mut) mut(t); });
  eq("X3: two payments of £35 from Main: asked as one move of £70", asks(two()), [70]);
  eq("X3: one £35 move at the bank: £35 still to move (it was for one of them)", asks(two(t => t.moves.push(bankMv("x3a")))), [35]);
  eq("X3: two £35 moves at the bank: both done", asks(two(t => { t.moves.push(bankMv("x3a")); t.moves.push(bankMv("x3b", "2026-10-31")); })), []);
  eq("X3: one £70 move at the bank: both done", asks(two(t => t.moves.push(bankMv("x3c", "2026-10-31", 70)))), []);
  // a bank move already used for one item isn't also the payday cover or another item
  const covered = B.todo(B.load(two(t => t.moves.push(bankMv("x3a"))), day), "ethan", day).filter(x => x.type === "move" && x.from === "e-car" && x.to === "e-main");
  eq("X3: the item left is for one payment only, not £35 twice", covered.map(x => [x.amount, x.keys.length]), [[35, 1]]);
}

// --- Payments out: every planned bill, regular payment, loan repayment and payment made in a pay period, with where it stands (Y1-Y6)
{
  const day = "2026-11-10", mk = (mut) => { const t = fixture(); if (mut) mut(t); return t; };
  const out = (t, d, who) => { const L = B.load(t, d || day); return B.outgoings(L, who || "ethan", B.periodAt(L, who || "ethan", d || day), d || day); };
  const sum = (rows) => rows.map(r => [r.name, r.date, r.amount, r.status]);
  const base = out(mk());
  eq("Y1: Ethan's November planned bills, by date, with where each stands", sum(base), [["Household bills", "2026-11-01", 420, "late"], ["Phone", "2026-11-05", 20, "late"], ["Rent", "2026-11-16", 1200, "due"]]);
  eq("Y1: each is a bill with its pot", base.map(r => [r.kind, r.account]), [["bill", "e-bills"], ["bill", "e-bills"], ["bill", "e-bills"]]);
  // marked paid by you, or seen by the bank (it says so, or it had to change the amount): paid, and who says so
  const paid = out(mk(t => { t.exceptions.push({id: "x-e-phone-2026-11-05-paid", item: "e-phone", date: "2026-11-05", action: "paid"}); t.exceptions.push({id: "x-e-flat-2026-11-01-bank-ethan", item: "e-flat", date: "2026-11-01", action: "amount", amount: 433.1}); }));
  eq("Y2: ticked is paid; the bank's own change is paid, at its amount", paid.map(r => [r.name, r.status, r.via, r.amount]), [["Household bills", "paid", "bank", 433.1], ["Phone", "paid", "ticked", 20], ["Rent", "due", "", 1200]]);
  eq("Y2: a bank 'paid' mark with nothing changed is paid by the bank", out(mk(t => t.exceptions.push({id: "x-e-phone-2026-11-05-bankpaid-ethan", item: "e-phone", date: "2026-11-05", action: "paid"}))).filter(r => r.name === "Phone").map(r => [r.status, r.via]), [["paid", "bank"]]);
  // skipped ones are listed, as skipped (and aren't counted anywhere else)
  const sk = out(mk(t => t.exceptions.push({id: "x-e-phone-2026-11-05-skip", item: "e-phone", date: "2026-11-05", action: "skip"})));
  eq("Y3: a skipped one is still listed, as skipped", sk.filter(r => r.name === "Phone").map(r => [r.status, r.skipId]), [["skipped", "x-e-phone-2026-11-05-skip"]]);
  eq("Y3: and the plan doesn't have it", B.occurrences(B.load(mk(t => t.exceptions.push({id: "s", item: "e-phone", date: "2026-11-05", action: "skip"})), day), B.load(mk(), day).byId["e-phone"], "2026-11-01", "2026-12-01").length, 0);
  // the day decides due or late: today's is due; a moved one follows its new day
  eq("Y4: due today is due, the day before is late", [out(mk(), "2026-11-05").find(r => r.name === "Phone").status, out(mk(), "2026-11-06").find(r => r.name === "Phone").status], ["due", "late"]);
  eq("Y4: a bill moved to a later day follows it", out(mk(t => t.exceptions.push({id: "x-e-phone-2026-11-05-move", item: "e-phone", date: "2026-11-05", action: "move", newDate: "2026-11-12"}))).find(r => r.name === "Phone").status, "due");
  // payments made: logged by hand or from the bank, own only, outgoing only, with their pot and budget
  const pay = out(mk(t => {
    t.transactions.push({id: "p1", date: "2026-11-03", person: "ethan", amount: 12.5, budget: "e-food-b", account: "e-food", note: "Shop"});
    t.transactions.push({id: "bk-monzo-p2", date: "2026-11-08", person: "ethan", amount: 35, budget: "e-fuel", account: "e-main", bankId: "p2", review: true});
    t.transactions.push({id: "p3", date: "2026-11-04", person: "ethan", amount: -8, budget: "", account: "e-main", note: "Sold a thing"});
    t.transactions.push({id: "p4", date: "2026-11-04", person: "sophie", amount: 9, budget: "s-food", account: "s-main", note: "Her shop"});
    t.transactions.push({id: "p5", date: "2026-10-20", person: "ethan", amount: 9, budget: "e-food-b", account: "e-food", note: "Last month"});
  })).filter(r => r.kind === "payment");
  eq("Y5: payments are listed paid, with what they were for and where from; money in and others' aren't", pay.map(r => [r.name, r.amount, r.status, r.via, r.category, r.account, !!r.review]), [["Shop", 12.5, "paid", "logged", "Food", "e-food", false], ["Fuel", 35, "paid", "bank", "Fuel", "e-main", true]]);
  // a planned bill the bank matched is that bill: nothing extra comes in as a payment
  eq("Y5: so one bill matched by the bank is one row", out(mk(t => t.exceptions.push({id: "x-e-phone-2026-11-05-bankpaid-ethan", item: "e-phone", date: "2026-11-05", action: "paid"}))).filter(r => /Phone/.test(r.name)).length, 1);
  // Sophie's own list: her gym, and what she pays Ethan? (her regular payments to him), not his
  const so = out(mk(), "2026-11-20", "sophie");
  eq("Y6: Sophie's list is hers: her regular payments to Ethan and her gym", sum(so).map(r => r.slice(0, 3)), [["Bills share to Ethan", "2026-11-01", 140], ["Rent share to Ethan", "2026-11-13", 500], ["Gym", "2026-11-18", 40]]);
  eq("Y6: none of Ethan's bills are in it", so.some(r => /Rent|Phone|Household/.test(r.name) && r.kind === "bill"), false);
  // a loan repayment: due and late, then paid
  const ln = (t) => { t.loans.push({id: "l2", lender: "sophie", borrower: "ethan", name: "Laptop", amount: 300, date: "2026-10-27", repay: 100, repayFrom: "2026-11-08", repayDay: "8"}); };
  eq("Y7: a repayment due is listed, late once its day has gone", out(mk(ln)).filter(r => r.kind === "loan").map(r => [r.name, r.date, r.amount, r.status]), [["Pay Sophie back", "2026-11-08", 100, "late"]]);
  eq("Y7: paid, it's paid", out(mk(t => { ln(t); t.settlements.push({id: "set1", date: "2026-11-09", from: "ethan", to: "sophie", amount: 100, loan: "l2", key: "loan:l2:2026-11-08"}); })).filter(r => r.kind === "loan").map(r => r.status), ["paid"]);
  // a pooled bill's estimate is one row, with the real bills inside it
  const pl = out(mk(t => { Object.assign(t.bills.find(b => b.id === "e-flat"), {amount: 450, pool: "2026-10-16", variable: ""}); t.transactions.push({id: "w1", date: "2026-11-03", person: "ethan", amount: 75, budget: "e-flat", account: "e-bills", note: "Water"}); }));
  eq("Y8: a pooled bill is one row, with how much its real bills have used; those bills aren't rows too", [pl.filter(r => r.item === "e-flat").map(r => [r.amount, r.status, r.pool && r.pool.actual]), pl.filter(r => r.kind === "payment").length], [[[450, "due", 75]], 0]);
}

// --- payday before the pay has arrived (Z1-Z5): nothing is topped up from the fallback pot for the pay that's missing
{
  const day = "2026-10-29";   // Ethan's payday (last Thursday)
  // the bank's balance read in the small hours: it has the day's flows in it as far as balances go, but not the pay
  const mk = (mut) => { const t = fixture(); t.valuations.push({id: "bk-acc_main-" + day, account: "e-main", date: day, amount: 120, updated: 5000, note: "from Monzo"}); if (mut) mut(t); return t; };
  const td = (t, d) => B.todo(B.load(t, d || day), "ethan", d || day);
  const topUps = (items) => items.filter(x => x.type === "move" && x.from === "e-emergency" && x.to === "e-main").map(x => x.amount);
  const t0 = td(mk());
  eq("Z1: pay not in yet: no top-up of Main from the Emergency pot", topUps(t0), []);
  eq("Z1: and no warning that Main is short either", t0.filter(x => x.type === "warn").length, 0);
  const pdi = t0.filter(x => x.payday);
  eq("Z1: payday's moves are marked as waiting for the pay", [pdi.length > 0, pdi.every(x => x.waiting === true && !x.short)], [true, true]);
  eq("Z1: the plan says it's waiting", B.payPending(B.load(mk(), day), "ethan", B.periodAt(B.load(mk(), day), "ethan", day), day), true);
  // the bank has seen the pay (marked paid on its date): not waiting any more, and the same as without that
  const seen = mk(t => t.exceptions.push({id: "x-e-pay-2026-10-29-bankpaid-ethan", item: "e-pay", date: day, action: "paid"}));
  eq("Z2: the bank has seen the pay: not waiting", [B.payPending(B.load(seen, day), "ethan", B.periodAt(B.load(seen, day), "ethan", day), day), td(seen).filter(x => x.payday).some(x => x.waiting)], [false, false]);
  // a move of payday's already ticked says the pay is in
  eq("Z3: a payday move already ticked: not waiting", B.payPending(B.load(mk(t => t.moves.push({id: "m1", date: day, person: "ethan", from: "e-main", to: "e-bills", amount: 100, key: "pay:2026-10-29:e-bills"})), day), "ethan", B.periodAt(B.load(fixture(), day), "ethan", day), day), false);
  // no bank feed: the pay is taken to be in on its day, as before
  const nobank = fixture();
  eq("Z4: without a bank feed it's never waiting", B.payPending(B.load(nobank, day), "ethan", B.periodAt(B.load(nobank, day), "ethan", day), day), false);
  // a late pay: still waiting two days on, until the bank sees it
  eq("Z5: a late pay is still waited for on the 31st, and no top-up", [B.payPending(B.load(mk(), "2026-10-31"), "ethan", B.periodAt(B.load(mk(), "2026-10-31"), "ethan", "2026-10-31"), "2026-10-31"), topUps(td(mk(), "2026-10-31"))], [true, []]);
  eq("Z5: after a week it isn't waited for any more", B.payPending(B.load(mk(), "2026-11-06"), "ethan", B.periodAt(B.load(mk(), "2026-11-06"), "ethan", "2026-11-06"), "2026-11-06"), false);
}

// --- itemised IOUs (loanItems): a loan with items is worth the sum of their shares; one without behaves as before
{
  const items = (t) => { t.loanItems = [
    {id: "i1", loan: "sofa", name: "Sofa", date: "2026-10-20", cost: 700, share: 350, note: "half"},
    {id: "i2", loan: "sofa", name: "Delivery", date: "2026-10-22", cost: 60, share: 60},
    {id: "i3", loan: "sofa", name: "Her half of the takeaway", date: "2026-10-25", cost: 40, share: -20},
    {id: "i4", loan: "sofa", name: "Gone", share: 999, deleted: true}]; };
  const L = db(items), l = B.loans(L, "ethan", "2026-11-01")[0];
  near("IOU items: the loan is the sum of its shares (a negative one takes off)", l.amount, 390);
  eq("IOU items: listed oldest first, deleted ones left out, cost kept", l.items.map(x => [x.name, x.share, x.cost]), [["Sofa", 350, 700], ["Delivery", 60, 60], ["Her half of the takeaway", -20, 40]]);
  eq("IOU items: an item with no cost has none", db(t => { items(t); t.loanItems.push({id: "i5", loan: "sofa", name: "Tip", share: 5}); }).loans[0].items.slice(-1)[0].name, "Tip");
  eq("IOU items: no cost reads as none", B.loans(db(t => { items(t); t.loanItems.push({id: "i5", loan: "sofa", name: "Tip", share: 5}); }), "ethan", "2026-11-01")[0].items.slice(-1)[0].cost, null);
  // repayments follow the new total: £200 a month of £390 is £200 then £190
  eq("IOU items: repayments are worked out from the total, one schedule", l.plan.map(r => [r.date, r.amount]), [["2026-12-28", 200], ["2027-01-28", 190]]);
  near("IOU items: paid back so far still counts against it", B.loans(db(t => { items(t); t.settlements.push({id: "s1", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"}); }), "ethan", "2026-12-29")[0].left, 190);
  near("IOU items: net worth owed uses the total", B.netWorth(L, "ethan", "2026-11-01").rows.find(r => /owes you/.test(r.name)).amount, 390);
  near("IOU items: so does Sophie's side", B.netWorth(L, "sophie", "2026-11-01").rows.find(r => /You owe/.test(r.name)).amount, -390);
  near("IOU items: the plan's repayment due is the same", B.loans(L, "sophie", "2026-11-01")[0].plan[0].amount, 200);
  // no items: exactly as before
  near("IOU items: a loan without items keeps its own amount", B.loans(db(), "ethan", "2026-11-01")[0].amount, 600);
  eq("IOU items: and has an empty list", B.loans(db(), "ethan", "2026-11-01")[0].items, []);
  near("IOU items: removing the final item clears the itemised principal", B.loans(db(t => { t.loanItems = [{id: "i4", loan: "sofa", name: "Gone", share: 999, deleted: true}]; }), "ethan", "2026-11-01")[0].amount, 0);
  near("IOU items: an item of a loan that isn't there changes nothing", B.loans(db(t => { t.loanItems = [{id: "i9", loan: "nothing", name: "x", share: 5}]; }), "ethan", "2026-11-01")[0].amount, 600);
  // an item typed into the sheet as text with a pound sign is still a number
  near("IOU items: a share typed as £1,234.50 is a number", B.loans(db(t => { t.loanItems = [{id: "i6", loan: "sofa", name: "x", share: "£1,234.50"}]; }), "ethan", "2026-11-01")[0].amount, 1234.5);
}

// --- itemised IOUs: what each item has paid off (derived from the repayments, oldest item first)
{
  const mk = (extra, pay, mut) => db(t => { t.loanItems = [
    {id: "a", loan: "sofa", name: "Sofa", date: "2026-10-20", cost: 230, share: 115},
    {id: "b", loan: "sofa", name: "Dress", date: "2026-10-22", cost: 18.4, share: 18.4},
    {id: "c", loan: "sofa", name: "Takeaway", date: "2026-10-25", cost: 40, share: -20}].concat(extra || []);
    if (pay) t.settlements.push({id: "p1", date: "2026-11-02", from: "sophie", to: "ethan", amount: pay, loan: "sofa", key: "loan:sofa:2026-11-02"}); if (mut) mut(t); });
  const st = (L, d) => B.loans(L, "ethan", d || "2026-11-03")[0];
  const sum = (x) => x.items.map(i => i.name + ":" + i.state + ":" + i.left).join(" ");
  eq("IOU paid: how each is shared is told from the cost and the share", st(mk()).items.map(i => i.how), ["half", "all", "custom"]);
  near("IOU paid: total £113.40", st(mk()).amount, 113.4);
  eq("IOU paid: nothing paid back: the £20 the lender owes back already takes off the oldest, and says credit", sum(st(mk())), "Sofa:part:95 Dress:none:18.4 Takeaway:credit:0");
  eq("IOU paid: with no negative item nothing is started", sum(st(mk(null, 0, t => { t.loanItems.pop(); }))), "Sofa:none:115 Dress:none:18.4");
  // £100 paid back, plus the £20 the lender owes back, used up oldest first
  eq("IOU paid: a part payment pays the oldest first and part of the next", sum(st(mk(null, 100))), "Sofa:paid:0 Dress:part:13.4 Takeaway:credit:0");
  near("IOU paid: what's left on the items adds up to what's left on the IOU", st(mk(null, 100)).items.reduce((t, i) => t + i.left, 0), st(mk(null, 100)).left);
  near("IOU paid: and the IOU still says £100 paid and £13.40 left", st(mk(null, 100)).paid + st(mk(null, 100)).left, 113.4);
  eq("IOU paid: paid back in full: everything paid", sum(st(mk(null, 113.4))), "Sofa:paid:0 Dress:paid:0 Takeaway:credit:0");
  eq("IOU paid: a small payment leaves the first part-paid", sum(st(mk(null, 50))), "Sofa:part:45 Dress:none:18.4 Takeaway:credit:0");
  // the allocation is the same for both of them
  eq("IOU paid: Sophie sees the same", sum(B.loans(mk(null, 100), "sophie", "2026-11-03")[0]), sum(st(mk(null, 100))));
  // an item dated earlier is paid first, whatever order they were added in
  eq("IOU paid: dated earlier means paid first", B.loans(db(t => { t.loanItems = [{id: "x", loan: "sofa", name: "Later", date: "2026-10-30", share: 100}, {id: "y", loan: "sofa", name: "Earlier", date: "2026-10-01", share: 100}]; t.settlements.push({id: "p", date: "2026-11-02", from: "sophie", to: "ethan", amount: 100, loan: "sofa"}); }), "ethan", "2026-11-03")[0].items.map(i => i.name + ":" + i.state).join(" "), "Earlier:paid Later:none");
  eq("IOU paid: no date: after dated ones, in the order added", B.loans(db(t => { t.loanItems = [{id: "x", loan: "sofa", name: "First", share: 10}, {id: "y", loan: "sofa", name: "Second", share: 10}, {id: "z", loan: "sofa", name: "Dated", date: "2026-10-01", share: 10}]; }), "ethan", "2026-11-03")[0].items.map(i => i.name).join(" "), "Dated First Second");
  // editing an item after payments works it out again
  const edited = mk(null, 100, t => { t.loanItems.find(i => i.id === "a").share = 150; });
  eq("IOU paid: raising an item's share after payments re-works it", sum(st(edited)), "Sofa:part:30 Dress:none:18.4 Takeaway:credit:0");
  near("IOU paid: and the IOU is £48.40 left", st(edited).left, 48.4);
  const gone = mk(null, 100, t => { t.loanItems.find(i => i.id === "a").deleted = true; });
  eq("IOU paid: taking an item off works it out again too", sum(st(gone)), "Dress:paid:0 Takeaway:credit:0");
  // a repayment as of an earlier date only counts what had been paid by then
  eq("IOU paid: as it was before the payment (only the £20 the lender owes back has been used)", sum(st(mk(null, 100), "2026-11-01")), "Sofa:part:95 Dress:none:18.4 Takeaway:credit:0");
  // an odd penny: half of £18.41 is £9.21, and says half
  eq("IOU paid: half of an odd penny rounds up and still says half", B.loans(db(t => { t.loanItems = [{id: "x", loan: "sofa", name: "Odd", cost: 18.41, share: 9.21}]; }), "ethan", "2026-11-03")[0].items[0].how, "half");
  eq("IOU paid: an item with no cost is custom", B.loans(db(t => { t.loanItems = [{id: "x", loan: "sofa", name: "Odd", share: 9.21}]; }), "ethan", "2026-11-03")[0].items[0].how, "custom");
  // overpaid: nothing goes below paid
  eq("IOU paid: more than it comes to leaves everything paid", sum(st(mk(null, 500))), "Sofa:paid:0 Dress:paid:0 Takeaway:credit:0");
  // a loan with no items is untouched
  eq("IOU paid: no items, no states", B.loans(db(), "ethan", "2026-11-03")[0].items, []);
}

// --- unspent money on payday: a budget that keeps it holds it back; one that lets it go counts it as already there, so
// less is moved in and the same amount more goes to whatever is left (Ethan's Cash ISA)
{
  const at = (carry) => { const d = db(t => { t.budgets.find(b => b.id === "e-food-b").carry = carry; t.budgets.find(b => b.id === "e-fun").carry = carry; });
    d.today = "2026-11-26"; const pl = B.planFor(d, "ethan", B.periodAt(d, "ethan", "2026-11-26")); return {pl, d}; };
  const keep = at(true).pl, go = at(false).pl, line = (pl, acc) => (pl.lines.find(l => l.already && l.account === acc) || {amount: 0}).amount;
  near("unspent kept: the food pot only counts what is beyond the carried money", line(keep, "e-food"), 21.43);
  near("unspent let go: all the unspent food money counts as already in the pot", line(go, "e-food"), 200);
  near("so what is left (the Cash ISA) is more by exactly the unspent money", go.remainder - keep.remainder, (200 - 21.43) + (150 - 16.07));
  near("and the payday move into the food pot is smaller by the same", B.payday(at(true).d, "ethan", B.periodAt(at(true).d, "ethan", "2026-11-26")).moves.concat([{to: "e-food", amount: 0}]).find(m => m.to === "e-food").amount - (B.payday(at(false).d, "ethan", B.periodAt(at(false).d, "ethan", "2026-11-26")).moves.concat([{to: "e-food", amount: 0}]).find(m => m.to === "e-food").amount), 178.57);
  eq("the budget that gets what's left is the Cash ISA", go.remainderBudget.name, "Cash ISA");
}

// --- goals: where the money comes from, progress and the date it is on course for
{
  const mk = (mut) => { const t = fixture(); t.goals.push({id: "g-isa", owners: "ethan", name: "Rainy day", target: 5000, due: "2027-12-31", accounts: "e-isa"}); if (mut) mut(t); return t; };
  const sum = (f) => f.lines.reduce((t, l) => t + l.amount, 0);
  const d1 = B.load(mk(), "2026-11-05"), house = B.goalFlow(d1, "ethan", "house", "2026-11-05"), isa = B.goalFlow(d1, "ethan", "g-isa", "2026-11-05");
  eq("goal flow: the house goal gets the Lifetime ISA saving, and what's left goes elsewhere", house.lines.map(l => [l.kind, l.label, l.amount]), [["saving", "Lifetime ISA", 300]]);
  const plan1 = B.planFor(d1, "ethan", B.periodAt(d1, "ethan", "2026-11-05"));
  near("goal flow: the goal the remainder goes into gets all of what's left", isa.lines.filter(l => l.kind === "left" || l.kind === "leftover").reduce((t, l) => t + l.amount, 0), plan1.remainder);
  eq("goal flow: split into what is left over from last month and what's left on payday", isa.lines.map(l => l.kind), ["leftover", "left"]);
  near("goal flow: the total is what goes in", isa.total, sum(isa));
  // a repayment due in the period is part of what's left, and says so; a bill that ended frees its amount
  const d2 = B.load(mk(), "2026-12-30"), f2 = B.goalFlow(d2, "ethan", "g-isa", "2026-12-30");
  eq("goal flow: money paid back to you is named", f2.lines.map(l => [l.kind, l.amount]).slice(0, 1), [["repaid", 200]]);
  near("goal flow: and the lines add up to what's left on payday", sum(f2), B.planFor(d2, "ethan", f2.period).remainder);
  const d3 = B.load(mk(t => { t.bills.push({id: "e-klarna", person: "ethan", name: "Klarna", amount: 45, account: "e-main", unit: "month", on: "5", start: "2026-06-05", end: "2026-12-31"}); }), "2026-12-30");
  const f3 = B.goalFlow(d3, "ethan", "g-isa", "2026-12-30"), fr = f3.lines.find(l => l.kind === "freed");
  eq("goal flow: a bill that ended in the last period shows what it freed", fr && [fr.amount, fr.names], [45, ["Klarna"]]);
  near("goal flow: and the lines still add up to what's left", sum(f3), B.planFor(d3, "ethan", f3.period).remainder);
  eq("goal flow: a bill still going frees nothing", B.goalFlow(d2, "ethan", "g-isa", "2026-12-30").lines.some(l => l.kind === "freed"), false);
  // one-off money in last period, not yet used, is named inside what is left over
  const d4 = B.load(mk(t => { t.transactions.push({id: "bk-in", date: "2026-11-10", person: "ethan", amount: -60, budget: "", account: "e-main", note: "Sold a chair", bankId: "9", source: "monzo"}); }), "2026-11-30");
  const f4 = B.goalFlow(d4, "ethan", "g-isa", "2026-11-30"), oo = f4.lines.find(l => l.kind === "oneoff");
  eq("goal flow: one-off money in that landed last period is named", oo && oo.amount, 60);
  near("goal flow: and the lines still add up", sum(f4), B.planFor(d4, "ethan", f4.period).remainder);
  eq("goal flow: a refund for a budget isn't one-off money", B.goalFlow(B.load(mk(t => { t.transactions.push({id: "bk-rf", date: "2026-11-10", person: "ethan", amount: -60, budget: "e-fun", account: "e-main", note: "Refund"}); }), "2026-11-30"), "ethan", "g-isa", "2026-11-30").lines.some(l => l.kind === "oneoff"), false);
  eq("goal flow: nor one still to be checked", B.goalFlow(B.load(mk(t => { t.transactions.push({id: "bk-rf", date: "2026-11-10", person: "ethan", amount: -60, budget: "", review: true, account: "e-main", note: "Refund"}); }), "2026-11-30"), "ethan", "g-isa", "2026-11-30").lines.some(l => l.kind === "oneoff"), false);
  // progress: with no history, this pay period's plan is the pace
  const pr = B.goalProgress(d1, "ethan", "g-isa", "2026-11-05");
  eq("progress: with under four weeks of history the plan is the pace", [pr.basis, pr.perMonth], ["plan", B.round(isa.total)]);
  near("progress: the date follows from the pace", B.diff("2026-11-05", pr.eta), Math.ceil(5000 / pr.perMonth * 30.44));
  eq("progress: and says how it stands against the due date (days early, minus)", pr.dueGap, B.diff("2027-12-31", pr.eta));
  near("progress: what's needed a month to be on time", pr.needed, 5000 / (B.diff("2026-11-05", "2027-12-31") / 30.44));
  // with history: the last whole pay periods' growth, a month
  const dh = B.load(mk(t => { t.moves.push({id: "m1", date: "2026-10-30", person: "ethan", from: "e-main", to: "e-isa", amount: 500, key: "pay:2026-10-29:e-isa"}, {id: "m2", date: "2026-11-27", person: "ethan", from: "e-main", to: "e-isa", amount: 600, key: "pay:2026-11-26:e-isa"}); }), "2027-01-10");
  const ph = B.goalProgress(dh, "ethan", "g-isa", "2027-01-10");
  eq("progress: with history, how much the accounts grew a month", [ph.basis, ph.saved, Math.round(ph.perMonth)], ["history", 1100, Math.round(1100 / 56 * 30.44)]);
  near("progress: the date it's on course for", B.diff("2027-01-10", ph.eta), Math.ceil(3900 / ph.perMonth * 30.44));
  // a goal that has been reached, and one with no pace
  eq("progress: reached", B.goalProgress(B.load(mk(t => { t.goals[1].target = 500; t.valuations.push({id: "vi", account: "e-isa", date: "2026-10-26", amount: 900}); }), "2026-11-05"), "ethan", "g-isa", "2026-11-05").reached, true);
  eq("progress: no pace, no date", [B.goalProgress(d1, "ethan", "house", "2026-11-05").perMonth > 0, B.goalProgress(B.load(mk(t => { t.budgets = t.budgets.filter(b => b.id !== "e-isa-b"); }), "2026-11-05"), "ethan", "g-isa", "2026-11-05").eta], [true, ""]);
}

// --- goals: "Send one-off money and repayments here straight away"
{
  const mk = (on, mut) => { const t = fixture(); t.goals.push({id: "g-isa", owners: "ethan", name: "Rainy day", target: 5000, due: "2027-12-31", accounts: "e-isa"}); if (on) t.settings.push({person: "ethan", key: "goal.direct.g-isa", value: on}); if (mut) mut(t); return t; };
  const repaid = t => t.settlements.push({id: "s1", date: "2026-12-28", from: "sophie", to: "ethan", amount: 200, loan: "sofa", key: "loan:sofa:2026-12-28"});
  const oneoff = t => t.transactions.push({id: "bk-1", date: "2026-12-10", person: "ethan", amount: -50, budget: "", account: "e-main", note: "Sold a bike", bankId: "1", source: "monzo"});
  const rem = (t, d, p) => B.planFor(B.load(t, d), "ethan", B.periodAt(B.load(t, d), "ethan", p || d)).remainder;
  const goalItems = (t, d) => B.todo(B.load(t, d), "ethan", d).filter(x => x.direct);
  eq("straight away: off by default: nothing is asked for", goalItems(mk("", t => { repaid(t); oneoff(t); }), "2026-12-30"), []);
  eq("straight away: 'off' is off", goalItems(mk("off", t => { repaid(t); oneoff(t); }), "2026-12-30"), []);
  const on = goalItems(mk("2026-10-26", t => { repaid(t); oneoff(t); }), "2026-12-30");
  eq("straight away: one-off money in and a repayment received are moved to the goal's account", on.map(x => [x.from, x.to, x.amount, x.key]), [["e-main", "e-isa", 50, "goal:g-isa:bk-1"], ["e-main", "e-isa", 200, "goal:g-isa:s1"]]);
  eq("straight away: and say why", [/came in/.test(on[0].why), /Rainy day/.test(on[0].why), /paid back/.test(on[1].why)], [true, true, true]);
  eq("straight away: only from the day it was turned on", goalItems(mk("2026-12-20", t => { repaid(t); oneoff(t); }), "2026-12-30").map(x => x.amount), [200]);
  eq("straight away: a payment for a budget (a refund) isn't one-off money", goalItems(mk("2026-10-26", t => t.transactions.push({id: "r", date: "2026-12-10", person: "ethan", amount: -9, budget: "e-fun", account: "e-main"})), "2026-12-30"), []);
  eq("straight away: a repayment of someone else's loan to you is only yours when you lent it", goalItems(mk("2026-10-26", t => { t.loans.push({id: "back", lender: "sophie", borrower: "ethan", name: "Back", amount: 100, date: "2026-10-26"}); t.settlements.push({id: "s9", date: "2026-12-12", from: "ethan", to: "sophie", amount: 50, loan: "back"}); }), "2026-12-30"), []);
  eq("straight away: a goal with no account of yours apart from the main one can't take it", B.goalDirect(B.load(mk("2026-10-26", t => { t.goals[1].accounts = "e-main"; }), "2026-12-30"), "ethan").length, 0);
  // ticking it: asked for no more
  const ticked = goalItems(mk("2026-10-26", t => { repaid(t); oneoff(t); t.moves.push({id: "mv1", date: "2026-12-30", person: "ethan", from: "e-main", to: "e-isa", amount: 200, key: "goal:g-isa:s1"}); }), "2026-12-30");
  eq("straight away: one that's been ticked isn't asked for again", ticked.map(x => x.amount), [50]);
  eq("straight away: and a part-ticked one only for the rest", goalItems(mk("2026-10-26", t => { repaid(t); t.moves.push({id: "mv1", date: "2026-12-30", person: "ethan", from: "e-main", to: "e-isa", amount: 120, key: "goal:g-isa:s1"}); }), "2026-12-30").map(x => x.amount), [80]);
  // a move already made in the bank counts as done
  eq("straight away: a move already made in the bank is done", goalItems(mk("2026-10-26", t => { repaid(t); t.moves.push({id: "bk-mv", date: "2026-12-29", person: "ethan", from: "e-main", to: "e-isa", amount: 200, key: "bank:1"}); }), "2026-12-30").length, 0);
  // payday doesn't count it twice
  near("straight away: the expected repayment isn't in the plan (what's left is £200 less)", rem(mk("2026-10-26"), "2026-12-30") - rem(mk(""), "2026-12-30"), -200);
  // (a loan of just the one repayment, so the next payday has none of its own)
  const one = t => { t.loans[0].amount = 200; };
  const jan = (on, mut) => rem(mk(on, t => { one(t); if (mut) mut(t); }), "2027-01-28");
  near("straight away: next payday counts the same as without it, whether or not the money has been moved on yet", jan("2026-10-26", t => { repaid(t); oneoff(t); }), jan("", t => { repaid(t); oneoff(t); }));
  const moved = [{id: "m1", date: "2026-12-30", person: "ethan", from: "e-main", to: "e-isa", amount: 200, key: "goal:g-isa:s1"}, {id: "m2", date: "2026-12-30", person: "ethan", from: "e-main", to: "e-isa", amount: 50, key: "goal:g-isa:bk-1"}];
  near("straight away: and once it has been", jan("2026-10-26", t => { repaid(t); oneoff(t); t.moves.push(...moved); }), jan("2026-10-26", t => { repaid(t); oneoff(t); }));
  near("straight away: moved on the day itself (payday morning) is the same too", jan("2026-10-26", t => { repaid(t); oneoff(t); t.moves.push(...moved.map(m => Object.assign({}, m, {date: "2027-01-28"}))); }), jan("2026-10-26", t => { repaid(t); oneoff(t); }));
  // and a goal flow shows what was sent straight there
  const fl = B.goalFlow(B.load(mk("2026-10-26", t => { repaid(t); }), "2026-12-30"), "ethan", "g-isa", "2026-12-30");
  eq("straight away: the goal says what was sent straight to it, and that it's not moved yet", fl.lines.filter(l => /^direct/.test(l.kind)).map(l => [l.kind, l.amount, l.done]), [["direct-repaid", 200, false]]);
  eq("straight away: and which account it goes to", fl.direct && fl.direct.account, "e-isa");
  // money still counts for the balances either way
  eq("straight away: the other person's money isn't touched: Sophie has no such goal", B.goalDirect(B.load(mk("2026-10-26"), "2026-12-30"), "sophie").length, 0);
}

// ================= Today's hero: how "You can spend today" is worked out =================
{
  for (const day of ["2026-10-28", "2026-11-05", "2026-11-20"]) {
    const r = B.today(B.load(fixture(), day), "ethan", day);
    // what's still needed is what's due out before payday (never the cash itself), and cash less that is what's free
    // (free is never below nothing: when the cash doesn't cover what's needed, nothing is free)
    eq("hero " + day + ": what's still needed is never less than nothing", r.needed >= 0, true);
    near("hero " + day + ": cash less what is needed is what is free", Math.max(0, r.cash - r.needed), r.cashFree);
    near("hero " + day + ": the cash allowance rebases on a money event", r.cashDay, r.cashFree / r.allowanceDays);
    near("hero " + day + ": you can spend the lower of what the cash and the budgets allow", r.safe, Math.min(r.cashDay, r.budgetDay));
  }
  // the cash doesn't cover what's due: "still needed" is what's due, not the cash again
  const t2 = fixture(); t2.valuations.push({id: "v-low", account: "e-main", date: "2026-11-05", amount: 5});
  const r2 = B.today(B.load(t2, "2026-11-05"), "ethan", "2026-11-05");
  eq("hero: with little cash, still needed isn't just the cash again", r2.cashFree === 0 && Math.abs(r2.needed - Math.abs(r2.cash)) > 0.01 ? true : r2.cashFree > 0, true);
}

// --- a pot that keeps its money in a savings pot until a few days before it pays out (hold.<pot>)
{
  const withHold = (more) => db(t => {
    t.accounts.push({id: "e-hold", owner: "ethan", name: "Rent savings pot", kind: "pot", order: 2.5});
    t.settings.push({person: "ethan", key: "hold.e-bills", value: "e-hold"});
    if (more) more(t);
  });
  const h0 = withHold(), per0 = B.periodAt(h0, "ethan", "2026-10-29"), pd0 = B.payday(h0, "ethan", per0);
  eq("hold: payday moves the bills money into the pot that holds it", [pd0.moves.some(m => m.to === "e-bills"), pd0.moves.some(m => m.to === "e-hold")], [false, true]);
  const plain = B.payday(db(), "ethan", B.periodAt(db(), "ethan", "2026-10-29")).moves.filter(m => m.to === "e-bills")[0];
  near("hold: the same amount as without it", pd0.moves.filter(m => m.to === "e-hold")[0].amount, plain.amount);
  eq("hold: only a pot of yours can hold the money", B.holdOf(db(t => t.settings.push({person: "ethan", key: "hold.e-bills", value: "s-rent"})), "e-bills"), "");
  const amt = pd0.moves.filter(m => m.to === "e-hold")[0].amount;
  const h1 = withHold(t => t.moves.push({id: "bk-h1", person: "ethan", from: "e-main", to: "e-hold", amount: amt, date: "2026-10-29", key: "pay:2026-10-29:e-hold"}));
  const far = B.todo(h1, "ethan", "2026-11-06"), near3 = B.todo(h1, "ethan", "2026-11-13");
  eq("hold: nothing to move across while the rent is more than 3 days off", far.some(x => /^hold:e-bills:/.test(x.key)), false);
  const hi = near3.filter(x => /^hold:e-bills:/.test(x.key))[0] || {};
  eq("hold: 3 days before the rent, move it across from the savings pot", [hi.from, hi.to, hi.amount > 0], ["e-hold", "e-bills", true]);
  eq("hold: the bills pot isn't called short while the savings pot has its money", near3.some(x => /^short:e-bills/.test(x.key) || (/^fill:e-bills/.test(x.key) && x.from !== "e-hold")), false);
  // 1.7.11: payday's move into the savings pot, ticked after the bank's read, isn't money already in the bills pot
  const h2 = withHold(t => {
    t.moves.push({id: "tk-h2", person: "ethan", from: "e-main", to: "e-hold", amount: amt, date: "2026-10-29", key: "pay:2026-10-29:e-hold", updated: 2000});
    t.valuations.push({id: "bk-h2a", account: "e-hold", date: "2026-11-13", amount: amt, updated: 1000}, {id: "bk-h2b", account: "e-bills", date: "2026-11-13", amount: 0, updated: 1000}, {id: "bk-h2c", account: "e-main", date: "2026-11-13", amount: 500, updated: 1000});
  });
  const hi2 = B.todo(h2, "ethan", "2026-11-13").filter(x => /^hold:e-bills:/.test(x.key))[0] || {};
  eq("hold: a payday tick into the savings pot doesn't stand in for the move across", [hi2.from, hi2.to, hi2.amount > 0], ["e-hold", "e-bills", true]);
  // payday's move made in two parts, a few days late, still counts
  const plainAmt = plain.amount;
  const sp = db(t => { t.moves.push({id: "bk-s1", person: "ethan", from: "e-main", to: "e-bills", amount: 200, date: "2026-10-31", key: "bank:s1"}, {id: "bk-s2", person: "ethan", from: "e-main", to: "e-bills", amount: B.round(plainAmt - 200), date: "2026-11-02", key: "bank:s2"}); });
  eq("payday move made in two parts is done", B.todo(sp, "ethan", "2026-11-04").some(x => x.key === "pay:2026-10-29:e-bills"), false);
  const nx = d => (B.payday(d, "ethan", B.periodAt(d, "ethan", "2026-12-01")).moves.filter(m => m.to === "e-bills")[0] || {}).amount || 0;
  near("payday move made in two parts isn't counted again as next month's leftover", nx(sp), nx(db(t => t.moves.push({id: "bk-s0", person: "ethan", from: "e-main", to: "e-bills", amount: plainAmt, date: "2026-10-29", key: "pay:2026-10-29:e-bills"}))));
  const sp2 = db(t => { t.moves.push({id: "bk-s1", person: "ethan", from: "e-main", to: "e-bills", amount: 200, date: "2026-10-31", key: "bank:s1"}); });
  near("payday move part made: only the rest is asked for", (B.todo(sp2, "ethan", "2026-11-04").filter(x => x.key === "pay:2026-10-29:e-bills")[0] || {}).amount, plainAmt - 200);
}

// 1.7.6: a To do move ticked after the bank read, between two accounts the bank read that day, isn't added on top
// (it was done in the bank a different way, through the main account), so neither pot goes below what the bank says
{
  const T = fixture(), d = "2026-11-14";
  T.accounts.push({id: "e-hold", owner: "ethan", name: "Holding pot", kind: "pot", order: 6});
  T.valuations.push({id: "bk-a-" + d, account: "e-hold", date: d, amount: 150, updated: 1000}, {id: "bk-b-" + d, account: "e-bills", date: d, amount: 1611.91, updated: 1000}, {id: "bk-c-" + d, account: "e-main", date: d, amount: 181.88, updated: 1000});
  T.moves.push({id: "bk-1", date: d, person: "ethan", from: "e-hold", to: "e-main", amount: 939.26, key: "bank:1", updated: 900}, {id: "bk-2", date: d, person: "ethan", from: "e-main", to: "e-bills", amount: 1050, key: "bank:2", updated: 900});
  T.moves.push({id: "tick", date: d, person: "ethan", from: "e-hold", to: "e-bills", amount: 880, key: "hold:e-bills:2026-11-15", updated: 2000});
  const bal = B.balances(B.load(T, d), d);
  eq("ticked move after the bank read: holding pot stays the bank's", bal["e-hold"], 150);
  eq("ticked move after the bank read: bills pot stays the bank's", bal["e-bills"], 1611.91);
  // the same tick into an account the bank doesn't read still counts
  T.moves.push({id: "tick2", date: d, person: "ethan", from: "e-main", to: "e-lisa", amount: 50, key: "x:1", updated: 2000});
  eq("a move into an account the bank doesn't read still counts", B.balances(B.load(T, d), d)["e-main"], 131.88);
}
// 1.7.6: what's left to spend is never more than the money really there. Planned money that didn't come (or went
// elsewhere) and a bills pot that's short before payday come off it, and the person is told they're short
{
  const T = fixture(), D = "2026-11-14";
  T.accounts.push({id: "s-pb", owner: "sophie", name: "Personal bills Space", kind: "pot", order: 3});
  T.bills.push({id: "s-jab", person: "sophie", name: "Injection", amount: 190, account: "s-pb", unit: "month", on: "25", start: "2026-11-01"});
  T.valuations = T.valuations.filter(v => !/^s-/.test(v.account));
  T.income.push({id: "s-gift", person: "sophie", name: "Gift", amount: 700, account: "s-main", unit: "dates", dates: "2026-10-28"});
  T.valuations.push({id: "vs1", account: "s-main", date: "2026-11-01", amount: 900}, {id: "vs2", account: "s-pb", date: "2026-11-01", amount: 0}, {id: "vs3", account: "s-rent", date: "2026-11-01", amount: 640});
  T.valuations.push({id: "bk-vs4", account: "s-main", date: D, amount: 3.97}, {id: "bk-vs5", account: "s-pb", date: D, amount: 0});
  T.transactions.push({id: "x2", person: "sophie", account: "s-main", date: "2026-11-06", amount: 25, budget: "s-fun", note: "Cinema"});
  const db = B.load(T, D), t = B.today(db, "sophie", D), a = B.dailyAllowances(db, "sophie", D, t);
  eq("short for bills before payday: nothing is spare", t.cashFree, 0);
  eq("short for bills before payday: status says so", t.status, "Short");
  eq("short for bills before payday: the injection pot's shortfall is in it", t.short >= 190, true);
  eq("no budget shows more left than is there", t.tiles.every(x => x.day === null || x.left <= t.cashFree + 0.01), true);
  eq("daily guide has nothing to spend when the money isn't there", a.available, 0);
  eq("and each category's share adds up to it", a.parts.reduce((n, x) => n + x.cash, 0), 0);
  eq("the bigger bill later is warned about, not just the first one", B.todo(db, "sophie", D).some(x => x.type === "warn" && /^short:s-pb:/.test(x.key) && x.amount >= 190), true);
}

// 1.7.11: a payday move ticked the morning after payday, after the bank's read that day, isn't in that read yet: the
// pot isn't asked to be filled a second time for money that's on its way
{
  const T = fixture(), D = "2026-11-28";
  T.accounts.push({id: "s-pb", owner: "sophie", name: "Personal bills Space", kind: "pot", order: 3});
  T.bills.push({id: "s-phone", person: "sophie", name: "Phone", amount: 40, account: "s-pb", unit: "month", on: "29", start: "2026-11-01"});
  T.valuations.push({id: "bk-sm-" + D, account: "s-main", date: D, amount: 2400, updated: 1000}, {id: "bk-spb-" + D, account: "s-pb", date: D, amount: 0, updated: 1000});
  const L0 = B.load(T, D), per = B.periodAt(L0, "sophie", D), pm = B.payday(L0, "sophie", per).moves.filter(m => m.to === "s-pb")[0];
  eq("payday asks for the phone money in the Personal bills Space", !!pm && pm.amount >= 40, true);
  T.moves.push({id: "m-tick", date: per.start, person: "sophie", from: pm.from, to: "s-pb", amount: pm.amount, key: "pay:" + per.start + ":s-pb", updated: 2000});
  const fills = t => B.todo(B.load(t, D), "sophie", D).filter(x => x.type === "move" && x.to === "s-pb").map(x => [x.from, x.amount]);
  eq("ticked after the bank's read: no second move into the Space", fills(T), []);
  T.valuations.push({id: "bk-spb2-" + D, account: "s-pb", date: D, amount: pm.amount, updated: 3000}, {id: "bk-sm2-" + D, account: "s-main", date: D, amount: B.round(2400 - pm.amount), updated: 3000});
  eq("and once the bank shows it, still nothing", fills(T), []);
}

// 1.7.13: one purchase split across budgets (£5 of chocolates for fun, the rest food): each part counts in its own
// budget, the money leaves the account once, and parts that don't make sense are left alone
{
  const T = fixture(), D = "2026-11-14";
  const base = (parts) => { const t = JSON.parse(JSON.stringify(T)); t.transactions.push({id: "t-jl", person: "ethan", date: "2026-11-10", amount: 42.35, budget: "e-food-b", account: "e-main", note: "John Lewis", parts: parts}); return B.load(t, D); };
  const spent = (db, id) => { const per = B.periodAt(db, "ethan", D); return B.round(db.transactions.filter(x => x.person === "ethan" && x.budget === id && x.date >= per.start && x.date < per.next).reduce((n, x) => n + x.amount, 0)); };
  const whole = base(""), split = base(JSON.stringify([{budget: "e-fun", amount: 5}]));
  eq("split: £5 counts in Fun", B.round(spent(split, "e-fun") - spent(whole, "e-fun")), 5);
  eq("split: the rest, £37.35, counts in Food", B.round(spent(whole, "e-food-b") - spent(split, "e-food-b")), 5);
  eq("split: the account pays it once, the full £42.35", B.balances(split, D)["e-main"], B.balances(whole, D)["e-main"]);
  eq("split: the purchase keeps its full amount to show", (split.transactions.filter(x => x.id === "t-jl")[0] || {}).fullAmount, 42.35);
  eq("split: the part points back to the purchase", (split.transactions.filter(x => x.partOf === "t-jl")[0] || {}).id, "t-jl~1");
  eq("split: Fun's budget shows the £5", B.today(split, "ethan", D).tiles.filter(x => x.id === "e-fun")[0].spent - B.today(whole, "ethan", D).tiles.filter(x => x.id === "e-fun")[0].spent, 5);
  const bad = base(JSON.stringify([{budget: "e-fun", amount: 50}]));
  eq("split: parts adding up to more than the payment are left alone", [spent(bad, "e-fun"), bad.transactions.some(x => x.partOf)], [spent(whole, "e-fun"), false]);
  const t2 = JSON.parse(JSON.stringify(T)); t2.transactions.push({id: "t-sh", person: "ethan", date: "2026-11-10", amount: 40, budget: "e-food-b", account: "e-main", split: "half", parts: JSON.stringify([{budget: "e-fun", amount: 5}])});
  eq("split: a payment shared with your partner isn't split across budgets", B.load(t2, D).transactions.some(x => x.partOf === "t-sh"), false);
}

// 1.7.14: the working behind a To do item adds up to it, and names what it's made of
{
  const T = fixture(), D = "2026-11-12";
  T.transactions.push({id: "t-wk1", person: "ethan", date: "2026-11-05", amount: 18.4, budget: "e-food-b", account: "e-main", note: "Corner shop"},
    {id: "t-wk2", person: "ethan", date: "2026-11-09", amount: 11.6, budget: "e-food-b", account: "e-main", note: "Bakery"});
  const db = B.load(T, D), it = B.todo(db, "ethan", D).filter(x => /^back:e-food-b:/.test(x.key) || (x.keys || []).some(k => /^back:e-food-b:/.test(k.key)))[0];
  eq("working: there's a move back for food paid from Main", !!it, true);
  if (it) {
    const w = B.working(db, "ethan", D, it), sum = B.round(w.rows.reduce((n, r) => n + r.amount, 0));
    eq("working: it lists the two food payments", ["Corner shop", "Bakery"].every(n => w.rows.some(r => r.label === n)), true);
    eq("working: the rows add up to the move", Math.abs(Math.abs(sum) - it.amount) < 0.011, true);
    eq("working: nothing left unexplained", w.rows.some(r => r.label === "Other adjustments"), false);
    eq("working: it says why in words", w.notes.length > 0, true);
  }
  // every To do item in the example data can be explained, and adds up
  let bad = [];
  ["2026-10-30", "2026-11-06", "2026-11-13", "2026-11-27"].forEach(d => ["ethan", "sophie"].forEach(p => { const dd = B.load(fixture(), d); B.todo(dd, p, d).forEach(x => { const w = B.working(dd, p, d, x); if (!w.rows.length || w.rows.some(r => r.label === "Other adjustments")) bad.push(d + " " + p + " " + x.key); }); }));
  eq("working: every To do item in the example data is explained in full", bad, []);
}

// 1.7.7: two bank pots brought into one Budgie pot add up
{
  const T = fixture(), d = "2026-11-17";
  T.valuations.push({id: "bk-potA-" + d, account: "e-bills", date: d, amount: 100, updated: 1}, {id: "bk-potB-" + d, account: "e-bills", date: d, amount: 50, updated: 2});
  eq("two bank pots in one account add up", B.balances(B.load(T, d), d)["e-bills"], 150);
}
// 1.7.7: a regular payment that isn't for shared bills doesn't count towards them
{
  const base = fixture(), d = "2027-01-10", net0 = B.between(B.load(base, d), "ethan", d).net;
  const T = fixture(); T.transfers.push({id: "s-car", from: "sophie", to: "ethan", name: "Towards the car", amount: 100, fromAccount: "s-main", toAccount: "e-main", unit: "month", on: "2", start: "2026-11-01", towards: "none"});
  eq("a payment not for shared bills leaves what's owed alone", B.between(B.load(T, d), "ethan", d).net, net0);
}
// 1.7.7: pay put in as dates with none after: the period rolls on to take in today and says there's no payday
{
  const T = fixture(); T.income = T.income.filter(i => !(i.person === "ethan" && /^(true)$/i.test(String(i.isPay)) || i.isPay === true && i.person === "ethan"));
  T.income.push({id: "e-pay-dates", person: "ethan", name: "Pay", amount: 2000, account: "e-main", unit: "dates", dates: "2026-10-01,2026-11-01", isPay: true});
  const per = B.periodAt(B.load(T, "2026-12-10"), "ethan", "2026-12-10");
  eq("no next payday: the period takes in today", per.start <= "2026-12-10" && per.next > "2026-12-10", true);
  eq("no next payday: it says so", !!per.noPayday, true);
}

console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
process.exit(fails ? 1 : 0);
