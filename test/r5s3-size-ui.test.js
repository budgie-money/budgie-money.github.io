// Text size on Look and colours reaches every screen: Budgie 2's screens set their own size for each kind of words, so
// changing only the body's size left all but a handful of words as they were (More didn't change at all). Now the whole
// screen grows or shrinks together. Larger and Easy read still fit at 320, 360 and 412: nothing wider than the screen, no words
// cut off, no amount split over two lines, button rows on one line or stacked (Payments' tabs were two and one).
// Made-up household only.
const {chromium} = require("playwright"), links = require("./.links.json");
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 500) : ""); };
const measure = p => p.evaluate(() => {
  const els = [...document.querySelectorAll("#main *")].filter(e => e.getClientRects().length && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()));
  // the size the words are on screen (their font size times any zoom), on average
  return els.reduce((t, e) => t + parseFloat(getComputedStyle(e).fontSize) * (e.currentCSSZoom || 1), 0) / Math.max(1, els.length);
});
const check = p => p.evaluate(() => {
  const out = {wide: document.documentElement.scrollWidth > innerWidth + 1, cut: [], split: [], ragged: []};
  document.querySelectorAll("#main *").forEach(e => { if (!e.getClientRects().length) return; const cs = getComputedStyle(e);
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && (e.tagName === "BUTTON" || cs.textOverflow === "ellipsis")) out.cut.push(e.className + " " + e.textContent.slice(0, 20));
    const kids = [...e.children].filter(k => k.tagName === "BUTTON" && k.getClientRects().length); if (kids.length >= 3 && kids.length === e.children.length) { const rows = {}; kids.forEach(k => { const t = Math.round(k.getBoundingClientRect().top); rows[t] = (rows[t] || 0) + 1; }); const c = Object.values(rows); if (c.length > 1 && Math.min(...c) !== Math.max(...c)) out.ragged.push(e.className + " " + c.join("+")); } });
  const tw = document.createTreeWalker(document.querySelector("#main"), NodeFilter.SHOW_TEXT); let n;
  while ((n = tw.nextNode())) { const re = /£[\d,]+(\.\d\d)?/g; let m; while ((m = re.exec(n.nodeValue))) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if (new Set([...r.getClientRects()].filter(x => x.width > 0.5).map(x => Math.round(x.top / 3))).size > 1) out.split.push(m[0]); } }
  // and nothing runs past the edge of its box on Home's and Pots' facts ("28 January 2027" did, at 412 with Larger)
  out.past = [...document.querySelectorAll("#main .n-fact")].filter(f => { const r = f.getBoundingClientRect(); return [...f.querySelectorAll("*")].some(e => { const q = document.createRange(); q.selectNodeContents(e); return [...q.getClientRects()].some(x => x.right > r.right + 1); }); }).map(f => f.textContent.slice(0, 40));
  return out;
});
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), p = await ctx.newPage(), errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
    await p.goto(links.ethan); await p.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
    for (const s of ["today", "pots", "plan", "more", "payments"]) {
      const at = {};
      for (const size of ["small", "normal", "larger"]) { await p.evaluate(([s, size]) => { BudgieApp.S.prefs.size = size; BudgieApp.go(s); }, [s, size]); await p.waitForTimeout(120); at[size] = await measure(p); }
      ok(s + ": Larger makes the words on it about a quarter bigger", at.larger / at.normal > 1.2, at);
      ok(s + ": Small makes them a little smaller", at.small / at.normal < 0.96, at);
    }
    await ctx.close();
    for (const width of [320, 360, 412]) for (const who of ["ethan", "sophie"]) {
      const c2 = await browser.newContext({viewport: {width, height: 740}, serviceWorkers: "block", locale: "en-GB", timezoneId: "Europe/London"}), q = await c2.newPage();
      q.on("pageerror", e => errors.push(e.message));
      await q.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
      await q.goto(links[who]); await q.waitForFunction(() => window.BudgieApp && BudgieApp.S.data.me && !BudgieApp.S.syncing);
      for (const s of ["today", "pots", "partner", "plan", "more", "payments", "lisa", "goals", "bills", "themes", "settings"]) {
        await q.evaluate(s => { Object.assign(BudgieApp.S.prefs, {size: "larger", easy: true}); BudgieApp.go(s); }, s); await q.waitForTimeout(150);
        const r = await check(q), tag = who + " " + width + " larger, Easy read, " + s + ": ";
        ok(tag + "nothing wider than the screen", !r.wide, r);
        ok(tag + "no words cut off", !r.cut.length, r.cut);
        ok(tag + "no amount split over two lines", !r.split.length, r.split);
        ok(tag + "button rows on one line or evenly stacked", !r.ragged.length, r.ragged);
        ok(tag + "nothing past the edge of Home's facts", !r.past.length, r.past);
      }
      await c2.close();
    }
    ok("no errors", errors.length === 0, errors);
  } finally { await browser.close(); }
  console.log("r5s3-size-ui: " + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();
