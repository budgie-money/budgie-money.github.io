// Sophie's Home in Easy read keeps to fewer numbers: each area is what's left and one line under it, and each latest
// payment is its amount and where it went. With Easy read off, nothing changes. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 600) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, on);

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390]) {
      const ctx = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => {
        const A = BudgieApp; document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click());
        A.put("transactions", {id: "r2s4h-1", date: "2026-12-27", person: "sophie", amount: 42.15, note: "Corner shop", budget: "s-food", account: "s-main", source: "bank", review: true});
        A.put("transactions", {id: "r2s4h-2", date: "2026-12-28", person: "sophie", amount: 6.49, note: "Chemist", budget: "s-fun", account: "s-main", source: "bank", review: true});
      });
      await easy(p, true); await p.waitForTimeout(200);
      const on = await p.evaluate(() => ({
        rows: [...document.querySelectorAll(".n-ar")].map(r => r.innerText),
        ofLine: document.querySelectorAll(".n-ar .s.r").length,
        pays: [...document.querySelectorAll(".n-pay")].map(r => r.innerText)
      }));
      ok(width + ": Easy read: an area doesn't add '£X of £Y' under what's left", on.ofLine === 0 && on.rows.length > 0 && on.rows.every(t => !/£[\d,]+\.\d\d of £/.test(t)), on.rows);
      ok(width + ": Easy read: each area still says what's left and its one line", on.rows.every(t => /£[\d,]+\.\d\d/.test(t)) && on.rows.some(t => /a day|this week/.test(t)), on.rows);
      ok(width + ": Easy read: a latest payment is its amount and where it went, not what the area has left too", on.pays.length >= 2 && on.pays.every(t => !/ left\b/.test(t)) && on.pays.some(t => /Food/.test(t)), on.pays);
      ok(width + ": Easy read: buttons fit", (await fit(p)).length === 0, await fit(p));
      ok(width + ": Easy read: the page is no wider than the screen", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await easy(p, false); await p.waitForTimeout(200);
      const off = await p.evaluate(() => ({ofLine: document.querySelectorAll(".n-ar .s.r").length, pays: [...document.querySelectorAll(".n-pay")].map(r => r.innerText)}));
      ok(width + ": Easy read off: the spent-of-budget line is still there", off.ofLine > 0, off);
      ok(width + ": Easy read off: a latest payment still says what its area has left", off.pays.some(t => / left\b/.test(t)), off.pays);
      await p.evaluate(() => { const d = BudgieApp.db(); ["r2s4h-1", "r2s4h-2"].forEach(id => { const t = d.transactions.filter(x => x.id === id)[0]; if (t) BudgieApp.put("transactions", Object.assign({}, t, {deleted: true}), true); }); });
      await p.waitForTimeout(300);
      ok(width + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r2s4-home-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
