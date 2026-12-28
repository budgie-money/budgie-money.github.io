// "Where did my Food money go?": an area's sheet says what's been spent in all and how many payments, and every
// payment this pay month can be seen (the first eight, then the rest in one tap). Easy read at 320 and 360px.
// Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const easy = (p, on) => p.evaluate(on => { const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = on; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true})); document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); BudgieApp.go("today"); }, on);
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 360]) {
      const ctx = await browser.newContext({viewport: {width, height: 780}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2027-01-20T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await p.evaluate(() => { for (let i = 0; i < 11; i++) BudgieApp.put("transactions", {id: "r3a-" + i, date: "2027-01-" + String(2 + i).padStart(2, "0"), person: "sophie", amount: 10 + i, note: "Shop " + (i + 1), budget: "s-food", account: "s-main"}); });
      await easy(p, true); await p.waitForTimeout(200);
      const tag = width + ": ";
      await p.locator(".n-ar", {hasText: "Food"}).click(); await p.waitForTimeout(200);
      let sh = await p.locator("#sheets").innerText();
      ok(tag + "one tap from Home: what's spent in all, and how many payments", /£165\.00 spent so far, 11 payments/.test(sh), sh.slice(0, 300));
      ok(tag + "the first eight payments, newest first", await p.locator("#sheets .n-pays > *").count() === 8 && /Shop 11/.test(await p.locator("#sheets .n-pays > *").first().innerText()));
      const more = p.locator("#sheets [data-a=nAreaAll]");
      ok(tag + "a way to see the rest", await more.count() === 1 && /Show all 11 payments/.test(await more.innerText()));
      await more.click(); await p.waitForTimeout(250);
      ok(tag + "all eleven, after one tap", await p.locator("#sheets .n-pays > *").count() === 11 && !(await p.locator("#sheets [data-a=nAreaAll]").count()));
      ok(tag + "the first one not shown before has the focus", await p.evaluate(() => document.activeElement && /Shop 3/.test(document.activeElement.innerText)));
      ok(tag + "they add up to what's spent", await p.evaluate(() => Math.abs([...document.querySelectorAll("#sheets .n-pays .v")].reduce((t, v) => t + +v.innerText.replace(/[£,]/g, ""), 0) - 165) < 0.005));
      // closed and opened again: back to the first eight
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); await p.waitForTimeout(150);
      await p.locator(".n-ar", {hasText: "Food"}).click(); await p.waitForTimeout(200);
      ok(tag + "opened again, it starts with eight", await p.locator("#sheets .n-pays > *").count() === 8);
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r3s4-area-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
