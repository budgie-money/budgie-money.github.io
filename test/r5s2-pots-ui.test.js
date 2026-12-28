// Round 5 sweep 2: Pots when Main has more than it needs today but not enough to make the moves (Sophie's Main £2,700 on
// 30 December, £1,920 to move to Rent & bills). Before, Main said "−£68.20 short of what it needs" (a minus and "short"
// together, and not the shortfall) and Rent & bills "£1,920.00 short of what it needs" though the move fills it. Now
// Main says what's missing once the moves are made, which is Home's shortfall, and Rent & bills that its money comes
// from the moves. Easy read, 360px. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { BudgieApp.put("valuations", {id: "r5p-v1", account: "s-main", date: "2026-12-29", amount: 2700}); const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = true; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); });
    await p.waitForFunction(() => !BudgieApp.S.syncing && !(BudgieApp.S.data.queue || []).length, null, {timeout: 15000}).catch(() => {});
    await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
    const short = ((await p.locator("#main").innerText()).match(/^(£[\d,.]+) short before payday/m) || [])[1];
    ok("Home is short (so the test means something)", !!short, short);
    await p.evaluate(() => BudgieApp.go("pots")); await p.waitForTimeout(250);
    const t = await p.locator("#main").innerText();
    ok("no minus sign next to 'short'", !/−£[\d,.]+ short/.test(t), t.match(/.{0,40}short.{0,40}/g));
    ok("Main: Home's shortfall, once the moves are made", new RegExp("Main account\\n£2,700\\.00\\n" + short.replace(/[.$]/g, "\\$&") + " short of what it needs once the moves are made").test(t), t.slice(t.indexOf("Main account"), t.indexOf("Main account") + 120));
    ok("Rent & bills: its money comes from the moves", /Rent & bills Space\n−£1,280\.00\n£1,920\.00 to come from the moves/.test(t), t.slice(t.indexOf("Rent & bills Space"), t.indexOf("Rent & bills Space") + 120));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r5s2-pots-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
