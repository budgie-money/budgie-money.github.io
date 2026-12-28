// Budgie 2's More has no "old home screen" (its moves came from the old To do, so they disagreed with Home's, and its
// "I've done these" saved those moves). The way back to the old layout is still there. Made-up household only.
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
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("more"); }); await p.waitForTimeout(150);
    const t = await p.locator("#main").innerText();
    ok("More: no old home screen", !/The old home screen/.test(t) && (await p.locator('#main [data-v="oldtoday"]').count()) === 0, t.slice(-300));
    ok("More: the old layout is still a tap away", /Use the old layout/.test(t));
    // no one provider's name in what anyone reads (Saving rules and the Lifetime ISA are shared screens)
    for (const v of ["spare", "lisa", "checks"]) {
      await p.evaluate((v) => BudgieApp.go(v), v); await p.waitForTimeout(150);
      const s = await p.locator("#main").innerText();
      ok(v + ": no provider named", !/Moneybox/.test(s), s.slice(0, 300));
    }
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
