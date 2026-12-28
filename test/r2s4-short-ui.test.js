// Short before payday, on Sophie's Home: whole, calm sentences (what it means, then what helps), and the moves line
// says what to do instead of the same "£X short" again. Made-up household only (the fixture's Sophie, with a £135 boiler
// part paid from Main, is short on 28 December, with one move to make; round 4: without it she isn't short, as the side
// money still to come on 31 December pays for that part of her Fun).
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { BudgieApp.put("transactions", {id: "r4-boiler", date: "2026-12-27", person: "sophie", amount: 135, note: "Boiler part", account: "s-main"}, true); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(300);
    const st = await p.evaluate(() => { const pc = Budgie.potCheck(BudgieApp.db(), "sophie", "2026-12-28"); return {short: pc.short, moves: pc.moves.length, hero: document.querySelector(".n-status").innerText, jobs: (document.querySelector(".n-jobs") || {}).innerText || ""}; });
    ok("the made-up day is short, with one move", st.short > 0 && st.moves === 1, st);
    ok("Home's top line: whole sentences, what it means then what helps", /short before payday/.test(st.hero) && /This is after the move\. Left to spend already takes it off, so keep to that until payday\./.test(st.hero) && !/Even after the moves\./.test(st.hero), st.hero);
    ok("the moves line says what to do, not the shortfall again", /1 move to make in your bank/.test(st.jobs) && /Make it first, then spend less until payday/.test(st.jobs) && !/short/.test(st.jobs), st.jobs);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r2s4-short-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
