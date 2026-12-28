// "Did my last repayment go through?": a repayment due a day or two ago that isn't in yet says so on the IOU card, in
// plain words. Without a bank to show it, the IOU's sheet has one tap to say it's been paid (with Undo), and Needs you
// opens that sheet, not the payments list. With a bank, it says the bank hasn't shown it yet and offers no tap (the bank
// does it). Sophie and Ethan, Easy read, 320 and 360px. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const fit = (p) => p.evaluate(() => [...document.querySelectorAll("#main button, #nav button, #sheets button")].filter(b => b.offsetParent && b.innerText.trim()).map(b => {
  const r = b.getBoundingClientRect(); return {t: b.innerText.trim(), over: b.scrollWidth > b.clientWidth + 1, off: r.right > innerWidth + 1};
}).filter(x => x.over || x.off));
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, on);
const open = async (browser, who, width, bank) => {
  const ctx = await browser.newContext({viewport: {width, height: 780}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.clock.setFixedTime(new Date("2026-12-29T12:00:00Z"));
  await p.goto(links[who]); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await p.evaluate(bank => { BudgieApp.put("valuations", {id: (bank ? "bk-" : "") + "r3i-v1", account: "s-main", date: "2026-12-29", amount: 2400}); BudgieApp.put("valuations", {id: (bank ? "bk-" : "") + "r3i-v0", account: "e-main", date: "2026-12-29", amount: 900}); }, bank);
  await easy(p, true); await p.waitForTimeout(250);
  return {ctx, p, errors};
};
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 360]) {
      const tag = width + ": ";
      let {ctx, p, errors} = await open(browser, "sophie", width, false);
      let cardText = await p.locator(".n-iou").first().innerText();
      ok(tag + "the card says the repayment due yesterday isn't in yet", /Was due yesterday/.test(cardText) && /The £200\.00 isn’t marked as paid yet\./.test(cardText) && !/Next: £200\.00\./.test(cardText), cardText);
      const need = p.locator("#main .li", {hasText: "Pay Ethan back"});
      ok(tag + "Needs you says it plainly", /was due Monday 28 December and it isn't marked as paid\. Still to pay\?/.test(await need.innerText()), await need.innerText());
      await need.locator("button").click(); await p.waitForTimeout(250);
      let sh = await p.locator("#sheets").innerText();
      ok(tag + "Needs you opens the IOU itself", /Paying Ethan back/.test(sh) && /Still to pay/.test(sh), sh.slice(0, 200));
      ok(tag + "the sheet says it's due and not marked, with one tap to say it's paid", /£200\.00 was due yesterday\. It isn’t marked as paid yet\./.test(sh) && await p.locator("#sheets [data-a=nIouPaid]").innerText() === "I’ve paid it", sh);
      ok(tag + "buttons fit", (await fit(p)).length === 0, await fit(p));
      await p.click("#sheets [data-a=nIouPaid]"); await p.waitForTimeout(250);
      cardText = await p.locator(".n-iou").first().innerText();
      ok(tag + "after the tap: £400 left, last paid today, next one in January", /£400\.00\s*left to pay/.test(cardText) && /Last paid: £200\.00 today\./.test(cardText) && /Next: £200\.00 on Thursday 28 January 2027/.test(cardText), cardText);
      ok(tag + "and Needs you no longer asks", !(await p.locator("#main .li", {hasText: "Pay Ethan back"}).count()));
      ok(tag + "with Undo", /Marked as paid/.test(await p.locator("#toast").innerText()));
      await p.click("#toast [data-a=undo]"); await p.waitForTimeout(250);
      ok(tag + "Undo puts it back", /£600\.00\s*left to pay/.test(await p.locator(".n-iou").first().innerText()));
      ok(tag + "no errors", errors.length === 0, errors); await ctx.close();
      // with a bank: it says so, and the bank does it
      ({ctx, p, errors} = await open(browser, "sophie", width, true));
      cardText = await p.locator(".n-iou").first().innerText();
      ok(tag + "with a bank: the bank hasn't shown it yet, it can take three days", /Your bank hasn’t shown the £200\.00 yet\. It can take up to three days\./.test(cardText), cardText);
      await p.locator(".n-iou").first().click(); await p.waitForTimeout(250);
      ok(tag + "with a bank: no tap to mark it paid", !(await p.locator("#sheets [data-a=nIouPaid]").count()) && /Your bank hasn’t shown it yet/.test(await p.locator("#sheets").innerText()));
      await ctx.close();
      // Ethan's side, no bank
      ({ctx, p, errors} = await open(browser, "ethan", width, false));
      await p.locator(".n-iou", {hasText: "Sophie"}).first().click(); await p.waitForTimeout(250);
      ok(tag + "Ethan: 'Sophie has paid me'", await p.locator("#sheets [data-a=nIouPaid]").innerText() === "Sophie has paid me");
      ok(tag + "Ethan: no errors", errors.length === 0, errors); await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r3s4-iou-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
