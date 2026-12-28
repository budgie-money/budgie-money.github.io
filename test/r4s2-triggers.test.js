// Round 4 sweep 2: the scheduled runs keep themselves right. One deleted by hand is made again; one installed twice is
// made one again; nothing Budgie doesn't run (fund prices) is touched; nothing never installed is added.
// Run with: node test/r4s2-triggers.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
function setup() {
  const env = makeEnv(), c = env.ctx;
  c.MailApp = {sendEmail: () => {}, getRemainingDailyQuota: () => 100};
  c.ScriptApp.WeekDay = {SUNDAY: "SUNDAY", MONDAY: "MONDAY"};
  c.ScriptApp.getAuthorizationInfo = () => ({getAuthorizationStatus: () => "NOT_REQUIRED"}); c.ScriptApp.AuthMode = {FULL: "FULL"}; c.ScriptApp.AuthorizationStatus = {REQUIRED: "REQUIRED"};
  // a trigger builder that remembers what it was asked for
  c.ScriptApp.newTrigger = fn => { const calls = []; const b = new Proxy({}, {get: (t, k) => k === "create" ? () => { const tr = {getHandlerFunction: () => fn, calls}; env.triggers.push(tr); return tr; } : (...a) => { calls.push(k + "(" + a.join(",") + ")"); return b; }}); return b; };
  ["BankFeeds.gs", "Extras.gs"].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script", f), "utf8"), c, {filename: f}));
  c.setup(); const fx = fixture();
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); };
  return {env, c, call, kE: env.props.KEY_ethan};
}
const count = (env, fn) => env.triggers.filter(t => t.getHandlerFunction() === fn).length;
const later = env => { env.props.TRIGGERS_AT = String(Date.now() - 2 * 3600000); };
{
  const {env, c, call, kE} = setup();
  env.triggers.push({getHandlerFunction: () => "updatePrices"});
  c.installTriggers(); c.installBankTrigger(); c.installExtras();
  const all = ["refreshBudgetTabs", "bankPoll", "sendSundayEmails", "backupNow", "yearReviewCheck", "sendPotReminders"];
  ok("INSTALL: each one once", all.every(f => count(env, f) === 1), env.triggers.map(t => t.getHandlerFunction()));
  // deleted by hand in the editor's Triggers page
  env.triggers.splice(env.triggers.findIndex(t => t.getHandlerFunction() === "bankPoll"), 1);
  env.triggers.splice(env.triggers.findIndex(t => t.getHandlerFunction() === "backupNow"), 1);
  later(env); const s = call({key: kE});
  ok("DELETED: a phone's next sync makes them again", s.ok && count(env, "bankPoll") === 1 && count(env, "backupNow") === 1);
  ok("DELETED: on the same schedule as before", env.triggers.find(t => t.getHandlerFunction() === "bankPoll").calls.join(" ") === "timeBased() everyMinutes(15)" && env.triggers.find(t => t.getHandlerFunction() === "backupNow").calls.join(" ") === "timeBased() onWeekDay(SUNDAY) atHour(3) inTimezone(Europe/London)", env.triggers.find(t => t.getHandlerFunction() === "backupNow").calls);
  ok("DELETED: and the log says so", env.logs.some(l => /Scheduled runs put right: made again backupNow, bankPoll\./.test(l)), env.logs.slice(-2));
  // installed twice (by hand as well)
  c.ScriptApp.newTrigger("sendSundayEmails").timeBased().create(); c.ScriptApp.newTrigger("bankPoll").timeBased().create();
  later(env); c.refreshBudgetTabs();
  ok("TWICE: the hourly run makes them one again", count(env, "sendSundayEmails") === 1 && count(env, "bankPoll") === 1);
  ok("OTHERS: the fund prices run is never touched", count(env, "updatePrices") === 1);
  // only once an hour: a sync a minute later doesn't look again
  env.triggers.splice(env.triggers.findIndex(t => t.getHandlerFunction() === "yearReviewCheck"), 1);
  call({key: kE});
  ok("HOURLY: not looked at again within the hour", count(env, "yearReviewCheck") === 0);
  later(env); c.bankPoll();
  ok("HOURLY: the bank read puts it right too", count(env, "yearReviewCheck") === 1);
  ok("ALL: still each one once", all.every(f => count(env, f) === 1), env.triggers.map(t => t.getHandlerFunction()));
}
{
  // a sheet where the emails were never switched on: they're never added
  const {env, c, call, kE} = setup();
  c.installTriggers(); later(env); call({key: kE});
  ok("NEVER: emails never installed aren't added", count(env, "sendSundayEmails") === 0 && count(env, "backupNow") === 0 && count(env, "refreshBudgetTabs") === 1);
  ok("NEVER: nor the bank read, with no bank connected", count(env, "bankPoll") === 0);
  // a bank connected, and its read never installed (or deleted): it's made, so the bank is read
  env.userProps.BANK_TOKEN_ethan = JSON.stringify({provider: "monzo", access: "x"});
  later(env); call({key: kE});
  ok("BANK: a connected bank always has its read", count(env, "bankPoll") === 1);
  // one there before Budgie kept a list (an older install) counts as wanted
  const G = setup(); G.env.triggers.push({getHandlerFunction: () => "backupNow"}, {getHandlerFunction: () => "backupNow"});
  later(G.env); G.call({key: G.kE});
  ok("OLD: one from before is kept, once", count(G.env, "backupNow") === 1);
  G.env.triggers.splice(0, G.env.triggers.length); later(G.env); G.call({key: G.kE});
  ok("OLD: and made again if it's deleted", count(G.env, "backupNow") === 1);
}
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
