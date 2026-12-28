// Round 4 sweep 2: a tab or a heading the sheet needs, renamed or deleted by hand. Budgie stops (nothing read or written),
// says what to put back, and carries on once it's put right, with nothing lost or counted twice.
// Run with: node test/r4s2-layout.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
function setup() {
  const env = makeEnv(), c = env.ctx;
  c.MailApp = {sendEmail: () => { env.mailed = (env.mailed || 0) + 1; }, getRemainingDailyQuota: () => 100};
  ["BankFeeds.gs", "Extras.gs"].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script", f), "utf8"), c, {filename: f}));
  c.setup(); const fx = fixture();
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); };
  const kE = env.props.KEY_ethan;
  call({key: kE, ops: [1, 2, 3, 4].map(i => ({op: "put", table: "transactions", row: {id: "tx" + i, date: "2026-11-0" + i, person: "ethan", amount: 10 * i, budget: "e-food-b", account: "e-main", note: "Shop " + i}}))});
  return {env, c, call, kE, kS: env.props.KEY_sophie};
}
const heads = (env, t) => env.sheets[t]._s.cells[0];
const newPay = {op: "put", table: "transactions", row: {id: "tx-new", date: "2026-11-05", person: "ethan", amount: 7, budget: "e-food-b", account: "e-main", note: "New"}};

// 1. the amount heading renamed by hand
{
  const {env, c, call, kE, kS} = setup(), h = heads(env, "transactions"), w = h.length;
  h[h.indexOf("amount")] = "Amount";
  const r = call({key: kE, ops: [newPay]});
  ok("RENAME: the sync stops, rather than sending every payment as £0", r.ok === false && !r.rows, r);
  ok("RENAME: it says plainly that nothing was saved, and what to change back", /nothing was saved or changed/.test(r.error) && /Your changes wait on this phone/.test(r.error) && /The transactions tab has no \u201camount\u201d heading in row 1\. Its heading reads \u201cAmount\u201d: change it back to \u201camount\u201d/.test(r.error), r.error);
  ok("RENAME: Home's Needs you gets it too", Array.isArray(r.sheetIssues) && r.sheetIssues.length === 1 && /change it back/.test(r.sheetIssues[0].text), r.sheetIssues);
  ok("RENAME: the phone's change isn't saved", !env.sheets.transactions._s.cells.some(x => x[0] === "tx-new"));
  ok("RENAME: no second amount column is added", heads(env, "transactions").length === w && heads(env, "transactions").indexOf("amount") < 0, heads(env, "transactions"));
  ok("RENAME: the other one of you is told too", /change it back/.test(call({key: kS}).error || ""));
  // the bank feed waits, and says why
  c.CACHE_ = {}; let threw = null; try { c.bankApply_("ethan", {provider: "monzo", accounts: [{extId: "acc_1", kind: "main", balance: 100}], txns: [{id: "tx_b1", acc: "acc_1", date: "2026-11-05", amount: 12, name: "Shop"}]}, "", null); } catch (e) { threw = e; }
  ok("RENAME: the bank feed writes nothing", threw && threw.bank === "sheet" && /needs putting right first/.test(threw.message) && !env.sheets.transactions._s.cells.some(x => /tx_b1/.test(x.join("|"))) && !env.sheets.valuations._s.cells.some(x => /^bk-/.test(String(x[0]))), threw && threw.message);
  // no email or budget tab is worked out from it
  env.mailed = 0; c.CACHE_ = {}; c.exSendSunday_("2026-11-08"); c.exSendPots_("2026-11-08");
  ok("RENAME: no email goes, and the log says why", !env.mailed && env.logs.some(l => /No Sunday email sent: your Google Sheet needs putting right first/.test(l)));
  const before = env.sheets["Ethan budget"] ? JSON.stringify(env.sheets["Ethan budget"]._s.cells) : "";
  c.refreshBudgetTabs();
  ok("RENAME: the budget tabs are left as they were", (env.sheets["Ethan budget"] ? JSON.stringify(env.sheets["Ethan budget"]._s.cells) : "") === before && env.logs.some(l => /budget tabs weren't updated/.test(l)));
  // put right: the change the phone kept is saved once, and every payment counts again
  h[h.indexOf("Amount")] = "amount";
  const r2 = call({key: kE, ops: [newPay]});
  ok("RENAME: put back, the phone's change is saved", r2.ok && r2.applied.length === 1 && !(r2.sheetIssues || []).length, r2.error);
  const amts = r2.rows.transactions.filter(x => /^tx/.test(x.id)).map(x => +x.amount).sort((a, b) => a - b);
  ok("RENAME: every payment has its amount", JSON.stringify(amts) === JSON.stringify([7, 10, 20, 30, 40]), amts);
}
// 2. a heading deleted (the cell cleared), and a whole column deleted
{
  const {env, call, kE} = setup(), h = heads(env, "transactions");
  h[h.indexOf("deleted")] = "";
  const r = call({key: kE});
  ok("BLANK: a cleared heading stops the sync and says what to put back", r.ok === false && /no \u201cdeleted\u201d heading in row 1\. Put \u201cdeleted\u201d back as the heading of its column/.test(r.error), r.error);
}
{
  const {env, call, kE} = setup(), sh = env.sheets.transactions._s, i = sh.cells[0].indexOf("date");
  sh.cells = sh.cells.map(x => x.filter((_, j) => j !== i));
  ok("COLUMN: a deleted column says Undo or Version history brings it back", /Edit > Undo, or File > Version history, brings back a column deleted by mistake/.test(call({key: kE}).error || ""));
}
// 3. a tab deleted: phones keep their copy (it isn't sent as empty, so they don't drop every payment)
{
  const {env, c, call, kE} = setup();
  const s0 = call({key: kE}); delete env.sheets.transactions;
  const r = call({key: kE, since: s0.now});
  ok("TAB: a deleted tab stops the sync", r.ok === false && /The transactions tab is missing from your Google Sheet\. Put it back with File > Version history/.test(r.error), r.error);
  ok("TAB: and isn't made again, empty, by a phone's change", !env.sheets.transactions && call({key: kE, ops: [newPay]}).ok === false && !env.sheets.transactions);
  ok("TAB: phones aren't told to fetch everything again (and drop what they have)", !env.props.HIDDEN_ROWS_DROPPED);
}
// 4. a heading there twice
{
  const {env, call, kE} = setup(), h = heads(env, "transactions"); h.push("amount");
  ok("TWICE: a heading there twice says which columns", /has 2 columns headed \u201camount\u201d \(columns D and [A-Z]+\)/.test(call({key: kE}).error || ""), call({key: kE}).error);
}
// 5. a new version of Budgie (a schema change) never adds an empty column beside a renamed one
{
  const {env, c, call, kE} = setup(), h = heads(env, "transactions"), w = h.length;
  h[h.indexOf("amount")] = " Amount"; c.CACHE_ = {}; c.setMeta_("schemaVersion", 1); c.CACHE_ = {};
  const r = call({key: kE});
  ok("UPDATE: no empty amount column beside \u201c Amount\u201d", heads(env, "transactions").length === w && r.ok === false && /Its heading reads \u201c Amount\u201d/.test(r.error), r.error);
}
// 6. renamed to something else, and an update then put an empty one back: every amount blank is said too
{
  const {env, c, call, kE} = setup(), h = heads(env, "transactions");
  h[h.indexOf("amount")] = "Price"; h.push("amount"); c.CACHE_ = {};
  const r = call({key: kE});
  ok("EMPTY: an amount column empty in every row stops the sync", r.ok === false && /The \u201camount\u201d column of the transactions tab is empty in every row/.test(r.error), r.error);
}
// 7. a sheet that's fine says nothing
{
  const {env, c, call, kE} = setup(), r = call({key: kE});
  ok("FINE: a sheet laid out as Budgie made it syncs as before", r.ok && !(r.sheetIssues || []).length);
  ok("CHECK: checkSheet says so in the log", c.checkSheet().length === 0 && /Nothing to put right/.test(env.logs[env.logs.length - 1]));
  heads(env, "transactions")[heads(env, "transactions").indexOf("amount")] = "Amount";
  ok("CHECK: and lists what would stop the sync, changing nothing", c.checkSheet().some(l => /^Stops syncing: The transactions tab has no \u201camount\u201d heading/.test(l)) && heads(env, "transactions").indexOf("Amount") >= 0);
}
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
