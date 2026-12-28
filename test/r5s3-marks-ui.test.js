// The line on a pot's bar (what it needs) has the same thin gap round it as the line on Home's area bars, so it shows
// on a full bar in every look: white on a pale green bar, or dark on a dark green one, it all but disappeared. Made-up household only.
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
    for (const look of [{}, {mode: "dark"}, {special: "contrastdark"}, {special: "comic"}]) {
      await p.evaluate(t => { Object.assign(BudgieApp.S.prefs, {mode: "light", colour: "", special: ""}, t); BudgieApp.go("pots"); }, look); await p.waitForTimeout(100);
      const r = await p.evaluate(() => { const card = getComputedStyle(document.querySelector(".n-pot").closest(".card")).backgroundColor; return {card, marks: [...document.querySelectorAll(".n-bar b")].map(b => getComputedStyle(b).boxShadow)}; });
      ok(JSON.stringify(look) + ": Pots has bars with a line for what's needed", r.marks.length > 0, r);
      ok(JSON.stringify(look) + ": each line has a gap the card's colour round it", r.marks.every(s => s.indexOf(r.card) === 0 && / 1.5px$/.test(s)), r);
    }
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r5s3-marks-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
