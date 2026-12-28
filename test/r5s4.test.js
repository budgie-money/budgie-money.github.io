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

// 3. A shared bill your partner pays, with no regular payment of yours covering your share (energy, half each, paid by
// Ethan on the 8th). Its share is owed once its calendar month is over, so on Sophie's payday her "whatever is left" had
// this month's share in it, and from the 1st Home said "£45.00 short before payday", in red, until payday, every month.
// Now the pay month keeps what she'll owe by payday in Main from payday on, and Pots keeps the same: nothing is short,
// and what's left to spend is the same all month.
{
  const fx = fixture();
  fx.bills.push({id: "e-energy", person: "ethan", name: "Energy", amount: 90, account: "e-bills", unit: "month", on: "8", start: "2026-11-01", split: "half"});
  fx.valuations.push({id: "sv1", account: "s-main", date: "2027-01-27", amount: 600}, {id: "sv2", account: "s-rent", date: "2027-01-27", amount: 0}, {id: "sv3", account: "s-savings", date: "2027-01-27", amount: 0});
  const seen = [];
  ["2027-01-28", "2027-01-31", "2027-02-01", "2027-02-02", "2027-02-09", "2027-02-20"].forEach(day => {
    const d = B.load(fx, day), pc = B.potCheck(d, "sophie", day), fun = B.today(d, "sophie", day).tiles.find(x => x.id === "s-fun");
    seen.push([day, pc.short, fun.amount, fun.left]);
    ok("shared bill: Sophie isn't short (" + day + ")", !(pc.short > 0.004), {day, short: pc.short});
  });
  ok("shared bill: her Fun is the same all month, from payday", seen.every(x => Math.abs(x[2] - seen[0][2]) < 0.006 && Math.abs(x[3] - seen[0][3]) < 0.006), seen);
  // (Pots says why Main keeps the money before the month is over)
  const pc = B.potCheck(B.load(fx, "2027-01-28"), "sophie", "2027-01-28"), owe = pc.accounts.find(r => r.role === "main").needs.find(n => n.kind === "owe");
  ok("shared bill: Pots keeps what she'll owe by payday, and says so", owe && Math.abs(owe.amount - 135) < 0.006 && /with this month's shared bills/.test(owe.what), owe);
  // (Plan says it as a bill of the pay month, not as "Catch up Main account")
  const d0 = B.load(fx, "2027-01-28"), per0 = B.periodAt(d0, "sophie", "2027-01-28"), pl0 = B.planFor(d0, "sophie", per0);
  ok("shared bill: Plan lists her share as one of the pay month's bills", pl0.lines.some(l => l.kind === "bill" && l.name === "Your share of shared bills, to Ethan" && Math.abs(l.amount - 45) < 0.006), pl0.lines.filter(l => l.kind === "bill"));
  // (Ethan, who pays the bill, keeps nothing extra for it: what he's owed isn't counted as coming in)
  const pe = B.potCheck(B.load(fx, "2027-01-28"), "ethan", "2027-01-28");
  ok("shared bill: Ethan's Main keeps nothing for it", !pe.accounts.find(r => r.role === "main").needs.some(n => n.kind === "owe"), pe.accounts.find(r => r.role === "main").needs);
}

// 4. A saving budget building up in a pot that also pays a monthly bill (Car upkeep, £25 a month, in the Car pot, which
// pays the car insurance every month). The plan spent what had been saved on the insurance each payday ("Already in Car
// pot £25.00"), so payday moved £25 less and the fund never grew past one month's £25, while Plan said "Car upkeep £25.00"
// under Saving every month. Now a bill that comes every month is payday's to pay, and the fund builds up: £25 more each
// pay month. A bill that comes less often (a yearly one with its own set-aside, an MOT) is as before.
{
  const fx = fixture();
  fx.budgets.push({id: "e-carup", person: "ethan", name: "Car upkeep", amount: 25, mode: "saving", account: "e-car"});
  fx.bills.push({id: "e-ins", person: "ethan", name: "Car insurance", amount: 41, account: "e-car", unit: "month", on: "5", start: "2026-11-01"});
  fx.exceptions = [];
  fx.valuations = ["e-main:3000", "e-bills:0", "e-food:0", "e-car:0", "e-emergency:500"].map((x, i) => ({id: "cv" + i, account: x.split(":")[0], date: "2026-11-25", amount: +x.split(":")[1]}));
  fx.settings.forEach(s => { if (s.key === "start") s.value = "2026-11-26"; });
  let n = 0; const kept = [];
  for (let day = "2026-11-26"; day <= "2027-03-25"; day = B.addDays(day, 1)) {
    if (new Date(day + "T12:00:00Z").getUTCDay() === 1) fx.transactions.push({id: "cf" + day, date: day, person: "ethan", amount: 18, budget: "e-fuel", account: "e-car", note: "Fuel"});
    const d = B.load(fx, day), pc = B.potCheck(d, "ethan", day), per = B.periodAt(d, "ethan", day);
    if (per.start === day) { const pl = B.planFor(d, "ethan", per); kept.push([day, (pl.reserveOut || {})["e-car"] || 0, pl.lines.filter(l => l.already && l.account === "e-car").reduce((t, l) => t + l.amount, 0)]); }
    pc.moves.filter(m => !m.tidy).forEach(m => fx.moves.push({id: "cm" + (++n), date: day, person: "ethan", from: m.from, to: m.to, amount: m.amount, key: "check:" + day + ":" + m.from + ":" + m.to}));
  }
  ok("car fund: £25 more is kept each pay month", JSON.stringify(kept.map(k => k[1])) === JSON.stringify([25, 50, 75, 100, 125]), kept);
  ok("car fund: the insurance isn't paid from it ('Already in Car pot' isn't the fund)", kept.slice(1).every(k => !(k[2] > 0.004)), kept);
  const day = "2027-03-25", pc = B.potCheck(B.load(fx, day), "ethan", day), car = pc.accounts.find(r => r.id === "e-car");
  ok("car fund: Pots keeps what's been saved in the Car pot", car.needs.some(x => x.kind === "saved" && Math.abs(x.amount - 100) < 0.006) && !(pc.short > 0.004), car.needs);
}

// 5. Going over in one area with no Unplanned budget: "whatever is left" (Fun) covers it, as Unplanned would. Before, the
// over wasn't covered by anything, so Pots and Home said "£100.00 short before payday" while Fun had £2,185 left.
// (Unplanned still comes first, a cover budget chosen in settings is still the one, and "none" still means none.)
{
  const base = () => { const fx = fixture(); fx.valuations.push({id: "rv1", account: "s-main", date: "2026-12-27", amount: 2650}, {id: "rv2", account: "s-rent", date: "2026-12-27", amount: 640}, {id: "rv3", account: "s-savings", date: "2026-12-27", amount: 0});
    fx.transactions.push({id: "bigshop", date: "2026-12-29", person: "sophie", amount: 400, budget: "s-food", account: "s-main", note: "Big shop"}); return fx; };
  const day = "2026-12-30", look = fx => { const d = B.load(fx, day), T = B.today(d, "sophie", day); return {short: B.potCheck(d, "sophie", day).short, food: T.tiles.find(x => x.id === "s-food"), fun: T.tiles.find(x => x.id === "s-fun")}; };
  const a = look(base());
  ok("remainder cover: not short", !(a.short > 0.004), a.short);
  ok("remainder cover: Fun covers Food's £100 over", Math.abs(a.food.covered - 100) < 0.006 && a.food.coveredBy === "s-fun" && Math.abs(a.food.left) < 0.006 && Math.abs(a.fun.absorbed - 100) < 0.006 && Math.abs(a.fun.left - 2185) < 0.006, [a.food, a.fun]);
  const fx2 = base(); fx2.budgets.push({id: "s-unpl", person: "sophie", name: "Unplanned", amount: 60, mode: "oneoff", account: "s-main"});
  const b = look(fx2), un = B.today(B.load(fx2, day), "sophie", day).tiles.find(x => x.id === "s-unpl");
  ok("remainder cover: Unplanned still comes first", b.food.coveredBy === "s-unpl" && Math.abs(un.absorbed - 60) < 0.006, [b.food, un]);
  const fx3 = base(); fx3.settings.push({person: "sophie", key: "cover.budget", value: "none"});
  ok("remainder cover: 'none' still means none", !(look(fx3).food.covered > 0.004), look(fx3).food);
}

// 6. What you'll owe by payday, across a shared bill moved by a weekend: the fixture's rent (15 November 2026 is a Sunday,
// so it goes on Monday 16th) was left out of the projection on the Sunday itself, while Sophie's rent share for it (on the
// 13th) was counted, so Ethan's Plan for the next payday said "Your share of shared bills, to Sophie £500.00" for a day.
{
  const fx = fixture();
  ["2026-11-14", "2026-11-15", "2026-11-16"].forEach(day => {
    const d = B.load(fx, day), nx = B.nextPeriod(d, "ethan", B.periodAt(d, "ethan", day)), pl = B.planFor(d, "ethan", nx);
    ok("weekend: Ethan's next payday keeps nothing for Sophie (" + day + ")", !pl.lines.some(l => l.shares), pl.lines.filter(l => l.shares));
  });
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
