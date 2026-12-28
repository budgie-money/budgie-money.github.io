// The Monthly check's "Budget and saving" for this pay month says what Home says is left. On the day a repayment is due
// and before payday it's short, part of what's left isn't in the bank: Home shows the smaller figure, and the check said
// the budget's own (£2,285 against Home's £2,085). Now it's Home's, with what isn't in the bank said. Made-up household.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  // (the sheet works out the partner summary for its own day: set to the page's, so this passes on any real date)
  await fetch(new URL(links.ethan).origin + "/clock?d=2026-12-28");
  try {
    for (const who of ["sophie", "ethan"]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      // (a £135 boiler part paid from Sophie's Main makes the day short: round 4 found that without it she isn't)
      if (who === "sophie") { await p.evaluate(() => BudgieApp.put("transactions", {id: "r4-boiler", date: "2026-12-27", person: "sophie", amount: 135, note: "Boiler part", account: "s-main"}, true)); await p.evaluate(() => BudgieApp.sync()); await p.waitForFunction(() => !BudgieApp.S.syncing); }
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(200);
      const home = await p.evaluate(() => { const r = {}; document.querySelectorAll(".n-ar").forEach(x => r[x.querySelector(".k").innerText.trim()] = x.querySelector(".v").innerText.trim()); return r; });
      const cut = await p.evaluate(w => Budgie.today(BudgieApp.db(), w, "2026-12-28").tiles.some(x => x.notThere > 0.004), who);
      await p.evaluate(() => BudgieApp.go("reconcile")); await p.waitForTimeout(250);
      const rows = await p.evaluate(() => { const c = [...document.querySelectorAll("#main .card")].find(x => /Budget and saving/.test(x.innerText)); const r = {}; c.querySelectorAll(".li").forEach(li => { const t = li.innerText.split("\n").map(s => s.trim()).filter(Boolean); r[t[0]] = t; }); return r; });
      if (who === "sophie") ok("sophie: the made-up day has money that isn't in the bank (a repayment due, short before payday)", cut, home);
      Object.keys(home).forEach(n => { const r = rows[n] || rows[n + " (what's left)"]; ok(who + ": " + n + " in the Monthly check is Home's " + home[n], !!r && r.some(x => x === home[n]), [home[n], r]); });
      if (who === "sophie") ok("sophie: and it says how much isn't in the bank yet", Object.values(rows).some(r => r.some(x => /not in the bank yet/.test(x))), rows);
      ok(who + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
