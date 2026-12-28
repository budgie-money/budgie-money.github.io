// "I've done these" (no bank reading the pots) saves the moves with Undo, so a tap made too soon can be put back.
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
    const count = () => p.evaluate(() => BudgieApp.db().moves.filter(m => !m.deleted && /^check:/.test(m.key || "")).length);
    const before = await count();
    ok("(the made-up household has moves to make, and no bank reads them)", await p.locator(".n-jobs").count() === 1);
    await tap(p, "nMoves"); await p.waitForTimeout(100);
    await p.locator("#sheets [data-a=nMovesDone]").click(); await p.waitForTimeout(200);
    ok("the moves are saved", (await count()) > before && await p.locator(".n-jobs").count() === 0, await count());
    ok("with Undo", await p.locator("#toast [data-a=undo]").count() === 1, await p.locator("#toast").innerText());
    await p.locator("#toast [data-a=undo]").click(); await p.waitForTimeout(200);
    ok("Undo takes them back off, and the moves are asked for again", (await count()) === before && await p.locator(".n-jobs").count() === 1, await count());
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
