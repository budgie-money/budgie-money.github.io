// Home's "Needs you" names a bank account that isn't matched in Budgie straight after the normal sync, from what the
// sheet sends with it (bankLoose), without the Bank screen or its status being read first. Once the Bank screen's
// fresh status is there, it goes by that (a pot matched there goes at once). Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    let loose = [{extId: "pot_new", name: "Holiday", kind: "pot", balance: 120.5}], statusAsked = 0;
    // the sheet's answer to a sync carries the list; bank.status is never answered (as if the Bank screen was never opened)
    await p.route("**/exec", async route => {
      const body = JSON.parse(route.request().postData() || "{}");
      if (body.action === "bank.status") { statusAsked++; return route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({ok: false, error: "Not now"})}); }
      const resp = await route.fetch(), j = await resp.json();
      if (!body.action && j.ok) j.bankLoose = loose;
      return route.fulfill({response: resp, json: j});
    });
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(800);
    let home = await p.locator("#main").innerText();
    ok("named on Home from the sync alone", /Holiday \(£120\.50\) is at your bank but not in Budgie/.test(home), home.slice(-600));
    ok("the bank's status wasn't there to tell it", !(await p.evaluate(() => !!(BudgieApp.S.bank && BudgieApp.S.bank.accounts))));
    ok("it has a Match button to the Bank screen", (await p.locator('#main [data-a="go"][data-v="bank"]').count()) === 1);
    // kept with the phone's copy, so it's there when Budgie opens again before the next sync
    ok("kept with the data on this phone", await p.evaluate(() => Array.isArray(BudgieApp.S.data.bankLoose) && BudgieApp.S.data.bankLoose[0].name === "Holiday"));
    // matched since (the sheet's next answer has nothing): gone after the next sync
    loose = [];
    await p.evaluate(() => BudgieApp.sync(false)); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.waitForTimeout(300);
    home = await p.locator("#main").innerText();
    ok("gone once the sheet says it's matched", !/Holiday/.test(home), home.slice(-400));
    // the Bank screen's own fresh status wins over the sync's list (matched there: gone at once)
    loose = [{extId: "pot_new", name: "Holiday", kind: "pot", balance: 120.5}];
    await p.evaluate(() => BudgieApp.sync(false)); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.waitForTimeout(300);
    ok("back when the sheet lists it again", /Holiday \(£120\.50\)/.test(await p.locator("#main").innerText()));
    await p.evaluate(() => { const S = BudgieApp.S; S.bank = {provider: "monzo", connected: true, at: Date.now(), accounts: [{extId: "acc_1", name: "Current account", kind: "main", balance: 50, mappedTo: null}, {extId: "pot_new", name: "Holiday", kind: "pot", balance: 120.5, mappedTo: "e-food"}]}; BudgieApp.render(); });
    await p.waitForTimeout(300);
    ok("the Bank screen's fresh status wins", !/Holiday/.test(await p.locator("#main").innerText()));
    // Show and tell never shows your real bank's accounts
    await p.evaluate(() => { BudgieApp.S.bank = null; BudgieApp.setDemo(true); }); await p.waitForTimeout(600);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(400);
    ok("not in Show and tell", !/Holiday/.test(await p.locator("#main").innerText()));
    await p.evaluate(() => BudgieApp.setDemo(false)); await p.waitForTimeout(400);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
