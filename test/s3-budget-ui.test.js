// A new budget counts from this pay month: an Unplanned budget added today starts with this month's money, not money
// "carried over" from months it didn't exist in. Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await tap(p, "nAddUn"); await p.waitForTimeout(150);
    await p.fill("#main [data-f=amount]", "100");
    await p.locator("#main button", {hasText: /^Save$/}).click(); await p.waitForTimeout(250);
    const row = await p.evaluate(() => { const d = BudgieApp.db(); return {b: d.budgets.filter(x => x.name === "Unplanned" && !x.deleted)[0], per: window.Budgie.periodAt(d, "ethan", "2026-12-10").start}; });
    ok("the new budget starts this pay month", row.b && row.b.start === row.per, row);
    const un = await p.locator(".n-ar", {hasText: "Unplanned"}).innerText();
    ok("Unplanned has this month's £100, nothing carried from before it existed", /£100\.00/.test(un) && !/carried/.test(un), un);
    ok("Home's Unplanned beside Left to spend is £100 too", /\+ £100\.00 Unplanned/.test(await p.locator(".n-status").innerText()), await p.locator(".n-status").innerText());
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
