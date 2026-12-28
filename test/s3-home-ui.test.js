// Home's status: an area that went over and Unplanned covered isn't "a bit fast" with "£0.00 a day" to keep it on track.
// Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await p.evaluate(() => {
      const per = window.Budgie.periodAt(BudgieApp.db(), "ethan", "2026-12-10");
      BudgieApp.put("budgets", {id: "b-s3-un", person: "ethan", name: "Unplanned", amount: 100, mode: "oneoff", account: "e-main", start: per.start});
      BudgieApp.put("transactions", {id: "t-s3-big", date: "2026-12-09", person: "ethan", amount: 380, note: "Concert", budget: "e-fun", account: "e-main", source: "app"});
    });
    await p.waitForTimeout(200);
    const head = await p.locator(".n-status h2").innerText(), sub = await p.locator(".n-status p").innerText();
    ok("Fun went over and Unplanned covered it: that's said", /Unplanned covered it/.test(sub), sub);
    ok("and it isn't called a bit fast", !/A bit fast on Fun/.test(head), head);
    ok("nor is £0.00 a day suggested", !/£0\.00 a day/.test(sub), sub);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
