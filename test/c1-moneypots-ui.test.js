// Budgie 2: Money's Pots button opens the Pots tab (the pot check's figures), never the old "Should be … after To do"
// list, whose figures came from the old To do and disagreed with Home and Pots. Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.S.ui.cMoney = "budget"; BudgieApp.go("money"); });
    await p.waitForTimeout(150);
    await p.locator('#main [data-a="cTab"][data-v="pots"]').first().click(); await p.waitForTimeout(200);
    const t = await p.locator("#main").innerText(), s = await p.evaluate(() => BudgieApp.S.view.s);
    ok("Money's Pots button opens the Pots tab", s === "pots" && /What each pot has, and what it needs until payday/.test(t), {s, t: t.slice(0, 300)});
    ok("no old 'after To do' figures", !/after To do|see To do/.test(t), t.slice(0, 400));
    // and back on Money, it's the budget, not a stale Pots tab
    await p.evaluate(() => { BudgieApp.S.ui.cMoney = "pots"; BudgieApp.go("money"); }); await p.waitForTimeout(150);
    const m = await p.locator("#main").innerText();
    ok("Money never shows the old Pots list", !/after To do/.test(m), m.slice(0, 300));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
