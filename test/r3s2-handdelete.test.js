// Run with: node test/r3s2-handdelete.test.js
// A row deleted (or cleared) by hand in the sheet: phones only fetch what changed, so they kept it for good (a payment
// counted on a phone that's gone from the sheet, and from the emails). Budgie never removes a row itself, so fewer rows
// in a tab than last time means some went by hand: every phone fetches everything once, and drops it.
// Made-up household only (test/fixture.js).
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ""); };
const env = makeEnv(), c = env.ctx;
const call = (body) => { c.CACHE_ = {}; return JSON.parse(c.handle_(body).text); };
c.setup();
const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const kE = env.props.KEY_ethan, kS = env.props.KEY_sophie;
// (a clock that runs, a minute on between syncs, as phones sync once a minute)
const RealDate = Date; let offset = 0; const tick = () => { offset += 61000; };
c.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + offset); } static now() { return RealDate.now() + offset; } static [Symbol.hasInstance](x) { return x instanceof RealDate; } };

const put = (key, rows) => call({key, ops: rows.map(r => ({op: "put", table: "transactions", row: r}))});
put(kE, [{id: "t-a", date: "2026-12-20", person: "ethan", amount: 10, budget: "e-food-b", note: "Shop A", split: "half"}, {id: "t-b", date: "2026-12-21", person: "ethan", amount: 12, budget: "e-food-b", note: "Shop B"}]); tick();
let e = call({key: kE}); tick();
let s = call({key: kS}); tick();
ok("both phones have the rows", e.rows.transactions.some(r => r.id === "t-b") && s.rows.transactions.some(r => r.id === "t-a"));
// adding rows doesn't make anyone fetch everything
put(kE, [{id: "t-c", date: "2026-12-22", person: "ethan", amount: 3, budget: "e-food-b", note: "Shop C"}]); tick();
e = call({key: kE, since: e.now}); tick();
ok("a new row: only what changed is sent", e.full === false && e.rows.transactions.length >= 1 && e.rows.transactions.every(r => r.id === "t-c"), e.rows.transactions.map(r => r.id));
// Ethan deletes t-b's row by hand in the sheet (Delete row), and clears t-a's cells
const cells = env.sheets.transactions._s.cells, idCol = cells[0].indexOf("id");
cells.splice(cells.findIndex(r => r[idCol] === "t-b"), 1);
e = call({key: kE, since: e.now}); tick();
ok("a row deleted by hand: the next sync sends everything", e.full === true, {full: e.full});
ok("and it's gone from Ethan's phone", !e.rows.transactions.some(r => r.id === "t-b"));
s = call({key: kS, since: s.now}); tick();
ok("Sophie's phone fetches everything once too", s.full === true);
e = call({key: kE, since: e.now}); tick();
ok("after that, only what changed again", e.full === false, e.full);
// cleared by hand: the row is blank, so it's gone too
const row = cells.find(r => r[idCol] === "t-a"); row.fill("");
s = call({key: kS, since: s.now}); tick();
ok("a row cleared by hand: everything is sent, without it", s.full === true && !s.rows.transactions.some(r => r.id === "t-a"), s.full);
// taken off in the app (marked deleted, the row stays): nothing special, as before
e = call({key: kE, since: e.now}); tick(); e = call({key: kE, since: e.now}); tick();
call({key: kE, ops: [{op: "delete", table: "transactions", id: "t-c"}]}); tick();
e = call({key: kE, since: e.now});
ok("taken off in the app: only the change is sent", e.full === false && e.rows.transactions.some(r => r.id === "t-c" && (r.deleted === true || r.deleted === "TRUE" || r.deleted === "true")), e.rows.transactions);
console.log(fails ? "r3s2-handdelete: " + passes + " passed, " + fails + " failed" : "r3s2-handdelete: All " + passes + " passed");
process.exit(fails ? 1 : 0);
