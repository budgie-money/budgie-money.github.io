// "What's my share of the flat bills this month, and have I paid it?" is answered in one place, on the partner tab's
// Shared bills card: the share for this calendar month, what's paid towards it, what's still to pay and when. Each
// bill's figure is the money that goes between you (your share of a bill your partner pays). Both phones, Easy read on
// and off, 320 and 390px. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); }, on);
const card = (p) => p.evaluate(() => { const h = [...document.querySelectorAll("#main h2")].find(x => x.textContent === "Shared bills"); return h ? h.closest(".card").innerText : ""; });
const open = async (browser, who, width, day, on) => {
  const ctx = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.clock.setFixedTime(new Date(day + "T12:00:00Z"));
  await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await easy(p, on); await p.click("#nav button:has-text('" + (who === "sophie" ? "Ethan" : "Sophie") + "')"); await p.waitForTimeout(250);
  return {ctx, p, errors};
};
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, on] of [[320, true], [390, false]]) {
      const tag = width + (on ? " Easy read" : "") + ": ";
      // 2 January: the bills share (1 January) is paid, the rent share (13 January) is still to come
      let {ctx, p, errors} = await open(browser, "sophie", width, "2027-01-02", on);
      let c = await card(p);
      ok(tag + "one tap from Home: her share this month, what she's paid, what's still to pay and when", /Your share of the shared bills in January is £640\.00\. You’ve paid £140\.00\. £500\.00 is still to pay, next on Wed(nesday)? 13 Jan(uary)?\./.test(c), c.slice(0, 300));
      ok(tag + "each bill's figure is her share, and the line says so", /Rent\s*Your share of £1,200\.00\. Ethan’s is £700\.00\.\s*£500\.00/.test(c) && /Household bills\s*Your share of £420\.00\. Ethan’s is £280\.00\.\s*£140\.00/.test(c), c);
      const tab = await p.locator("#main").innerText();
      ok(tag + "said once: not again under Between you two", !/So far in/.test(tab) && (tab.match(/shared bills in January/g) || []).length === 1, tab.slice(tab.indexOf("Between"), tab.indexOf("Between") + 300));
      ok(tag + "the card is near the top of the tab", await p.evaluate(() => { const h = [...document.querySelectorAll("#main h2")].find(x => x.textContent === "Shared bills"); return h && h.getBoundingClientRect().top < 700; }));
      ok(tag + "buttons fit", (await fit(p)).length === 0, await fit(p));
      ok(tag + "no errors", errors.length === 0, errors); await ctx.close();
      // 14 January: all paid
      ({ctx, p, errors} = await open(browser, "sophie", width, "2027-01-14", on));
      c = await card(p);
      ok(tag + "once both shares are paid it says so", /Your share of the shared bills in January is £640\.00\. You’ve paid it all\./.test(c), c.slice(0, 200));
      await ctx.close();
      // Ethan's side: what Sophie pays him
      ({ctx, p, errors} = await open(browser, "ethan", width, "2027-01-02", on));
      c = await card(p);
      ok(tag + "Ethan: Sophie's share, what she's paid, what's to come", /Sophie’s share of the shared bills in January is £640\.00\. Sophie has paid £140\.00\. £500\.00 is still to come, next on Wed(nesday)? 13 Jan(uary)?\./.test(c), c.slice(0, 300));
      ok(tag + "Ethan: each bill's figure is Sophie's share of the bill he pays", /Rent\s*Sophie’s share of £1,200\.00\. Yours is £700\.00\.\s*£500\.00/.test(c), c);
      ok(tag + "Ethan: no errors", errors.length === 0, errors); await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r3s4-sharedbills-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
