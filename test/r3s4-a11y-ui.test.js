// Accessibility for Sophie's everyday screens, Easy read, green and a dark night-sky look, 320 and 360px:
// - every button and link has a name a screen reader can say (the pay month arrows were read as "‹"); bills calendar
//   days say the day in full and "1 thing", not "1 things"
// - which choice is picked is said, not only shown by colour: Recent / Due next say aria-pressed; the area a payment is
//   counted in has a tick; an area spending fast says "A bit fast" in words, not only with a yellow bar
// - tap targets are at least 44px on Home, Payments, the IOU and area sheets
// - there's a visible focus ring on keyboard focus, and reduced motion turns the sheet's animation off
// Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 700) : ""); };
const setup = (p, look) => p.evaluate(look => {
  const A = BudgieApp, S = A.S;
  if (look === "green") { S.prefs.mode = "light"; S.prefs.special = ""; S.prefs.accent = "green"; } else { S.prefs.mode = "dark"; S.prefs.special = look; }
  S.prefs._local = true;
  A.put("valuations", {id: "r3y-v1", account: "s-main", date: "2026-12-29", amount: 2400});
  // Fun spent fast: a big night out early in the pay month
  A.put("transactions", {id: "r3y-x1", date: "2026-12-26", person: "sophie", amount: 900, note: "Night out", budget: "s-fun", account: "s-main"});
  A.put("transactions", {id: "r3y-x2", date: "2026-12-29", person: "sophie", amount: 23.4, note: "Corner shop", budget: "s-fun", account: "s-main", review: true});
  // Food spent fast too: small shops every day, well ahead of the line (combine 3: "fast" is ahead by more than a usual
  // payment, so one big payment alone isn't)
  ["2026-12-28", "2026-12-28", "2026-12-29", "2026-12-29", "2026-12-30", "2026-12-30"].forEach((d, k) => A.put("transactions", {id: "r3y-f" + k, date: d, person: "sophie", amount: 18, note: "Lidl", budget: "s-food", account: "s-main"}));
  const i = document.createElement("input"); i.type = "checkbox"; i.dataset.c = "toggle"; i.dataset.v = "easy"; i.checked = true; i.style.display = "none"; document.querySelector("#main").appendChild(i); i.dispatchEvent(new Event("change", {bubbles: true}));
  document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click()); A.go("today");
}, look);
const scan = (p) => p.evaluate(() => {
  const root = document.querySelector("#sheets").innerText.trim() ? document.querySelector("#sheets") : document.body;
  const name = e => (e.getAttribute("aria-label") || e.innerText || e.value || "").trim();
  const bad = [], small = [];
  root.querySelectorAll("button, a, summary, input, select").forEach(e => {
    if (!e.offsetParent || e.type === "hidden" || e.closest("#toast")) return;
    if (/^(BUTTON|A|SUMMARY)$/.test(e.tagName) && !/[A-Za-z0-9£]/.test(name(e))) bad.push(e.outerHTML.slice(0, 90));
    if (/^(INPUT|SELECT)$/.test(e.tagName) && !(e.getAttribute("aria-label") || e.closest("label") || (e.id && document.querySelector("label[for='" + e.id + "']")))) bad.push(e.outerHTML.slice(0, 90));
    const r = e.getBoundingClientRect(); if ((r.height < 43.5 || r.width < 43.5) && !e.closest(".cal")) small.push(name(e).slice(0, 20) + " " + Math.round(r.width) + "x" + Math.round(r.height));
  });
  return {bad, small};
});
const act = (p, a, v) => p.evaluate(([a, v]) => { const x = document.createElement("button"); x.dataset.a = a; if (v) x.dataset.v = v; x.style.display = "none"; document.querySelector("#main").appendChild(x); x.click(); x.remove(); }, [a, v]);
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, look] of [[320, "green"], [360, "nebula"]]) {
      const tag = width + " " + look + ": ";
      const ctx = await browser.newContext({viewport: {width, height: 780}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London", reducedMotion: "reduce"}), p = await ctx.newPage(), errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
      await p.goto(links.sophie); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      await setup(p, look); await p.waitForTimeout(300);
      // Home
      let s = await scan(p);
      ok(tag + "Home: every control has a name", s.bad.length === 0, s.bad);
      ok(tag + "Home: tap targets 44px or more", s.small.length === 0, s.small);
      const food = p.locator(".n-ar", {hasText: "Food"});
      ok(tag + "an area spending fast says so in words, not only by colour", /fast/.test(await food.getAttribute("class")) && /A bit fast\./.test(await food.innerText()), await food.innerText());
      const funT = await p.locator(".n-ar", {hasText: "Fun"}).innerText();
      ok(tag + "and Fun, spent well ahead too, says it as well (an area that isn't fast not saying it: c3-fast-ui)", /A bit fast\./.test(funT), funT);
      // the payment sheet: the area it's counted in has a tick, hidden from screen readers (aria-pressed says it)
      await p.locator(".n-pay", {hasText: "Corner shop"}).click(); await p.waitForTimeout(250);
      const tick = await p.evaluate(() => { const b = document.querySelector("#sheets .n-pick[aria-pressed=true] span"); return b ? getComputedStyle(b, "::before").content : ""; });
      ok(tag + "the area it's counted in has a tick as well as the colour", /✓/.test(tick), tick);
      ok(tag + "only that one", await p.locator("#sheets .n-pick[aria-pressed=true]").count() === 1 && /Fun/.test(await p.locator("#sheets .n-pick[aria-pressed=true]").innerText()));
      s = await scan(p); ok(tag + "payment sheet: names and 44px targets", !s.bad.length && !s.small.length, s);
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); await p.waitForTimeout(150);
      for (const [a, v] of [["nIou", "sofa"], ["nArea", "s-food"], ["nMoves", ""]]) {
        await act(p, a, v); await p.waitForTimeout(250);
        s = await scan(p); ok(tag + a + " sheet: names and 44px targets", !s.bad.length && !s.small.length, s);
        ok(tag + a + " sheet: a dialog with a name", await p.evaluate(() => { const d = document.querySelector("#sheets [role=dialog]"); return !!d && d.getAttribute("aria-modal") === "true" && !!d.getAttribute("aria-label"); }));
        await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); await p.waitForTimeout(150);
      }
      // reduced motion: the sheet doesn't slide
      await act(p, "nIou", "sofa"); await p.waitForTimeout(100);
      ok(tag + "reduced motion: no sheet animation", await p.evaluate(() => getComputedStyle(document.querySelector("#sheets .sheet")).animationName === "none"));
      await p.evaluate(() => document.querySelectorAll("#sheets [data-a=sheetclose]").forEach(b => b.click())); await p.waitForTimeout(150);
      // Payments: the month arrows have names and are 44px, Recent / Due next say which is picked
      await p.evaluate(() => BudgieApp.go("payments")); await p.waitForTimeout(250);
      ok(tag + "pay month arrows are named", await p.locator("[data-a=month][data-v='-1']").getAttribute("aria-label") === "The pay month before" && await p.locator("[data-a=month][data-v='1']").getAttribute("aria-label") === "The pay month after");
      s = await scan(p); ok(tag + "Payments: names and 44px targets", !s.bad.length && !s.small.length, s);
      ok(tag + "Recent is said to be picked", await p.locator("[data-a=cWhen][data-v=recent]").getAttribute("aria-pressed") === "true" && await p.locator("[data-a=cWhen][data-v=due]").getAttribute("aria-pressed") === "false");
      await p.click("[data-a=cWhen][data-v=due]"); await p.waitForTimeout(200);
      ok(tag + "then Due next", await p.locator("[data-a=cWhen][data-v=due]").getAttribute("aria-pressed") === "true");
      // Bills calendar: days in full, "1 thing"
      await p.evaluate(() => BudgieApp.go("bills")); await p.waitForTimeout(250);
      const labels = await p.locator("[data-a=calday]").evaluateAll(bs => bs.map(b => b.getAttribute("aria-label")));
      ok(tag + "calendar days say the day in full", labels.includes("Wednesday 30 December") && labels.every(l => !/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/.test(l)), labels.slice(0, 5));
      ok(tag + "and '1 thing', never '1 things'", labels.some(l => /, 1 thing$/.test(l)) && !labels.some(l => /\b1 things/.test(l)), labels.filter(l => /thing/.test(l)));
      // keyboard focus shows a ring
      await p.evaluate(() => BudgieApp.go("today")); await p.waitForTimeout(250);
      await p.keyboard.press("Tab"); await p.keyboard.press("Tab");
      const ring = await p.evaluate(() => { const e = document.activeElement; const cs = getComputedStyle(e); return {tag: e.tagName, style: cs.outlineStyle, w: parseFloat(cs.outlineWidth)}; });
      ok(tag + "keyboard focus has a visible ring", ring.tag !== "BODY" && ring.style !== "none" && ring.w >= 2, ring);
      ok(tag + "no errors", errors.length === 0, errors);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log("r3s4-a11y-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
