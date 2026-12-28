// More > Payday in Easy read, for Sophie: the same steps in plain words (moves, not transfers, allocations or
// funding), costs without a plus sign, and no offer to set up something else. Easy read off is as it was.
// Made-up household only.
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
    const ctx = await browser.newContext({viewport: {width: 320, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
    await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    await easy(p, true); await p.evaluate(() => BudgieApp.go("payday")); await p.waitForTimeout(250);
    const t = await p.evaluate(() => document.querySelector("#main").textContent.replace(/\s+/g, " "));
    const jargon = /transfer|allocation|funded|Fund your|Refresh bank|calculation|Set up simple Payday|Fewer Space/i;
    ok("Payday, Easy read: no transfer, allocation or funding words", !jargon.test(t), (t.match(new RegExp(".{0,40}(" + jargon.source + ").{0,30}", "i")) || [""])[0]);
    ok("Payday, Easy read: the steps in plain words", /Fill your Spaces/.test(t) && /\d+ of \d+ done/.test(t) && /Goes here this payday/.test(t) && /Main account after the moves/.test(t), t.slice(0, 500));
    ok("Payday, Easy read: what a Space's money covers has no plus signs", !/\+£/.test(t), (t.match(/.{0,30}\+£.{0,10}/) || [""])[0]);
    ok("Payday, Easy read: buttons fit at 320", (await fit(p)).length === 0, await fit(p));
    await easy(p, false); await p.evaluate(() => BudgieApp.go("payday")); await p.waitForTimeout(250);
    const plain = await p.evaluate(() => document.querySelector("#main").textContent.replace(/\s+/g, " "));
    ok("Payday, Easy read off: as it was", /Fund your Spaces/.test(plain) && /This payday’s allocation/.test(plain) && /Set up simple Payday/.test(plain), plain.slice(0, 500));
    ok("no errors", errors.length === 0, errors);
    await ctx.close();
  } finally { await browser.close(); }
  console.log("r2s4-payday-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
