// Home's "Needs you": a Lifetime ISA or cash ISA due its monthly look is its own line, by name, and isn't counted as a
// figure Budgie guessed when it was set up (they were all lumped together as "2 figures Budgie guessed when it was set
// up", though nothing had been guessed). Made-up household only (test/server.js).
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
    const due = await p.evaluate(() => Budgie.checks(BudgieApp.db(), "ethan", "2026-12-10").map(c => c.id));
    ok("(setup) the made-up Lifetime ISA is due its monthly look", due.some(id => /^lisa-month-/.test(id)), due);
    let home = await p.locator("#main").innerText();
    ok("the Lifetime ISA's monthly look is its own line, by name", /Time to update what's in Lifetime ISA/.test(home), home.slice(-600));
    ok("and isn't called a figure Budgie guessed when it was set up", !/figures? Budgie guessed when it was set up/.test(home), home.slice(-600));
    // (nor in Settings' To check row, or the list it opens)
    await p.evaluate(() => BudgieApp.go("settings")); await p.waitForTimeout(250);
    let set = await p.locator("#main").innerText();
    ok("Settings: the To check row doesn't call ISA values guesses", !/Budgie guessed/.test(set) && /things? to check/.test(set) && /Update what's in your ISAs/.test(set), set.slice(0, 300));
    await p.evaluate(() => BudgieApp.go("checks")); await p.waitForTimeout(250);
    set = await p.locator("#main").innerText();
    ok("the list says to update the ISAs, not that Budgie guessed", !/had to guess/.test(set) && /Update what's in your ISAs from their apps/.test(set), set.slice(0, 300));
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
    // a figure Budgie did guess at set-up still has its own line, counted on its own
    await p.evaluate(() => BudgieApp.put("settings", {id: "ethan:check:r2-rent", person: "ethan", key: "check:r2-rent", value: JSON.stringify({t: "Your rent is £900.00 a month", a: "go", v: "bills"})}, true));
    await p.waitForFunction(() => !BudgieApp.S.syncing && !BudgieApp.S.data.queue.length, null, {timeout: 10000}).catch(() => {});
    await p.evaluate(() => BudgieApp.render()); await p.waitForTimeout(300);
    home = await p.locator("#main").innerText();
    ok("a set-up guess is counted on its own: One figure", /One figure Budgie guessed when it was set up/.test(home), home.slice(-600));
    ok("next to the Lifetime ISA's line", /Time to update what's in Lifetime ISA/.test(home), home.slice(-600));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
