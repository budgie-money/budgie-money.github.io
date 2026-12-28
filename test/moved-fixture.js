// The test household (test/fixture.js), plus for Sophie an overdraft at another bank she pays back, and three payments from
// her bank: one into her Rent & bills Space filed as food by mistake, one back out of it, and her overdraft repayment.
// Every name and amount is invented. Used by test/moved-ui.test.js (FIX=./moved-fixture.js node test/server.js).
const fixture = require("./fixture.js");
module.exports = function () {
  const t = fixture();
  t.accounts.push({id: "s-od", owner: "sophie", name: "Overdraft at the other bank", kind: "credit", order: 6});
  t.budgets.push({id: "s-od-b", person: "sophie", name: "Overdraft repayment", amount: 100, mode: "saving", account: "s-od"});
  const bank = (id, date, amount, note, budget) => ({id: "bk-starling-" + id, date, person: "sophie", amount, budget, account: "s-main", note, bankName: note, source: "starling", bankId: id, review: false});
  t.transactions.push(bank("ui1", "2026-12-24", 77.5, "rent and bills", "s-food"), bank("ui2", "2026-12-26", -20, "rent and bills", ""), bank("ui3", "2026-12-24", 100, "Overdraft payment", ""));
  return t;
};
