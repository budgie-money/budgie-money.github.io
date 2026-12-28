// Monthly check: each balance's button fits at the narrowest width with the largest text ("Update balance").
// Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await ctx.addInitScript(() => { if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", 1); localStorage.setItem("budgie.prefs", JSON.stringify({mode: "light", size: "larger", _local: true})); } });
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await tap(p, "go", "reconcile"); await p.waitForTimeout(200);
    const over = await p.evaluate(() => [...document.querySelectorAll("#main button")].filter(b => b.offsetParent && b.innerText.trim() && b.scrollWidth > b.clientWidth + 1).map(b => b.innerText.trim()));
    ok("the balance buttons are there", await p.locator("#main [data-a=potcheck]").count() > 0);
    ok("every button fits at 295 with the largest text", over.length === 0, over);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
