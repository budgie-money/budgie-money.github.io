// An IOU repayment a day or two late (inside the three days a bank can take to show it): the card's tag said "Due
// yesterday" or "Due Mon 28 Dec", as if it were still to come, beside "The £200.00 isn't marked as paid yet." Now it says
// "Was due …" (round 5 sweep 4: Sophie's repayment two days late, on a Sunday). On the day it's still "Due today".
// Made-up household only (the fixture's Sofa IOU, £200 a month from 28 December).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [who, day, want] of [["sophie", "2026-12-28", /^Due today$/], ["sophie", "2026-12-29", /^Was due yesterday$/], ["sophie", "2026-12-30", /^Was due (Mon|Monday) 28 (Dec|December)$/], ["ethan", "2026-12-30", /^Was due Mon 28 Dec$/]]) {
      await fetch(new URL(links[who]).origin + "/clock?d=" + day);
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date(day + "T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(250);
      const card = await p.evaluate(() => { const c = document.querySelector(".n-iou"); return c ? {tag: c.querySelector(".n-st").innerText.trim(), text: c.innerText} : null; });
      ok(who + " on " + day + ": the tag says when it was due", card && want.test(card.tag), card);
      if (day > "2026-12-28") ok(who + " on " + day + ": and that it isn't in yet", card && /isn\u2019t marked as paid yet/.test(card.text), card);
      ok(who + " on " + day + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r5s4-iou-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
