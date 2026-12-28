// Home's "A bit fast" (combine 3): the headline and each area's line say it by one rule. One tank of fuel early in the
// pay month is ahead of the line but isn't "a bit fast" (round 3 sweep 3 saw "A bit fast on Fuel" head Home for ten days
// after one fill-up); small payments adding up well ahead of the line, heading to run out before payday, are (round 1's
// O10), in the headline and on the area's line. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const idle = p => p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.put("transactions", {id: "c3f-tank", date: "2026-12-26", person: "ethan", amount: 45, note: "Fuel station", budget: "e-fuel", account: "e-car"}); BudgieApp.go("today"); });
    await idle(p); await p.waitForTimeout(300);
    const pace = await p.evaluate(() => Budgie.today(BudgieApp.db(), "ethan", "2026-12-27").tiles.find(x => x.id === "e-fuel").pace);
    ok("one tank: Fuel is ahead of the line (the old rule called that fast)", pace < -1, pace);
    let head = await p.locator(".n-status h2").innerText(), fuel = await p.locator(".n-ar", {hasText: "Fuel"}).innerText();
    ok("one tank: Home's headline isn't 'A bit fast on Fuel'", !/A bit fast/.test(head), head);
    ok("one tank: Fuel's line doesn't say it either", !/A bit fast/.test(fuel) && !/fast/.test(await p.locator(".n-ar", {hasText: "Fuel"}).getAttribute("class")), fuel);
    // small payments every day on Fun, well ahead of the line: that is fast, said in the headline and on Fun's line
    await p.evaluate(() => { for (let i = 0; i < 4; i++) BudgieApp.put("transactions", {id: "c3f-fun" + i, date: Budgie.addDays("2026-12-24", i), person: "ethan", amount: 22, note: "Cafe", budget: "e-fun", account: "e-main"}); BudgieApp.go("today"); });
    await idle(p); await p.waitForTimeout(300);
    head = await p.locator(".n-status h2").innerText();
    const fun = await p.locator(".n-ar", {hasText: "Fun"}).innerText();
    ok("drift: Home says 'A bit fast on Fun'", /A bit fast on Fun/.test(head), head);
    ok("drift: Fun's line says so in words", /A bit fast\./.test(fun) && /fast/.test(await p.locator(".n-ar", {hasText: "Fun"}).getAttribute("class")), fun);
    ok("drift: Fuel's one tank still isn't", !/A bit fast/.test(await p.locator(".n-ar", {hasText: "Fuel"}).innerText()));
    // a weekly area spending fast says what keeps it on track a week, as its own line does, not "a day"
    await p.evaluate(() => { for (let i = 0; i < 4; i++) BudgieApp.put("transactions", {id: "c3f-fun" + i, deleted: true}); for (let i = 0; i < 8; i++) BudgieApp.put("transactions", {id: "c3f-food" + i, date: Budgie.addDays("2026-12-24", i % 4), person: "ethan", amount: 24, note: "Corner shop", budget: "e-food-b", account: "e-food"}); BudgieApp.go("today"); });
    await idle(p); await p.waitForTimeout(300);
    head = await p.locator(".n-status h2").innerText();
    const sub = await p.locator(".n-status p").first().innerText();
    ok("weekly: Home says 'A bit fast on Food'", /A bit fast on Food/.test(head), head);
    ok("weekly: and what keeps it on track a week", /a week from now keeps it on track/.test(sub) && !/a day/.test(sub), sub);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
