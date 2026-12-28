// Easy read: Insights' monthly bars name each month in full ("December", never "Dec"), and the names fit.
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
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await tap(p, "go", "insights"); await p.waitForTimeout(200);
      const labels = await p.evaluate(() => [...document.querySelectorAll("#main .bars > div > span:last-child")].map(s => ({t: s.innerText.trim(), over: s.scrollWidth > s.parentElement.clientWidth + 1})));
      const short = labels.filter(l => /^(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.test(l.t));
      if (easy) {
        ok("easy read: the bars have month names", labels.length > 0, labels);
        ok("easy read: every month in full", short.length === 0 && labels.every(l => /^(January|February|March|April|May|June|July|August|September|October|November|December)$/.test(l.t)), labels);
        ok("easy read: the names fit their bars", labels.every(l => !l.over), labels);
      } else ok("otherwise the bars keep their short names", labels.length > 0 && short.length === labels.length, labels);
      ok((easy ? "easy" : "standard") + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
