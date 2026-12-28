// One answer to "can I afford it?" (O5): Home's card, the More sheet (Check and the "Out of" choice alike) and Can I buy
// this? give the same verdict for the same price, from the areas' left as Home shows it, then what's spare in Main, then
// savings. Before, the sheet's Check ignored "Out of", the choice gave a different answer, and Can I buy this? went by
// the allowance built up so far. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    const go = async (v) => { await p.evaluate(v => BudgieApp.go(v), v); await p.waitForTimeout(200); };
    await go("today");
    const fig = await p.evaluate(() => { const r = {}; document.querySelectorAll(".n-ar").forEach(x => r[x.querySelector(".k").innerText.trim()] = +x.querySelector(".v").innerText.replace(/[£,]/g, "")); return {areas: r, spare: Budgie.potCheck(BudgieApp.db(), "ethan", "2026-12-28").spare}; });
    const have = Object.values(fig.areas).reduce((t, v) => t + v, 0), fun = fig.areas.Fun;
    const cases = [["one area", fun - 10, /^Yes$/], ["past Fun", fun + 10, /^Yes, using spare money$/], ["past the areas", have + 20, /^Yes, using spare money$/], ["past spare too", have + fig.spare + 30, /^(Only with savings|Not before payday)$/]];
    for (const [what, amt0] of cases) {
      const amt = String(Math.round(amt0 * 100) / 100);
      await go("today"); await p.fill("#main #nAffordAmt", amt); await p.click("#main [data-a=nAfford]"); await p.waitForTimeout(100);
      const home = (await p.locator("#main .n-answer b").innerText()).trim();
      await go("more"); await p.click('#main [data-a="nAffordOpen"]'); await p.waitForTimeout(150);
      await p.fill("#sheets #nAffordAmt-m", amt); await p.click("#sheets [data-a=nAfford]"); await p.waitForTimeout(100);
      const sheet = (await p.locator("#sheets .n-answer b").innerText()).trim();
      const funId = await p.evaluate(() => [...document.querySelectorAll("#sheets #nAffordB-m option")].find(o => /Fun/.test(o.text)).value);
      const foodId = await p.evaluate(() => [...document.querySelectorAll("#sheets #nAffordB-m option")].find(o => /Food/.test(o.text)).value);
      await p.selectOption("#sheets #nAffordB-m", foodId); await p.waitForTimeout(100);
      const sheetFood = (await p.locator("#sheets .n-answer b").innerText()).trim();
      await p.evaluate(() => document.querySelector("#sheets [data-a=sheetclose]").click()); await p.waitForTimeout(300);
      await go("purchase"); await p.fill("#flowBuyAmount", amt); await p.selectOption("#flowBuyBudget", funId); await p.click("[data-a=flowBuyCheck]"); await p.waitForTimeout(150);
      const buy = (await p.locator('[data-flow-result="purchase"] h2').innerText()).trim(), buyText = await p.locator('[data-flow-result="purchase"]').innerText();
      ok(what + " (£" + amt + "): Home, the More sheet and Can I buy this? give one answer", home === sheet && sheet === buy, {home, sheet, buy});
      // (choosing another area makes it the one tried first: Food's money is used only when Food is chosen)
      ok(what + " (£" + amt + "): with Food chosen, the answer goes by Food", +amt <= fig.areas.Food ? /^Yes$/.test(sheetFood) : sheetFood !== "Yes", {sheet, sheetFood, food: fig.areas.Food});
      ok(what + " (£" + amt + "): Can I buy this? still says what it does to the goal", /House deposit/.test(buyText), buyText.slice(0, 400));
    }
    // the chosen area is tried first: Food chosen, a price Food has room for, the answer starts from Food
    await go("more"); await p.click('#main [data-a="nAffordOpen"]'); await p.waitForTimeout(150);
    await p.selectOption("#sheets #nAffordB-m", await p.evaluate(() => [...document.querySelectorAll("#sheets #nAffordB-m option")].find(o => /Food/.test(o.text)).value));
    await p.fill("#sheets #nAffordAmt-m", "5"); await p.click("#sheets [data-a=nAfford]"); await p.waitForTimeout(100);
    ok("the sheet's Check goes by the area chosen", /^Yes\s*From Food/.test(await p.locator("#sheets .n-answer").innerText()), await p.locator("#sheets .n-answer").innerText());
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
