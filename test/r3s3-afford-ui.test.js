// Can I afford it? on Home answers out of your spending money, and to ask about a takeaway out of Food it took five
// taps through More (More, Can I afford it, the amount, Out of, Check). Once Home has answered, the area it's out of
// can be changed right there, and the answer follows; before that, Home's card is only the amount and Check.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const w of [295, 390]) {
      const ctx = await browser.newContext({viewport: {width: w, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-12T18:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      const card = () => p.evaluate(() => { const h = [...document.querySelectorAll("#main .card")].find(c => /Can I afford it\?/.test(c.innerText)); return h ? h.innerText : ""; });
      ok(w + ": before asking, Home's card is the amount and Check, no area list", !(await p.$("#main #nAffordB")) && /Check/.test(await card()), await card());
      await p.fill("#main #nAffordAmt", "25"); await p.click("#main [data-a=nAfford]"); await p.waitForTimeout(300);
      let c = await card();
      ok(w + ": it answers out of your spending money", /From Fun/.test(c), c);
      const sel = await p.$("#main #nAffordB");
      ok(w + ": and the area can be changed beside the answer, Fun chosen", !!sel && (await sel.evaluate(s => s.options[s.selectedIndex].text)) === "Fun", c);
      await p.selectOption("#main #nAffordB", "e-food-b"); await p.waitForTimeout(300);
      c = await card();
      ok(w + ": out of Food: the answer is Food's", /From Food/.test(c) && !/From Fun/.test(c), c);
      // checking another amount keeps the area chosen
      await p.fill("#main #nAffordAmt", "30"); await p.click("#main [data-a=nAfford]"); await p.waitForTimeout(300);
      c = await card();
      ok(w + ": a new amount keeps Food", /From Food/.test(c) && /£370\.00 after/.test(c) && (await p.$eval("#main #nAffordB", s => s.value)) === "e-food-b", c);
      // More's sheet still has its own, with the same answer
      await p.evaluate(() => BudgieApp.go("more")); await p.click("#main [data-a=nAffordOpen]"); await p.waitForTimeout(300);
      await p.fill("#sheets #nAffordAmt-m", "25"); await p.selectOption("#sheets #nAffordB-m", "e-food-b"); await p.click("#sheets [data-a=nAfford]"); await p.waitForTimeout(300);
      ok(w + ": More's Can I afford it? gives the same answer", /From Food/.test(await p.evaluate(() => document.querySelector("#sheets #nAffordAns-m").innerText)));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); await p.waitForTimeout(300);
      await p.evaluate(() => BudgieApp.go("today"));
      ok(w + ": nothing on Home runs past the edge", await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      ok(w + ": buttons fit", await p.evaluate(() => [...document.querySelectorAll("#main .btn")].every(b => b.scrollWidth <= b.clientWidth)));
      ok(w + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
