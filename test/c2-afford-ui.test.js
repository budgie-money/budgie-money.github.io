// The afford order (combine-2): the area it's for (the one chosen, or your spending money), then Unplanned, then what's
// spare in Main, then savings. Another area's money (the food shopping) is never used unless that area is chosen. Home's
// card and the More sheet agree, and the sheet offers the same areas Home shows (a "whatever is left" one too).
// Made-up household only.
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
    // an Unplanned budget of £100, spending from Main
    await p.evaluate(() => { BudgieApp.put("budgets", {id: "c2-unpl", person: "ethan", name: "Unplanned", amount: 100, mode: "oneoff", account: "e-main"}); BudgieApp.render(); });
    await go("today");
    const areas = await p.evaluate(() => { const r = {}; document.querySelectorAll(".n-ar").forEach(x => r[x.querySelector(".k").innerText.trim()] = +x.querySelector(".v").innerText.replace(/[£,]/g, "")); return r; });
    const spare = await p.evaluate(() => Budgie.potCheck(BudgieApp.db(), "ethan", "2026-12-28").spare);
    ok("set-up: Fun, Food and Unplanned are on Home, Food has more than Fun", areas.Fun > 0 && areas.Unplanned === 100 && areas.Food > areas.Fun + 30, areas);
    const home = async amt => { await go("today"); await p.fill("#main #nAffordAmt", String(amt)); await p.click("#main [data-a=nAfford]"); await p.waitForTimeout(100); return (await p.locator("#main .n-answer").innerText()).trim(); };
    const r1 = await home(Math.round((areas.Fun + 30) * 100) / 100);
    ok("past Fun: Unplanned covers the rest, never Food", /^Yes, with Unplanned/.test(r1) && /from Fun/.test(r1) && /from Unplanned/.test(r1) && !/Food/.test(r1), r1);
    const r2 = await home(Math.round((areas.Fun + 100 + Math.min(20, spare / 2)) * 100) / 100);
    ok("past Fun and Unplanned: what's spare in Main, never Food", spare > 1 && /^Yes, using spare money/.test(r2) && !/Food/.test(r2), [spare, r2]);
    const r3 = await home(Math.round((areas.Fun + 100 + spare + 5000) * 100) / 100);
    ok("past spare: savings or not before payday, and the other areas' money is said as kept", /^(Only with savings|Not before payday)/.test(r3) && /kept for what they're for/.test(r3), r3);
    // the More sheet: the same areas as Home, Fun first chosen; choosing Food uses Food
    await go("more"); await p.click('#main [data-a="nAffordOpen"]'); await p.waitForTimeout(150);
    const opts = await p.evaluate(() => [...document.querySelectorAll("#sheets #nAffordB-m option")].map(o => ({t: o.text, s: o.selected})));
    ok("the sheet offers the areas Home shows, with Fun chosen", Object.keys(areas).every(n => opts.some(o => o.t === n)) && opts.find(o => o.t === "Fun").s, opts);
    await p.fill("#sheets #nAffordAmt-m", String(Math.round((areas.Fun + 30) * 100) / 100)); await p.click("#sheets [data-a=nAfford]"); await p.waitForTimeout(100);
    ok("the sheet with Fun chosen says what Home says", (await p.locator("#sheets .n-answer").innerText()).trim() === r1, await p.locator("#sheets .n-answer").innerText());
    await p.selectOption("#sheets #nAffordB-m", await p.evaluate(() => [...document.querySelectorAll("#sheets #nAffordB-m option")].find(o => o.text === "Food").value)); await p.waitForTimeout(100);
    const rf = (await p.locator("#sheets .n-answer").innerText()).trim();
    ok("Food chosen: it comes from Food, as asked", /^Yes\s*From Food/.test(rf), rf);
    await p.evaluate(() => document.querySelector("#sheets [data-a=sheetclose]").click()); await p.waitForTimeout(200);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
    // Sophie: her Fun is "whatever is left", and it's in the sheet (it wasn't: only daily, weekly and one-off budgets were)
    const c2 = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), q = await c2.newPage();
    await q.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
    await q.goto(links.sophie); await q.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await q.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
    await q.evaluate(() => BudgieApp.go("more")); await q.waitForTimeout(200); await q.click('#main [data-a="nAffordOpen"]'); await q.waitForTimeout(150);
    const so = await q.evaluate(() => [...document.querySelectorAll("#sheets #nAffordB-m option")].map(o => ({t: o.text, s: o.selected})));
    ok("Sophie's sheet has her Fun (whatever is left), chosen", so.some(o => o.t === "Fun" && o.s), so);
    await c2.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
