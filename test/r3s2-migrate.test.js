// Run with: node test/r3s2-migrate.test.js
// SCHEMA_VERSION 11 (transactions.bankName) on a live-like sheet that was made by an older Budgie: rows already there,
// a column of the owner's own after "by", a stray cell past the header, and the bank feed (whose trigger runs the new
// code) writing before the web app has added the column. Everything is read and written by column name, so nothing
// moves; the column is added once, at the end; and the partner never gets the bank's name. Made-up household only.
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ""); };
const env = makeEnv(), c = env.ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/BankFeeds.gs"), "utf8"), c, {filename: "BankFeeds.gs"});
const call = (body) => { c.CACHE_ = {}; return JSON.parse(c.handle_(body).text); };
c.setup();
const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const kE = env.props.KEY_ethan, kS = env.props.KEY_sophie;
const tx = env.sheets.transactions._s;
const header = () => tx.cells[0].map(String);
const setMeta = (v) => { const m = env.sheets.meta._s.cells; const i = m.findIndex(r => r[0] === "schemaVersion"); m[i][1] = v; c.CACHE_ = {}; };

// the sheet as Budgie 10 made it: no bankName column, the owner's own column after "by", and rows already in it
function oldSheet() {
  const v10 = c.SCHEMA.transactions.filter(h => h !== "bankName").concat(c.COMMON, ["My notes"]);
  tx.cells = [v10.slice()];
  const row = (o) => v10.map(h => o[h] === undefined ? "" : o[h]);
  tx.cells.push(row({id: "old-1", date: new Date(2026, 11, 1), person: "ethan", amount: 12.5, budget: "e-food", note: "Corner shop", split: "half", bankId: "tx_old1", source: "monzo", updated: 1, by: "bank", "My notes": "keep me"}));
  tx.cells.push(row({id: "old-2", date: new Date(2026, 11, 2), person: "sophie", amount: 7, budget: "s-fun", note: "Cinema", updated: 1, by: "sophie"}));
  // (a cell typed past the last heading, in a row of its own)
  tx.cells.push(row({id: "old-3", date: new Date(2026, 11, 3), person: "ethan", amount: 3, budget: "e-food", note: "Milk", updated: 1, by: "ethan"}).concat(["", "stray"]));
  setMeta(10);
}
oldSheet();
ok("an old sheet has no bankName", header().indexOf("bankName") < 0);

// the bank feed's trigger runs the new code before any phone has synced: its write adds the column, once, at the end
c.CACHE_ = {};
c.bankAppend_("ethan", "transactions", [{id: "bk-monzo-tx_new", date: "2026-12-05", person: "ethan", amount: 4.2, budget: "e-food", note: "PRET A MANGER", bankName: "PRET A MANGER", source: "monzo", bankId: "tx_new"}], Date.now());
let h = header();
ok("the bank feed adds bankName once", h.filter(x => x === "bankName").length === 1, h);
ok("after every column already there (the stray cell's too)", h.indexOf("bankName") === h.length - 1 && h.indexOf("bankName") > h.indexOf("My notes") + 1, h);
ok("nothing already there moved", ["id", "date", "person", "amount", "budget", "split", "note", "bankId", "deleted", "updated", "by", "My notes"].every(k => h.indexOf(k) === tx.cells[0].indexOf(k)) && h.slice(0, 3).join() === "id,date,person");
c.CACHE_ = {};
let rows = c.readTable_("transactions").rows;
const byId = (id) => c.readTable_("transactions").rows.find(r => r.id === id);
ok("the bank's row has its name in the right column", byId("bk-monzo-tx_new").bankName === "PRET A MANGER" && byId("bk-monzo-tx_new").note === "PRET A MANGER");
ok("old rows read as before", byId("old-1").note === "Corner shop" && byId("old-1").amount === 12.5 && byId("old-1")["My notes"] === "keep me" && byId("old-1").bankName === "");

// then the first phone sync: ensureSchema_ finds the column there and doesn't add it again; the schema version moves on
let s = call({key: kE});
h = header();
ok("sync ok", s.ok, s.error);
ok("still one bankName after the schema update", h.filter(x => x === "bankName").length === 1, h);
c.CACHE_ = {};
ok("schema version is 11", String(c.readTable_("meta").rows.find(r => r.key === "schemaVersion").value) === "11");
// run again (a second request, the hourly refresh, a run cut short and tried again): nothing changes
setMeta(10); c.ensureSchema_(); c.CACHE_ = {}; c.ensureSchema_();
ok("running the update again changes nothing", header().join() === h.join());

// a change from a phone rewrites the row by name: the owner's own column and the bank's name survive it
s = call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "old-1", note: "Corner shop (milk)"}}]});
ok("an edit to an old row is saved", s.ok && !s.rejected.length && byId("old-1").note === "Corner shop (milk)", s.rejected);
ok("the owner's own column survives an edit", byId("old-1")["My notes"] === "keep me");
const strayRow = tx.cells.find(r => r[0] === "old-3");
ok("the stray cell isn't touched by the update", strayRow.indexOf("stray") >= 0);

// an old phone (2.4) sends back the whole row it has, bankName and all: the sheet keeps the bank's own
s = call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_new", date: "2026-12-05", person: "ethan", amount: 4.2, budget: "e-food", note: "Lunch", bankName: "Made up", source: "monzo", bankId: "tx_new"}}]});
ok("a phone can't set the bank's name", byId("bk-monzo-tx_new").bankName === "PRET A MANGER" && byId("bk-monzo-tx_new").note === "Lunch", byId("bk-monzo-tx_new"));

// the partner sees the shared row, but never the bank's name for it
call({key: kE, ops: [{op: "put", table: "transactions", row: {id: "bk-monzo-tx_new", split: "half"}}]});
const sp = call({key: kS}), seen = sp.rows.transactions.find(r => r.id === "bk-monzo-tx_new");
ok("Sophie sees Ethan's shared payment", !!seen);
ok("without the bank's name", seen && seen.bankName === "" && !/PRET A MANGER/.test(JSON.stringify(sp)), seen);
ok("Ethan sees his own", (call({key: kE}).rows.transactions.find(r => r.id === "bk-monzo-tx_new") || {}).bankName === "PRET A MANGER");
console.log(fails ? "r3s2-migrate: " + passes + " passed, " + fails + " failed" : "r3s2-migrate: All " + passes + " passed");
process.exit(fails ? 1 : 0);
