// Run with: node test/moved.test.js
// A bank payment filed as money moved between your own accounts ("Moved to my Rent & bills Space"): it's a move, as the
// bank feed's own pot moves are, never spending, and never counted twice. Made-up household only (test/fixture.js).
const B = require("../engine.js"), fixture = require("./fixture.js");
B.byBalance(true);   // Budgie 2, as both phones use it
let fails = 0, passes = 0;
const ok = (name, cond, info) => { cond ? passes++ : fails++; if (!cond) console.log("FAIL", name, info !== undefined ? JSON.stringify(info).slice(0, 900) : ""); };
const near = (a, b) => Math.abs(a - b) < 0.011;
const D = "2026-12-29";
// sophie: an overdraft at another bank she pays back from Main each month (a saving budget into a credit account)
const base = mut => {
  const t = fixture();
  t.accounts.push({id: "s-od", owner: "sophie", name: "Overdraft at the other bank", kind: "credit", order: 6});
  t.budgets.push({id: "s-od-b", person: "sophie", name: "Overdraft repayment", amount: 100, mode: "saving", account: "s-od"});
  t.valuations.push({id: "v-od", account: "s-od", date: "2026-10-26", amount: -900});
  if (mut) mut(t);
  return t;
};
const load = (mut, date) => B.load(base(mut), date || D);
const per = db => B.periodAt(db, "sophie", D);
const food = db => B.budgetState(db, "sophie", per(db))["s-food"].spent;
const bal = (db, acc) => B.balances(db, D)[acc];
const pc = db => B.potCheck(db, "sophie", D);
const pcAcc = (db, id) => pc(db).accounts.filter(a => a.id === id)[0];
const start = db => per(db).start;
// the bank's payment: Main to the Rent & bills Space, filed (wrongly) as food at first
const rentTx = (budget, extra) => Object.assign({id: "bk-starling-u1", date: "2026-12-24", person: "sophie", amount: 77.5, budget: budget, account: "s-main", note: "rent and bills", source: "starling", bankId: "u1", review: false, updated: 5}, extra || {});
const add = (budget, extra) => t => t.transactions.push(rentTx(budget, extra));

{
  const none = load(), wrong = load(add("s-food")), moved = load(add("move:s-rent"));
  ok("filed as food, it counts as food", near(food(wrong) - food(none), 77.5), [food(none), food(wrong)]);
  ok("moved, food is as if it never happened", near(food(moved), food(none)), [food(none), food(moved)]);
  ok("moved, it's a move from Main to the Space with the bank's key", moved.moves.some(m => m.id === "bk-starling-u1" && m.from === "s-main" && m.to === "s-rent" && near(m.amount, 77.5) && m.key === "bank:u1"), moved.moves);
  ok("moved, it isn't a payment any more", !moved.transactions.some(x => x.id === "bk-starling-u1") && moved.movedTx.length === 1 && moved.movedTx[0].moveAcc === "s-rent");
  ok("Main goes down once, the Space up once", near(bal(moved, "s-main"), bal(none, "s-main") - 77.5) && near(bal(moved, "s-rent"), bal(none, "s-rent") + 77.5), [bal(none, "s-main"), bal(moved, "s-main"), bal(none, "s-rent"), bal(moved, "s-rent")]);
  const back = load(add("s-food"));
  ok("undo: filed back to food, it counts as food again", near(food(back), food(wrong)) && !back.moves.some(m => m.fromTx));
  const nothing = load(add(""));
  ok("not for a budget: no food, no move", near(food(nothing), food(none)) && !nothing.moves.some(m => m.fromTx));
}
// both accounts read by the bank after the move: the balances it read already have it, so it isn't added again
{
  const read = t => ["s-main", "s-rent"].forEach((a, i) => t.valuations.push({id: "bk-" + a + "-2026-12-27", account: a, date: "2026-12-27", amount: a === "s-main" ? 1000 : 717.5, updated: 50 + i}));
  const tickR = t => t.moves.push({id: "m-tick", date: "2026-12-24", person: "sophie", from: "s-main", to: "s-rent", amount: 77.5, key: "pay:" + start(B.load(base(), D)) + ":s-rent", updated: 3});
  [["filed as a move", t => { read(t); add("move:s-rent")(t); }], ["filed as a move and ticked", t => { read(t); tickR(t); add("move:s-rent")(t); }]].forEach(([what, mut]) => {
    const db = load(mut);
    ok("read by the bank, " + what + ": Main and the Space are what the bank says", near(bal(db, "s-main"), 1000) && near(bal(db, "s-rent"), 717.5), [bal(db, "s-main"), bal(db, "s-rent")]);
  });
}
// the same move ticked on Pots as payday's move to the Space, and the bank's payment filed as that move: once
{
  const tick = t => t.moves.push({id: "m-tick", date: "2026-12-24", person: "sophie", from: "s-main", to: "s-rent", amount: 77.5, key: "pay:" + start(B.load(base(), D)) + ":s-rent", updated: 3});
  const ticked = load(tick), both = load(t => { tick(t); add("move:s-rent")(t); });
  ok("ticked and filed as a move: balances count it once", near(bal(both, "s-main"), bal(ticked, "s-main")) && near(bal(both, "s-rent"), bal(ticked, "s-rent")), [bal(ticked, "s-main"), bal(both, "s-main"), bal(ticked, "s-rent"), bal(both, "s-rent")]);
  ok("ticked and filed as a move: Pots says the same for the Space and Main", ["s-rent", "s-main"].every(id => near(pcAcc(both, id).has, pcAcc(ticked, id).has) && near(pcAcc(both, id).need, pcAcc(ticked, id).need)), ["s-rent", "s-main"].map(id => [pcAcc(ticked, id), pcAcc(both, id)]));
  ok("ticked and filed as a move: what's made of payday's moves is the same", near(B.ticked(both, "sophie", "pay:" + start(both) + ":s-rent"), B.ticked(ticked, "sophie", "pay:" + start(both) + ":s-rent")));
  ok("ticked and filed as a move: the same moves are asked for", JSON.stringify(pc(both).moves.map(m => [m.from, m.to, m.amount])) === JSON.stringify(pc(ticked).moves.map(m => [m.from, m.to, m.amount])), [pc(ticked).moves, pc(both).moves]);
  ok("ticked and filed as a move: food is untouched", near(food(both), food(ticked)));
  // (a tick for a different amount by more than 10% is something else: both count)
  const other = load(t => { tick(t); t.moves[t.moves.length - 1].amount = 300; add("move:s-rent")(t); });
  ok("a tick for a quite different amount is its own move", near(bal(other, "s-rent"), bal(load(t => { tick(t); t.moves[t.moves.length - 1].amount = 300; }), "s-rent") + 77.5));
}
// the overdraft: £100 from Main to the overdraft is the saving budget, counted once
{
  const od = (extra) => t => t.transactions.push({id: "bk-starling-u2", date: "2026-12-24", person: "sophie", amount: 100, budget: "move:s-od", account: "s-main", note: "overdraft", source: "starling", bankId: "u2", review: false, updated: 6, ...(extra || {})});
  const none = load(), paid = load(od());
  // (what Main still has to keep for the repayment this pay month)
  const saveMove = db => pcAcc(db, "s-main").needs.filter(n => n.kind === "save" && n.to === "s-od").reduce((n, x) => n + x.amount, 0);
  ok("before: Main keeps the overdraft repayment back", near(saveMove(none), 100), pcAcc(none, "s-main").needs);
  ok("paid from Main and filed as a move: the repayment is done", near(saveMove(paid), 0), pcAcc(paid, "s-main").needs);
  ok("the overdraft goes down by £100, once", near(bal(paid, "s-od"), bal(none, "s-od") + 100), [bal(none, "s-od"), bal(paid, "s-od")]);
  const tick = t => t.moves.push({id: "m-od", date: "2026-12-24", person: "sophie", from: "s-main", to: "s-od", amount: 100, key: "pay:" + start(B.load(base(), D)) + ":s-od", updated: 3});
  const both = load(t => { tick(t); od()(t); }), ticked = load(tick);
  ok("ticked on Pots too: the overdraft goes down once", near(bal(both, "s-od"), bal(ticked, "s-od")) && near(bal(both, "s-main"), bal(ticked, "s-main")), [bal(ticked, "s-od"), bal(both, "s-od")]);
  ok("ticked on Pots too: the repayment is done, and Main is the same as with the tick alone", near(saveMove(both), 0) && near(pcAcc(both, "s-main").need, pcAcc(ticked, "s-main").need) && near(pcAcc(both, "s-main").has, pcAcc(ticked, "s-main").has), [pcAcc(ticked, "s-main"), pcAcc(both, "s-main")]);
}
// money moved back out of the Space into Main: "Moved from my Rent & bills Space", not money in
{
  const inn = load(t => t.transactions.push({id: "bk-starling-u3", date: "2026-12-26", person: "sophie", amount: -20, budget: "move:s-rent", account: "s-main", note: "rent and bills", source: "starling", bankId: "u3", review: false, updated: 7}));
  ok("money in from the Space is a move from it into Main", inn.moves.some(m => m.id === "bk-starling-u3" && m.from === "s-rent" && m.to === "s-main" && near(m.amount, 20)), inn.moves.filter(m => m.fromTx));
  ok("...and not a refund to food", near(food(inn), food(load())));
}
// partner privacy and nonsense: a move only ever goes to or from your own accounts, and only for a bank payment
{
  const theirs = load(add("move:e-bills")), none = load();
  ok("naming the partner's pot: no move, counted nowhere", !theirs.moves.some(m => m.fromTx) && near(bal(theirs, "e-bills"), bal(none, "e-bills")) && near(food(theirs), food(none)) && theirs.transactions.some(x => x.id === "bk-starling-u1" && x.budget === ""));
  const self = load(add("move:s-main"));
  ok("to the account it came from: no move", !self.moves.some(m => m.fromTx));
  const hand = load(t => t.transactions.push(Object.assign(rentTx("move:s-rent"), {id: "t-hand", bankId: "", source: ""})));
  ok("a payment logged by hand isn't a bank move", !hand.moves.some(m => m.fromTx));
  // the bank feed's own move for the same payment stands: never two
  const feed = load(t => { add("move:s-rent")(t); t.moves.push({id: "bk-starling-u1", date: "2026-12-24", person: "sophie", from: "s-main", to: "s-rent", amount: 77.5, key: "bank:u1", updated: 9}); });
  ok("the feed's own move for it stands, once", feed.moves.filter(m => m.id === "bk-starling-u1").length === 1);
}
console.log(passes + " passed, " + fails + " failed");
if (fails) process.exit(1);
