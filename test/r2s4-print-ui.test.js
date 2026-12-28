// Easy read has no small print on the screens Sophie reads most, in the looks she'd likely pick: the Ethan tab's
// budget headings and a Space's "Needs £X until payday" are 14px like the rest. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
(async () => {
  const browser = await chromium.launch();
  try {
    for (const look of [{mode: "light"}, {mode: "dark"}, {special: "pine"}, {special: "moon"}, {special: "oat"}]) {
      const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      const name = look.special || "green " + look.mode;
      await p.evaluate(look => { const S = BudgieApp.S; S.prefs.mode = look.mode || "light"; S.prefs.special = look.special || ""; S.prefs._local = true; const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = true; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, look);
      for (const v of ["partner", "pots", "today", "plan"]) {
        await p.evaluate(v => BudgieApp.go(v), v); await p.waitForTimeout(150);
        const small = await p.evaluate(() => [...document.querySelectorAll("#main *")].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13.9).map(e => e.className + ": " + e.innerText.slice(0, 20)));
        ok(name + ", " + v + ": no small print in Easy read", small.length === 0, small);
      }
      ok(name + ": no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r2s4-print-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
