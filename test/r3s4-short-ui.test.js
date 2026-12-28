// "Am I OK until payday?" when it's short: Home's "£X short before payday" and its "Left to spend" are one story.
// Left to spend is what the areas have, less exactly what's short, the line under says so, and Ethan's Sophie tab
// shows the same figure. Easy read, 320 and 360px. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const money = s => +String(s).replace(/[£,]/g, "");
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, on);
const open = async (browser, who, width) => {
  const ctx = await browser.newContext({viewport: {width, height: 780}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.clock.setFixedTime(new Date("2026-12-29T12:00:00Z"));
  await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  return {ctx, p, errors};
};
(async () => {
  const browser = await chromium.launch();
  try {
    let shown = null;
    for (const width of [320, 360]) {
      const tag = width + ": ";
      const {ctx, p, errors} = await open(browser, "sophie", width);
      await p.evaluate(() => {
        const A = BudgieApp;
        A.put("valuations", {id: "r3su-v1", account: "s-main", date: "2026-12-29", amount: 2200}); A.put("valuations", {id: "r3su-v2", account: "s-rent", date: "2026-12-29", amount: 640}); A.put("valuations", {id: "r3su-v3", account: "s-savings", date: "2026-12-29", amount: 250});
        A.put("transactions", {id: "r3su-x1", date: "2026-12-29", person: "sophie", amount: 60.35, note: "Shop", budget: "s-food", account: "s-main"});
      });
      // (sent to the sheet, so Ethan's Sophie tab, worked out there, has them too)
      await p.evaluate(() => BudgieApp.sync()); await p.waitForFunction(() => !BudgieApp.S.syncing);
      await easy(p, true); await p.waitForTimeout(250);
      const st = await p.evaluate(() => {
        const hero = document.querySelector(".n-status"), f = [...hero.querySelectorAll(".n-fact")].find(x => /Left to spend/.test(x.innerText));
        const d = BudgieApp.db(), pc = Budgie.potCheck(d, "sophie", "2026-12-29"), t = Budgie.today(d, "sophie", "2026-12-29");
        const plan = t.tiles.filter(x => /^(daily|weekly|oneoff|remainder)$/.test(x.mode)).reduce((s, x) => s + Math.max(0, x.planLeft !== undefined ? x.planLeft : x.left), 0);
        return {head: hero.querySelector("h2").innerText, sub: hero.querySelector("p").innerText, left: f.querySelector("b").innerText, plan, short: pc.short,
          areas: [...document.querySelectorAll(".n-ar .v")].reduce((s, v) => s + +v.innerText.replace(/[£,]/g, ""), 0)};
      });
      const short = money(st.head.replace(/ short.*/, ""));
      ok(tag + "Home says it's short", /short before payday/.test(st.head) && Math.abs(short - st.short) < 0.005, st);
      ok(tag + "Left to spend is the areas' money less exactly what's short", Math.abs(money(st.left) - (st.plan - st.short)) < 0.011, st);
      ok(tag + "the areas add up to Left to spend", Math.abs(st.areas - money(st.left)) < 0.011, st);
      ok(tag + "the line under says Left to spend already takes it off", /Left to spend already takes it off, so keep to that until payday\./.test(st.sub), st.sub);
      // (Ethan's Sophie tab is worked out on the sheet for its own today, the real date, not this page's clock: what her
      // Home says on that day, worked out on her phone, is what the tab should show)
      const real = new Date().toLocaleDateString("en-CA", {timeZone: "Europe/London"});
      shown = await p.evaluate(day => { const sm = Budgie.summary(BudgieApp.db(), "sophie", day); return Budgie.round((sm.leftToSpend || 0) + (sm.unplannedLeft || 0)); }, real);
      ok(tag + "no errors", errors.length === 0, errors); await ctx.close();
    }
    // Ethan's Sophie tab: the same figure
    const {ctx, p} = await open(browser, "ethan", 390);
    await p.evaluate(() => BudgieApp.go("partner")); await p.waitForTimeout(300);
    const theirs = await p.evaluate(() => { const r = [...document.querySelectorAll("#c-partner .li")].find(x => /Left to spend/.test(x.innerText)); return r ? (r.querySelector(".num") || r).innerText.trim().split("\n").pop() : ""; });
    ok("Ethan's Sophie tab shows the same Left to spend", Math.abs(money(theirs) - shown) < 0.011, {theirs, shown});
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r3s4-short-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
