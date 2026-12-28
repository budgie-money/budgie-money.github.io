// Money owed ("Who owes what") includes what's owed for shared bills and split payments, as the partner tab says it, with
// the same way to settle it. Before, it listed only the IOUs, so the two screens gave different totals. Made-up only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2027-01-14T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.put("transactions", {id: "r2s3-split", date: "2027-01-03", person: "ethan", amount: 30, note: "Made-up pizza", budget: "e-fun", account: "e-main", split: "half"}); BudgieApp.go("debts"); });
    await p.waitForTimeout(200);
    const t = await p.locator("#main").innerText();
    ok("Money owed lists the IOU and what's owed for shared payments", /Sofa/.test(t) && /Shared bills and payments\s*£15\.00\s*Sophie owes you/.test(t), t);
    await p.click('#main [data-a=settle][data-v=in]'); await p.waitForTimeout(150);
    await p.click('#sheets [data-a=settle2]'); await p.waitForTimeout(250);
    const after = await p.locator("#main").innerText();
    ok("settling up from Money owed clears it there", !/Shared bills and payments/.test(after) && /Sofa/.test(after), after);
    await p.evaluate(() => BudgieApp.go("partner")); await p.waitForTimeout(150);
    ok("and the partner tab agrees", /Nothing owed on shared bills and payments/.test(await p.locator("#main").innerText()));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
