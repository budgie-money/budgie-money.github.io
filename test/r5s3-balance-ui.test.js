// A button whose words need two lines splits them evenly: Sophie's Easy read Home had "Add an Unplanned budget, for" with
// "surprises" on its own underneath. Checked on Home, Pots, Plan and More at 320 and 360, normal and larger text.
// Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 400) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 360]) {
      const ctx = await browser.newContext({viewport: {width, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      let seen = 0;
      for (const size of ["normal", "larger"]) for (const s of ["today", "pots", "plan", "more"]) {
        await p.evaluate(([size, s]) => { Object.assign(BudgieApp.S.prefs, {easy: true, size}); BudgieApp.go(s); }, [size, s]); await p.waitForTimeout(150);
        const r = await p.evaluate(() => [...document.querySelectorAll("#main .btn, #main .n-more")].filter(b => b.getClientRects().length).map(b => {
          const rg = document.createRange(); rg.selectNodeContents(b); const lines = {};
          [...rg.getClientRects()].filter(x => x.width > 1).forEach(x => { const t = Math.round(x.top / 6), l = lines[t] || (lines[t] = [x.left, x.right]); l[0] = Math.min(l[0], x.left); l[1] = Math.max(l[1], x.right); });
          const w = Object.values(lines).map(l => l[1] - l[0]); return {t: b.textContent.trim().slice(0, 40), n: w.length, even: w.length < 2 ? 1 : Math.min(...w) / Math.max(...w)};
        }).filter(x => x.n > 1));
        seen += r.length;
        ok(width + " " + size + " " + s + ": buttons on two lines split their words evenly", r.every(x => x.even >= 0.45), r);
      }
      if (width === 320) ok(width + ": some buttons did need two lines (so the check ran)", seen > 0, seen);
      ok(width + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r5s3-balance-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
