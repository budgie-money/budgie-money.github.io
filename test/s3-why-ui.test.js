// Why these moves: a move into savings is the plan's saving, not something the account "needs £0.00" for.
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
    await tap(p, "nMoves"); await p.waitForTimeout(100); await tap(p, "nWhy"); await p.waitForTimeout(100);
    const why = await p.locator("#sheets").innerText();
    ok("(the made-up household has a move into its Lifetime ISA)", /to Lifetime ISA, £300\.00/.test(why), why);
    ok("it's explained as the plan's saving", /plan puts £300\.00 in Lifetime ISA/.test(why), why);
    ok("never as needing £0.00", !/needs £0\.00/.test(why), why);
    ok("the other moves still say what each pot has and needs", /Food pot has £40\.00 and needs £400\.00 until payday/.test(why), why);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
