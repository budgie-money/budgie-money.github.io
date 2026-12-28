// Round 4 sweep 2: lots of rows deleted from the sheet by hand (a sort or a paste gone wrong). Each phone would fetch
// everything and drop them too, so every figure quietly left those payments out. Now Budgie stops and says what to do;
// a row or two tidied by hand still goes as before. Run with: node test/r4s2-rowsgone.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); }, kE = env.props.KEY_ethan;
call({key: kE, ops: Array.from({length: 30}, (_, i) => ({op: "put", table: "transactions", row: {id: "tx" + i, date: "2026-11-0" + (1 + i % 9), person: "ethan", amount: 5 + i, budget: "e-food-b", account: "e-main", note: "Shop " + i}}))});
const s0 = call({key: kE});
ok("ROWS: a sync notes how many rows there are", JSON.parse(env.props.ROW_COUNTS).transactions === 30);
const sh = env.sheets.transactions._s, keep = sh.cells.slice();
sh.cells = sh.cells.slice(0, 1 + 15);   // half of them gone
const r = call({key: kE, since: s0.now});
ok("ROWS: the sync stops, and says how many went and what to do", r.ok === false && /15 rows have gone from the transactions tab since Budgie last looked \(it had 30, now 15\)\. If that was a mistake, put them back with File > Version history in the sheet\. If you meant it, run acceptSheetRows/.test(r.error), r.error);
ok("ROWS: Home's Needs you gets it", (r.sheetIssues || []).some(x => x.kind === "rows"));
ok("ROWS: phones aren't told to drop what they have", !env.props.HIDDEN_ROWS_DROPPED);
// put back with Version history: carries on as if nothing happened
sh.cells = keep.slice();
const r2 = call({key: kE, since: s0.now});
ok("ROWS: put back, it carries on, and nothing is fetched again", r2.ok && !r2.full && !env.props.HIDDEN_ROWS_DROPPED, r2.error);
// meant it: acceptSheetRows, and then the phones drop them
sh.cells = sh.cells.slice(0, 1 + 15);
ok("ROWS: stops again", call({key: kE, since: r2.now}).ok === false);
c.acceptSheetRows();
const r3 = call({key: kE, since: r2.now});
ok("ROWS: once accepted, each phone fetches everything once and drops them", r3.ok && r3.full && r3.rows.transactions.length === 15, r3.error);
ok("ROWS: the log says so", env.logs.some(l => /Budgie carries on with the rows the sheet has now/.test(l)));
// a row or two tidied by hand: as before, no stop
sh.cells.splice(1, 2);
const r4 = call({key: kE, since: r3.now});
ok("ROWS: two rows deleted by hand go as before", r4.ok && r4.full && r4.rows.transactions.length === 13, r4.error);
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
