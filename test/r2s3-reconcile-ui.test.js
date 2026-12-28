// Monthly check: an account with no balance checked this pay month shows what Budgie works it out to have (the figure
// Pots shows), and says when it was last checked, never a two-month-old balance as if it were today's (it showed Main at
// £250.00 from 26 October beside Pots' £2,000-odd). Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("pots"); }); await p.waitForTimeout(200);
    const pots = await p.evaluate(() => { const r = {}; document.querySelectorAll(".n-pot").forEach(x => r[x.querySelector(".nm").innerText.trim()] = x.querySelector(".has").innerText.trim()); return r; });
    await p.evaluate(() => BudgieApp.go("reconcile")); await p.waitForTimeout(200);
    const rec = await p.evaluate(() => [...document.querySelectorAll(".flow-review")].filter(x => x.querySelector(".flow-pair strong")).map(x => ({name: x.querySelector(".flow-pair strong").innerText.trim(), v: x.querySelector(".flow-pair").innerText.split("\n").pop().trim(), s: (x.querySelector("p.small") || {}).innerText || ""})));
    for (const name of ["Main account", "Bills & Rent pot", "Food pot", "Car pot", "Emergency pot"]) {
      const r = rec.find(x => x.name === name);
      ok(name + ": the Monthly check shows Pots' figure", !!r && r.v === pots[name], {rec: r, pots: pots[name]});
      ok(name + ": and says when it was last checked", !!r && /Last checked £[\d,.]+ on/.test(r.s), r);
    }
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
