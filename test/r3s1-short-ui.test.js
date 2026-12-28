// Short before payday is one model (round 3): on Sophie's Home, "£X short before payday" comes off what's left, so
// "Left to spend" is her areas' whole money less the shortfall, the areas add up to it, and Ethan's Sophie tab says the
// same. Before, Home said "£135.00 short" beside "Left to spend £2,385.00", which had £200 cut by another model.
// Made-up household only (the fixture's Sophie, with a £135 boiler part paid from Main, is short on 28 December; round 4:
// without it she isn't, as the side money still to come on 31 December pays for that part of her Fun).
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const pounds = s => +String(s).replace(/[^\d.]/g, "");
(async () => {
  const browser = await chromium.launch();
  // (the sheet works out the partner summary for its own day: set to the page's, so this passes on any real date)
  await fetch(new URL(links.ethan).origin + "/clock?d=2026-12-28");
  try {
    const open = async who => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }); await p.waitForTimeout(200);
      return {ctx, p, errors};
    };
    const s = await open("sophie");
    await s.p.evaluate(() => BudgieApp.put("transactions", {id: "r4-boiler", date: "2026-12-27", person: "sophie", amount: 135, note: "Boiler part", account: "s-main"}, true)); await s.p.evaluate(() => BudgieApp.sync()); await s.p.waitForFunction(() => !BudgieApp.S.syncing);
    await s.p.evaluate(() => BudgieApp.go("today")); await s.p.waitForTimeout(250);
    const home = await s.p.evaluate(() => {
      const pc = Budgie.potCheck(BudgieApp.db(), "sophie", "2026-12-28"), T = Budgie.today(BudgieApp.db(), "sophie", "2026-12-28");
      const fact = [...document.querySelectorAll(".n-fact")].find(x => /Left to spend/.test(x.innerText));
      const areas = [...document.querySelectorAll(".n-ar")].map(x => [x.querySelector(".k").innerText.trim(), x.querySelector(".v").innerText.trim()]);
      return {short: pc.short, head: document.querySelector(".n-status h2").innerText, left: fact ? fact.querySelector("b").innerText : "", areas,
        whole: T.tiles.reduce((n, x) => n + Math.max(0, x.planLeft !== undefined ? x.planLeft : x.left), 0)};
    });
    ok("sophie: the made-up day is short before payday", home.short > 0.004 && /short before payday/.test(home.head), home);
    ok("sophie: the headline's shortfall is Pots'", pounds(home.head) === Math.round(home.short * 100) / 100, home);
    ok("sophie: Left to spend is what's left less the shortfall", Math.abs(pounds(home.left) - (home.whole - home.short)) < 0.006, home);
    ok("sophie: the areas add up to Left to spend", Math.abs(home.areas.filter(a => !/Unplanned/.test(a[0])).reduce((n, a) => n + pounds(a[1]), 0) - pounds(home.left)) < 0.006, home);
    ok("sophie: no errors", s.errors.length === 0, s.errors); await s.ctx.close();
    const e = await open("ethan");
    await e.p.evaluate(() => BudgieApp.go("partner")); await e.p.waitForTimeout(300);
    const tab = await e.p.evaluate(() => { const li = [...document.querySelectorAll("#main .li")].find(x => /Left to spend/.test(x.innerText)); return li ? li.innerText : ""; });
    ok("ethan: the Sophie tab's Left to spend is her Home's", tab.indexOf(home.left) >= 0, {tab, home: home.left});
    ok("ethan: no errors", e.errors.length === 0, e.errors); await e.ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
