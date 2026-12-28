// Round 4 sweep 2: a row typed or pasted into the sheet with an id another row of its tab already has.
// Run with: node test/r4s2-dupes.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
function setup() {
  const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); };
  return {env, c, call, kE: env.props.KEY_ethan, kS: env.props.KEY_sophie};
}
const {env, c, call, kE, kS} = setup();
call({key: kE, ops: [
  {op: "put", table: "transactions", row: {id: "tx-shop", date: "2026-11-02", person: "ethan", amount: 30, budget: "e-food-b", account: "e-main", note: "Shop"}},
  {op: "put", table: "transactions", row: {id: "tx-other", date: "2026-11-02", person: "ethan", amount: 5, budget: "e-food-b", account: "e-main", note: "Other"}}
]});
call({key: kS, ops: [{op: "put", table: "transactions", row: {id: "s-private", date: "2026-11-02", person: "sophie", amount: 8, budget: "s-food", account: "s-main", note: "Hers"}}]});
// in the sheet, Ethan copies his shop's row to make another one, and changes the amount but not the id;
// and Sophie's private row is pasted in twice
const sh = env.sheets.transactions, head = sh._s.cells[0], col = k => head.indexOf(k);
const rowOf = id => sh._s.cells.findIndex(r => r[0] === id);
const copy = sh._s.cells[rowOf("tx-shop")].slice(); copy[col("amount")] = 99; copy[col("updated")] = Date.now(); sh._s.cells.push(copy);
sh._s.cells.push(sh._s.cells[rowOf("s-private")].slice());
const firstRow = rowOf("tx-shop") + 1, copyRow = sh._s.cells.length - 1;

const s = call({key: kE, full: true});
const sent = s.rows.transactions.filter(r => r.id === "tx-shop");
ok("DUP: the phone is sent one row for the id, the first", sent.length === 1 && +sent[0].amount === 30, sent);
c.CACHE_ = {};
const db = c.Budgie.load(c.allTables_(), "2026-11-02");
ok("DUP: the sheet's own working out (emails, partner tab) counts it once", db.transactions.filter(x => x.id === "tx-shop").length === 1 && db.transactions.filter(x => x.id === "tx-shop")[0].amount === 30);
ok("DUP: what's spent agrees with the phone's copy", (() => { const B = c.Budgie, d2 = B.load(s.rows, "2026-11-02"); return Math.abs(B.spentOn(db, "e-food-b", "2026-10-29", "2026-11-03") - B.spentOn(d2, "e-food-b", "2026-10-29", "2026-11-03")) < 0.001; })());
const iss = s.sheetIssues || [];
ok("DUP: Ethan is told, in plain words, which rows and what to do", iss.length === 1 && new RegExp("Rows " + firstRow + " and " + copyRow + " of the transactions tab have the same id").test(iss[0].text) && /Budgie only counts row/.test(iss[0].text) && /give it a new id/.test(iss[0].text), iss);
ok("DUP: Ethan isn't told about Sophie's private row", !iss.some(x => /s-private/.test(x.text)));
const sS = call({key: kS, full: true});
ok("DUP: Sophie is told about her own row", (sS.sheetIssues || []).length === 1 && /s-private/.test(sS.sheetIssues[0].text), sS.sheetIssues);
ok("DUP: Sophie isn't told about Ethan's private row", !(sS.sheetIssues || []).some(x => /tx-shop/.test(x.text)));
// a change from the phone goes to the first row, and the copy is left as it was
const e1 = call({key: kE, ops: [{op: "put", table: "transactions", row: Object.assign({}, sent[0], {note: "Big shop", _base: +sent[0].updated, _changed: ["note"]})}]});
ok("DUP: a change from the phone is saved", e1.ok && e1.applied.length === 1, e1);
ok("DUP: it changes the first row", sh._s.cells[firstRow - 1][col("note")] === "Big shop");
ok("DUP: the copy is left as it was in the sheet", sh._s.cells[copyRow - 1][col("note")] === "Shop" && +sh._s.cells[copyRow - 1][col("amount")] === 99);
// put right: a new id for the copy, and it counts as a payment of its own
sh._s.cells[copyRow - 1][0] = "tx-shop-2"; sh._s.cells[copyRow - 1][col("updated")] = Date.now();
const s2 = call({key: kE, full: true});
ok("DUP: given a new id, the copy is a payment of its own", s2.rows.transactions.filter(r => /^tx-shop/.test(r.id)).length === 2 && !(s2.sheetIssues || []).length, s2.sheetIssues);
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
