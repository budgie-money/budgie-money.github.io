// Sophie's weekly check-in: the week ahead is a short list, one line for each thing with when it is and its amount,
// not one long sentence; the moves are a list too. In Easy read every date is in full. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, on);

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, on] of [[320, true], [360, false]]) {
      const ctx = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await easy(p, on); await p.evaluate(() => BudgieApp.go("checkin")); await p.waitForTimeout(200);
      const tag = width + (on ? " Easy read" : "") + ": ";
      const steps = await p.evaluate(() => [...document.querySelectorAll(".n-steps > li")].map(li => ({t: li.querySelector(".t").innerText, rows: [...li.querySelectorAll(".n-ledger tr")].map(r => [...r.querySelectorAll("td")].map(c => c.innerText)), d: li.querySelector(".d").innerText})));
      const week = steps.find(s => s.t === "The week ahead") || {rows: [], d: ""};
      ok(tag + "the week ahead is a list, one line each", week.rows.length >= 2 && !/\. [A-Z].*\./.test(week.d.replace(/\n/g, " ")), week);
      const sofa = week.rows.find(r => /Pay Ethan back: Sofa/.test(r[0])) || [];
      ok(tag + "each line says what, when and how much", /Today/.test(sofa[0] || "") && sofa[1] === "£200.00", sofa);
      const share = week.rows.find(r => /Bills share to Ethan/.test(r[0])) || [];
      ok(tag + "a day later in the week is named", /Friday/.test(share[0] || "") && share[1] === "£140.00", share);
      const mv = steps.find(s => /move/i.test(s.t)) || {rows: []};
      ok(tag + "the moves are a list too, each with its amount", mv.rows.length >= 1 && mv.rows.every(r => /^£[\d,]+\.\d\d$/.test(r[1])), mv);
      ok(tag + "step names are plain sentences", steps[0] && steps[0].t === "Payments are filed for you", steps.map(s => s.t));
      if (on) {
        const t = await p.locator("#main").innerText(), shortDate = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d|\d (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
        ok(tag + "no short dates", !shortDate.test(t), t);
      }
      ok(tag + "buttons fit", (await fit(p)).length === 0, await fit(p));
      ok(tag + "the page is no wider than the screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r2s4-checkin-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
