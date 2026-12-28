// Run with: node test/r5s2-privacy.test.js
// Round 5 sweep 2, partner privacy through the sheet's answers (both keys, the fake Apps Script):
// - the partner summary's bills total never has a repayment to someone outside Budgie (a loan from Dad is the
//   borrower's and the lender's alone; the bill breakdown already left it out, the total still had it)
// - this round's new summary fields keep to the sharing choices: "Saving next payday" only with totals shared, and the
//   day the figures are from only when some figures are shared
// Made-up household only (test/fixture.js).
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ""); };
const env = makeEnv(), c = env.ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/BankFeeds.gs"), "utf8"), c, {filename: "BankFeeds.gs"});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
const call = (body) => { c.CACHE_ = {}; return JSON.parse(c.handle_(body).text); };
c.setup();
const fx = fixture();
// Ethan borrows for a car from Dad (not on the people tab): £300 a month back from this month
fx.loans.push({id: "car", lender: "dad", borrower: "ethan", name: "Car", amount: 3600, date: "2026-11-20", repay: 300, repayFrom: "2026-12-01", repayDay: "1"});
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const kE = env.props.KEY_ethan, kS = env.props.KEY_sophie, B = c.Budgie;
const s = call({key: kS}), sm = s.partnerSummary, today = s.today;
const db = B.load(JSON.parse(JSON.stringify(fixture())), today);   // (Ethan without the loan, for the same day)
const dbL = B.load(JSON.parse(JSON.stringify(Object.assign(fixture(), {loans: fixture().loans.concat([{id: "car", lender: "dad", borrower: "ethan", name: "Car", amount: 3600, date: "2026-11-20", repay: 300, repayFrom: "2026-12-01", repayDay: "1"}])}))), today);
const withLoan = B.today(dbL, "ethan", today).plan.lines.some(l => l.loan && l.id === "car");
ok("Ethan's own pay month has a repayment to Dad (so the test means something)", withLoan);
const own = B.kinds(B.today(dbL, "ethan", today).plan.lines.filter(l => !(l.loan && l.id === "car"))).bill;
ok("Sophie's phone gets Ethan's bills total without the repayment to Dad", sm && Math.abs(sm.bills - own) < 0.005, {sent: sm && sm.bills, without: own});
ok("…and nothing in his summary names the loan", !/Dad|"car"|Car/.test(JSON.stringify(sm)));
ok("with totals shared (the default), Saving next payday is sent", sm && sm.savingNext && typeof sm.savingNext.amount === "number", sm && sm.savingNext);
// Ethan turns off totals and areas: no saving figure, no figures to be old
call({key: kE, ops: [{op: "put", table: "settings", row: {id: "ethan:share.totals", person: "ethan", key: "share.totals", value: "false"}}, {op: "put", table: "settings", row: {id: "ethan:share.cats", person: "ethan", key: "share.cats", value: "false"}}]});
env.props.SEEN_ethan = String(Date.now() - 5 * 86400000);
const s2 = call({key: kS}), sm2 = s2.partnerSummary;
ok("totals off: no saving figure, no bills total", sm2 && sm2.savingNext === undefined && sm2.bills === undefined, sm2);
ok("totals and areas off: no 'figures from' day either (there are no figures)", sm2 && sm2.fresh === undefined, sm2);
// totals back on, his phone five days quiet: the day is sent, a day only
call({key: kE, ops: [{op: "put", table: "settings", row: {id: "ethan:share.totals", person: "ethan", key: "share.totals", value: "true"}}]});
env.props.SEEN_ethan = String(Date.now() - 5 * 86400000);
const sm3 = call({key: kS}).partnerSummary;
ok("totals on, his phone quiet for five days: the day it last synced, as a day", sm3 && /^\d{4}-\d{2}-\d{2}$/.test(sm3.fresh || "") && sm3.fresh < today, sm3 && sm3.fresh);
// (Sophie's own sync just now doesn't change what Ethan's phone is told about Ethan)
const e = call({key: kE}).partnerSummary;
ok("Ethan's view of Sophie: her phone synced today, so no day is sent", e && e.fresh === undefined, e && e.fresh);
console.log(fails ? "r5s2-privacy: " + passes + " passed, " + fails + " failed" : "r5s2-privacy: All " + passes + " passed");
process.exit(fails ? 1 : 0);
