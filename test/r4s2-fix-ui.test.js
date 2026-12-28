// Round 4 sweep 2: what in the Google Sheet needs putting right by hand (sheetIssues, sent with each sync) is one line in
// Home's Needs you, and See says what each one is and what to do. Made-up household only (test/server.js).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    const dup = {tab: "transactions", row: 9, kind: "id", text: "Rows 4 and 9 of the transactions tab have the same id, \u201ctx-1\u201d. Budgie only counts row 4. If row 9 is a different one, give it a new id (any text no other row uses). If it's a copy, delete row 9."};
    let issues = [dup], fail = null;
    await p.route("**/exec", async route => {
      const body = JSON.parse(route.request().postData() || "{}");
      if (body.action) return route.continue();
      if (fail) return route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(fail)});
      const resp = await route.fetch(), j = await resp.json();
      if (j.ok) j.sheetIssues = issues;
      return route.fulfill({response: resp, json: j});
    });
    await p.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(800);
    let home = await p.locator("#main").innerText();
    ok("one line on Home", /Your Google Sheet has one thing to put right/.test(home), home.slice(-500));
    const see = p.locator('#main [data-a="nSheetFix"]');
    ok("with a See button", (await see.count()) === 1 && (await see.innerText()).trim() === "See");
    await see.click(); await p.waitForTimeout(300);
    const sheet = await p.locator("#sheets").innerText();
    ok("See says which rows and what to do", /Rows 4 and 9 of the transactions tab have the same id/.test(sheet) && /delete row 9/.test(sheet), sheet);
    ok("the button fits on one line", await p.evaluate(() => [...document.querySelectorAll('#main [data-a="nSheetFix"], #sheets .btn')].every(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().height < 60)));
    await p.click('#sheets [data-a="sheetclose"]'); await p.waitForTimeout(200);
    ok("kept with the data on this phone", await p.evaluate(() => Array.isArray(BudgieApp.S.data.sheetIssues) && BudgieApp.S.data.sheetIssues.length === 1));
    issues = [dup, Object.assign({}, dup, {row: 10, text: "Rows 4 and 10 of the transactions tab have the same id."})];
    await p.evaluate(() => BudgieApp.sync(false)); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.waitForTimeout(300);
    ok("two things", /Your Google Sheet has 2 things to put right/.test(await p.locator("#main").innerText()));
    issues = [];
    await p.evaluate(() => BudgieApp.sync(false)); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.waitForTimeout(300);
    ok("gone once it's put right", !/Your Google Sheet/.test(await p.locator("#main").innerText()));
    // the sheet's layout needs putting right (a heading renamed by hand): the sync stops, and Home keeps working from this
    // phone's copy, with the same figures, and says so
    const before = await p.evaluate(() => JSON.stringify(BudgieApp.S.data.tables.transactions || []));
    const left0 = await p.locator("#main").innerText();
    const head = {tab: "transactions", kind: "head", text: "The transactions tab has no \u201camount\u201d heading in row 1. Its heading reads \u201cAmount\u201d: change it back to \u201camount\u201d, exactly as written here."};
    fail = {ok: false, error: "Your Google Sheet needs putting right before Budgie can sync, so nothing was saved or changed. Your changes wait on this phone. " + head.text, sheetIssues: [head]};
    await p.evaluate(() => BudgieApp.sync(false)); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.waitForTimeout(300);
    home = await p.locator("#main").innerText();
    ok("a layout problem is on Home", /Your Google Sheet has one thing to put right/.test(home), home.slice(-400));
    ok("the phone's copy is kept as it was", before === await p.evaluate(() => JSON.stringify(BudgieApp.S.data.tables.transactions || [])));
    ok("and Home's figures with it", (left0.match(/£[\d,]+\.\d\d/g) || []).slice(0, 3).join() === (home.match(/£[\d,]+\.\d\d/g) || []).slice(0, 3).join(), [left0.slice(0, 200), home.slice(0, 200)]);
    await p.locator('#main [data-a="nSheetFix"]').click(); await p.waitForTimeout(300);
    ok("See says what to change back", /change it back to \u201camount\u201d/.test(await p.locator("#sheets").innerText()));
    await p.click('#sheets [data-a="sheetclose"]'); await p.waitForTimeout(200);
    ok("the top says it isn't synced", /Not synced/.test(await p.locator("header, .top, body").first().innerText()));
    fail = null; issues = [];
    await p.evaluate(() => BudgieApp.sync(false)); await p.waitForFunction(() => !BudgieApp.S.syncing); await p.waitForTimeout(300);
    ok("put right: gone, and synced", !/Your Google Sheet/.test(await p.locator("#main").innerText()) && await p.evaluate(() => !BudgieApp.S.lastError));
    // Show and tell never shows it
    issues = [dup];
    await p.evaluate(() => BudgieApp.sync(false)); await p.waitForFunction(() => !BudgieApp.S.syncing);
    await p.evaluate(() => BudgieApp.setDemo(true)); await p.waitForTimeout(600); await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(400);
    ok("not in Show and tell", !/Your Google Sheet/.test(await p.locator("#main").innerText()));
    await p.evaluate(() => BudgieApp.setDemo(false)); await p.waitForTimeout(400);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
