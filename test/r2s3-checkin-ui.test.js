// The weekly check-in's week ahead is a list, one bill to a line with its amount, never one long sentence (O25, for
// Sophie's Easy read especially). Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 295, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await p.evaluate(() => { document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("checkin"); }); await p.waitForTimeout(200);
    const rows = await p.evaluate(() => [...document.querySelectorAll(".n-steps li:last-child tr")].map(tr => [...tr.children].map(td => td.innerText.trim())));
    ok("the week ahead: a line for each bill (household bills and the phone)", rows.length === 2 && /Household bills/.test(rows[0][0]) && /Phone/.test(rows[1][0]), rows);
    ok("each line has its amount on the right", rows.every(r => r.length === 2 && /^£[\d,.]+$/.test(r[1])), rows);
    // (when is the line under the name, as the check-in's list has it: "Today", "Tomorrow", "Friday" or the date)
    ok("each line says when, under its name", rows.every(r => /\n(Today|Tomorrow|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|\w+ \d+ \w+)/.test(r[0])), rows);
    ok("the week ahead isn't a sentence", !/\. Phone/.test(await p.locator(".n-steps li:last-child").innerText()));
    ok("nothing past the edge", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
})();
