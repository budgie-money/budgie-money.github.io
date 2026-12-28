// Plan (Budgie 2) lists no catch-up under £1, as Pots asks for no move under £1: a pot a penny short of its bills before
// payday doesn't put "Catch up Bills pot £0.01" under Bills. The pennies are still in the Bills total, so Plan's figures
// are still Pots' payday moves. Before, the £0.01 was a line of its own (round 4 sweep 5). Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2027-01-04T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    const run = async short => p.evaluate(short => {
      // (this phone's copy only: what's in the bills pot today is what it needs until payday, less a little)
      const T = BudgieApp.S.data.tables, day = "2027-01-04"; T.valuations = T.valuations.filter(v => v.id !== "c4-bills");
      let d = BudgieApp.db(); const r = Budgie.potCheck(d, "ethan", day).accounts.find(a => a.id === "e-bills");
      T.valuations.push({id: "c4-bills", account: "e-bills", date: day, amount: Budgie.round(r.has - r.diff - short)});
      BudgieApp.setDemo(false); BudgieApp.go("plan"); d = BudgieApp.db();
      const pc = Budgie.potCheck(d, "ethan", day), pl = Budgie.planFor(d, "ethan", Budgie.nextPeriod(d, "ethan", pc.period));
      const bills = [...document.querySelectorAll("#main .n-ledger")].find(t => /^Bills/.test(t.innerText)), rows = bills ? [...bills.querySelectorAll("tr")].map(tr => tr.innerText.replace(/\s+/g, " ").trim()) : [];
      return {moves: pc.moves.filter(m => m.to === "e-bills").map(m => m.amount), catchup: pl.lines.filter(l => l.catchup && l.account === "e-bills").map(l => l.amount),
        billsTotal: Budgie.round(pl.lines.filter(l => l.kind === "bill" && l.amount > 0.004).reduce((n, l) => n + l.amount, 0)), rows};
    }, short);
    const a = await run(0.01);
    ok("a penny short: Pots asks for no move into the bills pot", a.moves.length === 0, a);
    ok("a penny short: Plan's next payday still counts the penny", JSON.stringify(a.catchup) === "[0.01]", a.catchup);
    ok("a penny short: Plan doesn't list it", !a.rows.some(r => /Catch up/.test(r)), a.rows);
    ok("a penny short: the Bills total has it", a.rows[0] === "Bills " + "£" + a.billsTotal.toLocaleString("en-GB", {minimumFractionDigits: 2}), [a.rows[0], a.billsTotal]);
    const b = await run(0.99);
    ok("99p short: not listed either", JSON.stringify(b.catchup) === "[0.99]" && !b.rows.some(r => /Catch up/.test(r)), b);
    const c = await run(1.5);
    ok("£1.50 short: Pots moves it now, so there's nothing to catch up", c.moves.length === 1 && c.moves[0] === 1.5 && !c.catchup.length, c);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
