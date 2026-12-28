// Home's moves with a bank that has stopped reading: "Nothing to tick" and "Done in my bank" only while the bank has
// read the main account in the last 3 days (Budgie.bankSees, the emails' rule too). After that the moves are ticked in
// Budgie again ("I've done these" saves them), so they aren't asked for over and over. Made-up household only
// (test/server.js); the bank's readings are added to what the sheet sends, as the bank feed would have written them.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const READ = "2026-12-20", bal = {"e-main": 3000, "e-bills": 0, "e-food": 0, "e-car": 0};
async function open(browser, when) {
  const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [], asked = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.route("**/exec", async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.action) { asked.push(body.action); return route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({ok: false, error: "Not now"})}); }
    const resp = await route.fetch(), j = await resp.json();
    if (j.ok && j.rows && j.rows.valuations && j.full) Object.keys(bal).forEach((a, i) => j.rows.valuations.push({id: "bk-" + a + "-" + READ, account: a, date: READ, amount: bal[a], note: "from Monzo", updated: 1 + i, by: "bank", deleted: ""}));
    return route.fulfill({response: resp, json: j});
  });
  await p.clock.setFixedTime(new Date(when + "T12:00:00Z"));
  await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(800);
  return {ctx, p, errors, asked};
}
(async () => {
  const browser = await chromium.launch();
  try {
    // the bank read Main yesterday: done when the bank shows them
    let s = await open(browser, "2026-12-21");
    let card = await s.p.locator(".n-jobs, #main").first().innerText();
    await s.p.evaluate(() => BudgieApp.go("today")); await s.p.locator('[data-a="nMoves"]').first().click(); await s.p.waitForTimeout(400);
    let sheet = await s.p.locator("#sheets").innerText();
    ok("read yesterday: nothing to tick", /Nothing to tick/.test(sheet), sheet.slice(0, 500));
    ok("read yesterday: the button is Done in my bank", (await s.p.locator('#sheets [data-a="nMovesDone"]').innerText()).trim() === "Done in my bank");
    ok("no errors (fresh)", s.errors.length === 0, s.errors);
    await s.ctx.close();
    // a fortnight on, no reading since: the bank has stopped, so the moves are ticked in Budgie
    s = await open(browser, "2027-01-03");
    await s.p.locator('[data-a="nMoves"]').first().click(); await s.p.waitForTimeout(400);
    sheet = await s.p.locator("#sheets").innerText();
    const label = (await s.p.locator('#sheets [data-a="nMovesDone"]').innerText()).trim();
    ok("stopped: no 'Nothing to tick'", !/Nothing to tick/.test(sheet), sheet.slice(0, 500));
    ok("stopped: the button saves the moves", /^I've done (it|these)$/.test(label), label);
    const before = await s.p.evaluate(() => BudgieApp.S.data.queue.length);
    await s.p.locator('#sheets [data-a="nMovesDone"]').click(); await s.p.waitForTimeout(500);
    const queued = await s.p.evaluate(() => (BudgieApp.S.data.tables.moves || []).filter(m => /^check:2027-01-03:/.test(m.key || "")).length);
    ok("the moves are saved (not a bank check that can't happen)", queued > 0 && s.asked.indexOf("bank.syncNow") < 0, {queued, before, asked: s.asked});
    ok("no errors (stopped)", s.errors.length === 0, s.errors);
    await s.ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
