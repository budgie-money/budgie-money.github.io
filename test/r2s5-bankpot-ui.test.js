// Home's "Needs you": an account at the bank with money in it that isn't matched to one in Budgie is named, with a
// Match button. Money moved into it is counted nowhere, so the moves and the Monthly check were out by that much with
// no word why. Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(800);
    let home;
    // a pot at the bank that isn't matched to anything in Budgie, with money in it
    await p.evaluate(() => {
      const S = BudgieApp.S; S.bankAsked = true;
      S.bank = {provider: "monzo", connected: true, at: Date.now(), accounts: [
        {extId: "acc_1", name: "Current account", kind: "main", balance: 50, mappedTo: "e-main"},
        {extId: "pot_new", name: "Holiday", kind: "pot", balance: 120.5, mappedTo: null},
        {extId: "pot_empty", name: "Old pot", kind: "pot", balance: 0.4, mappedTo: null},
        {extId: "pot_off", name: "Ignored pot", kind: "pot", balance: 80, mappedTo: ""}
      ]};
      BudgieApp.render();
    });
    await p.waitForTimeout(300);
    home = await p.locator("#main").innerText();
    ok("an unmatched bank pot with money in it is named, with what's in it", /Holiday \(£120\.50\) is at your bank but not in Budgie/.test(home), home.slice(-700));
    ok("one with pennies isn't", !/Old pot/.test(home));
    ok("one set to be left out isn't", !/Ignored pot/.test(home));
    const btn = p.locator('#main [data-a="go"][data-v="bank"]');
    ok("it has a Match button", (await btn.count()) === 1 && /^Match$/.test((await btn.first().innerText()).trim()));
    const fits = await btn.first().evaluate(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().height < 60);
    ok("the Match button's text fits on one line", fits);
    // (the bank's first current account, not matched yet, stands for Main: it's never "not in Budgie")
    await p.evaluate(() => { const S = BudgieApp.S; S.bank.accounts[0].mappedTo = null; S.bank.accounts[0].balance = 900; BudgieApp.render(); });
    await p.waitForTimeout(300);
    home = await p.locator("#main").innerText();
    ok("the current account that stands for Main isn't named as not in Budgie", !/Current account \(£900\.00\)/.test(home) && /Holiday \(£120\.50\)/.test(home), home.slice(-700));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
