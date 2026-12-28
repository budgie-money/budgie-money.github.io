// The early pay card names the pay as a word in the sentence ("Your pay was due…"), not "Your Pay was due…".
// Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    // a few days before the next payday, pay-sized money lands in Main
    const info = await p.evaluate(() => {
      const d = BudgieApp.db(), pay = d.income.filter(i => i.person === "ethan" && (i.isPay === true || /^true$/i.test(String(i.isPay))))[0];
      const per = window.Budgie.periodAt(d, "ethan", "2026-12-10"), o = window.Budgie.occurrences(d, pay, per.next, window.Budgie.addDays(per.next, 1))[0];
      return {name: pay.name, amount: o ? o.amount : pay.amount, due: per.next, early: window.Budgie.addDays(per.next, -2)};
    });
    await p.clock.setFixedTime(new Date(info.early + "T12:00:00Z"));
    await p.evaluate((info) => BudgieApp.put("transactions", {id: "tx-c1-early", person: "ethan", date: info.early, amount: -info.amount, budget: "", account: "e-main", note: "PAYROLL"}, true), info);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(300);
    const t = await p.locator("#main").innerText();
    const line = (t.match(/[^\n]*was due[^\n]*/) || [""])[0];
    ok("(the early pay card shows)", /Has your pay come early\?/.test(t), {info, t: t.slice(0, 400)});
    ok("the pay is a word in the sentence: 'Your pay was due', not 'Your Pay'", /Your pay was due/.test(line) && !/Your Pay was due/.test(line), line);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
