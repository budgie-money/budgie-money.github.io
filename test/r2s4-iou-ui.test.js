// An IOU on Home opens its own sheet: what it's for, each payment made with its date, each one still to come, and
// totals that add up to what's paid and what's left. Sophie's side (she pays back) and Ethan's (he's paid back).
// Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, on);
const seed = (p) => p.evaluate(() => {
  const A = BudgieApp; document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click());
  A.put("loans", {id: "r2s4-iou", lender: "ethan", borrower: "sophie", name: "Phone and flat things", amount: 900, date: "2026-11-20", repay: 75, repayFrom: "2026-11-28", repayDay: "28"});
  A.put("loanItems", {id: "r2s4-iou-a", loan: "r2s4-iou", name: "Phone", share: 540, date: "2026-11-20"});
  A.put("loanItems", {id: "r2s4-iou-b", loan: "r2s4-iou", name: "Chest of drawers", share: 210, date: "2026-11-21"});
  A.put("loanItems", {id: "r2s4-iou-c", loan: "r2s4-iou", name: "Bookcase", share: 150, date: "2026-11-21"});
  A.put("settlements", {id: "r2s4-iou-p1", date: "2026-11-28", from: "sophie", to: "ethan", amount: 75, loan: "r2s4-iou", key: "loan:r2s4-iou:2026-11-28"});
  A.go("today");
});
const money = s => +String(s).replace(/[£,]/g, "");
const sheetOf = (p) => p.evaluate(() => {
  const sh = document.querySelector("#sheets"), tables = [...sh.querySelectorAll(".n-ledger")];
  return {text: sh.innerText, heads: [...sh.querySelectorAll(".n-h3")].map(h => h.innerText),
    tables: tables.map(t => [...t.querySelectorAll("tr")].map(r => [...r.querySelectorAll("td")].map(c => c.innerText)))};
});

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, on] of [[320, true], [390, false]]) {
      const ctx = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await seed(p); await easy(p, on); await p.waitForTimeout(200);
      const tag = width + (on ? " Easy read" : "") + ": ";
      const card = p.locator(".n-iou", {hasText: "phone"});
      ok(tag + "the IOU card opens its own sheet, not the whole Ethan tab", await card.getAttribute("data-a") === "nIou");
      await card.click(); await p.waitForTimeout(200);
      const s = await sheetOf(p);
      ok(tag + "the sheet says who and what it's for", /Paying Ethan back/.test(s.text) && /It's for your phone \(£540\.00\) and the furniture \(£360\.00\)\./.test(s.text), s.text.slice(0, 200));
      ok(tag + "the sheet has payments made and still to pay", s.heads[0] === "Paid so far" && s.heads[1] === "Still to pay", s.heads);
      const paid = s.tables[0] || [], come = s.tables[1] || [];
      ok(tag + "the payment she made, with its date", paid.length === 2 && /^Sat(urday)? 28 Nov(ember)?$/.test(paid[0][0]) && paid[0][1] === "£75.00" && paid[1][1] === "£75.00", paid);
      ok(tag + "every payment still to come, from today to the last", come.length === 12 && /Due today/.test(come[0][0]) && /28 Oct(ober)? 2027/.test(come[10][0]), come.map(r => r[0]));
      const sum = come.slice(0, -1).reduce((t, r) => t + money(r[1]), 0);
      ok(tag + "what's to come adds up to what's left", Math.abs(sum - 825) < 0.005 && come[come.length - 1][1] === "£825.00" && /£825\.00\s*left to pay/.test(s.text), {sum, last: come[come.length - 1]});
      ok(tag + "what it's for, item by item, adds up to the whole", (s.tables[2] || []).length === 4 && (s.tables[2] || [])[3][1] === "£900.00", s.tables[2]);
      if (on) {
        const shortDate = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d|\d (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
        ok(tag + "dates in full", !shortDate.test(s.text), (s.text.match(new RegExp(".{0,20}(" + shortDate.source + ").{0,10}")) || [""])[0]);
        const cardText = await p.locator(".n-iou", {hasText: "phone"}).innerText();
        ok(tag + "the card says what's left to pay, without '£X of £Y'", /£825\.00\s*left to pay/.test(cardText) && !/left of £/.test(cardText), cardText);
      }
      ok(tag + "buttons fit", (await fit(p)).length === 0, await fit(p));
      await p.click("#sheets [data-a=go][data-v=partner]"); await p.waitForTimeout(200);
      ok(tag + "'Everything with Ethan' opens the Ethan tab", await p.evaluate(() => BudgieApp.S.screen === "partner" || /Between you two/.test(document.querySelector("#main").innerText)));
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
    // Ethan's side: he's paid back
    {
      const ctx = await browser.newContext({viewport: {width: 360, height: 800}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
      await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await seed(p); await p.waitForTimeout(200);
      await p.locator(".n-iou", {hasText: "Phone and flat things|phone"}).first().click().catch(() => {});
      if (!(await p.locator("#sheets .n-h3").count())) await p.evaluate(() => { const c = [...document.querySelectorAll(".n-iou")].find(x => /phone/i.test(x.innerText)); if (c) c.click(); });
      await p.waitForTimeout(200);
      const s = await sheetOf(p);
      ok("Ethan: the sheet says Sophie pays him back, paid back and still to come", /Sophie pays you back/.test(s.text) && s.heads[0] === "Paid back to you" && s.heads[1] === "Still to come" && /left to come/.test(s.text), s.text.slice(0, 300));
      ok("Ethan: no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r2s4-iou-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
