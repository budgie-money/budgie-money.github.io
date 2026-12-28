// Round 5 sweep 2 (D20): Sophie's Fun is "whatever is left", worked out with her side money (£200 on the last working
// day of December) that hasn't landed yet. Home's Fun row says so quietly: "£200.00 of it comes in on Thursday 31
// December." Once it has landed the line goes. Made-up household only.
let pw; try { pw = require("playwright"); } catch (e) { pw = require("/home/claude/.npm-global/lib/node_modules/playwright"); }
const {chromium} = pw, links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    const fun = async (day, easy) => {
      const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date(day + "T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate((on) => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, easy);
      await p.waitForTimeout(300);
      const row = await p.locator('.n-ar[data-v="s-fun"]').innerText(), food = await p.locator('.n-ar[data-v="s-food"]').innerText();
      await ctx.close(); return {row, food, errors};
    };
    let r = await fun("2026-12-29", true);
    ok("Easy read, two days before: Fun says £200.00 of it comes in on Thursday 31 December", /£200\.00 of it comes in on Thursday 31 December\./.test(r.row), r.row);
    ok("…and Food (no money to come for it) says nothing of the kind", !/comes in/.test(r.food), r.food);
    ok("no errors", !r.errors.length, r.errors);
    r = await fun("2026-12-30", true);
    ok("the day before: 'comes in tomorrow'", /£200\.00 of it comes in tomorrow\./.test(r.row), r.row);
    r = await fun("2026-12-29", false);
    ok("without Easy read: 'comes in on Thursday' (in the week ahead)", /£200\.00 of it comes in on Thursday\./.test(r.row), r.row);
    r = await fun("2027-01-02", true);
    ok("once it has landed, the line goes", !/comes in/.test(r.row), r.row);
  } finally { await browser.close(); }
  console.log("r5s2-landing-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
