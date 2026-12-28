// Run with: node test/r2s4-email.test.js
// Sophie's Sunday email in Easy read (apps-script/Extras.gs, on the fake Apps Script): short sentences, fewer numbers,
// no dots between bits of a line, money in goes "into" an account and money out comes "from" one. Easy read off is
// as it was. Made-up household only.
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 900) : ""); };

const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
fx.settings.push({person: "sophie", key: "email.to", value: "s@example.com"}, {person: "sophie", key: "email.sunday", value: "true"});
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "apps-script", "Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
c.CACHE_ = {}; c.setup();
const day = "2026-12-27"; c.exTodayIso_ = () => day;
const v = c.exViewOf_("sophie", day);

const easy = c.exText_(c.exSundayModel_(v, "sophie", day, true));
const section = (txt, title) => { const i = txt.indexOf(title.toUpperCase()); return i < 0 ? "" : txt.slice(i, txt.indexOf("\n\n", i) < 0 ? undefined : txt.indexOf("\n\n", i)); };
const budgets = section(easy, "Your budgets"), coming = section(easy, "Coming up this week"), goals = section(easy, "Goals");
ok("Easy read: a plain opening line", /Here is your money on Sunday 27 December\./.test(easy) && !/money's looking/.test(easy), easy.slice(0, 200));
ok("Easy read: each budget is two short sentences, not '£X of £Y'", /Food: £[\d,]+\.\d\d left \(Nothing spent this week\. £0\.00 spent since payday\.\)/.test(budgets) && !/ of £/.test(budgets), budgets);
ok("Easy read: money in goes into an account, money out comes from one", /Side income: \+£200\.00 \(Thursday 31 December, into Main account\)/.test(coming) && /Bills share to Ethan: £140\.00 \(Friday 1 January 2027, from Rent & bills Space\)/.test(coming), coming);
ok("Easy read: a goal in a sentence", /House deposit: 17% \(£10,000\.00 saved of £60,000\.00\.\)/.test(goals), goals);
ok("Easy read: no dots between bits of a line anywhere", !/ · /.test(easy), (easy.match(/.{0,40} · .{0,20}/) || [""])[0]);
ok("Easy read: no short dates", !/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d|\d (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/.test(easy), easy);

const plain = c.exText_(c.exSundayModel_(v, "sophie", day, false));
ok("Easy read off: as it was", /Here's how your money's looking this Sunday/.test(plain) && /£0\.00 of £300\.00 since payday/.test(plain) && / · Main account\)/.test(plain), plain.slice(0, 700));

console.log("r2s4-email: " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
