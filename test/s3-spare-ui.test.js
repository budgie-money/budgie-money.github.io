// Pots never says "Spare after everything £0.00": with nothing spare, that fact isn't shown (and nor is "Moves to make 0").
// Made-up household only (test/server.js).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const tap = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v !== undefined) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await tap(p, "tab", "pots"); await p.waitForTimeout(150);
    ok("with money spare, it's shown", /Spare after everything/.test(await p.locator("#main").innerText()));
    // Main checked at exactly what the moves and its own spending need: nothing spare
    const spare = await p.evaluate(() => { const B = window.Budgie, d = BudgieApp.db(), pc = B.potCheck(d, "ethan", "2026-12-10"), main = pc.accounts.filter(r => r.role === "main")[0];
      BudgieApp.put("valuations", {id: "val-s3", account: main.id, date: "2026-12-10", amount: B.round(main.has - pc.spare)}); return B.potCheck(BudgieApp.db(), "ethan", "2026-12-10").spare; });
    ok("(now nothing is spare)", Math.abs(spare) < 0.005, spare);
    await tap(p, "tab", "today"); await tap(p, "tab", "pots"); await p.waitForTimeout(150);
    const t = await p.locator("#main").innerText();
    ok("no 'Spare after everything £0.00'", !/Spare after everything/.test(t) && !/Spare\s*£0\.00/.test(t), t.slice(0, 300));
    ok("the moves are still there to open", await p.locator("#main [data-a=nMoves]").count() === 1);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
