// An IOU paid back a few pennies over (the last standing order at the usual amount, which the bank feed now books as the
// last repayment, with the pennies over to give back): Budgie 2's Needs you says what to give back, on both phones, and
// one tap records it. Money owed said "Your Needs you list keeps track" but Budgie 2's Needs you never listed it.
// Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  const open = async who => { const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message)); await p.clock.setFixedTime(new Date("2027-03-01T12:00:00Z"));
    await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); return {ctx, p, errors}; };
  const needs = p => p.evaluate(() => { const c = [...document.querySelectorAll("#main .card")].find(x => /Needs you/.test(x.innerText)); return c ? c.innerText : ""; });
  try {
    {
      const {ctx, p, errors} = await open("sophie");
      // the sofa (£600) paid back in three, the last one 4p over
      await p.evaluate(() => { [["2026-12-28", 200], ["2027-01-28", 200], ["2027-02-26", 200.04]].forEach(([d, a], i) => BudgieApp.put("settlements", {id: "c2p-" + i, date: d, from: "sophie", to: "ethan", amount: a, loan: "sofa", key: "loan:sofa:" + d}, true)); });
      await p.evaluate(() => BudgieApp.sync(false)); await p.waitForTimeout(800);
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
      const n = await needs(p);
      ok("sophie: Needs you says Ethan gives her the pennies back", /Ethan gives you £0\.04 back: Sofa was paid back £0\.04 over/.test(n), n);
      ok("sophie: no errors", errors.length === 0, errors); await ctx.close();
    }
    {
      const {ctx, p, errors} = await open("ethan");
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
      const n = await needs(p);
      ok("ethan: Needs you says to give £0.04 back to Sophie", /Give £0\.04 back to Sophie: Sofa was paid back £0\.04 over/.test(n), n);
      await p.click('#main [data-a="nIouBack"]'); await p.waitForTimeout(250);
      ok("ethan: Done records it, and the line goes", !/back to Sophie/.test(await needs(p)) && await p.evaluate(() => Math.abs(Budgie.loans(BudgieApp.db(), "ethan", "2027-03-01").find(l => l.id === "sofa").left) < 0.005), await needs(p));
      ok("ethan: with Undo", /Undo/.test(await p.evaluate(() => document.body.innerText)));
      ok("ethan: no errors", errors.length === 0, errors); await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
