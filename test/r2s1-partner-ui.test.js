// The partner tab heads with what's left to spend as the partner's own Home does. Made-up household only.
// (the real date: the server works the partner summary out for today)
// Run with the fake backend: PORT=<port> node test/server.js, then PORT=<port> node test/r2s1-partner-ui.test.js
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
(async () => {
  const browser = await pw.chromium.launch();
  try {
    const open = async who => { const ctx = await browser.newContext({viewport: {width: 390, height: 854}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage();
      await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); return p; };
    const s = await open("sophie");
    const her = (await s.locator(".n-status .n-fact").filter({hasText: "Left to spend"}).innerText()).replace(/\s+/g, " ");
    const e = await open("ethan");
    await e.evaluate(() => BudgieApp.go("partner")); await e.waitForTimeout(150);
    const row = await e.evaluate(() => { const r = [...document.querySelectorAll(".c-partner-overview > *")].map(x => x.innerText.replace(/\s+/g, " ")); return r; });
    const lts = row.find(x => /^Left to spend/.test(x)) || "";
    const money = x => (x.match(/£[\d,]+\.\d\d/g) || []);
    ok("the partner tab heads with Left to spend", !!lts && !row.some(x => /Built up to spend/.test(x)), row);
    ok("and it's the figure on her own Home", money(lts)[0] && money(her)[0] === money(lts)[0], {her, lts});
    ok("with Unplanned beside it as her Home has it", (money(her)[1] || "") === (money(lts)[1] || ""), {her, lts});
  } finally { await browser.close(); }
  console.log(fails ? fails + " failed, " + passes + " passed" : "All " + passes + " partner checks passed");
  process.exit(fails ? 1 : 0);
})();
