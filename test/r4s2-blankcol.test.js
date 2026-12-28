// Round 4 sweep 2: a column with no heading (one of your own, typed beside Budgie's) keeps what's in it when a phone
// changes the row. Before, every change from a phone blanked that row's cell. Run with: node test/r4s2-blankcol.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); }, kE = env.props.KEY_ethan;
call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "tx1", date: "2026-11-02", person: "ethan", amount: 12, budget: "e-food-b", account: "e-main", note: "Shop"}}]});
// Ethan adds two columns of his own at the end with no heading, and types in them
const sh = env.sheets.transactions._s, w = sh.cells[0].length, row = sh.cells.find(r => r[0] === "tx1");
sh.cells[0][w] = ""; sh.cells[0][w + 1] = ""; row[w] = "receipt in the drawer"; row[w + 1] = 3;
const s = call({key: kE}), tx = s.rows.transactions.find(r => r.id === "tx1");
const r = call({key: kE, ops: [{op: "put", table: "transactions", row: Object.assign({}, tx, {note: "Big shop", _base: +tx.updated, _changed: ["note"]})}]});
ok("the change is saved", r.ok && r.applied.length === 1 && sh.cells.find(x => x[0] === "tx1")[sh.cells[0].indexOf("note")] === "Big shop", r.error);
ok("his own text stays", sh.cells.find(x => x[0] === "tx1")[w] === "receipt in the drawer", sh.cells.find(x => x[0] === "tx1").slice(w));
ok("and his own number", sh.cells.find(x => x[0] === "tx1")[w + 1] === 3);
const r2 = call({key: kE, ops: [{op: "delete", table: "transactions", id: "tx1"}]});
// and one in the middle, between two of Budgie's
{ const mid = sh.cells[0].indexOf("note"); sh.cells.forEach((x, i) => x.splice(mid, 0, i === 0 ? "" : x[0] === "tx1" ? "kept in the middle" : "")); }
const s3 = call({key: kE}), tx3 = s3.rows.transactions.find(x => x.id === "tx1"), r3 = call({key: kE, ops: [{op: "put", table: "transactions", row: Object.assign({}, tx3, {note: "Bigger shop", _base: +tx3.updated, _changed: ["note"]})}]});
const after = sh.cells.find(x => x[0] === "tx1"), hd = sh.cells[0];
ok("a column with no heading in the middle stays too", r3.ok && after[hd.indexOf("note") - 1] === "kept in the middle" && after[hd.indexOf("note")] === "Bigger shop" && after[hd.indexOf("amount")] === 12, after);
ok("taking the payment off keeps them too", r2.ok && sh.cells.find(x => x[0] === "tx1")[w + 1] === "receipt in the drawer");
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
