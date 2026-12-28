// New layout: Settings and Emails don't talk about the old layout's To do. Flagged breakdowns is only listed while
// something waits; Emails offers move reminders. The old layout keeps its wording. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    for (const classic of [false, true]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await ctx.addInitScript(c => { if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", 1); localStorage.setItem("budgie.classic", JSON.stringify(c)); } }, classic);
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await tap(p, "go", "settings"); await p.waitForTimeout(150);
      const st = await p.locator("#main").innerText();
      await tap(p, "go", "emailset"); await p.waitForTimeout(150);
      const em = await p.locator("#main").innerText();
      if (!classic) {
        ok("new: no Flagged breakdowns row with nothing flagged", !/Flagged breakdowns|Questions about moves|To do workings/.test(st), st.slice(-600));
        ok("new: Emails offers move reminders, not To do", /Move reminders/.test(em) && !/To do/.test(em), em);
        await p.evaluate(() => BudgieApp.put("challenges", {id: "chl-s3", person: "ethan", date: "2026-12-10", key: "x", amount: 5, status: ""}));
        await tap(p, "go", "settings"); await p.waitForTimeout(150);
        ok("new: with something flagged, the row is there", /Questions about moves/.test(await p.locator("#main").innerText()));
      } else {
        ok("old: Questions about moves stays", /Questions about moves/.test(st));
        ok("old: Emails keeps To do reminders", /To do reminders/.test(em), em);
      }
      ok((classic ? "old" : "new") + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
