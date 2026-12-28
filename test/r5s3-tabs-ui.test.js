// Payments' rows of three tabs (Budget, Activity, Pots; All, Money out, Money in) are on one line or one under another,
// never two and one: with Larger text on a 320 phone they were two on a line and one under them. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 400) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [300, 320, 360, 412]) for (const easy of [false, true]) for (const size of ["normal", "larger"]) {
      const ctx = await browser.newContext({viewport: {width, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(([e, z]) => { BudgieApp.S.prefs.easy = e; BudgieApp.S.prefs.size = z; BudgieApp.go("payments"); }, [easy, size]); await p.waitForTimeout(200);
      const r = await p.evaluate(() => [...document.querySelectorAll(".c-tabs")].map(g => { const rows = {}; [...g.children].forEach(k => { const t = Math.round(k.getBoundingClientRect().top); rows[t] = (rows[t] || 0) + 1; }); return {rows: Object.values(rows), cut: [...g.children].some(k => k.scrollWidth > k.clientWidth + 1)}; }));
      const tag = width + (easy ? " Easy read" : "") + " " + size + " text: ";
      ok(tag + "Payments has its two rows of tabs", r.length === 2, r);
      ok(tag + "each is on one line or one under another", r.every(x => x.rows.length === 1 || x.rows.every(n => n === 1)), r);
      ok(tag + "no tab's words cut off", r.every(x => !x.cut), r);
      if (width >= 360 && !easy && size === "normal") ok(tag + "side by side when there's room", r.every(x => x.rows.length === 1), r);
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r5s3-tabs-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
