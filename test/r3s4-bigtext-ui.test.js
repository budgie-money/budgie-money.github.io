// Text at 200% (every font size doubled, as a phone's largest text setting does), Easy read, 320 and 360px: Home,
// Plan, Spaces, Payments and the IOU and area sheets fit the screen. Nothing is wider than the screen, no words go
// past the edge, no button cuts its words off: the hero's two facts, an area's name and amount, the afford box, a
// ledger's amounts and the Payments tabs stack instead. At normal size they stay side by side. Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const big = (p) => p.evaluate(() => { document.querySelector("#toast").innerHTML = ""; const all = [...document.querySelectorAll("body, body *")]; const fs = all.map(e => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => e.style.setProperty("font-size", (fs[i] * 2) + "px", "important")); });
const check = (p) => p.evaluate(() => {
  const root = document.querySelector("#sheets").innerText.trim() ? document.querySelector("#sheets") : document.querySelector("#main"), out = {wide: document.documentElement.scrollWidth > innerWidth + 1, off: [], cut: []};
  root.querySelectorAll("*").forEach(e => { if (!e.offsetParent || e.classList.contains("sr")) return; const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if ([...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && r.right > innerWidth + 1) out.off.push(e.className + " " + e.innerText.slice(0, 20));
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && (e.tagName === "BUTTON" || cs.textOverflow === "ellipsis" || cs.overflowX === "hidden")) out.cut.push(e.className + " " + e.innerText.slice(0, 20)); });
  return out;
});
const act = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); x.remove(); }, [a, v]);
const open = async (browser, width) => {
  const ctx = await browser.newContext({viewport: {width, height: 780}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
  await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
  await p.evaluate(() => {
    const A = BudgieApp; A.put("valuations", {id: "r3b-v1", account: "s-main", date: "2026-12-29", amount: 2400});
    A.put("transactions", {id: "r3b-x1", date: "2026-12-29", person: "sophie", amount: 18.2, note: "Uber Eats", budget: "s-food", account: "s-main"});
    const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = true; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true}));
    document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); A.go("today");
  });
  await p.waitForTimeout(1200); await p.waitForFunction(() => !BudgieApp.S.syncing);
  return {ctx, p, errors};
};
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 360]) {
      // normal size first: side by side as before
      let {ctx, p, errors} = await open(browser, width);
      const lay = await p.evaluate(() => ({facts: [...document.querySelectorAll(".n-fact")].map(e => Math.round(e.getBoundingClientRect().top)), area: getComputedStyle(document.querySelector(".n-ar")).gridTemplateColumns.split(" ").length, afford: getComputedStyle(document.querySelector(".n-afford")).flexWrap}));
      ok(width + " normal size: the two facts side by side, area name beside its amount, afford in one row", lay.facts.length === 2 && lay.facts[0] === lay.facts[1] && lay.area === 2 && lay.afford === "nowrap", lay);
      await p.evaluate(() => BudgieApp.go("payments")); await p.waitForTimeout(250);
      ok(width + " normal size: each row of Payments' tabs in one row", await p.evaluate(() => [...document.querySelectorAll(".c-tabs, .c-activity-switch")].every(g => new Set([...g.querySelectorAll("button")].map(b => Math.round(b.getBoundingClientRect().top))).size === 1)));
      await ctx.close();
      for (const [scr, a, v] of [["today"], ["plan"], ["pots"], ["payments"], ["today", "nIou", "sofa"], ["today", "nArea", "s-food"], ["today", "nPay", "r3b-x1"]]) {
        ({ctx, p, errors} = await open(browser, width));
        await p.evaluate(s => BudgieApp.go(s), scr); if (a) await act(p, a, v); await p.waitForTimeout(300);
        await p.evaluate(() => document.querySelectorAll("#main details").forEach(d => d.open = true));
        await big(p); await p.waitForTimeout(150);
        const r = await check(p), tag = width + " text 200%, " + scr + (a ? " " + a : "") + ": ";
        ok(tag + "nothing wider than the screen", !r.wide && !r.off.length, r);
        ok(tag + "no words cut off", !r.cut.length, r.cut);
        if (scr === "today" && !a) {
          const facts = await p.evaluate(() => [...document.querySelectorAll(".n-fact")].map(e => Math.round(e.getBoundingClientRect().top)));
          ok(tag + "the two facts stack", facts[1] > facts[0], facts);
          ok(tag + "nav labels never run into each other", await p.evaluate(() => { const r = [...document.querySelectorAll("#nav button span")].map(s => s.getBoundingClientRect()); return r.every((x, i) => !i || x.left >= r[i - 1].right - 0.5); }));
        }
        ok(tag + "no errors", errors.length === 0, errors);
        await ctx.close();
      }
    }
  } finally { await browser.close(); }
  console.log("r3s4-bigtext-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
