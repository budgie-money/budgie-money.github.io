// The weekly check-in's "See the moves" opens the moves right there (not Home, to find them again), and making them
// ticks the step off without leaving the check-in. Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await tap(p, "go", "checkin"); await p.waitForTimeout(150);
    await p.locator("#main button", {hasText: "See the moves"}).click(); await p.waitForTimeout(150);
    ok("See the moves opens the moves over the check-in", await p.evaluate(() => BudgieApp.S.view.s) === "checkin" && await p.locator("#sheets [data-a=nMovesDone]").count() === 1, await p.locator("#sheets").innerText());
    await p.locator("#sheets [data-a=nMovesDone]").click(); await p.waitForTimeout(250);
    const ci = await p.locator("#main").innerText();
    ok("making them ticks the step off, still in the check-in", await p.evaluate(() => BudgieApp.S.view.s) === "checkin" && /Moves: none needed/.test(ci), ci);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
