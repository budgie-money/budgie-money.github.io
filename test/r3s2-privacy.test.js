// Run with: node test/r3s2-privacy.test.js
// Round 3 privacy pass with both keys, after round 2's additions: the partner summary's leftToSpend (only with
// totals shared), the bank's own names (bankName, never to the partner), the unmatched bank accounts in the sync
// (bankLoose, only your own), and a private payment of the partner's never in any answer, the emails' view included.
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
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const kE = env.props.KEY_ethan, kS = env.props.KEY_sophie;
// Sophie's bank rows: one private (a made-up chemist), one shared half each; Ethan's bank status has a loose pot
const now = Date.now();
c.bankAppend_("sophie", "transactions", [
  {id: "bk-starling-sp1", date: "2026-12-20", person: "sophie", amount: 14.2, budget: "s-fun", note: "Chemist", bankName: "SECRETCHEMIST LTD", source: "starling", bankId: "sp1"},
  {id: "bk-starling-sp2", date: "2026-12-21", person: "sophie", amount: 30, budget: "s-food", split: "half", note: "Our shop", bankName: "BIGSHOP 0042", source: "starling", bankId: "sp2"}
], now);
env.props.BANK_STATUS_sophie = JSON.stringify({provider: "starling", accounts: [{extId: "s-acc", name: "Starling account", kind: "main", balance: 50}, {extId: "s-space-x", name: "HiddenSpace", kind: "space", balance: 99}]});
const blob = (x) => JSON.stringify(x);
const leaks = (x) => /SECRETCHEMIST|BIGSHOP|HiddenSpace|s-space-x|bk-starling-sp1/.test(blob(x));

// Ethan, full and incremental
let e = call({key: kE});
ok("Ethan's full sync: nothing private of Sophie's, no bank names of hers, none of her bank's accounts", e.ok && !leaks(e), (blob(e).match(/.{0,60}(SECRETCHEMIST|BIGSHOP|HiddenSpace|sp1).{0,40}/) || [""])[0]);
ok("Ethan sees the shared payment, without its bank name", (e.rows.transactions.find(r => r.id === "bk-starling-sp2") || {}).bankName === "");
ok("Ethan's sync has only his own bank accounts' list", Array.isArray(e.bankLoose) && e.bankLoose.length === 0);
ok("and an incremental one the same", !leaks(call({key: kE, since: e.now - 60000})));
// Sophie herself sees all of hers
const s = call({key: kS});
ok("Sophie sees her own bank names and her own loose Space", /SECRETCHEMIST/.test(blob(s.rows)) && (s.bankLoose || []).some(x => x.name === "HiddenSpace"));
// the partner summary: leftToSpend only with totals shared
ok("with totals shared (the default), Ethan's summary of Sophie has her Left to spend", typeof e.partnerSummary.leftToSpend === "number");
call({key: kS, ops: [{op: "put", table: "settings", row: {id: "sophie:share.totals", person: "sophie", key: "share.totals", value: "false"}}, {op: "put", table: "settings", row: {id: "sophie:share.cats", person: "sophie", key: "share.cats", value: "false"}}]});
e = call({key: kE});
const sum = e.partnerSummary || {};
ok("totals and areas not shared: no Left to spend, Unplanned, safe, saved, built up or status", ["leftToSpend", "unplannedLeft", "safe", "saved", "bills", "accumulated", "status", "tiles"].every(k => sum[k] === undefined), Object.keys(sum));
ok("and still nothing private", !leaks(e));
// Caledonite (another app's key) for Ethan: its calendar never has Sophie's private things or anyone's bank names
const ck = call({key: kE, action: "app.link", app: "caledonite"});
const ckKey = ck && ck.link ? JSON.parse(Buffer.from(ck.link.split("#connect=")[1], "base64url").toString()).k : "";
if (ckKey) {
  const cal = call({key: ckKey, action: "app.calendar"});
  ok("Caledonite's answer has nothing private and no bank lists", cal.ok && !leaks(cal) && cal.bankLoose === undefined, cal);
  ok("Caledonite's key can't sync", call({key: ckKey}).ok === false);
} else ok("Caledonite key made", false, ck);
// the emails are written from each person's own view: Ethan's Sunday email has nothing of Sophie's private payment
c.exTodayIso_ = () => "2026-12-27"; c.CACHE_ = {};
const ev = c.exViewOf_("ethan", "2026-12-27"), em = c.exText_(c.exSundayModel_(ev, "ethan", "2026-12-27", false));
ok("Ethan's Sunday email view: no private row of Sophie's, no bank names of hers", !ev.transactions.some(x => x.id === "bk-starling-sp1") && !ev.transactions.some(x => x.bankName) && !/SECRETCHEMIST|BIGSHOP/.test(em));
console.log(fails ? "r3s2-privacy: " + passes + " passed, " + fails + " failed" : "r3s2-privacy: All " + passes + " passed");
process.exit(fails ? 1 : 0);
