// Easy read: the year ahead shows no shortened month names ("Nov") under its bars; the list writes each month in full.
// Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    for (const easy of [true, false]) {
      const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await ctx.addInitScript(e => { if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", 1); localStorage.setItem("budgie.prefs", JSON.stringify({mode: "light", easy: e, _local: true})); } }, easy);
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await tap(p, "go", "ahead"); await p.waitForTimeout(250);
      const t = await p.locator("#main").innerText(), short = t.match(/^(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/m);
      if (easy) ok("easy read: no shortened month on its own", !short, short), ok("easy read: the list has months in full", /December 2026|January 2027/.test(t), t.slice(0, 400));
      else ok("otherwise the bars keep their month names", !!short);
      ok("no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
