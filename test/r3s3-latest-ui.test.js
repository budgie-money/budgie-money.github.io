// Home's Latest payments says what each payment's area has left, but that's this pay month's figure: on payday a
// fill-up from last week read "Shell £30.00 · Fuel · £80.00 left", as if Fuel still had all of it after that payment.
// A payment from an earlier pay month says where it went, without this month's left beside it.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const open = async (iso) => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date(iso));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
      return {ctx, p, errors};
    };
    const rows = (p) => p.evaluate(() => [...document.querySelectorAll(".n-pay")].map(x => x.innerText.replace(/\n/g, " ")));
    // the day before payday (Thursday 24 December): a fill-up, then on payday a food shop
    let {ctx, p, errors} = await open("2026-12-22T18:00:00Z");
    await p.evaluate(() => { BudgieApp.put("transactions", {id: "t-latest-fuel", date: "2026-12-22", person: "ethan", amount: 30, budget: "e-fuel", account: "e-main", note: "Fuel station"}, true); BudgieApp.go("today"); });
    let r = await rows(p);
    ok("in its own pay month, a payment says what its area has left", r.some(x => /Fuel station/.test(x) && /Fuel £[\d,.]+ left/.test(x)), r);
    await p.waitForTimeout(1500); await ctx.close();
    ({ctx, p, errors} = await open("2026-12-24T18:00:00Z"));
    await p.evaluate(() => { BudgieApp.put("transactions", {id: "t-latest-food", date: "2026-12-24", person: "ethan", amount: 10, budget: "e-food-b", account: "e-main", note: "Corner shop"}, true); BudgieApp.go("today"); });
    r = await rows(p);
    const fuel = r.find(x => /Fuel station/.test(x)) || "", food = r.find(x => /Corner shop/.test(x)) || "";
    ok("on payday, last pay month's fill-up says where it went, without this month's left", /Fuel/.test(fuel) && !/left|over/.test(fuel), fuel);
    ok("and today's shop still says what Food has left", /Food £[\d,.]+ left/.test(food), food);
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
