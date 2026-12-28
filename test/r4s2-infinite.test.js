// Round 4 sweep 2: an amount typed into the sheet too big to be a number ("1e999") was read as infinity, and every figure it
// touched said £NaN. It's read as £0, as words are, and the sheet says which row (r4s2-values). Run: node test/r4s2-infinite.test.js
const B = require("../engine.js"), fixture = require("./fixture.js");
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ""); };
B.byBalance(true);
const day = "2026-11-12", nan = o => /null|NaN|Infinity/.test(JSON.stringify(o, (k, v) => typeof v === "number" && !isFinite(v) ? "NaN" : v));
[["bills", 0], ["income", 0], ["budgets", 0], ["transfers", 0], ["loans", 0], ["transactions", -1]].forEach(([t, i]) => {
  const f = fixture(); f.transactions.push({id: "t1", date: "2026-11-03", person: "ethan", amount: 21, budget: "e-food-b", account: "e-main"});
  const row = i < 0 ? f[t][f[t].length - 1] : f[t][i]; row.amount = "1e999";
  const db = B.load(f, day), out = {t: B.today(db, "ethan", day).tiles.map(x => [x.left, x.amount]), pc: B.potCheck(db, "ethan", day).short, s: B.summary(db, "ethan", day).leftToSpend, l: B.loans(db, "ethan", day).map(l => l.left)};
  ok("INF: " + t + " amount \u201c1e999\u201d gives no \u00a3NaN", !nan(out), out);
});
ok("INF: an ordinary amount is read as before", B.load({transactions: [{id: "a", amount: "\u00a31,234.50"}]}, day).transactions[0].amount === 1234.5);
console.log((fails ? "FAILED " : "ok ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
