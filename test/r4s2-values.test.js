// Round 4 sweep 2: a number or a date typed into the sheet by hand that Budgie can't read. The engine counts an amount it
// can't read as £0, so the money went missing from every figure without a word. Now the person it belongs to is told
// which row, what's there and what Budgie does with it. Run with: node test/r4s2-values.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ""); };
const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); }, kE = env.props.KEY_ethan, kS = env.props.KEY_sophie;
call({key: kE, ops: [1, 2, 3, 4].map(i => ({op: "put", table: "transactions", row: {id: "tx" + i, date: "2026-11-0" + i, person: "ethan", amount: 10 * i, budget: "e-food-b", account: "e-main", note: "Shop " + i}}))});
call({key: kS, ops: [{op: "put", table: "transactions", row: {id: "s1", date: "2026-11-02", person: "sophie", amount: 8, budget: "s-food", account: "s-main", note: "Hers"}}]});
const sh = env.sheets.transactions._s, head = sh.cells[0], at = id => sh.cells.find(r => r[0] === id), rowNo = id => sh.cells.findIndex(r => r[0] === id) + 1;
at("tx1")[head.indexOf("amount")] = "12.5O";           // a letter O for a nought
at("tx2")[head.indexOf("amount")] = "£1,234.50";       // fine: Budgie reads the pound sign and the comma
at("tx3")[head.indexOf("date")] = "31/11/2026";        // no such day
at("tx4")[head.indexOf("amount")] = "(40.00)";         // the sheet's way of writing a minus
at("s1")[head.indexOf("amount")] = "eight";
const iss = call({key: kE}).sheetIssues || [];
ok("VAL: an amount that isn't a number is said, with its row, and that it counts as £0", iss.some(x => x.text === "Row " + rowNo("tx1") + " of the transactions tab has \u201c12.5O\u201d as its amount, which isn't a number. Budgie counts it as \u00a30 until it's put right."), iss);
ok("VAL: one Budgie can read (a pound sign, a comma) isn't", !iss.some(x => /1,234/.test(x.text)));
ok("VAL: a day that doesn't exist is said, with how to type it", iss.some(x => /^Row \d+ of the transactions tab has \u201c31\/11\/2026\u201d as its date, which isn't a date Budgie can read\. Type it like 2026-12-28\./.test(x.text)));
ok("VAL: so is a minus in brackets", iss.some(x => /\(40\.00\)/.test(x.text)));
ok("VAL: Sophie's private row isn't said to Ethan", !iss.some(x => /eight/.test(x.text)));
const issS = call({key: kS}).sheetIssues || [];
ok("VAL: Sophie is told about hers", issS.length === 1 && /eight/.test(issS[0].text), issS);
// a payment taken off doesn't matter, and nor does a gift's date in words
at("tx4")[head.indexOf("deleted")] = true;
const g = env.sheets.gifts._s; g.cells.push(g.cells[0].map(h => ({id: "g1", person: "ethan", name: "Socks", date: "Christmas", limit: "about a tenner"})[h] || ""));
const iss2 = call({key: kE}).sheetIssues || [];
ok("VAL: not for a row taken off", !iss2.some(x => /\(40\.00\)/.test(x.text)));
ok("VAL: not for a gift idea's date or limit in words", !iss2.some(x => /gifts/.test(x.text)), iss2);
// put right: gone
at("tx1")[head.indexOf("amount")] = 12.5; at("tx3")[head.indexOf("date")] = "2026-11-03";
ok("VAL: put right, nothing to say", !(call({key: kE}).sheetIssues || []).length);
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
