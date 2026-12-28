// Year ahead: each pay month's line adds up to what it says is left. This pay month counts money already there from last
// month (carried over in a pot, or left in Main), so that's said on the line; before, "In £3,240 · bills £1,640 ·
// budgets £430 · saving £300" sat beside £1,300. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const num = (s) => +String(s).replace(/[£,]/g, "").replace("−", "-");
(async () => {
  const browser = await chromium.launch();
  try {
    for (const who of ["ethan", "sophie"]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("ahead"); }); await p.waitForTimeout(200);
      const rows = await p.evaluate(() => [...document.querySelectorAll("#main .li")].filter(li => /^In £/.test((li.querySelector(".why") || {}).innerText || "")).map(li => ({why: li.querySelector(".why").innerText, v: li.querySelector(".num") ? li.querySelector(".num").innerText : li.innerText.split("\n").pop()})));
      ok(who + ": the year ahead lists pay months", rows.length >= 12, rows.length);
      rows.forEach((r, i) => {
        const g = k => { const m = r.why.match(new RegExp(k + " (−?£[\\d,.]+)")); return m ? num(m[1]) : 0; };
        const sum = Math.round((g("In") + g("from last month") - g("bills") - g("budgets") - g("saving")) * 100) / 100;
        ok(who + ": pay month " + (i + 1) + " adds up", Math.abs(sum - num(r.v)) < 0.011, [r, sum]);
      });
      ok(who + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
