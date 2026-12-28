// Sophie's Home on an ordinary day, when every Space has what it needs: it says she's on track, it doesn't say money
// "arrives with the moves" when there are no moves to make, and "Left to spend" is said once (the areas card is
// "What's left in each area", as the tour calls it). Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, on);

(async () => {
  const browser = await chromium.launch();
  try {
    for (const on of [true, false]) {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      const tag = on ? "Easy read: " : "";
      // her Spaces read today: the bills Space has what it needs, Main has enough
      await p.evaluate(() => { const A = BudgieApp; A.put("valuations", {id: "r2s4c-r", account: "s-rent", date: "2026-12-28", amount: 640}); A.put("valuations", {id: "r2s4c-m", account: "s-main", date: "2026-12-28", amount: 2900}); });
      await easy(p, on); await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
      const st = await p.evaluate(() => { const pc = Budgie.potCheck(BudgieApp.db(), "sophie", "2026-12-28"), t = Budgie.today(BudgieApp.db(), "sophie", "2026-12-28");
        return {moves: pc.moves.length, short: pc.short, notThere: t.tiles.reduce((s, x) => s + (x.notThere || 0), 0), arriving: t.tiles.reduce((s, x) => s + (x.arriving || 0), 0), hero: document.querySelector(".n-status").innerText, home: document.querySelector("#main").innerText, heads: [...document.querySelectorAll("#main h2")].map(h => h.innerText)}; });
      // (the old plan's held-back money no longer cuts anything when Pots is covered (round 2's F1), so the case is: no
      // moves, nothing short, nothing cut and nothing said by the engine to arrive)
      ok(tag + "the made-up day has no moves, nothing short, and nothing held back or arriving", st.moves === 0 && !(st.short > 0) && !(st.notThere > 0.004) && !(st.arriving > 0.004), st);
      ok(tag + "Home says she's on track", /You're on track/.test(st.hero) && /Every bill until payday is covered\./.test(st.hero), st.hero);
      ok(tag + "nothing 'arrives with the moves' when there are no moves", !/arrives with the moves/.test(st.home), st.home.slice(0, 500));
      ok(tag + "'Left to spend' is said once, and the areas card says what it is", (st.home.match(/Left to spend/g) || []).length === 1 && st.heads.includes("What’s left in each area"), st.heads);
      await p.evaluate(() => { const d = BudgieApp.db(); ["r2s4c-r", "r2s4c-m"].forEach(id => { const v = d.valuations.filter(x => x.id === id)[0]; if (v) BudgieApp.put("valuations", Object.assign({}, v, {deleted: true}), true); }); });
      await p.waitForTimeout(300);
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r2s4-calm-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
