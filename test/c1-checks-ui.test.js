// Budgie 2 never opens on a list to check: the figures Budgie guessed at set-up are one quiet line on Home (and the old
// layout keeps its once-a-day sheet). Made-up household only (test/server.js).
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
    // a figure Budgie guessed when it was set up, saved and synced the way set-up saves it
    await p.evaluate(() => BudgieApp.put("settings", {id: "ethan:check:c1-rent", person: "ethan", key: "check:c1-rent", value: JSON.stringify({t: "Your rent is £900.00 a month", a: "go", v: "bills"})}, true));
    await p.waitForFunction(() => !BudgieApp.S.syncing && !BudgieApp.S.data.queue.length, null, {timeout: 10000}).catch(() => {});
    await p.evaluate(() => { localStorage.removeItem("budgie.checkSeen"); });
    await p.reload(); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(1200);
    const sheet = await p.evaluate(() => (document.querySelector("#sheets") || {}).innerText || "");
    ok("Budgie 2: no 'A few things to check' sheet pops up over Home", !/A few things to check/.test(sheet), sheet.slice(0, 200));
    const home = await p.locator("#main").innerText();
    ok("Budgie 2: Home has one quiet line for the guessed figures", /(One figure|\d+ figures) Budgie guessed when it was set up/.test(home), home.slice(-500));
    await p.locator('#main [data-a="go"][data-v="checks"]').first().click(); await p.waitForTimeout(200);
    ok("its Check button opens the figures to check", /Your rent is £900\.00 a month/.test(await p.locator("#main").innerText()));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
