// Budgie on a new phone, or after its storage was cleared (reinstalled): the connect link brings everything back from
// the sheet, the look included: colour, Easy read and text size.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const phone = async () => { const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(); await p.clock.setFixedTime(new Date("2026-12-12T18:00:00Z")); await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me === "sophie" && !BudgieApp.S.syncing); return [ctx, p]; };
    let [ctx, p] = await phone();
    const payments0 = await p.evaluate(() => BudgieApp.db().transactions.length);
    await p.evaluate(() => BudgieApp.go("themes")); await p.click('main [data-a="tcolour"][data-v="purple"]'); await p.click('main [data-a="tsize"][data-v="larger"]');
    await p.evaluate(() => BudgieApp.go("settings")); await p.check('main input[data-v="easy"], main input[data-c="easy"]').catch(async () => { await p.evaluate(() => { const el = [...document.querySelectorAll("main input[type=checkbox]")].find(x => /Easy read/.test(x.closest("label").innerText)); el.click(); }); });
    await p.evaluate(() => BudgieApp.put("transactions", {id: "t-reinstall", date: "2026-12-11", person: "sophie", amount: 4.2, budget: "s-fun", account: "s-main", note: "Before the reinstall"}));
    await p.waitForFunction(() => BudgieApp.S.data.queue.length === 0 && !BudgieApp.S.syncing, null, {timeout: 15000});
    const was = await p.evaluate(() => ({size: BudgieApp.S.prefs.size, colour: BudgieApp.S.prefs.colour, easy: document.body.classList.contains("easy"), fs: getComputedStyle(document.documentElement).getPropertyValue("--fs").trim()}));
    ok("(set on the first phone: purple, Larger text, Easy read)", was.size === "larger" && was.colour === "purple" && was.easy && was.fs === "19px", was);
    await ctx.close();
    [ctx, p] = await phone();   // (a phone with nothing saved, opened with the same connect link)
    await p.waitForTimeout(300);
    const now = await p.evaluate(() => ({size: BudgieApp.S.prefs.size, colour: BudgieApp.S.prefs.colour, easy: document.body.classList.contains("easy"), fs: getComputedStyle(document.documentElement).getPropertyValue("--fs").trim(), pay: BudgieApp.db().transactions.some(x => x.id === "t-reinstall"), n: BudgieApp.db().transactions.length}));
    ok("the payments come back", now.pay && now.n === payments0 + 1, now);
    ok("the colour comes back", now.colour === "purple", now);
    ok("Easy read comes back", now.easy, now);
    ok("and the text size comes back", now.size === "larger" && now.fs === "19px", now);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
