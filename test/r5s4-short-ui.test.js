// Short before payday with no move to make: Home's top line says the shortfall and what helps, once. Before, a second card
// lower down said "£X short before payday. No move can fix it. Spend less until payday" again, and tapping it opened
// "No moves. Every pot has what it needs.", which isn't so when it's short (round 5 sweep 4: in a made-up year, Sophie's
// Home had both cards for most of every month). Made-up household only (the fixture's Sophie, with a £135 boiler part
// paid from Main on 27 December, and the one move that's asked for then made).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  await fetch(new URL(links.sophie).origin + "/clock?d=2026-12-28");
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { BudgieApp.put("transactions", {id: "r5-boiler", date: "2026-12-27", person: "sophie", amount: 135, note: "Boiler part", account: "s-main"}, true); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(300);
    // make the move Home asks for
    await p.click(".n-jobs"); await p.waitForTimeout(200); await p.click("#sheets [data-a=nMovesDone]"); await p.waitForTimeout(300);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(200);
    const st = await p.evaluate(() => { const pc = Budgie.potCheck(BudgieApp.db(), "sophie", "2026-12-28"); return {short: pc.short, moves: pc.moves.filter(m => !m.tidy).length, hero: document.querySelector(".n-status").innerText, jobs: [...document.querySelectorAll(".n-jobs")].map(x => x.innerText), main: document.querySelector("#main").innerText}; });
    ok("(the made-up day is short, with no move left to make)", st.short > 0.004 && st.moves === 0, st);
    ok("the top line says it's short", /short before payday/.test(st.hero), st.hero);
    ok("no second card says it again", st.jobs.length === 0 && (st.main.match(/short before payday/g) || []).length === 1, st);
    // (and if the moves sheet is opened anyway, it doesn't say every pot has what it needs)
    await p.evaluate(() => { const b = document.createElement("button"); b.dataset.a = "nMoves"; b.id = "r5-mv"; document.body.appendChild(b); b.click(); }); await p.waitForTimeout(200);
    const sheet = await p.evaluate(() => document.querySelector("#sheets").innerText);
    ok("the moves sheet doesn't say every pot has what it needs", /No move/.test(sheet) && !/has what it needs/.test(sheet) && /short/.test(sheet), sheet);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r5s4-short-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
