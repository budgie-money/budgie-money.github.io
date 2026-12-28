// Round 4 sweep 2: the one-off run that refreshes the budget tabs after a change from a phone. A one-off trigger stays in
// the list after it has run until it's deleted, and while it's there no new one is queued. Its run waited for the lock
// first, and the bank feed can hold the lock for minutes: a wait that ran out left the trigger there for good, so the
// budget tabs never followed a phone's change again. Run with: node test/r4s2-views.test.js
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ""); };
const env = makeEnv(), c = env.ctx; c.setup(); const fx = fixture();
Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
c.CACHE_ = {}; c.setup();
const call = b => { c.CACHE_ = {}; return JSON.parse(c.handle_(b).text); }, kE = env.props.KEY_ethan;
const pending = () => env.triggers.filter(t => t.getHandlerFunction() === "refreshBudgetViewsPending").length;
const pay = i => ({op: "put", table: "transactions", row: {id: "r4v-" + i, date: "2026-11-02", person: "ethan", amount: 5, budget: "e-food-b", account: "e-main"}});
call({key: kE, ops: [pay(1)]});
ok("VIEWS: a phone's change queues one run", pending() === 1);
// the run fires while the bank feed holds the lock: the wait runs out
const realLock = c.LockService; let busy = true;
c.LockService = {getScriptLock: () => ({waitLock: () => { if (busy) throw new Error("Lock timeout: another process was holding the lock for too long."); }, tryLock: () => !busy, releaseLock: () => {}})};
try { c.refreshBudgetViewsPending(); } catch (e) {}
ok("VIEWS: the run that couldn't get the lock still takes its trigger off", pending() === 0);
busy = false; c.LockService = realLock;
call({key: kE, ops: [pay(2)]});
ok("VIEWS: so the next change queues a run again", pending() === 1);
c.refreshBudgetViewsPending();
ok("VIEWS: which works out the budget tabs", !!env.sheets["Ethan budget"] && pending() === 0);
// one left behind by an older Budgie: the hourly check takes it off, so runs are queued again
env.triggers.push({getHandlerFunction: () => "refreshBudgetViewsPending"}); env.props.VIEWS_QUEUED_AT = String(Date.now() - 3600000); env.props.TRIGGERS_AT = "0";
c.healTriggers_(false);
ok("VIEWS: a stale one is taken off by the hourly check", pending() === 0);
call({key: kE, ops: [pay(3)]}); env.props.TRIGGERS_AT = "0"; c.healTriggers_(false);
ok("VIEWS: but not one queued a moment ago", pending() === 1);
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
