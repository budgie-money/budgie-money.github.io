// Home's "A bit fast" card wears the "a bit fast" colour (the same amber as the area's bar), never the theme colour: in a
// red or pink look the theme colour is the colour of "over", so a calm "a bit fast" read as an alarm. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 400) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => {
      const A = BudgieApp, food = A.db().budgets.filter(b => b.person === "ethan" && /food/i.test(b.name))[0].id;
      [["r5f-1", "2026-12-24", 121.75], ["r5f-2", "2026-12-29", 88.1]].forEach(([id, date, amount]) => A.put("transactions", {id, date, person: "ethan", amount, note: "Made-up shop", budget: food, account: "e-main"}));
    });
    for (const look of [{special: "comic"}, {special: "sweets"}, {colour: "#C2185B"}, {colour: "#C2185B", mode: "dark"}, {}, {special: "dragon"}]) {
      await p.evaluate(t => { Object.assign(BudgieApp.S.prefs, {mode: "light", colour: "", special: ""}, t); BudgieApp.go("today"); }, look); await p.waitForTimeout(150);
      const r = await p.evaluate(() => { const h = document.querySelector(".n-status"), cs = getComputedStyle(document.documentElement), st = getComputedStyle(h).getPropertyValue("--st").trim();
        return {head: h.querySelector("h2").textContent, cls: h.className, st, warn: cs.getPropertyValue("--warn").trim(), accent: cs.getPropertyValue("--accent").trim(), bar: getComputedStyle(document.querySelector(".n-ar.fast .bar i") || h).backgroundColor}; });
      const tag = JSON.stringify(look) + ": ";
      ok(tag + "Home says it's a bit fast", /^A bit fast on /.test(r.head) && /n-act/.test(r.cls), r);
      ok(tag + "the card is tinted with the 'a bit fast' colour, not the theme colour", r.st.toLowerCase() === r.warn.toLowerCase(), r);
    }
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r5s3-fast-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
