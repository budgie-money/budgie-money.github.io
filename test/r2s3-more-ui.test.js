// Budgie 2's More and Settings don't repeat each other (O16): Settings is how Budgie is set up for you, and bills, goals,
// gifts, money owed, saving rules, the look, the plan and budget health are each in More once. Nothing is lost: every
// screen is still a tap away. Every row in More has its picture. The old layout's Settings is as it was.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const targets = (p) => p.evaluate(() => [...document.querySelectorAll("#main [data-a]")].map(b => b.dataset.a === "go" ? b.dataset.v : "@" + b.dataset.a + (b.dataset.v ? ":" + b.dataset.v : "")));
(async () => {
  const browser = await chromium.launch();
  try {
    for (const classic of [false, true]) {
      const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      if (classic) await ctx.addInitScript(() => localStorage.setItem("budgie.classic", "true"));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await p.evaluate(() => BudgieApp.go("settings")); await p.waitForTimeout(150);
      const st = await targets(p), stText = await p.locator("#main").innerText();
      await p.evaluate(() => BudgieApp.go("more")); await p.waitForTimeout(150);
      const more = await targets(p);
      if (!classic) {
        const both = st.filter(v => v && !/^@|toggle/.test(v) && more.indexOf(v) >= 0 && v !== "settings");
        ok("new: nothing is in both More and Settings", both.length === 0, both);
        for (const v of ["bills", "goals", "gifts", "debts", "spare", "themes", "health", "insights", "reconcile", "checkin"]) ok("new: More has " + v, more.indexOf(v) >= 0, more);
        for (const v of ["list:income", "account", "bank", "emailset", "list:budgets", "list:accounts", "sharing", "list:splits", "list:transfers", "linked", "sync", "importcsv"]) ok("new: Settings keeps " + v, st.indexOf(v) >= 0, st);
        ok("new: Settings doesn't offer the Plan tab again", st.indexOf("plan") < 0, st);
        ok("new: Settings doesn't talk about To do or a calendar that's coming", !/To do|coming soon/.test(stText), stText.slice(-300));
        ok("new: every row in More has a picture", await p.evaluate(() => [...document.querySelectorAll("#main .n-ic svg")].every(s => s.innerHTML.trim().length > 0)));
      } else {
        for (const v of ["bills", "goals", "gifts", "debts", "themes", "health", "spare"]) ok("old: Settings keeps " + v, st.indexOf(v) >= 0, st);
      }
      ok((classic ? "old" : "new") + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
