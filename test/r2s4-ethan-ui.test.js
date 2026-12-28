// Sophie's Ethan tab, on the money they share: what Ethan has left to spend is what his own Home says (not the old
// built-up figure), each shared bill says whose share the figure is and what hers is, and the month's shared bills
// are named by the month and said in whole sentences. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, on);
const page = async (browser, who, width) => {
  const ctx = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
  await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()));
  return {ctx, p, errors};
};

(async () => {
  const browser = await chromium.launch();
  try {
    // what Ethan's own Home says he has left to spend
    const e = await page(browser, "ethan", 390);
    await e.p.evaluate(() => BudgieApp.go("today")); await e.p.waitForTimeout(200);
    const hisHome = await e.p.evaluate(() => { const f = [...document.querySelectorAll(".n-fact")].find(x => /Left to spend/.test(x.innerText)); return f ? f.querySelector("b").innerText : ""; });
    ok("Ethan's Home has a left-to-spend figure", /^£[\d,]+\.\d\d$/.test(hisHome), hisHome);
    await e.ctx.close();
    for (const [width, on] of [[320, true], [390, false]]) {
      const {ctx, p, errors} = await page(browser, "sophie", width);
      const tag = width + (on ? " Easy read" : "") + ": ";
      await easy(p, on); await p.evaluate(() => BudgieApp.go("partner")); await p.waitForTimeout(250);
      const tab = await p.locator("#main").innerText();
      const left = await p.evaluate(() => { const r = [...document.querySelectorAll("#c-partner .li")].find(x => /Left to spend/.test(x.innerText)); return r ? (r.querySelector(".num") || r).innerText.trim().split("\n").pop() : ""; });
      ok(tag + "Ethan's left to spend is the same figure his Home shows", left === hisHome, {left, hisHome});
      ok(tag + "not the old built-up figure beside it", !/Built up to spend|Grows by/.test(tab), tab.slice(0, 400));
      ok(tag + "each shared bill says whose share the figure is, and hers", /Rent\s*Ethan’s share of £1,200\.00\. Yours is £500\.00\.\s*£700\.00/.test(tab) && /Ethan’s share of £420\.00\. Yours is £140\.00\./.test(tab), tab.slice(tab.indexOf("Shared bills"), tab.indexOf("Shared bills") + 200));
      ok(tag + "the month's shared bills, named and in sentences", /So far in December, the shared bills came to £[\d,]+\.\d\d\. Your share is £[\d,]+\.\d\d, and you’ve paid £[\d,]+\.\d\d\./.test(tab), tab.slice(tab.indexOf("Between"), tab.indexOf("Between") + 300));
      ok(tag + "no dots between bits of a line, and her payday line is a sentence", !/ · /.test(tab) && /Next payday: /.test(tab), (tab.match(/.{0,30} · .{0,30}/) || [""])[0]);
      if (on) {
        const shortDate = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d|\d (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
        ok(tag + "dates in full", !shortDate.test(tab), (tab.match(new RegExp(".{0,30}(" + shortDate.source + ").{0,10}")) || [""])[0]);
      }
      ok(tag + "buttons fit", (await fit(p)).length === 0, await fit(p));
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r2s4-ethan-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
