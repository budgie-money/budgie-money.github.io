// Home's weekly area line: "£0.00 left this week. More on <day>" names the first week that really brings money. A
// week gone well over (more than this week's and next week's money spent) used to name the next week's start anyway,
// and on that day there was still nothing. Made-up household only (test/server.js).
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
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); });
    await p.waitForTimeout(200);
    // the week's money, and the pay month, as the engine has them
    const info = await p.evaluate(() => { const d = BudgieApp.db(), t = Budgie.today(d, "sophie", "2026-12-28"), x = t.tiles.find(y => y.id === "s-food"), per = Budgie.periodAt(d, "sophie", "2026-12-28"); return {week: x.week, avail: x.amount, spent: x.spent, start: per.start, next: per.next}; });
    ok("the fixture has a weekly Food with money each week", info.week > 1 && info.avail > info.week * 3, info);
    const card = async () => (await p.locator("#main").innerText());
    const spend = async (id, amount) => { await p.evaluate(([id, amount]) => { BudgieApp.put("transactions", {id: id, date: "2026-12-28", person: "sophie", amount: amount, note: "Shop", budget: "s-food", account: "s-main", source: "bank"}); BudgieApp.go("today"); }, [id, amount]); await p.waitForTimeout(250); };
    // (this week and next week's money spent, and a bit of the week after's: more comes the week after next)
    const nWeeks = Math.ceil((Math.round((Date.parse("2026-12-28") - Date.parse(info.start)) / 864e5) + 1) / 7);
    const target = B => Math.round((info.week * (nWeeks + 1) + 5 - info.spent) * 100) / 100;
    await spend("r3w-1", target());
    const expect = new Date(Date.parse(info.start) + 7 * (nWeeks + 1) * 864e5).toISOString().slice(0, 10);
    const nice = await p.evaluate(d => { const x = new Date(d + "T12:00:00Z"); return x.toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short", timeZone: "UTC"}).replace(",", ""); }, expect);
    let home = await card();
    ok("a week gone well over names the week that brings money", /£0\.00 left this week\. More on/.test(home) && home.indexOf("More on " + nice) >= 0, {expect: expect, nice: nice, home: home.slice(0, 600)});
    const nextStart = new Date(Date.parse(info.start) + 7 * nWeeks * 864e5).toISOString().slice(0, 10);
    const niceNext = await p.evaluate(d => { const x = new Date(d + "T12:00:00Z"); return x.toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short", timeZone: "UTC"}).replace(",", ""); }, nextStart);
    ok("not the next week's start, which has nothing", home.indexOf("More on " + niceNext) < 0, {niceNext: niceNext});
    // (on that next week's start the line still says £0.00, and the same day: so the day named was right)
    await p.clock.setFixedTime(new Date(nextStart + "T12:00:00Z"));
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
    home = await card();
    ok("on the next week's start there's still nothing, and the same day is named", /£0\.00 left this week\. More on/.test(home) && home.indexOf("More on " + nice) >= 0, home.slice(0, 600));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
