// Plan: the next two weeks list each payment once (a loan you pay back isn't listed twice), and say what comes in
// besides pay. Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
const open = async (browser, who, date) => {
  const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(); p.errors = [];
  p.on("pageerror", e => p.errors.push(e.message));
  await p.clock.setFixedTime(new Date(date));
  await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
  await tap(p, "tab", "plan"); await p.waitForTimeout(150); p.ctx = ctx; return p;
};
(async () => {
  const browser = await chromium.launch();
  try {
    // Sophie pays Ethan back on the 28th: once in her two weeks, once (coming in) in his
    for (const who of ["sophie", "ethan"]) {
      const p = await open(browser, who, "2026-12-20T12:00:00Z");
      const rows = await p.evaluate(() => [...document.querySelectorAll(".n-ledger tr")].map(r => r.innerText.replace(/\s+/g, " ").trim()));
      const back = rows.filter(r => /pay.* back/i.test(r) && /28 Dec/.test(r));
      ok(who + ": the repayment on the 28th is in the next two weeks once", back.length === 1, rows);
      ok(who + ": no errors", p.errors.length === 0, p.errors);
      await p.ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
