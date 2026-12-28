// "What's coming out of my account this week?": one tap (Plan) and it's the top of the tab, before the next payday's
// plan, with each payment in and out, its date and amount. Easy read at 320 and 360px. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, on);
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 360]) {
      const ctx = await browser.newContext({viewport: {width, height: 640}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await easy(p, true); await p.waitForTimeout(200);
      const tag = width + ": ";
      await p.click("#nav button:has-text('Plan')"); await p.waitForTimeout(250);
      const heads = await p.locator("#main .n-h").allInnerTexts();
      ok(tag + "the next two weeks come first, then the next payday", heads[0] === "The next two weeks" && heads[1] === "Next payday", heads);
      const week = await p.evaluate(() => { const h = document.querySelector("#main .n-h"); const c = h.nextElementSibling; return {text: c.innerText, top: Math.round(h.getBoundingClientRect().top), bottom: Math.round(c.querySelector("tr").getBoundingClientRect().bottom)}; });
      ok(tag + "on screen without scrolling", week.top < 200 && week.bottom < 560, week);
      ok(tag + "each payment with its full date and amount", /Bills share to Ethan\s*Friday 1 January 2027\s*−£140\.00/.test(week.text) && /Rent share to Ethan\s*Wednesday 13 January 2027\s*−£500\.00/.test(week.text) && /Side income\s*Thursday 31 December\s*\+£200\.00/.test(week.text), week.text);
      ok(tag + "said once on the tab", (await p.locator("#main").innerText()).split("The next two weeks").length === 2);
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r3s4-plan-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
