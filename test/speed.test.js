// Run with: node test/speed.test.js
// Speed with a big made-up household (two years of bank-fed payments, about 3 MB, test/bigfix.js), without any figure
// changing. Made-up data only.
const B = require("../engine.js"), fixture = require("./fixture.js"), bigfix = require("./bigfix.js");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
B.byBalance(true);

// 1. A bill's receipt (a payment logged as that bill's, for one date) is found from one list per load, not by going through
// every payment for each date of each bill: the first receipt for a date is the one whose account the bill comes from,
// and a payment that names someone else's bill isn't a receipt
{
  const t = fixture();
  t.transactions.push({id: "rc1", date: "2026-12-06", person: "ethan", amount: 20, budget: "", account: "e-main", billId: "e-phone", billDate: "2026-12-05", note: "Phone"});
  t.transactions.push({id: "rc2", date: "2026-12-07", person: "ethan", amount: 20, budget: "", account: "e-car", billId: "e-phone", billDate: "2026-12-05", note: "Phone again"});
  t.transactions.push({id: "rc3", date: "2026-11-05", person: "sophie", amount: 20, budget: "", account: "s-main", billId: "e-phone", billDate: "2026-11-05", note: "Not hers"});
  const a = B.balances(B.load(t, "2026-12-10"), "2026-12-10"), z = B.balances(B.load(fixture(), "2026-12-10"), "2026-12-10");
  ok("receipt: the bill comes out of the first receipt's account", Math.abs(a["e-main"] - z["e-main"] + 20) < 0.001 && Math.abs(a["e-bills"] - z["e-bills"] - 20) < 0.001, {main: a["e-main"] - z["e-main"], bills: a["e-bills"] - z["e-bills"]});
  ok("receipt: the second receipt for the same date takes nothing", Math.abs(a["e-car"] - z["e-car"]) < 0.001, a["e-car"] - z["e-car"]);
  ok("receipt: a payment naming someone else's bill is an ordinary payment", Math.abs(a["s-main"] - z["s-main"] + 20) < 0.001, a["s-main"] - z["s-main"]);
}

// 2. The big household: Today, the pot check and the partner summary stay quick (generous limits: a slow phone is about
// four times slower than this)
{
  const t = bigfix(), size = JSON.stringify(t).length;
  ok("big household: about 3 MB", size > 2.5e6 && size < 4e6, size);
  let s = Date.now(); const db = B.load(t, "2026-12-28"); const load = Date.now() - s;
  s = Date.now(); const v = B.today(db, "ethan", "2026-12-28"); B.potCheck(db, "ethan", "2026-12-28"); const today = Date.now() - s;
  s = Date.now(); B.summary(B.load(t, "2026-12-28"), "sophie", "2026-12-28"); const summary = Date.now() - s;
  console.log("big household: " + t.transactions.length + " payments, " + t.valuations.length + " balances · load " + load + " ms · Today and pot check " + today + " ms · partner summary " + summary + " ms");
  ok("big household: Today works", v && typeof v.safe === "number" && isFinite(v.safe), v && v.safe);
  ok("big household: Today and the pot check in under 3 seconds", today < 3000, today);
  ok("big household: the partner summary in under 3 seconds", summary < 3000, summary);
}

// The sheet's side, with the big household in a stand-in sheet
const makeEnv = require("./fake-gas.js");
const bigSheet = () => {
  const env = makeEnv(), c = env.ctx; c.setup();
  const fx = bigfix();
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  return env;
};
const syncAs = (env, who, body) => { env.ctx.CACHE_ = {}; return JSON.parse(env.ctx.handle_(Object.assign({key: env.props["KEY_" + who], ops: []}, body)).text); };

// 3. Each date in the tabs is turned into words once per sync, not once per cell (each was a call to Google's Utilities)
{
  const env = bigSheet(), c = env.ctx, uf = c.Utilities.formatDate; let calls = 0;
  c.Utilities.formatDate = function () { calls++; return uf.apply(this, arguments); };
  c.DATE_OUT_ = Object.create(null);   // (a new run of the script, as each request to the sheet is)
  const j = syncAs(env, "ethan", {since: 0, full: true});
  let cells = 0; Object.keys(env.sheets).forEach(t => env.sheets[t]._s.cells.forEach(r => (r || []).forEach(v => { if (v instanceof Date) cells++; })));
  ok("dates: a full sync works", j.ok && j.count > 9000, {ok: j.ok, count: j.count, error: j.error});
  ok("dates: one call per day, not per cell (" + calls + " calls for " + cells + " date cells)", cells > 10000 && calls < 1000, {calls, cells});
  ok("dates: read the same as before", j.rows.transactions.every(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date)) && j.rows.valuations.some(v => v.date === "2026-12-28"), j.rows.transactions[0]);
}

// 4. A sync works the tabs out with the engine at most once (the partner summary and the IOU items' refunds share it),
// and not at all when nothing has changed since it was last worked out. What's kept is thrown away when any row changes,
// is added, or is deleted by hand in the sheet (which changes no row's time)
{
  const env = makeEnv(), c = env.ctx; c.setup();
  const fx = fixture(), day = "2026-12-28";
  fx.transactions.push({id: "sp-buy", person: "ethan", date: "2026-12-01", amount: 80, account: "e-main", budget: "e-fun", loanItem: "sp-item", iouShare: 40, updated: 1000, by: "ethan"});
  fx.transactions.push({id: "sp-refund", person: "ethan", date: "2026-12-05", amount: -20, account: "e-main", budget: "e-fun", refundOf: "sp-buy", updated: 1001, by: "ethan"});
  fx.loans.push({id: "sp-iou", lender: "ethan", borrower: "sophie", name: "Shared things", amount: 40, date: "2026-12-01", updated: 1000});
  fx.loanItems = [{id: "sp-item", loan: "sp-iou", name: "A made-up lamp", cost: 80, share: 40, updated: 1000}];
  fx.transactions.push({id: "sp-s1", person: "sophie", date: "2026-12-27", amount: 31.5, account: "s-main", budget: "s-food", note: "Market", updated: 1002, by: "sophie"});
  fx.transactions.push({id: "sp-s2", person: "sophie", date: "2026-12-27", amount: 2, account: "s-main", budget: "s-food", note: "Later", updated: 5000, by: "sophie"});
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  const lf = c.Budgie.load; let loads = 0; c.Budgie.load = function () { loads++; return lf.apply(this, arguments); };
  const fresh = () => { c.CACHE_ = {}; const db = lf(c.allTables_(), c.Utilities.formatDate(new Date(), "Europe/London", "yyyy-MM-dd")); return db.loanItems[0].originalShare - db.loanItems[0].share; };
  loads = 0; let j = syncAs(env, "ethan", {since: 0, full: true});
  ok("once: a full sync works the tabs out once", j.ok && loads === 1, {loads, error: j.error});
  const credit = (j.rows.loanItems.find(x => x.id === "sp-item") || {}).refundCredit, spent = JSON.stringify(j.partnerSummary);
  ok("once: the IOU item's refund is the engine's", credit === 10 && Math.abs(credit - fresh()) < 0.001, {credit, fresh: fresh()});
  loads = 0; j = syncAs(env, "ethan", {since: j.now});
  ok("once: nothing changed, nothing worked out", j.ok && loads === 0, loads);
  ok("once: the kept refund and summary are the same", (j.rows.loanItems.find(x => x.id === "sp-item") || {}).refundCredit === 10 && JSON.stringify(j.partnerSummary) === spent);
  loads = 0; j = syncAs(env, "ethan", {since: j.now, ops: [{op: "put", table: "transactions", row: {id: "sp-e1", date: "2026-12-27", person: "ethan", amount: 4.5, budget: "e-fun", account: "e-main", note: "Made up"}}]});
  ok("once: a change is worked out once, for both", j.ok && j.applied.length === 1 && loads === 1, {loads, rej: j.rejected});
  // a row of Sophie's deleted by hand in the sheet (not the newest row): Ethan's view of her month follows
  const sh = env.sheets.transactions._s, idc = sh.cells[0].indexOf("id"), at = sh.cells.findIndex(r => r[idc] === "sp-s1");
  sh.cells.splice(at, 1);
  loads = 0; const j2 = syncAs(env, "ethan", {since: j.now});
  ok("once: a row deleted by hand changes the partner summary", j2.ok && loads === 1 && JSON.stringify(j2.partnerSummary) !== JSON.stringify(j.partnerSummary), {loads, before: j.partnerSummary && j.partnerSummary.tiles, after: j2.partnerSummary && j2.partnerSummary.tiles});
}

console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " passed");
process.exit(fails ? 1 : 0);
