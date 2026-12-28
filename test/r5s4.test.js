// Run with: node test/r5s4.test.js
// Round 5, sweep 4: a made-up year lived through the screens. Each part is one fix found on the way, and fails without it.
// Made-up household only (the test fixture's Ethan and Sophie); every amount is invented.
const makeEnv = require("./fake-gas.js"), fixture = require("./fixture.js"), B = require("../engine.js");
const vm = require("vm"), fs = require("fs"), path = require("path");
B.byBalance(true);
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra).slice(0, 700) : ""); };
// the sheet's code (Code.gs and Extras.gs) over a set of rows
const sheet = fx => {
  const env = makeEnv(), c = env.ctx;
  c.setup();
  Object.keys(fx).forEach(t => { const sh = env.sheets[t]; if (!sh) return; const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; fx[t].forEach(r => sh.appendRow(head.map(h => r[h] === undefined ? "" : r[h]))); });
  c.CACHE_ = {}; c.setup();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Extras.gs"), "utf8"), c, {filename: "Extras.gs"});
  return c;
};
const email = (fx, p, day) => { const c = sheet(fx); c.CACHE_ = {}; return c.exSundayModel_(c.exViewOf_(p, day), p, day, false); };

// 1. The Sunday email's "Every bill is covered once you make the moves" only when there's a move Home asks for. A tidy
// one (fuel paid from Main, which can go back from the Car pot when you like) isn't asked for on Home, and isn't in the
// email's own Things to do, so "once you make the moves" sat above "Nothing for you to do".
{
  const fx = fixture();
  fx.valuations = [{id: "v1", account: "e-main", date: "2026-12-23", amount: 3000}, {id: "v2", account: "e-bills", date: "2026-12-23", amount: 0}, {id: "v3", account: "e-food", date: "2026-12-23", amount: 0},
    {id: "v4", account: "e-car", date: "2026-12-23", amount: 0}, {id: "v5", account: "e-emergency", date: "2026-12-23", amount: 500}];
  // payday's moves, ticked
  const pay = "2026-12-24", pc0 = B.potCheck(B.load(fx, pay), "ethan", pay);
  pc0.moves.forEach((m, i) => fx.moves.push({id: "m" + i, date: pay, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "check:" + pay + ":" + m.from + ":" + m.to}));
  // then fuel, paid from Main
  fx.transactions.push({id: "fuel1", date: "2026-12-26", person: "ethan", amount: 30, budget: "e-fuel", account: "e-main", note: "Fuel"});
  const day = "2026-12-27", pc = B.potCheck(B.load(fx, day), "ethan", day);
  ok("tidy: the made-up day has only a tidy move", pc.moves.length === 1 && pc.moves[0].tidy && !(pc.short > 0.004), pc.moves);
  const m = email(fx, "ethan", day), todo = m.sections.find(s => s.title === "Things to do");
  ok("tidy: the email asks for no move", !todo.rows.some(r => /^Move /.test(r.label)), todo.rows);
  ok("tidy: the email doesn't say 'once you make the moves'", /Every bill is covered\.$/.test(m.hero.note) && !/once you make the moves/.test(m.hero.note), m.hero.note);
  // (a move Home does ask for still says it)
  const fx2 = fixture(); fx2.valuations = fx.valuations;
  const m2 = email(fx2, "ethan", pay);
  ok("tidy: payday's moves still say it", /Every bill is covered once you make the moves\./.test(m2.hero.note), m2.hero.note);
}

// 2. A bills pot whose money is kept in another pot (hold.<pot>): a bill due a day or two after payday. Payday put its
// money in the keeping pot, and the next morning Home asked for it back out (keeping pot to Main, Main to the bills pot):
// three moves where one does, every month Ethan's payday falls a few days before the rent. Now payday's money for the
// bills due in the next few days goes straight to the bills pot, the rest to the pot keeping it, and nothing comes back.
{
  const fx = fixture();
  fx.accounts.push({id: "e-billsave", owner: "ethan", name: "Bills saver", kind: "saving", order: 6});
  fx.settings.push({person: "ethan", key: "hold.e-bills", value: "e-billsave"});
  fx.valuations = ["e-main:4000", "e-bills:0", "e-food:0", "e-car:0", "e-emergency:500", "e-billsave:0"].map((x, i) => ({id: "hv" + i, account: x.split(":")[0], date: "2027-01-27", amount: +x.split(":")[1]}));
  fx.exceptions = [];
  // payday is Thursday 28 January; the household bills go on Monday 1 February, the phone on the 5th, the rent on the 15th
  const pay = "2027-01-28", pc = B.potCheck(B.load(fx, pay), "ethan", pay), into = id => pc.moves.filter(m => m.to === id).reduce((n, m) => n + m.amount, 0);
  ok("hold: payday puts the bills due in the next few days in the bills pot", Math.abs(into("e-bills") - 420) < 0.006, pc.moves);
  ok("hold: and the rest in the pot keeping it", Math.abs(into("e-billsave") - 580) < 0.006, pc.moves);
  ok("hold: nothing short", !(pc.short > 0.004), pc.short);
  pc.moves.forEach((m, i) => fx.moves.push({id: "hm" + i, date: pay, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "check:" + pay + ":" + m.from + ":" + m.to}));
  ["2027-01-29", "2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"].forEach(day => {
    const p2 = B.potCheck(B.load(fx, day), "ethan", day);
    ok("hold: no money back out of the keeping pot after payday (" + day + ")", !p2.moves.length && !(p2.short > 0.004), p2.moves);
  });
  // (later in the month the window is as before: the rent's money leaves the keeping pot three days before it)
  fx.transactions.push({id: "hb1", date: "2027-02-01", person: "ethan", amount: 420, account: "e-bills", note: "Household bills", billId: "e-flat"});
  const p3 = B.potCheck(B.load(fx, "2027-02-12"), "ethan", "2027-02-12");
  ok("hold: the rent's money leaves the keeping pot three days before it", p3.moves.some(m => m.from === "e-billsave") && !p3.moves.some(m => m.to === "e-billsave"), p3.moves);
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
