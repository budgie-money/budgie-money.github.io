// Screen headings say where you are and where you came from: a screen opened from Home says "Home" (Home's own title is
// a greeting, so the budget editor read "Hi Ethan / Change budget"), and Your account has its own heading instead of
// Home's date and greeting. Made-up household only.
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
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(150);
    await p.click('#main .n-ar[data-v="e-fun"]'); await p.waitForTimeout(150);
    await p.click('#sheets [data-a=edit]'); await p.waitForTimeout(250);
    const top = await p.locator("#top").innerText();
    ok("the budget editor, from Home, says Home", /Home/.test(top) && !/Hi Ethan/.test(top), top);
    await p.evaluate(() => BudgieApp.go("settings")); await p.waitForTimeout(150);
    await p.click('#main [data-v="account"]'); await p.waitForTimeout(150);
    const acc = await p.locator("#top").innerText();
    ok("Your account has its own heading", /Your account/.test(acc) && !/Hi Ethan/.test(acc), acc);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
