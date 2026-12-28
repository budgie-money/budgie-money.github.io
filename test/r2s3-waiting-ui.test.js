// Payday morning, with a bank, before the pay lands: Home says payday is today (it said "In 28 days", the payday after)
// and that nothing moves until the pay is in, once, without promising every bill is covered; Payday says the same and
// has no planned transfers of its own (it showed the old step list's "Cash ISA £3,300" that Home never asks for);
// Plan shows today's payday, not the one after it.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2027-01-28T09:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    // (the bank read every account yesterday, so Budgie waits for the bank to show today's pay; on this phone only)
    const r = await p.evaluate(() => {
      const a = BudgieApp, day = "2027-01-28", t = JSON.parse(JSON.stringify(a.S.data.tables)), now = Budgie.balances(Budgie.load(t, day), day);
      t.valuations = t.valuations.concat(t.accounts.filter(x => x.owner === "ethan").map(x => ({id: "bk-w-" + x.id, account: x.id, date: "2027-01-27", amount: now[x.id] || 0, updated: 1})));
      Object.assign(a.db(), Budgie.load(t, day)); a.go("today");
      const fact = [...document.querySelectorAll(".n-status .n-fact")].find(x => /Payday/.test(x.innerText)), home = document.querySelector("#main").innerText;
      a.go("payday"); const pay = document.querySelector("#main").innerText; a.go("plan");
      return {waiting: Budgie.potCheck(a.db(), "ethan", day).waiting, fact: fact ? fact.innerText : "", home, pay, plan: document.querySelector("#main").innerText};
    });
    ok("(Budgie is waiting for the pay)", r.waiting, r);
    ok("Home: payday is today", /Today/.test(r.fact) && !/In \d+ days/.test(r.fact), r.fact);
    ok("Home: says it's waiting for the pay, once", (r.home.match(/Waiting for your pay/g) || []).length === 1, r.home.slice(0, 500));
    ok("Home: doesn't promise every bill is covered before the pay is in", !/Every bill until payday is covered/.test(r.home), r.home.slice(0, 300));
    ok("Payday: the pay that's due, and nothing to move yet", /Your pay: £2,400\.00/.test(r.pay) && /Due today/.test(r.pay) && /Nothing to move/.test(r.pay), r.pay.slice(0, 400));
    ok("Payday: no planned transfers of its own", !/Planned transfer|Planned allocations|funded|This payday.s allocation/i.test(r.pay), r.pay.slice(0, 600));
    ok("Plan: today's payday and what it covers, not the one after", /This payday\s*Thursday 28 January/.test(r.plan) && /Pay\s*£2,400\.00/.test(r.plan) && !/25 February/.test(r.plan.split("Goals")[0]), r.plan.slice(0, 400));
    ok("buttons fit", await p.evaluate(() => [...document.querySelectorAll("#main .btn")].every(b => b.scrollWidth <= b.clientWidth)));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
