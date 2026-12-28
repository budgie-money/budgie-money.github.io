// A big made-up household, about the size of two years of real use with a bank feed (around 3 MB as JSON): the test
// household's rules from fixture.js, started two years earlier, with daily bank-fed payments for both people, every
// payday's moves ticked, loose bank moves, a balance from the bank every day for each account, and the bank's "paid"
// marks for the bills. Every name, shop and amount is invented. Used by perf.test.js, and by the test server with
// FIX=./bigfix.js. BIGFIX_END=YYYY-MM-DD sets the last day (default 2026-12-28).
const B = require("../engine.js"), fixture = require("./fixture.js");
module.exports = function (opts) {
  opts = opts || {};
  const END = opts.end || process.env.BIGFIX_END || "2026-12-28", START = B.addDays(END, -730);
  const t = fixture();
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  // the rules start two years back
  const st = START.slice(0, 8) + "01";
  t.income.forEach(r => { if (r.start) r.start = st; });
  t.bills.forEach(r => { if (r.start) r.start = st; });
  t.transfers.forEach(r => { r.start = st; });
  t.settings = [{person: "ethan", key: "start", value: START}, {person: "sophie", key: "start", value: START}];
  t.valuations.forEach(v => { v.date = B.addDays(START, -1); });
  t.loans[0].date = B.addDays(START, -2);
  const SHOPS = {ethan: [["Corner Shop", "e-food-b", "e-food"], ["Big Supermarket", "e-food-b", "e-food"], ["Pizza Place", "e-food-b", "e-food"], ["Petrol Station", "e-fuel", "e-car"], ["Cinema", "e-fun", "e-main"], ["Coffee Cart", "e-fun", "e-main"], ["Game Shop", "e-fun", "e-main"], ["Chemist", "e-fun", "e-main"]],
    sophie: [["Market Stall", "s-food", "s-main"], ["Big Supermarket", "s-food", "s-main"], ["Bakery", "s-food", "s-main"], ["Book Shop", "", "s-main"], ["Clothes Shop", "", "s-main"]]};
  let n = 0;
  const stamp = d => Math.min(Date.now() - 3600000, new Date(d + "T18:00:00Z").getTime() + (n % 1000));
  for (let d = START; d <= END; d = B.addDays(d, 1)) {
    ["ethan", "sophie"].forEach(p => {
      const k = p === "ethan" ? 9 : 6, prov = p === "ethan" ? "monzo" : "starling";
      for (let i = 0; i < k; i++) {
        if (rnd() < 0.25) continue;
        const s = SHOPS[p][Math.floor(rnd() * SHOPS[p].length)], id = "tx_" + p.slice(0, 1) + (++n).toString(36).padStart(8, "0");
        t.transactions.push({id: "bk-" + prov + "-" + id, date: d, person: p, amount: +(2 + rnd() * (p === "ethan" ? 14 : 10)).toFixed(2), budget: s[1], account: s[2], split: rnd() < 0.04 ? "half" : "", note: s[0], source: prov, bankId: id, review: "", bankName: s[0].toUpperCase() + " LTD", updated: stamp(d), by: "bank"});
      }
    });
    // a pot move made in the bank now and then
    if (rnd() < 0.3) t.moves.push({id: "bk-monzo-mv" + (++n), date: d, person: "ethan", from: "e-main", to: "e-food", amount: +(5 + rnd() * 20).toFixed(2), key: "bank:mv" + n, note: "", updated: stamp(d), by: "bank"});
    // the bank's balance for each account, every day
    t.accounts.forEach(a => { if (a.kind === "lisa" || a.kind === "isa") return; t.valuations.push({id: "bk-" + a.id + "-ext-" + d, account: a.id, date: d, amount: +(50 + rnd() * 400).toFixed(2), note: "from the bank", updated: stamp(d), by: "bank"}); });
  }
  // each bill seen going out by the bank
  const db0 = B.load(t, END);
  db0.bills.forEach(b => B.occurrences(db0, b, START, END).forEach(o => t.exceptions.push({id: "x-" + b.id + "-" + o.date + "-paid", item: b.id, date: o.date, action: "paid", note: "seen at the bank", bankId: "b" + (++n), updated: stamp(o.date), by: "bank"})));
  // every payday's moves ticked
  B.periods(db0, "ethan", START, END).forEach((pk, i) => { if (pk.pay && !pk.opening) B.payday(db0, "ethan", pk).moves.forEach((m, j) => t.moves.push({id: "pm" + i + "-" + j, date: pk.start, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "pay:" + pk.start + ":" + m.to, updated: stamp(pk.start), by: "ethan"})); });
  return t;
};
if (require.main === module) { const t = module.exports(); const sz = JSON.stringify(t).length; console.log(Object.keys(t).map(k => k + " " + t[k].length).join(", ") + " · " + (sz / 1e6).toFixed(2) + " MB"); }
