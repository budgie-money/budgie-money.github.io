// Run with: node test/r3s2-loose.test.js
// The normal sync carries the caller's own bank accounts that aren't matched in Budgie (bankLoose), from the saved
// bank status, so Home's Needs you can name one without the Bank screen being opened first. Only ever your own bank:
// the partner's sync never carries yours. Made-up household only (test/fixture.js).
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

// no bank connected: nothing to say (an empty list, so the phone knows the sheet looked)
let s = call({key: kE});
ok("sync ok", s.ok, s);
ok("no bank: an empty list", Array.isArray(s.bankLoose) && s.bankLoose.length === 0, s.bankLoose);

// Ethan's bank status as the feed saves it (no secrets in it)
env.props.BANK_STATUS_ethan = JSON.stringify({provider: "monzo", lastSync: Date.now(), accounts: [
  {extId: "acc_main", name: "Current account", kind: "main", balance: 900},
  {extId: "pot_bills", name: "Bills", kind: "pot", balance: 150},
  {extId: "pot_new", name: "Holiday", kind: "pot", balance: 120.5},
  {extId: "pot_pennies", name: "Old pot", kind: "pot", balance: 0.4},
  {extId: "pot_off", name: "Left out", kind: "pot", balance: 80},
  {extId: "pot_gone", name: "Unmapped once", kind: "pot", balance: 60}
]});
const put = (key, value, extra) => call({key: kE, ops: [{op: "put", table: "settings", row: Object.assign({id: "ethan:" + key, person: "ethan", key: key, value: value}, extra || {})}]});
put("bank.map.pot_bills", "e-bills");
put("bank.map.pot_off", "");
put("bank.map.pot_gone", "e-food"); call({key: kE, ops: [{op: "delete", table: "settings", id: "ethan:bank.map.pot_gone"}]});
s = call({key: kE});
const names = (s.bankLoose || []).map(x => x.name);
ok("an unmatched pot with money in it is sent, with what's in it", (s.bankLoose || []).some(x => x.name === "Holiday" && x.balance === 120.5 && x.extId === "pot_new"), s.bankLoose);
ok("one whose match was taken off is unmatched again", names.indexOf("Unmapped once") >= 0, names);
ok("the current account (it stands for Main) isn't", names.indexOf("Current account") < 0, names);
ok("a matched pot isn't", names.indexOf("Bills") < 0, names);
ok("one set to be left out isn't", names.indexOf("Left out") < 0, names);
ok("one with pennies in it isn't", names.indexOf("Old pot") < 0, names);
ok("an incremental sync carries it too", (call({key: kE, since: s.now}).bankLoose || []).some(x => x.name === "Holiday"));

// the partner never gets yours, only their own (none)
const sp = call({key: kS});
ok("Sophie's sync has none of Ethan's bank accounts", sp.ok && Array.isArray(sp.bankLoose) && sp.bankLoose.length === 0 && !/Holiday|pot_new/.test(JSON.stringify(sp)), sp.bankLoose);
// (a mapping row that names someone else's bank pot id doesn't count: only your own settings match your own bank)
call({key: kS, ops: [{op: "put", table: "settings", row: {id: "sophie:bank.map.pot_new", person: "sophie", key: "bank.map.pot_new", value: "s-main"}}]});
ok("Sophie mapping the same id doesn't hide Ethan's", (call({key: kE}).bankLoose || []).some(x => x.name === "Holiday"));

// the Sunday email says so too, as Home does (Ethan's only)
vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
const sunday = (who, easy) => { c.CACHE_ = {}; c.exTodayIso_ = () => "2026-12-27"; return c.exSundayModel_(c.exViewOf_(who, "2026-12-27"), who, "2026-12-27", !!easy); };
const todo = (m) => m.sections.filter(x => x.title === "Things to do")[0];
let em = sunday("ethan");
ok("Ethan's Sunday email lists the unmatched pot, with what's in it", todo(em).rows.some(r => r.label === "Holiday is at your bank but not in Budgie" && r.value === "£120.50"), todo(em).rows);
ok("and says to match it on Home", /Tap Match beside each one on Home\./.test(todo(em).note) || /Tap Match beside it on Home\./.test(todo(em).note), todo(em).note);
ok("and counts it among the things to do", new RegExp((todo(em).rows.length) + " things to do").test(em.preheader), [em.preheader, todo(em).rows.length]);
ok("in Easy read, in plain words", todo(sunday("ethan", true)).rows.some(r => r.sub === "Its money is not counted yet."));
ok("Sophie's Sunday email has none of Ethan's", !/Holiday|Unmapped once/.test(JSON.stringify(sunday("sophie"))));
// a connection that needs reconnecting: its list is stale, so nothing is said from it
env.props.BANK_STATUS_ethan = JSON.stringify(Object.assign(JSON.parse(env.props.BANK_STATUS_ethan), {needsReconnect: true}));
ok("needs reconnecting: nothing", (call({key: kE}).bankLoose || []).length === 0);
// a status the sheet can't read (cut short) never breaks the sync
env.props.BANK_STATUS_ethan = "{not json";
s = call({key: kE});
ok("a broken status: the sync still works", s.ok && Array.isArray(s.bankLoose) && s.bankLoose.length === 0, s);
console.log(fails ? "r3s2-loose: " + passes + " passed, " + fails + " failed" : "r3s2-loose: All " + passes + " passed");
process.exit(fails ? 1 : 0);
