// How it works, in the new layout, is about the new screens (Home, the areas, Can I afford it, payments, moves, Pots,
// the partner, Plan), not the old layout's daily guide and To do. The old layout keeps its own. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#sheets button")].filter(b => b.offsetParent && b.innerText.trim()).filter(b => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > innerWidth + 1).map(b => b.innerText));
(async () => {
  const browser = await chromium.launch();
  try {
    for (const classic of [false, true]) {
      const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await ctx.addInitScript(c => { if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", 1); localStorage.setItem("budgie.classic", JSON.stringify(c)); localStorage.setItem("budgie.prefs", JSON.stringify({mode: "light", easy: true, _local: true})); } }, classic);
      await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      await tap(p, "tour"); await p.waitForTimeout(150);
      const seen = [], bad = [];
      for (let i = 0; i < 12; i++) {
        seen.push(await p.locator("#sheets").innerText());
        const f = await fit(p); if (f.length) bad.push(f);
        const next = p.locator("#sheets [data-a=tournext]"); if (!(await next.count())) break; await next.click(); await p.waitForTimeout(80);
      }
      const all = seen.join("\n");
      if (!classic) {
        ok("new layout: the tour is about Home, the areas, Can I afford it, payments, moves, Pots, Sophie and Plan", ["Home", "Can I afford it?", "Payments file themselves", "Moves", "Pots", "Sophie", "Plan"].every(t => all.indexOf(t) >= 0), all.slice(0, 900));
        ok("new layout: not the old daily guide or To do", !/daily guide|built up to spend|To do/i.test(all), all.slice(0, 900));
        ok("new layout: short steps (no more than eight, no paragraph over 160 letters)", seen.length <= 8 && seen.every(s => s.split("\n").every(l => l.length <= 160)), seen.map(s => s.length));
        ok("new layout: buttons fit", bad.length === 0, bad);
      } else ok("old layout keeps its own tour", /daily guide/i.test(all), all.slice(0, 300));
      ok((classic ? "old" : "new") + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
