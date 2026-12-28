/**
 * Budgie: the backend for the "Budgie data" Google Sheet.
 * Engine.gs (the same engine.js the app uses) must sit beside this file.
 *
 * Setup (once):
 *   1. In the sheet: Extensions > Apps Script. Paste this into Code.gs and engine.js into a file called Engine.gs. Save.
 *   2. Run "setup". Allow access when Google asks. It makes every tab and a key for each person.
 *   3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Deploy and copy the URL.
 *   4. Add a Script Property WEB_APP_URL with that URL (Project Settings > Script Properties), run "connectLinks".
 *      Open each link on that person's phone.
 *
 * Keys live only in this script's properties. Run "newKey" with a name to change someone's key.
 * Other apps (Peckish) get their own narrower key: run appLink("ethan", "peckish") and open the link it logs.
 */
// The partner tab and the emails are worked out here as Budgie 2 works them out on the phone: its plan goes by the
// balances, as its Pots does (the old layout, one switch away in More, counts its own To do's payday moves instead)
if (typeof Budgie !== "undefined" && Budgie.byBalance) Budgie.byBalance(true);
var WEB_APP_URL = "";   // leave blank: the Script Property WEB_APP_URL is used, so pasting new code never loses it
// the web app's own address (ending /exec): for connect links, linked apps and the bank's sign-in page
function webAppUrl_() {
  var url = WEB_APP_URL;
  if (!url) { try { url = PropertiesService.getScriptProperties().getProperty("WEB_APP_URL") || ""; } catch (e) { url = ""; } }
  if (!url) { try { url = ScriptApp.getService().getUrl() || ""; } catch (e) { url = ""; } }
  return String(url).trim();
}
var NO_URL_ = "Add a Script Property WEB_APP_URL (Project Settings > Script Properties) with your Web app URL, ending /exec (Deploy > Manage deployments), and run again.";
var APP_URL = "https://budgie-money.github.io/";
// 4: credit funding, daily saving transfers and move-confirmation batches. Raised whenever a table or column is added: the sheet gets it by itself (ensureSchema_)
// 6: cooldown (things parked before buying)
// 10: challenges (To do breakdowns flagged for a review)
// 11: bankName (the shop's name as the bank gives it, on a payment linked to one you logged, so shops are learned by it)
var SCHEMA_VERSION = 11;
var COMMON = ["deleted", "updated", "by"];
var SCHEMA = {
  people: ["id", "name", "bank", "potWord", "partner", "colour"],
  accounts: ["id", "owner", "name", "kind", "purpose", "fallback", "order"],
  income: ["id", "person", "name", "amount", "account", "isPay", "unit", "every", "on", "shift", "start", "end", "dates", "notes"],
  bills: ["id", "person", "name", "category", "amount", "account", "split", "variable", "setAside", "unit", "every", "on", "shift", "start", "end", "dates", "pool", "notes", "creditAccount", "toAccount", "dailyIncrease", "leftover"],
  budgets: ["id", "person", "name", "amount", "mode", "account", "carry", "start", "end", "notes"],
  splits: ["id", "name", "shares", "notes"],
  transfers: ["id", "from", "to", "name", "amount", "fromAccount", "toAccount", "purpose", "unit", "every", "on", "shift", "start", "end", "dates", "notes", "towards"],
  transactions: ["id", "date", "person", "amount", "budget", "account", "split", "note", "source", "bankId", "review", "splitHint", "refundOf", "loanItem", "purchaseTotal", "iouShare", "planId", "billId", "billDate", "creditAccount", "parts", "bankName"],
  moves: ["id", "date", "person", "from", "to", "amount", "key", "note", "review", "batch"],
  settlements: ["id", "date", "from", "to", "amount", "fromAccount", "toAccount", "loan", "key", "note", "bankId"],
  loans: ["id", "lender", "borrower", "name", "amount", "date", "account", "repay", "repayFrom", "repayDay", "notes"],
  loanItems: ["id", "loan", "name", "date", "cost", "share", "note"],
  goals: ["id", "owners", "name", "target", "due", "accounts", "kind", "extra", "price", "notes"],
  valuations: ["id", "account", "date", "amount", "note"],
  amounts: ["id", "item", "start", "amount", "shares", "note"],
  exceptions: ["id", "item", "date", "action", "newDate", "amount", "note", "bankId"],
  settings: ["id", "person", "key", "value"],
  gifts: ["id", "person", "name", "idea", "occasion", "date", "limit", "cost", "bought", "notes"],
  cooldown: ["id", "person", "name", "price", "source", "link", "why", "hype", "days", "date", "status", "rehype", "end", "notes"],
  challenges: ["id", "person", "date", "key", "amount", "from", "to", "working", "note", "status", "reply"],
  prices: ["id", "fund", "date", "price", "source"],
  meta: ["key", "value"]
};
// tables only this script writes: the app can read them but never change them
var SERVER_ONLY = {meta: true, prices: true};
var HELP = {
  people: "One row per person.", accounts: "Every bank account, pot, Space, ISA and LISA. kind: main, pot, saving, isa, lisa, pension, credit. fallback = TRUE on the one pot that covers going over budget.",
  income: "Money that comes in on a schedule. isPay = TRUE for your salary (it sets your pay periods).", bills: "Money that goes out on a schedule. split: a row id from splits if you share it. pool: for an estimate that the real bills count against (flat bills), when its first bills month starts (its day is the day each one starts), then any change (\"2026-10-16, off 2027-01-16\"); set it in the app.",
  budgets: "mode: daily, weekly, oneoff, saving or remainder (gets whatever is left).", splits: "shares: \"ethan:2, sophie:1\" for parts, or \"sophie=500\" for a fixed amount.",
  transfers: "One of you paying the other on a schedule, like a rent share.", transactions: "Every payment you log.", moves: "Pot moves you ticked off in the app.",
  settlements: "One-off payments between you two. loan: a row id from loans if it repays one. bankId: the bank payments it is (person:bank id), set by the bank feed.", loans: "Money one of you owes the other. repay: amount each month from repayFrom. With items, amount is their total.", loanItems: "What a loan is made of: one row per thing. share is what the borrower owes for it (it can be negative); cost is the full price, if you want it kept.",
  goals: "owners: who it belongs to. accounts: which accounts count towards it.", valuations: "A balance you checked. Everything after its date is worked out.",
  amounts: "A price or pay change for a bill, income or budget, from the start date. Or a split's new shares (item: the split's id).", exceptions: "A change to one date: skip, move (newDate), amount (what it really was) or paid (it went out).",
  settings: "Settings for each person.", gifts: "Gift ideas and what you bought. Only you see your own list.", cooldown: "Things you parked before buying. source: a budget, a savings account or next (after payday). days: how long it cools from date. hype and rehype: how excited you were, 1 to 5. status: cooling, bought or letgo. Only you see your own.", challenges: "To do breakdowns you flagged as wrong: key is the To do move, working a copy of how it was worked out then, note what you think. status: open or done; reply: what was found.", prices: "Fund prices for the LISA tracker, filled in by the script.", meta: "Housekeeping."
};

// ---------- setup ----------
function setup() {
  var ss = ss_();
  if (/^Untitled/.test(ss.getName())) ss.rename("Budgie data");
  try { ss.setSpreadsheetTimeZone("Europe/London"); } catch (x) {}
  Object.keys(SCHEMA).forEach(function (t) { ensureTab_(ss, t); });
  var props = PropertiesService.getScriptProperties();
  readTable_("people").rows.forEach(function (p) { if (!props.getProperty("KEY_" + p.id)) props.setProperty("KEY_" + p.id, makeKey_()); });
  keysChanged_();
  setMeta_("schemaVersion", SCHEMA_VERSION);
  var blank = ss.getSheetByName("Sheet1"); if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  Logger.log("Tabs ready. People with keys: " + readTable_("people").rows.map(function (p) { return p.id; }).join(", "));
  Logger.log("Next: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone), add it as the Script Property WEB_APP_URL, run connectLinks.");
}
function connectLinks() {
  var url = webAppUrl_();
  if (!/\/exec$/.test(url)) throw new Error(NO_URL_);
  var props = PropertiesService.getScriptProperties();
  readTable_("people").rows.forEach(function (p) {
    var k = props.getProperty("KEY_" + p.id); if (!k) return;
    Logger.log(p.name + ": " + APP_URL + "#connect=" + Utilities.base64EncodeWebSafe(JSON.stringify({u: url, k: k})));
  });
}
// newKey("sophie") changes Sophie's Budgie key; newKey("ethan", "peckish") changes only Ethan's Peckish key
function newKey(personId, app) {
  if (!personId) throw new Error("Run newKey from another function, e.g. newKey('sophie').");
  if (app) return newAppKey(personId, app);
  var props = PropertiesService.getScriptProperties(), old = props.getProperty("KEY_" + personId);
  props.setProperty("KEY_" + personId, makeKey_()); forgetKey_(old);
  // a new Budgie key (a lost phone, say) also cuts off that person's linked apps; link them again from the app
  Object.keys(APPS_).forEach(function (a) { var ak = props.getProperty(appKeyName_(personId, a)); if (ak) { props.deleteProperty(appKeyName_(personId, a)); forgetKey_(ak); } });
  Logger.log("New key made for " + personId + " (their linked apps are unlinked too). Run connectLinks and reconnect that phone.");
}
function makeKey_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "").toLowerCase(); }

// ---------- keys for other apps (Peckish) ----------
// an app key can only do what its app needs: see APP_RULES_ below
var APPS_ = {peckish: {name: "Peckish", url: "https://alertrobot.github.io/es-kitchen/"}, caledonite: {name: "Caledonite", url: "https://alertrobot.github.io/caledonite/"}};
function appKeyName_(personId, app) { return "APPKEY_" + personId + "_" + app; }
function makeAppKey_(app) { return "app_" + app + "_" + makeKey_(); }
function appCheckArgs_(personId, app) {
  if (!personId || !app) throw new Error("Run it from another function, e.g. appLink('ethan', 'peckish').");
  if (!own_(APPS_, app)) throw new Error("Budgie doesn't know an app called " + app + ". Known: " + Object.keys(APPS_).join(", ") + ".");
  if (!readTable_("people").rows.some(function (p) { return p.id === personId; })) throw new Error("No person called " + personId + " in the people tab.");
}
function appWebUrl_() {
  var url = webAppUrl_();
  if (!/\/exec$/.test(url)) throw new Error(NO_URL_);
  return url;
}
function appLinkFor_(app, k) { return APPS_[app].url + "#connect=" + Utilities.base64EncodeWebSafe(JSON.stringify({u: appWebUrl_(), k: k})); }
/** Logs a connect link for another app (e.g. appLink("ethan", "peckish")). Makes the app's key the first time. */
function appLink(personId, app) {
  appCheckArgs_(personId, app);
  appWebUrl_();
  var props = PropertiesService.getScriptProperties(), k = props.getProperty(appKeyName_(personId, app));
  if (!k) { k = makeAppKey_(app); props.setProperty(appKeyName_(personId, app), k); keysChanged_(); }
  var who = (readTable_("people").rows.filter(function (p) { return p.id === personId; })[0] || {}).name || personId;
  var link = appLinkFor_(app, k);
  Logger.log(who + " (" + APPS_[app].name + "): " + link);
  return link;
}
// from the app (a person's own full key only): link, unlink and list their other apps
// app.link always makes a new key, so making a new link cuts off any old copy of the last one
function appKeyAction_(me, b) {
  var props = PropertiesService.getScriptProperties();
  if (b.action === "app.status") { var apps = {}; Object.keys(APPS_).forEach(function (a) { apps[a] = !!props.getProperty(appKeyName_(me, a)); }); return {ok: true, keyType: "full", apps: apps}; }
  var app = String(b.app || "");
  if (!own_(APPS_, app)) return {ok: false, keyType: "full", error: "Budgie doesn't know that app."};
  var old = props.getProperty(appKeyName_(me, app));
  if (b.action === "app.unlink") { if (old) { props.deleteProperty(appKeyName_(me, app)); forgetKey_(old); } return {ok: true, keyType: "full"}; }
  var k = makeAppKey_(app), link = appLinkFor_(app, k);
  props.setProperty(appKeyName_(me, app), k); forgetKey_(old);
  return {ok: true, keyType: "full", link: link};
}
/** Changes one person's key for one app (the old one stops working), and logs the new link. */
function newAppKey(personId, app) {
  appCheckArgs_(personId, app);
  var props = PropertiesService.getScriptProperties(), old = props.getProperty(appKeyName_(personId, app));
  props.setProperty(appKeyName_(personId, app), makeAppKey_(app)); forgetKey_(old);
  Logger.log("New " + APPS_[app].name + " key made for " + personId + ".");
  try { return appLink(personId, app); } catch (e) { Logger.log(String(e.message || e)); return ""; }
}
// A new table or column in SCHEMA reaches the live sheet by itself: the first request after the new code is deployed (or the
// next hourly refresh) adds the tab or the column, once, and notes the schema version in meta. Nothing is ever removed or moved.
function ensureSchema_() {
  var meta = readTable_("meta").rows.filter(function (r) { return r.key === "schemaVersion"; })[0];
  if (meta && +meta.value >= SCHEMA_VERSION) return false;
  var ss = ss_(); Object.keys(SCHEMA).forEach(function (t) { ensureTab_(ss, t); });
  CACHE_ = {}; setMeta_("schemaVersion", SCHEMA_VERSION);
  return true;
}
function ensureTab_(ss, t) {
  var cols = SCHEMA[t].concat(t === "meta" ? [] : COMMON), sh = ss.getSheetByName(t);
  if (!sh) { sh = ss.insertSheet(t); sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight("bold").setBackground("#E3ECF5"); sh.setFrozenRows(1); sh.getRange(1, 1).setNote(HELP[t] || ""); return sh; }
  var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  // (not one that's there already but for its capitals or spaces, "Amount" say: that's a heading to change back, and
  // sheetLayout_ says so, rather than a new empty column that would count every payment as £0)
  cols.forEach(function (c) { if (head.indexOf(c) < 0 && !head.some(function (h) { return h && headKey_(h) === headKey_(c); })) { sh.getRange(1, head.length + 1).setValue(c).setFontWeight("bold").setBackground("#E3ECF5"); head.push(c); } });
  return sh;
}

// ---------- web ----------
// keys only travel in POST bodies, never in a URL (where they'd end up in logs and history)
function doGet(e) {
  // Monzo sends the browser back here after you sign in (BankFeeds.gs)
  var q = (e && e.parameter) || {};
  if (/^[A-Za-z0-9]{64}$/.test(String(q.state || "")) && (q.code || q.error) && typeof bankCallback_ === "function") return bankCallback_(q);
  return json_({ok: true, app: "Budgie", note: "The app talks to this with POST."});
}
function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (x) {}
  return handle_(body);
}
// ok:false only when the whole request fails (wrong key, the sheet busy). Changes that can't be saved come back
// in rejected [{i, table, id, error}] (i = position in the batch); every other change was saved.
function handle_(b) {
  var lock = LockService.getScriptLock(), locked = false;
  try {
    var who = whoIs_(b.key), me = who.person, app = who.app, keyType = app ? "app" : "full";
    var notAllowed = function () { return json_({ok: false, keyType: "app", app: app, error: NOT_ALLOWED_}); };
    if (b.action === "ping") return json_(app ? {ok: true, person: me, app: app, keyType: keyType} : {ok: true, person: me, keyType: keyType});
    // another app's key: only the actions its app needs (Caledonite: the calendar, nothing else)
    var rule = app ? APP_RULES_[app] : null;
    if (b.action === "app.calendar") {
      if (app && !(rule.actions || {})["app.calendar"]) return notAllowed();
      lock.waitLock(25000); locked = true;
      var csnap; try { var lay1 = sheetLayout_(); if (lay1.length) throw sheetStop_(lay1); csnap = snapshot_(); } finally { lock.releaseLock(); locked = false; }
      var cal = appCalendar_(me, csnap); cal.keyType = keyType; return json_(cal);
    }
    // linking other apps: only with a person's own full key
    if (b.action === "app.link" || b.action === "app.unlink" || b.action === "app.status") return app ? notAllowed() : json_(appKeyAction_(me, b));
    if (app && !rule.reads) return notAllowed();
    // bank feeds (BankFeeds.gs): always about the caller's own bank, and never for another app's key
    if (typeof b.action === "string" && /^bank\./.test(b.action)) {
      if (app) return notAllowed();
      if (typeof bankAction_ !== "function") return json_({ok: false, keyType: keyType, error: "Bank feeds aren't set up on this sheet"});
      var br = bankAction_(me, b); br.keyType = keyType;
      if (b.action === "bank.status" && br.ok) br.apps = appKeyAction_(me, {action: "app.status"}).apps;
      return json_(br);
    }
    if (app && b.action) return notAllowed();
    // putting right what a payment between you two was for (settle.retag): the sheet does it, as a bank row's key is the bank's
    if (b.action === "settle.retag") {
      lock.waitLock(25000); locked = true; var sr;
      try { ensureSchema_(); var lay0 = sheetLayout_(); if (lay0.length) throw sheetStop_(lay0); sr = settleRetag_(me, b); if (sr.ok) SpreadsheetApp.flush(); } finally { lock.releaseLock(); locked = false; }
      sr.keyType = keyType; return json_(sr);
    }
    var applied = [], rejected = [], snap;
    // reads take the lock too, so a sync never sees half of another phone's batch and skips the rest;
    // the lock covers writing and taking a copy of the tables, the working out happens after it's released
    lock.waitLock(25000); locked = true;
    try {
      ensureSchema_();
      try { healTriggers_(false); } catch (x) {}
      var layout = sheetLayout_(); if (layout.length) throw sheetStop_(layout);
      if (Array.isArray(b.ops) && b.ops.length) { var res = applyOps_(me, b.ops, app); applied = res.applied; rejected = res.rejected; if (applied.length) SpreadsheetApp.flush(); }
      dateUndated_(Date.now());
      snap = snapshot_();
      try { rowsGone_(snap); } catch (x) {}
    } finally { lock.releaseLock(); locked = false; }
    var out = app ? appSync_(me, app, b.since || "", !!b.full, snap) : sync_(me, b.since || "", !!b.full, snap);
    out.applied = applied; out.rejected = rejected; out.keyType = keyType;
    if (!app) { try { out.sheetIssues = sheetIssues_(me); } catch (x) { out.sheetIssues = []; } }
    if (!app && out.ok) { try { seen_(me); } catch (x) {} }
    if (applied.length) { try { queueBudgetViews_(); } catch (x) { out.viewError = String(x); } }
    return json_(out);
  } catch (err) {
    if (locked) { try { lock.releaseLock(); } catch (x) {} }
    var msg = String(err && err.message || err);
    // (the other phone, or the bank being read, held the sheet for longer than this could wait: nothing was saved, and the
    // phone keeps its changes and sends them again, so it says so in plain words, not Google's)
    if (/^(Exception: )?Lock timeout/i.test(msg)) msg = BUSY_;
    // (the sheet's layout needs putting right: each thing, for Home's Needs you, which works from this phone's copy meanwhile)
    if (err && err.sheetLayout) return json_({ok: false, error: msg, sheetIssues: err.sheetLayout.slice(0, SHEET_ISSUES_MAX_)});
    return json_({ok: false, error: msg});
  }
}
var BUSY_ = "Your sheet is busy for a moment (Budgie may be reading your bank). Your changes are kept on this phone and sent again shortly.";
var NOT_ALLOWED_ = "That's not allowed with this link";
// What a payment between you two was for, put right in the app. The bank feed works it out from the amount and the day, and
// can guess wrong: both regular payments paid at once (the rent and bills shares) taken as an IOU paid ahead, or someone
// paying back their part of a shop taken as part of a regular payment. as:
//   shares: regular payments between you (one, or two or three that add up to it): each marked paid, and this isn't
//           settling up as well (it's taken off)
//   loan:   a repayment of an IOU (b.loan) from the one who owes it
//   shop:   their part of a shop the other paid (b.tx): that payment is split so their part is this amount
//   other:  just settling up between you
function settleRetag_(me, b) {
  var s = byId_("settlements", String(b.id || ""));
  if (!s || toBoolCell_(s.deleted)) return {ok: false, error: "That payment isn't there any more"};
  if (s.from !== me && s.to !== me) return {ok: false, error: NOT_ALLOWED_};
  var now = Date.now(), today = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd"), sys = {sys: true}, amt = Math.round((+s.amount || 0) * 100) / 100;
  var date = Budgie.parseDate(s.date) || today, row = strip_(s), money = function (a) { return Budgie.money(a); };
  var put = function (t, r) { applyOne_(me, {op: "put", table: t, row: r}, now, me, sys); };
  var tables = allTables_(), others = {}; Object.keys(tables).forEach(function (k) { others[k] = k === "settlements" ? tables[k].filter(function (x) { return x.id !== s.id; }) : tables[k]; });
  var db = Budgie.load(others, today), near = function (a, c) { return Math.abs(a - c) < 0.0105; };
  if (b.as === "shares") {
    var occs = [];
    db.transfers.forEach(function (tr) {
      if (tr.from !== s.from || tr.to !== s.to) return;
      Budgie.occurrences(db, tr, Budgie.addDays(date, -35), Budgie.addDays(date, 15)).forEach(function (o) { if (!o.skipped && !o.paid && o.amount > 0) occs.push({tr: tr, o: o, far: Math.abs(Budgie.diff(o.date, date))}); });
    });
    var best = null, bestFar = Infinity, n = occs.length, tryIt = function (set) { var sum = set.reduce(function (x, h) { return x + h.o.amount; }, 0), far = set.reduce(function (x, h) { return x + h.far; }, 0); if (near(sum, amt) && far < bestFar) { best = set; bestFar = far; } };
    for (var i = 0; i < n; i++) { tryIt([occs[i]]); for (var j = i + 1; j < n; j++) { tryIt([occs[i], occs[j]]); for (var k = j + 1; k < n; k++) tryIt([occs[i], occs[j], occs[k]]); } }
    if (!best) return {ok: false, error: "No regular payments between you add up to " + money(amt) + " around then"};
    best.forEach(function (h) { put("exceptions", {id: "x-" + h.tr.id + "-" + (h.o.orig || h.o.date) + "-paid-" + me, item: h.tr.id, date: h.o.orig || h.o.date, action: "paid", newDate: "", amount: "", note: "Paid with the " + money(amt) + " on " + Budgie.nice(date), deleted: ""}); });
    row.deleted = true; row.note = "Regular payments: " + best.map(function (h) { return (h.tr.name || "Regular payment") + " " + money(h.o.amount); }).join(" and ");
    put("settlements", row);
    return {ok: true, as: "shares", paid: best.map(function (h) { return {item: h.tr.id, date: h.o.orig || h.o.date, amount: h.o.amount}; })};
  }
  if (b.as === "loan") {
    var l = db.byId[String(b.loan || "")];
    if (!l || db.loans.indexOf(l) < 0 || l.lender !== s.to || l.borrower !== s.from) return {ok: false, error: "Choose an IOU " + ((byId_("people", s.from) || {}).name || "they") + " owes " + ((byId_("people", s.to) || {}).name || "the other")};
    var plan = (Budgie.loans(db, l.lender, today).filter(function (x) { return x.id === l.id; })[0] || {}).plan || [], due = plan.filter(function (r) { return !r.paid && r.amount > 0.004; })[0];
    row.loan = l.id; row.key = due && due.key ? due.key : "loan:" + l.id + ":" + date; row.note = l.name || "IOU";
    put("settlements", row);
    return {ok: true, as: "loan", key: row.key};
  }
  if (b.as === "shop") {
    var x = byId_("transactions", String(b.tx || ""));
    // (only one the caller can see in Budgie: their partner's private payment can't be split, and so shown to them,
    // with a guessed or remembered id. The refusal is the same as for one that isn't there, so it says nothing either)
    if (!x || toBoolCell_(x.deleted) || x.person !== s.to || (x.person !== me && !canSee_(me, "transactions", x, sharingOf_(x.person)))) return {ok: false, error: "Choose a payment " + ((byId_("people", s.to) || {}).name || "they") + " made"};
    if (!(+x.amount > amt + 0.004)) return {ok: false, error: "Their part has to be less than the payment"};
    var sid = "part-" + String(x.id).replace(/[^A-Za-z0-9_-]/g, "").slice(-40), who = byId_("people", s.from) || {};
    put("splits", {id: sid, name: (x.note || "A payment") + " (" + (who.name || s.from) + " paid " + money(amt) + ")", shares: s.from + "=" + amt, notes: "Their part of one payment, put right in Budgie", deleted: ""});
    var xr = strip_(x); xr.split = sid; put("transactions", xr);
    row.loan = ""; row.key = "split:" + date; row.note = "Their part of " + (x.note || "a payment");
    put("settlements", row);
    return {ok: true, as: "shop", split: sid};
  }
  if (b.as === "other") { row.loan = ""; row.key = ""; if (b.note) row.note = String(b.note).slice(0, 200); put("settlements", row); return {ok: true, as: "other"}; }
  return {ok: false, error: "Say what it was for"};
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// who a key belongs to: {person, app} (app is "" for a person's own Budgie key)
// A key that isn't the right shape is turned away before anything is read, and answers are kept for 10 minutes,
// so a flood of made-up keys can't use up the script's quota.
var KEY_RE_ = /^[0-9a-f]{64}$/, APPKEY_RE_ = /^app_[a-z]+_[0-9a-f]{64}$/;
function keyHash_(k) { try { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(k))); } catch (e) { return String(k); } }
function keyCache_() { try { return typeof CacheService !== "undefined" ? CacheService.getScriptCache() : null; } catch (e) { return null; } }
// Every key's owner is kept in the cache as one list (by the key's hash, never the key), so a key that isn't on it,
// made up or old, is turned away without reading the properties again. The list is read again at most once a minute
// when a key isn't found, and straight away after any key changes.
function forgetKey_(k) { try { var c = keyCache_(); if (c && c.remove) c.remove("keys:all"); } catch (e) {} }
function keysChanged_() { forgetKey_("all"); }
function keyList_(force) {
  var cache = keyCache_(), hit = null;
  if (!force) { try { hit = cache ? cache.get("keys:all") : null; } catch (e) { hit = null; } if (hit) { try { return JSON.parse(hit); } catch (e) {} } }
  var all = PropertiesService.getScriptProperties().getProperties(), list = {at: Date.now(), who: {}};
  for (var name in all) {
    var k = String(all[name]), m = name.match(/^KEY_(.+)$/), who = null;
    if (m && KEY_RE_.test(k)) who = {person: m[1], app: ""};
    else if ((m = name.match(/^APPKEY_(.+)_([a-z]+)$/)) && APPKEY_RE_.test(k) && own_(APPS_, m[2])) who = {person: m[1], app: m[2]};
    if (who) list.who[keyHash_(k)] = who;
  }
  try { if (cache) cache.put("keys:all", JSON.stringify(list), 600); } catch (e) {}
  return list;
}
function whoIs_(k) {
  if (!k) throw new Error("No app key");
  k = String(k);
  if (!KEY_RE_.test(k) && !APPKEY_RE_.test(k)) throw new Error("Wrong app key");
  var h = keyHash_(k), list = keyList_(false), who = list.who[h];
  if (!who && Date.now() - (+list.at || 0) > 60000) who = keyList_(true).who[h];
  if (!who) throw new Error("Wrong app key");
  // the list only says whose key it might be; the key itself is checked against the properties every time (one read),
  // so a key that was changed, unlinked or deleted by hand stops working straight away
  var name = who.app ? appKeyName_(who.person, who.app) : "KEY_" + who.person;
  if (PropertiesService.getScriptProperties().getProperty(name) !== k) { keysChanged_(); throw new Error("Wrong app key"); }
  return {person: who.person, app: who.app};
}

// ---------- reading ----------
var SS_ = null, TZ_ = null, CACHE_ = {};
function ss_() { if (!SS_) SS_ = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID")); return SS_; }
function tz_() { if (!TZ_) TZ_ = ss_().getSpreadsheetTimeZone() || "Europe/London"; return TZ_; }
// (each date in the tabs as yyyy-MM-dd: worked out once per moment in time, as two years of payments have only a few
// hundred different days between them, and asking Utilities for every cell was thousands of calls each sync)
var DATE_OUT_ = Object.create(null);
function out_(v) { if (!(v instanceof Date)) return v; var t = v.getTime(), k = DATE_OUT_[t]; if (k === undefined) { k = Utilities.formatDate(v, tz_(), "yyyy-MM-dd"); DATE_OUT_[t] = k; } return k; }
function readTable_(t) {
  if (CACHE_[t]) return CACHE_[t];
  var sh = ss_().getSheetByName(t); if (!sh) return {head: [], rows: [], sheet: null};
  var vals = sh.getDataRange().getValues(), head = (vals[0] || []).map(String), rows = [], seen = Object.create(null), dupes = [];
  for (var r = 1; r < vals.length; r++) {
    var o = {_row: r + 1}, any = false;
    for (var c = 0; c < head.length; c++) { if (!head[c]) continue; var v = out_(vals[r][c]); o[head[c]] = v; if (v !== "" && v !== null) any = true; }
    if (!any) continue;
    // A row typed or pasted into the sheet with an id another row of the tab already has (a row copied to make a
    // similar one, say) is left out, here and so everywhere: the first one is the row. Otherwise the sheet's emails and
    // partner tab counted both, each phone kept whichever came last, and a change from a phone went to the first, so
    // money was counted twice in one place and once in another. It's left in the sheet as it is, and the person it
    // belongs to is told (sheetIssues_)
    var id = t === "meta" || o.id === undefined || o.id === null ? "" : String(o.id).trim();
    if (id && seen[id]) { dupes.push({id: id, row: r + 1, first: seen[id]._row, r: o}); continue; }
    if (id) seen[id] = o;
    rows.push(o);
  }
  CACHE_[t] = {head: head, rows: rows, sheet: sh, dupes: dupes}; return CACHE_[t];
}
// ---------- what the sheet needs putting right (typed or pasted in by hand) ----------
// In plain words, each with what to do, for the phone's Needs you (sync_ sends them). Only the person a row belongs to
// hears about it (or both of you, for a shared row), so nothing says your partner has private rows.
var SHEET_ISSUES_MAX_ = 12;
function colName_(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function issueOwners_(t, r) { try { return owner_(t, r); } catch (e) { return []; } }
// What in the sheet's layout Budgie can't work with: a tab or a heading it reads gone (renamed or deleted by hand), a
// heading there twice, or a column it can't do without that's blank in every row (one renamed, then put back empty by an
// update). Reading on would count every payment as £0 (a renamed amount heading) or bring back every payment taken off (a
// renamed deleted heading), and a change from a phone would add the column again beside it. So Budgie stops: nothing is
// read or written (the phones keep their copy and their changes), the bank feed waits, no email goes, and each of you is
// told what to put back. Returns [] when the layout is fine.
var SHEET_CORE_ = {transactions: ["id", "date", "person", "amount"], accounts: ["id", "owner"], people: ["id"], moves: ["id", "date", "person", "amount"], settlements: ["id", "date", "amount"], valuations: ["id", "account", "date", "amount"], income: ["id", "person"], bills: ["id", "person"], budgets: ["id", "person"], loans: ["id"], transfers: ["id"]};
function headKey_(h) { return String(h === undefined || h === null ? "" : h).replace(/\s+/g, "").toLowerCase(); }
function sheetLayout_() {
  var out = [], q = function (x) { return "\u201c" + x + "\u201d"; };
  Object.keys(SCHEMA).forEach(function (t) {
    var tab = readTable_(t);
    if (!tab.sheet) { out.push({tab: t, kind: "tab", text: "The " + t + " tab is missing from your Google Sheet. Put it back with File > Version history in the sheet."}); return; }
    var head = tab.head || [];
    SCHEMA[t].concat(t === "meta" ? [] : COMMON).forEach(function (c) {
      var at = []; head.forEach(function (h, i) { if (h === c) at.push(i); });
      if (at.length > 1) { out.push({tab: t, kind: "head", text: "The " + t + " tab has " + at.length + " columns headed " + q(c) + " (columns " + at.map(colName_).join(" and ") + "). Rename or delete the one that was added."}); return; }
      if (at.length) return;
      var like = head.filter(function (h) { return h && headKey_(h) === headKey_(c); })[0];
      out.push({tab: t, kind: "head", text: "The " + t + " tab has no " + q(c) + " heading in row 1. " + (like ? "Its heading reads " + q(like) + ": change it back to " + q(c) + ", exactly as written here." : "Put " + q(c) + " back as the heading of its column in row 1. Edit > Undo, or File > Version history, brings back a column deleted by mistake.")});
    });
    if (tab.rows.length >= 3) (SHEET_CORE_[t] || []).forEach(function (c) {
      if (head.indexOf(c) < 0 || tab.rows.some(function (r) { return r[c] !== "" && r[c] !== null && r[c] !== undefined; })) return;
      out.push({tab: t, kind: "head", text: "The " + q(c) + " column of the " + t + " tab is empty in every row. If it was renamed, put its values back under the " + q(c) + " heading (File > Version history in the sheet shows how it was)."});
    });
  });
  // Lots of rows gone from a tab since a phone last synced (Budgie itself never removes a row: taking one off marks it):
  // deleted by hand, a sort or a paste gone wrong, most likely. Each phone would fetch everything and drop them too,
  // so every figure would quietly leave those payments out. One or two rows tidied by hand still go as before.
  var was = {}; try { was = JSON.parse(PropertiesService.getScriptProperties().getProperty("ROW_COUNTS") || "{}") || {}; } catch (e) { was = {}; }
  Object.keys(SCHEMA).forEach(function (t) {
    var w = was[t], tab = readTable_(t); if (typeof w !== "number" || !tab.sheet) return;
    var n = tab.rows.length + (tab.dupes || []).length, lost = w - n;
    if (lost >= SHEET_ROWS_LOST_ && lost >= w * 0.1) out.push({tab: t, kind: "rows", text: lost + " rows have gone from the " + t + " tab since Budgie last looked (it had " + w + ", now " + n + "). If that was a mistake, put them back with File > Version history in the sheet. If you meant it, run acceptSheetRows in the sheet's Apps Script editor (Extensions > Apps Script), and Budgie carries on without them."});
  });
  return out;
}
var SHEET_ROWS_LOST_ = 10;
/** Run from the editor to see, in the log, anything in the sheet Budgie would ask you to put right (each person's too).
    Changes nothing. Worth running once after pasting a new Budgie.gs, before Deploy > Manage deployments > New version. */
function checkSheet() {
  CACHE_ = {};
  var lines = sheetLayout_().map(function (x) { return "Stops syncing: " + x.text; });
  readTable_("people").rows.forEach(function (p) { sheetIssues_(String(p.id)).forEach(function (x) { lines.push("For " + (p.name || p.id) + ": " + x.text); }); });
  Logger.log(lines.length ? lines.join("\n") : "Nothing to put right: the sheet is laid out as Budgie needs it.");
  return lines;
}
/** Run this after deleting lots of rows from the sheet on purpose: Budgie stops syncing when that happens, in case it was
    a mistake (see sheetLayout_), and carries on once you've said it wasn't. */
function acceptSheetRows() {
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try { CACHE_ = {}; var now = {}; Object.keys(SCHEMA).forEach(function (t) { var tab = readTable_(t); if (tab.sheet) now[t] = tab.rows.length + (tab.dupes || []).length; }); var props = PropertiesService.getScriptProperties(); props.setProperty("ROW_COUNTS", JSON.stringify(now)); props.setProperty("HIDDEN_ROWS_DROPPED", String(Date.now() - 5000)); }
  finally { lock.releaseLock(); }
  Logger.log("Done: Budgie carries on with the rows the sheet has now, and each phone drops the ones that went on its next sync.");
}
var SHEET_STOP_ = "Your Google Sheet needs putting right before Budgie can sync, so nothing was saved or changed. Your changes wait on this phone. ";
function sheetStop_(layout) { var e = new Error(SHEET_STOP_ + layout[0].text); e.sheetLayout = layout; return e; }
function sheetIssues_(me) {
  var out = [], mine = function (t, r) { var o = issueOwners_(t, r); return o === null || o.indexOf(me) >= 0; };
  Object.keys(SCHEMA).forEach(function (t) {
    if (t === "meta") return;
    var tab = readTable_(t);
    (tab.dupes || []).forEach(function (d) {
      var first = index_(t)[d.id] || {};
      if (!mine(t, d.r) && !mine(t, first)) return;
      out.push({tab: t, row: d.row, kind: "id", text: "Rows " + d.first + " and " + d.row + " of the " + t + " tab have the same id, \u201c" + d.id + "\u201d. Budgie only counts row " + d.first + ". If row " + d.row + " is a different one, give it a new id (any text no other row uses). If it's a copy, delete row " + d.row + "."});
    });
  });
  // a number or a date typed by hand that Budgie can't read: the engine counts an amount it can't read as £0, and can't
  // put a payment on a day it can't read, so without this the money quietly went missing from every figure
  Object.keys(SCHEMA).forEach(function (t) {
    if (!SHEET_MONEY_TABS_[t] || out.length >= SHEET_ISSUES_MAX_) return;
    var head = readTable_(t).head || [], nums = SHEET_NUMS_.filter(function (k) { return head.indexOf(k) >= 0; }), dates = SHEET_DATES_.filter(function (k) { return head.indexOf(k) >= 0; });
    if (!nums.length && !dates.length) return;
    readTable_(t).rows.forEach(function (r) {
      if (out.length >= SHEET_ISSUES_MAX_ || toBoolCell_(r.deleted) || !mine(t, r)) return;
      var at = "Row " + r._row + " of the " + t + " tab has \u201c";
      nums.forEach(function (k) {
        var v = r[k]; if (typeof v !== "string" || !v.trim()) return; var n = v.replace(/[\u00a3,\s]/g, "");
        if (n && isFinite(+n)) return;
        out.push({tab: t, row: r._row, kind: "number", text: at + v + "\u201d as its " + k + ", which isn't a number. " + (SHEET_MONEY_.indexOf(k) >= 0 ? "Budgie counts it as \u00a30 until it's put right." : "Budgie can't use it until it's put right.")});
      });
      dates.forEach(function (k) {
        var v = r[k]; if (typeof v !== "string" || !v.trim() || Budgie.parseDate(v)) return;
        out.push({tab: t, row: r._row, kind: "date", text: at + v + "\u201d as its " + k + ", which isn't a date Budgie can read. Type it like 2026-12-28. Budgie can't use it until it's put right."});
      });
    });
  });
  // (and the day you started Budgie, the one setting a whole pay month hangs on: one that isn't a day is read as the first
  // day Budgie had)
  readTable_("settings").rows.forEach(function (r) {
    if (out.length >= SHEET_ISSUES_MAX_ || String(r.key) !== "start" || String(r.person) !== String(me) || toBoolCell_(r.deleted)) return;
    var v = r.value; if (v === "" || v === null || v === undefined || Budgie.parseDate(v)) return;
    out.push({tab: "settings", row: r._row, kind: "date", text: "Row " + r._row + " of the settings tab has \u201c" + v + "\u201d as the day you started Budgie, which isn't a date Budgie can read. Type it like 2026-10-26. Until then Budgie counts from Monday 26 October 2026."});
  });
  // (a bank account matched to an account that isn't one of yours, a typo in the sheet say: the bank feed leaves out
  // everything in it, and Needs you's "at your bank but not in Budgie" doesn't list it, as it counts as matched)
  readTable_("settings").rows.forEach(function (r) {
    if (out.length >= SHEET_ISSUES_MAX_ || String(r.person) !== String(me) || toBoolCell_(r.deleted) || !/^bank\.map\./.test(String(r.key))) return;
    var v = String(r.value === undefined || r.value === null ? "" : r.value).trim(), acc = v ? byId_("accounts", v) : null;
    if (!v || (acc && String(acc.owner) === String(me) && !toBoolCell_(acc.deleted))) return;
    out.push({tab: "settings", row: r._row, kind: "map", text: "Row " + r._row + " of the settings tab matches a bank account to \u201c" + v + "\u201d, which isn't one of your accounts in Budgie. Nothing from that bank account is counted until it's put right: match it again on the Bank screen."});
  });
  return out.slice(0, SHEET_ISSUES_MAX_);
}
// the columns the engine reads as numbers (its money ones are said as \u00a30) and as dates
var SHEET_NUMS_ = ["amount", "every", "order", "target", "repay", "newAmount", "extra", "price", "limit", "cost", "share", "purchaseTotal", "iouShare", "dailyIncrease"];
var SHEET_MONEY_ = ["amount", "target", "repay", "newAmount", "extra", "price", "limit", "cost", "share", "purchaseTotal", "iouShare", "dailyIncrease"];
var SHEET_DATES_ = ["start", "end", "date", "newDate", "due", "repayFrom"];
// (the tabs that hold money: a gift's date or a parked thing's price typed as words isn't worth a line on Home)
var SHEET_MONEY_TABS_ = {transactions: 1, income: 1, bills: 1, budgets: 1, transfers: 1, moves: 1, settlements: 1, loans: 1, loanItems: 1, goals: 1, valuations: 1, amounts: 1, exceptions: 1};
function allTables_() { var t = {}; Object.keys(SCHEMA).forEach(function (k) { t[k] = readTable_(k).rows.map(strip_); }); return t; }
// rows by id, built once per read of a tab (the first row wins if an id is ever repeated). It has no built-in keys,
// so an id like "constructor" or "__proto__" is just an id, never mistaken for a row that's already there
function index_(t) { var tab = readTable_(t); if (!tab.idx) { tab.idx = Object.create(null); tab.rows.forEach(function (r) { if (r.id !== undefined && r.id !== "" && !tab.idx[r.id]) tab.idx[r.id] = r; }); } return tab.idx; }
// a value of a lookup table's own (an app or tab called "constructor" isn't one)
function own_(o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; }
function strip_(r) { var o = {}; for (var k in r) if (k !== "_row") o[k] = r[k]; return o; }
function setMeta_(k, v) { var t = readTable_("meta"), row = t.rows.filter(function (r) { return r.key === k; })[0]; if (row) t.sheet.getRange(row._row, 2).setValue(v); else t.sheet.appendRow([k, v]); CACHE_.meta = null; }

// ---------- who may see and change what ----------
function owner_(t, r) {
  switch (t) {
    case "people": return [r.id];
    case "accounts": return [r.owner];
    case "income": case "bills": case "budgets": case "transactions": case "moves": case "settings": case "gifts": case "cooldown": case "challenges": return [r.person];
    case "transfers": case "settlements": return [r.from, r.to];
    case "loans": return [r.lender, r.borrower];
    // what a loan is made of is seen and changed by the same two people as the loan itself
    case "loanItems": var ln = r.loan ? byId_("loans", r.loan) : null; return ln ? [ln.lender, ln.borrower] : [];
    case "goals": return String(r.owners || "").split(/[,\s]+/);
    case "valuations": var a = byId_("accounts", r.account); return a ? [a.owner] : [];
    case "amounts": case "exceptions": var it = itemOwner_(r.item); return it;
    default: return null; // splits, prices, meta: shared
  }
}
// who may change a row: its owners, except that a regular payment (and a change to one of its dates) is only the
// payer's to change, as in the app; the one it's paid to sees it but can't move or stop it
function writers_(t, r) {
  if (t === "transfers") return [r.from];
  if (t === "amounts" || t === "exceptions") { var it = findItem_(r.item); if (it && it.t === "transfers") return [it.row.from]; }
  return owner_(t, r);
}
function byId_(t, id) { return index_(t)[id] || null; }
// (a split is an item too: its shares can change from a date, as a dated row in amounts)
var ITEM_TABS_ = ["income", "bills", "budgets", "transfers", "loans", "splits"];
// An id names one thing, whatever its tab: the engine finds accounts, items, splits and goals by id alone (db.byId),
// and a price or one-date change finds its item by id alone. So a new row can't take an id another tab already uses
// (a split called after your partner's main account would make the bank feed skip their payments, and an income
// called after their bill would make that bill's changes yours to see and edit).
// The same holds for every other tab (payments, moves, balances...): nothing looks those up across tabs today, but
// one id is one thing, so nothing added later can be fooled by a row that shares it.
var ID_TABS_ = ["people", "accounts", "income", "bills", "budgets", "splits", "transfers", "loans", "goals"];
var ID_ANY_TABS_ = ID_TABS_.concat(["transactions", "moves", "settlements", "valuations", "amounts", "exceptions", "settings", "gifts", "cooldown", "challenges", "loanItems"]);
function idUsedElsewhere_(t, id) { for (var i = 0; i < ID_ANY_TABS_.length; i++) if (ID_ANY_TABS_[i] !== t && byId_(ID_ANY_TABS_[i], id)) return ID_ANY_TABS_[i]; return ""; }
// an id in more than one item tab (only possible by typing into the sheet) belongs to nobody: its changes can't be
// seen or made by either of you
function findItem_(id) {
  var hit = null;
  for (var i = 0; i < ITEM_TABS_.length; i++) { var r = byId_(ITEM_TABS_[i], id); if (r) { if (hit) return null; hit = {t: ITEM_TABS_[i], row: r}; } }
  return hit;
}
function itemOwner_(id) { var it = findItem_(id); return it ? owner_(it.t, it.row) : []; }
// a pooled bill you share (an estimate the real bills count against): its real payments are shared too, so you both
// see the same running total and settling up
function poolBillShared_(b) { return !!b && !!b.split && !!Budgie.poolDate(b) && !toBoolCell_(b.deleted); }
function poolShared_(r) { var b = r && r.budget ? byId_("bills", r.budget) : null; return poolBillShared_(b) && String(b.person) === String(r.person); }
function isLisa_(accId) { var a = accId ? byId_("accounts", accId) : null; return !!a && /lisa/.test(String(a.kind)); }
function canSee_(me, t, r, sharing) {
  if (t === "meta" || t === "prices") return true;
  var o = owner_(t, r); if (o === null || o.indexOf(me) >= 0) return true;
  // the partner's own things: names, shared items, and their LISA (it counts towards the house)
  if (t === "accounts" || t === "people") return true;
  // (a refund is shared as its purchase is, whatever its own row says: the engine counts it as the purchase is split, so
  // both phones count it the same, even when the purchase was shared, or stopped being shared, after its refund came in)
  if (t === "transactions" && r.refundOf) { var orig = byId_("transactions", String(r.refundOf)); if (orig && String(orig.person) === String(r.person) && !toBoolCell_(orig.deleted)) return canSee_(me, t, orig, sharing); }
  if (t === "transactions") return !!r.split || !!sharing.payments || poolShared_(r);
  // (and how a pooled bill's months were settled up, when you can see that bill: you both see the same)
  if (t === "settings" && /^pool:/.test(String(r.key))) { var pk = String(r.key).match(/^pool:(.+):\d{4}-\d{2}-\d{2}$/), pb = pk ? byId_("bills", pk[1]) : null; return !!pb && String(pb.person) === String(r.person) && canSee_(me, "bills", pb, sharing); }
  if (t === "settings") return /^(share\.|theme|colour|start$|lisa\.)/.test(String(r.key));
  if (t === "bills") return !!r.split || !!sharing.payments;
  if (t === "valuations") return !!sharing.payments || isLisa_(r.account);
  if (t === "income" || t === "budgets") return !!sharing.payments || isLisa_(r.account);
  if (t === "moves") return isLisa_(r.to) || isLisa_(r.from);
  // a price change or a one-off change is only as visible as the thing it changes (an actual pay, a private bill)
  if (t === "amounts" || t === "exceptions") { var it = findItem_(r.item); return !!it && canSee_(me, it.t, it.row, sharing); }
  return false;
}

// ---------- writing ----------
// each change is saved or refused on its own, so one refused change never holds up the rest.
// A change Budgie turns down on purpose (refuse_) is gone for good; anything else (the sheet being busy, a
// Google hiccup) comes back with retry: true, so the phone keeps it and sends it again
function refuse_(msg) { var e = new Error(msg); e.refused = true; return e; }
// After a hiccup the rest of the batch isn't tried (notTried), so changes still reach the sheet in the order they
// were made: a later change to the same row can't be saved before an earlier one and then be undone by it.
function applyOps_(me, ops, app) {
  var now = Date.now(), applied = [], rejected = [], halted = false;
  ops.forEach(function (op, i) {
    var t = op && op.table, id = op && (op.id || (op.row && op.row.id));
    if (halted) { rejected.push({i: i, table: t || "", id: id || "", error: "Waiting for an earlier change", retry: true, notTried: true}); return; }
    try { applyOne_(me, op || {}, now, "", {app: app || ""}); applied.push({table: t, id: id || (op && op.row && t === "settings" && op.row.person && op.row.key ? op.row.person + ":" + op.row.key : id)}); }
    catch (e) { var again = !(e && e.refused); rejected.push({i: i, table: t || "", id: id || "", error: String(e && e.message || e), retry: again}); if (again) halted = true; }
  });
  return {applied: applied, rejected: rejected};
}
// text that a sheet would read as a formula (or would lose a leading apostrophe from) is stored as plain text.
// Leading spaces and control characters are looked past, so " =HYPERLINK(…)" is caught too.
// Numbers, true/false, dates and ids are left as they are.
// Text a sheet would quietly turn into something else ("1/2" a date, "2:30" a time, "50%" or "\u00a312" a number,
// "5 Nov" a date) is kept as typed too. Anything that isn't plain text, a number, true/false or a date (a list, say)
// is written as its text.
var CELL_MON_ = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
var CELL_CONVERTS_ = [
  /^\s*[-+]?\s*[\u00a3$\u20ac]?\s*[-+]?(\d[\d,]*\.?\d*|\.\d+)\s*%?\s*$/,                       // 1,234  \u00a312  50%
  /^\s*[-+]?(\d+\.?\d*|\.\d+)e[-+]?\d+\s*$/i,                                                       // 1e5
  /^\s*\d{1,4}\s*[\/.\-]\s*\d{1,2}(\s*[\/.\-]\s*\d{1,4})?(\s+\d{1,2}:\d{2}.*)?\s*$/,   // 1/2  12-10-26
  /^\s*\d{1,2}(:\d{2}){1,2}(\.\d+)?\s*([ap]\.?m\.?)?\s*$/i, /^\s*\d{1,2}\s*[ap]\.?m\.?\s*$/i,   // 2:30  9pm
  new RegExp("^\\s*([a-z]+,?\\s+)?\\d{1,2}(st|nd|rd|th)?\\s+" + CELL_MON_ + "(,?\\s+\\d{2,4})?\\s*$", "i"),   // 5 Nov, Thu 29 Oct
  new RegExp("^\\s*([a-z]+,?\\s+)?" + CELL_MON_ + "\\s+\\d{1,4}(st|nd|rd|th)?(,?\\s+\\d{2,4})?\\s*$", "i")     // Nov 5, March 2027
];
function cell_(v) {
  if (v === undefined || v === null) return "";
  if (v instanceof Date || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v !== "string") { try { v = JSON.stringify(v); } catch (e) { v = String(v); } if (typeof v !== "string") v = ""; }
  // (a plain number only: "007", "1e5", "+5" or ".5" would be changed by the sheet, so they're kept as typed below,
  // and so is one with more than 15 digits, which a sheet would round: a long reference number keeps every digit)
  if ((/^-?(0|[1-9]\d*)(\.\d+)?$/.test(v) && v.replace(/\D/g, "").replace(/^0+/, "").length <= 15) || /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  var t = v.replace(/^[\s\u0000-\u001f\u007f-\u009f\u00a0\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff]+/, "");
  if (/^[=+\-@']/.test(t)) return "'" + v;
  return CELL_CONVERTS_.some(function (re) { return re.test(v); }) ? "'" + v : v;
}
// A change turned down is shown on the phone ("The sheet turned down a change: …"), so it's in plain words, never a
// tab's or a column's name. It's the same for a row that's there and one that isn't, so it never says which.
var CANT_WORDS_ = {people: "person", accounts: "account", income: "money coming in", bills: "bill", budgets: "budget", splits: "way of sharing", transfers: "regular payment",
  transactions: "payment", moves: "move", settlements: "payment between you", loans: "IOU", loanItems: "part of an IOU", goals: "goal", valuations: "balance", amounts: "change of amount",
  exceptions: "change to one date", settings: "setting", gifts: "gift idea", cooldown: "thing you parked", challenges: "question about a move"};
function cantWords_(t) { return "You can't change that " + (own_(CANT_WORDS_, t) || "row"); }
var SIDE_WORDS_ = {fromAccount: " (where the money comes from)", toAccount: " (where the money goes)", creditAccount: " (the credit account)", from: " (where the money comes from)", to: " (where the money goes)"};
// what only the server may change on a row the bank wrote or linked (a phone that's behind can't undo it)
var BANK_OWNED_ = ["amount", "date", "bankId", "deleted", "account", "from", "to", "person", "source", "key"];
function isBankRow_(t, r) { return !!r && ((t === "transactions" && !!r.bankId) || ((t === "moves" || t === "valuations" || t === "settlements") && /^bk-/.test(String(r.id)))); }
// ids that tell a payday tick or an occurrence change apart: "x-<item>-<yyyy-mm-dd>…" for exceptions
function exceptionIdOk_(id, item) {
  var pre = "x-" + item + "-";
  return !!item && String(id).indexOf(pre) === 0 && /^\d{4}-\d{2}-\d{2}(-[A-Za-z0-9_-]+)?$/.test(String(id).slice(pre.length));
}
// opts: {app: "peckish" for another app's key, sys: true for the server's own writes (the bank feed)}
function applyOne_(me, op, now, by, opts) {
  opts = opts || {};
  var t = op.table, sys = !!opts.sys, app = opts.app || "";
  if (!own_(SCHEMA, t)) throw refuse_("Budgie doesn't know that kind of change. Update Budgie and try again.");
  if (SERVER_ONLY[t]) throw refuse_("The sheet fills that in itself");
  if (app) appAllowed_(app, me, t, op);
  var src = op.row || op.fields || {};
  var id = op.id || src.id || (t === "settings" && op.op !== "delete" && src.person && src.key ? src.person + ":" + src.key : ""); if (!id) throw refuse_("Missing id");
  id = String(id);
  // a cell holds at most 50,000 characters: anything longer is turned down now, rather than failing like a
  // hiccup and holding up everything after it
  if (!sys) for (var lk in src) if (typeof src[lk] === "string" && src[lk].length > 45000) throw refuse_(lk === "note" || lk === "notes" ? "That note is too long to save" : lk === "name" ? "That name is too long to save" : "That's too long to save");
  var tab = readTable_(t), sh = tab.sheet || ensureTab_(ss_(), t);
  var existing = byId_(t, id);
  var oldReceipt = t === "transactions" && existing ? {billId: existing.billId, billDate: existing.billDate, source: existing.bankId || "manual:" + id} : null;
  var row = existing ? strip_(existing) : {};
  // the other one's rows are turned away in the same words whether they're there or not, so a refusal never tells you
  // about something private of theirs (that they have a bank rule for a shop, or changed a bill on a date)
  var cant = function () { return refuse_(cantWords_(t)); };
  if (!sys && !app) {
    if (t === "settings" && id.indexOf(String(me) + ":") !== 0) throw cant();
    if (existing) { var was = writers_(t, existing); if (was !== null && was.indexOf(me) < 0) throw cant(); }
    else if (t === "exceptions" && op.op === "delete") throw cant();
  }
  // a new row can't take an id that belongs to someone else's kind of row
  if (!existing && !sys) {
    // (an id too long for a cell would fail like a hiccup, and hold up every change after it for good)
    if (id.length > 500) throw refuse_("That id is too long");
    // (the engine reads every id without spaces at either end, so "e-main " would be someone's main account there)
    if (id !== id.trim()) throw cant();
    if (/^bk-/.test(id)) throw refuse_("That id is kept for the bank feed");
    if (/^t-pk-/.test(id) && app !== "peckish") throw refuse_("That id is kept for Peckish");
    if (t === "settings" && (String(src.person) !== String(me) || id !== me + ":" + src.key)) throw refuse_("A setting's id is your name and its key");
    if (t === "exceptions" && !exceptionIdOk_(id, src.item)) throw cant();
    // the shapes of the ids a setting and a one-date change get ("ethan:bank.map.…", "x-<item>-<date>-…") are kept for
    // those tabs: anywhere else, one made ahead of time would stop its owner making that setting or change (mapping a
    // pot, turning on sharing, skipping a bill on a date)
    if ((t !== "settings" && id.indexOf(":") >= 0) || (t !== "exceptions" && /^x-/.test(id))) throw cant();
    // an id another tab already uses (someone else's account, a bill) is turned away, with the same wording as
    // any other refusal, so it never shows whether a row exists
    if (idUsedElsewhere_(t, id)) throw cant();
  }
  if (existing && t === "settings" && !sys && src.key !== undefined && String(src.key) !== String(existing.key)) throw refuse_("A setting's key can't change");
  // how a pooled bill's month was settled up is recorded by the sheet alone, once (poolFreeze_)
  if (t === "settings" && !sys && /^pool:/.test(String(src.key !== undefined ? src.key : (existing || {}).key || id.replace(/^[^:]*:/, "")))) throw refuse_("The sheet records that itself");
  var bankRow = !sys && isBankRow_(t, existing);
  if (op.op === "delete") { if (!existing) return; if (op.ifBankId && String(existing.bankId || "") !== String(op.ifBankId)) return; row.deleted = true; }
  else {
    // an edit made on a phone that hadn't seen a newer change to this row (it was offline, say): only the fields that edit
    // changed are written, so it never puts back old values, or brings back a row taken off since (unless that's what it did)
    var only = existing && !sys && Array.isArray(src._changed) && +src._base > 0 && +existing.updated > +src._base + 1 ? src._changed.map(String) : null;
    for (var k in src) {
      if (k === "updated" || k === "by" || k === "_row" || k === "_base" || k === "_changed") continue;
      if (only && only.indexOf(k) < 0) continue;
      // a "__proto__" field (JSON.parse keeps it) would hand the row fields the rules below never look at
      if (!Object.prototype.hasOwnProperty.call(src, k) || k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (!sys && (k === "bankId" || k === "bankName")) continue;   // only the bank feed links a payment to the bank
      if (!sys && k === "refundCredit") continue; // derived from private purchases on the server
      // a phone may only change these on a bank row: what it's for, the split, the note, and that it's checked
      // (taking one off is always fine; bringing one back only when you took it off yourself, so Undo works, but a
      // payment the bank feed removed stays removed: the feed brings it back itself if the bank shows it again)
      if (bankRow && BANK_OWNED_.indexOf(k) >= 0) {
        // (only from your own phone: another app's key, Peckish say, sending its shop again never brings back a payment
        // you took off in Budgie)
        if (k === "deleted") { var off = toBoolCell_(src[k]), gone = toBoolCell_(existing.deleted); if (off && !gone) row.deleted = true; else if (!off && gone && !app && String(existing.by) === String(me)) row.deleted = false; }
        continue;
      }
      row[k] = src[k];
    }
    row.id = id;
  }
  // what a phone sends has to be money and dates Budgie can use: a typo (1e999, 12..50, 31 November) is refused, not
  // saved as £0, infinity or the next month, and a planned amount is never below nothing
  if (!sys && op.op !== "delete") {
    ["amount", "target", "price", "repay", "balance"].forEach(function (k) {
      if (src[k] === undefined || src[k] === "" || src[k] === null) return; var n = +src[k];
      if (typeof src[k] === "boolean" || !isFinite(n) || Math.abs(n) > 1e7) throw refuse_("That amount isn't one Budgie can use");
      if (n < 0 && /^(bills|budgets|income|transfers|loans|goals|cooldown|amounts)$/.test(t)) throw refuse_("That amount can't be below £0");
    });
    ["date", "start", "end", "repayFrom", "newDate", "dates"].forEach(function (k) {
      if (typeof src[k] !== "string" || !src[k]) return;
      var bad = src[k].split(",").some(function (d) { d = d.trim(); return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && Budgie.parseDate(d) !== d; });
      if (bad) throw refuse_("That date doesn't exist");
    });
  }
  if (!sys && !app) { var will = writers_(t, row); if (will !== null && will.indexOf(me) < 0) throw cant(); }
  // (only when Peckish asks to take it off: sending its shop again, for one you took off in Budgie, leaves it as it is)
  if (app && existing && existing.bankId && (op.op === "delete" || toBoolCell_(src.deleted))) {
    // the bank has matched this shop to a real payment: Peckish taking it off only unlinks it from Peckish, and the
    // payment stays in Budgie for its person to check, so a real payment can't vanish
    if (existing.person !== me || existing.source !== app) throw refuse_(NOT_ALLOWED_);
    // (one you'd already taken off in Budgie stays off)
    row = strip_(existing); row.source = ""; row.review = true; row.deleted = toBoolCell_(existing.deleted);
    row.note = String(existing.note || "").replace(/ \(Peckish\)$/, "") + " (taken off in Peckish)";
  } else if (app) appRowOk_(app, me, t, row, existing);
  // the app and the bank both ticking the same payday move: the second one is kept, marked as a copy
  if (!existing && !sys && t === "moves" && /^pay:/.test(String(row.key || "")) && !toBoolCell_(row.deleted)) {
    var same = tab.rows.filter(function (r) { return r.key === row.key && r.person === row.person && !toBoolCell_(r.deleted); })[0];
    if (same) { row.deleted = true; row.note = "Same payday move as " + same.id; }
  }
  // a To do move ticked again from a list that hadn't caught up (one already ticked, on this phone or another, or by
  // the bank feed): when To do no longer asks for anything under its key, it's kept but marked as a copy, as for a
  // payday move, so neither the balances nor To do change. (A key To do still asks for, say more to move back after
  // another shop, is a new tick.)
  if (!existing && !sys && t === "moves" && /^(back|cover|fill|fund|hold|lent|late|refund|goal):/.test(String(row.key || "")) && !toBoolCell_(row.deleted) && Budgie.isIso(String(row.date || ""))) {
    var before = tab.rows.filter(function (r) { return String(r.key) === String(row.key) && r.person === row.person && !toBoolCell_(r.deleted); })[0];
    if (before) {
      var mdb = Budgie.load(allTables_(), String(row.date));
      var asked = Budgie.todo(mdb, String(row.person), String(row.date)).some(function (x) { return (x.keys || []).some(function (k) { return k.key === String(row.key); }); });
      if (!asked) { row.deleted = true; row.note = "Same move as " + before.id; }
    }
  }
  // A stale second phone must not record a saving suggestion after the cash has already moved.
  if (!existing && !sys && t === "moves" && /^sweep:/.test(String(row.key || "")) && !toBoolCell_(row.deleted) && Budgie.isIso(String(row.date || ""))) {
    var sweepDb = Budgie.load(allTables_(), String(row.date)), suggestion = Budgie.spareMoney(sweepDb, String(row.person), String(row.date)).moves.filter(function (x) { return x.key === row.key && x.from === row.from && x.to === row.to; })[0];
    if (!suggestion) { row.deleted = true; row.note = "This saving move is no longer needed"; }
    else row.amount = Math.min(+row.amount || 0, suggestion.amount);
  }
  // you both ticking the same settling up (one "I've paid", the other "it's arrived") before your phones caught up:
  // when nothing is owed any more by the time the second one arrives, it's kept but marked as a copy, so neither of
  // you ends up owing the other the same amount back
  if (!existing && !sys && t === "settlements" && /^split:/.test(String(row.key || "")) && !row.loan && !toBoolCell_(row.deleted) && Budgie.isIso(String(row.date || ""))) {
    var bt = Budgie.between(Budgie.load(allTables_(), String(row.date)), String(row.to), String(row.date));
    var twin = tab.rows.filter(function (r) { return r.from === row.from && r.to === row.to && !r.loan && !toBoolCell_(r.deleted) && String(r.date) <= String(row.date); })
      .sort(function (x, y) { return String(x.date) < String(y.date) ? 1 : -1; })[0];
    if (twin && bt.partner === String(row.from) && !(bt.owedToMe > 0.004)) { row.deleted = true; row.note = "Same settling up as " + twin.id; }
    // (one ticked the same day for more than is still owed, from a phone that hadn't seen the other: it's the same payment
    // seen from the other side, so it's kept as a copy and what's still owed stays owed)
    else if (twin && bt.partner === String(row.from) && String(twin.date) === String(row.date) && +row.amount > bt.owedToMe + 0.004) { row.deleted = true; row.note = "Same settling up as " + twin.id + " (more than was still owed)"; }
  }
  if (!existing && !sys && t === "settlements" && row.loan && /^loanreturn:/.test(String(row.key || "")) && !toBoolCell_(row.deleted)) {
    var returnDb = Budgie.load(allTables_(), String(row.date || "")), returnLoan = returnDb.byId[String(row.loan)];
    if (!returnLoan || row.from !== returnLoan.lender || row.to !== returnLoan.borrower) throw refuse_("That is not a return for this IOU");
    var credit = Math.max(0, Budgie.loanPaid(returnDb, returnLoan, String(row.date || "")) - (+returnLoan.amount || 0));
    if (credit < 0.005) { row.deleted = true; row.note = "This overpayment was already returned"; }
    else row.amount = Math.min(+row.amount || 0, credit);
  }
  // the same for a loan repayment: the lender ticking "it's been paid to me" and the borrower "I've paid it" are one
  // repayment (its key names the loan and the date it was due), so the second is kept but marked as a copy
  if (!existing && !sys && t === "settlements" && row.loan && /^loan:/.test(String(row.key || "")) && !toBoolCell_(row.deleted)) {
    var paidAlready = tab.rows.filter(function (r) { return String(r.key) === String(row.key) && String(r.loan) === String(row.loan) && !toBoolCell_(r.deleted); })[0];
    // (unless that repayment is still partly owed, as when the monthly amount went up after it was ticked: then this
    // is the rest of it)
    if (paidAlready) {
      var ldb = Budgie.load(allTables_(), Budgie.isIso(String(row.date || "")) ? String(row.date) : ""), lrow = ldb.byId[String(row.loan)];
      var stillOwed = !!lrow && Budgie.loans(ldb, String(lrow.lender), String(row.date || "")).some(function (l) { return l.id === lrow.id && l.plan.some(function (r) { return r.key === String(row.key) && r.amount > 0.004; }); });
      if (!stillOwed) { row.deleted = true; row.note = "Same repayment as " + paidAlready.id; }
    }
  }
  if (!sys && t === "bills" && row.creditAccount) { var ca = byId_("accounts", String(row.creditAccount)); if (!ca || ca.kind !== "credit" || ca.owner !== row.person || ca.id === row.account) throw refuse_("Choose your credit account and a separate account to pay it from"); }
  if (!sys && t === "bills" && !toBoolCell_(row.deleted)) {
    if (row.toAccount) { var target = byId_("accounts", String(row.toAccount)); if (!target || target.owner !== row.person || !/^(pot|saving|isa)$/.test(target.kind) || row.toAccount === row.account || row.creditAccount || row.split || row.pool) throw refuse_("Choose a separate saving destination for this transfer"); }
    if (row.dailyIncrease && (!(+row.dailyIncrease > 0) || !isFinite(+row.dailyIncrease) || !/^(day|days)$/.test(row.unit) || !Budgie.isIso(String(row.start)))) throw refuse_("A daily increase needs a daily schedule and its first date");
  }
  if (!sys && t === "transactions" && !toBoolCell_(row.deleted)) {
    if (row.creditAccount) { var paidCredit = byId_("accounts", String(row.creditAccount)); if (!paidCredit || paidCredit.owner !== me || paidCredit.kind !== "credit") throw refuse_("Choose your own credit account"); }

    if (row.billId) {
      var linkedBill = byId_("bills", String(row.billId)), receiptSource = row.bankId || "manual:" + id;
      if (!linkedBill || linkedBill.toAccount || linkedBill.person !== me || toBoolCell_(linkedBill.deleted) || !(+row.amount > 0) || !Budgie.isIso(String(row.billDate))) throw refuse_("Choose one of your own bills and its payment date");
      var receiptDb = Budgie.load(allTables_(), String(row.date));
      if (!Budgie.occurrences(receiptDb, linkedBill, Budgie.addDays(String(row.billDate), -45), Budgie.addDays(String(row.billDate), 46)).some(function (o) { return o.orig === String(row.billDate); })) throw refuse_("Choose an existing payment of this bill");
      var marked = byId_("exceptions", "x-" + row.billId + "-" + row.billDate + "-bankpaid-" + me);
      if (marked && !toBoolCell_(marked.deleted) && marked.bankId && marked.bankId !== receiptSource && (!oldReceipt || marked.bankId !== oldReceipt.source)) throw refuse_("This bill already has a different matched payment");
      row.budget = ""; row.split = "";
    }
    if (row.planId) { var planBill = byId_("bills", String(row.planId)); if (!planBill || planBill.person !== me || toBoolCell_(planBill.deleted)) throw refuse_("Choose one of your own payment plans"); }
    if (row.refundOf) {
      var original = byId_("transactions", String(row.refundOf));
      if (!original || original.person !== me || toBoolCell_(original.deleted) || !(+original.amount > 0) || !(+row.amount < 0) || String(row.date) < String(original.date)) throw refuse_("Choose one of your own earlier purchases for this refund");
      var refunded = -Number(row.amount); readTable_("transactions").rows.forEach(function (x) { if (x.id !== id && x.person === me && x.refundOf === original.id && !toBoolCell_(x.deleted)) refunded -= Math.min(0, +x.amount || 0); });
      if (refunded > (+original.purchaseTotal || +original.amount) + 0.005) throw refuse_("Those refunds add up to more than the purchase");
    }
    if (row.loanItem && (!existing || String(existing.loanItem) !== String(row.loanItem))) { var li = byId_("loanItems", String(row.loanItem)), ln = li && byId_("loans", String(li.loan)); if (!li || toBoolCell_(li.deleted) || !ln || ln.lender !== me || !(+row.amount > 0)) throw refuse_("Choose an item from an IOU owed to you"); }
    if (row.parts) {
      var pp; try { pp = JSON.parse(String(row.parts)); } catch (e) { throw refuse_("Those parts couldn't be read"); }
      if (!Array.isArray(pp) || pp.length > 12) throw refuse_("Split it into no more than 12 parts");
      var partsTot = 0;
      pp.forEach(function (pt) { var pb = byId_("budgets", String(pt && pt.budget || "")); if (!pb || pb.person !== me || toBoolCell_(pb.deleted) || !(+pt.amount > 0)) throw refuse_("Choose one of your own budgets and an amount for each part"); partsTot += +pt.amount; });
      if (!(+row.amount > 0) || partsTot > +row.amount + 0.005) throw refuse_("The parts add up to more than the payment");
      if (row.split || row.billId || row.loanItem || row.planId || row.refundOf) throw refuse_("A payment shared, matched to a bill or an IOU can't be split across budgets too");
    }
    if (row.iouShare !== undefined && (!isFinite(+row.iouShare) || +row.iouShare < 0 || +row.iouShare > Math.abs(+row.amount))) throw refuse_("The shared amount must fit within this payment");
  }
  // people are set up in the sheet; you can change your own name or colour, never who your partner is
  if (t === "people") {
    if (!existing) throw refuse_("People are added in the sheet");
    if (op.op === "delete") throw refuse_("You can't delete a person");
    if (String(row.partner || "") !== String(existing.partner || "")) throw refuse_("Partners are set in the sheet");
  }
  // a payment comes out of your own account, and a pot move is between your own accounts (blank is fine).
  // The same goes for everything else that names an account: it's the account of the person on that side, so
  // nobody's row can take money out of (or put it into) the other's accounts on their phone.
  // Taking a row off is always allowed, so an old row can still go. The bank feed's own writes aren't checked here.
  var sides = ACCOUNT_SIDES_[t];
  if (!sys && sides && op.op !== "delete" && !toBoolCell_(row.deleted)) {
    Object.keys(sides).forEach(function (k) {
      var v = row[k]; if (v === undefined || v === null || v === "") return;
      var acc = byId_("accounts", String(v)), whose = String(row[sides[k]] || "");
      var name = (byId_("people", whose) || {}).name || whose;
      if (!acc || acc.owner !== whose) throw refuse_((whose === String(me) ? "That isn't one of your accounts" : name ? "That account isn't " + name + "'s" : "That account isn't theirs") + (SIDE_WORDS_[k] || ""));
      // and only they can say which of their accounts money came out of (a row the other one made keeps what it had)
      if ((ACCOUNT_OUT_[t] || {})[k] && whose !== String(me) && !(existing && String(existing[k] === undefined || existing[k] === null ? "" : existing[k]) === String(v))) throw refuse_("Only " + name + " can say which of their accounts it came from");
    });
  }
  if (!sys) {
    var who = writers_(t, row);
    if (who !== null && who.indexOf(me) < 0) throw refuse_(cantWords_(t));
    if (existing) { var ow = writers_(t, existing); if (ow !== null && ow.indexOf(me) < 0) throw refuse_(cantWords_(t)); }
  }
  row.updated = now; row.by = by || me;
  // a bank row the bank feed (or the sheet) took off keeps saying so whatever a phone changes on it, so a phone can
  // never make it look like one it took off itself (and bring it back)
  if (bankRow && toBoolCell_(existing.deleted) && toBoolCell_(row.deleted) && String(existing.by) !== String(me)) row.by = existing.by;
  var head = tab.head.length ? tab.head : SCHEMA[t].concat(COMMON);
  Object.keys(row).forEach(function (k) { if (head.indexOf(k) < 0 && (SCHEMA[t].indexOf(k) >= 0 || COMMON.indexOf(k) >= 0)) { sh.getRange(1, head.length + 1).setValue(k); head.push(k); } });
  tab.head = head;
  var line = head.map(function (h) { return cell_(row[h]); });
  // keep the copy of the tab in step, rather than reading the whole tab again after every change
  var wasLoan = t === "loanItems" && existing ? String(existing.loan || "") : "";
  if (existing && HIDE_ROWS_[t]) noteHidden_(t, existing, row);
  if (existing) {
    // (a column with no heading, one of your own typed beside Budgie's, isn't Budgie's to write: only the runs of columns
    // with a heading are written, so what's in it (a note, a formula) stays as it was, rather than being blanked by every
    // change from a phone)
    if (head.every(function (h) { return !!h; })) sh.getRange(existing._row, 1, 1, line.length).setValues([line]);
    else for (var c0 = 0; c0 < head.length; c0++) { if (!head[c0]) continue; var c1 = c0; while (c1 + 1 < head.length && head[c1 + 1]) c1++; sh.getRange(existing._row, c0 + 1, 1, c1 - c0 + 1).setValues([line.slice(c0, c1 + 1)]); c0 = c1; }
    Object.keys(row).forEach(function (k) { existing[k] = row[k]; });
  } else {
    sh.appendRow(line);
    var added = {_row: sh.getLastRow()}; Object.keys(row).forEach(function (k) { added[k] = row[k]; });
    tab.rows.push(added); if (tab.idx) tab.idx[id] = added;
  }
  // a loan with items is worth what its items add up to: its own amount is kept in step (the engine adds them up too)
  if (t === "loanItems") [String(row.loan || ""), wasLoan].forEach(function (lid, i, all) { if (lid && all.indexOf(lid) === i) loanTotal_(lid, now); });
  if (t === "transactions") {
    var receiptSource = row.bankId || "manual:" + id, suffixes = ["bankpaid", "bank", "bankday"];
    if (oldReceipt && oldReceipt.billId && (toBoolCell_(row.deleted) || row.billId !== oldReceipt.billId || row.billDate !== oldReceipt.billDate || receiptSource !== oldReceipt.source)) suffixes.forEach(function (s) { applyOne_(String(row.person), {op: "delete", table: "exceptions", id: "x-" + oldReceipt.billId + "-" + oldReceipt.billDate + "-" + s + "-" + row.person, ifBankId: oldReceipt.source}, now, "bank", {sys: true}); });
    if (row.billId && !toBoolCell_(row.deleted)) {
      var base = "x-" + row.billId + "-" + row.billDate + "-", common = {item: row.billId, date: row.billDate, bankId: receiptSource, deleted: false};
      applyOne_(String(row.person), {op: "put", table: "exceptions", row: Object.assign({}, common, {id: base + "bankpaid-" + row.person, action: "paid"})}, now, "bank", {sys: true});
      applyOne_(String(row.person), {op: "put", table: "exceptions", row: Object.assign({}, common, {id: base + "bank-" + row.person, action: "amount", amount: +row.amount})}, now, "bank", {sys: true});
      if (String(row.date) === String(row.billDate)) applyOne_(String(row.person), {op: "delete", table: "exceptions", id: base + "bankday-" + row.person, ifBankId: receiptSource}, now, "bank", {sys: true});
      else applyOne_(String(row.person), {op: "put", table: "exceptions", row: Object.assign({}, common, {id: base + "bankday-" + row.person, action: "move", newDate: row.date})}, now, "bank", {sys: true});
    }
  }
}
// the loan's amount follows its items (their shares added up) as long as it has any; with none it keeps the amount it has
function loanTotal_(loanId, now) {
  var ln = byId_("loans", loanId); if (!ln) return;
  var sum = 0, any = false, itemised = false;
  readTable_("loanItems").rows.forEach(function (r) { if (String(r.loan) !== String(loanId)) return; itemised = true; if (!toBoolCell_(r.deleted)) { any = true; sum += +String(r.share === undefined || r.share === null ? 0 : r.share).replace(/[£,\s]/g, "") || 0; } });
  sum = Math.round(sum * 100) / 100;
  if (itemised && Math.abs((+ln.amount || 0) - sum) > 0.004) applyOne_(String(ln.lender), {op: "put", table: "loans", row: {id: loanId, amount: sum}}, now, "sheet", {sys: true});
}

// which person each account column belongs to: a payment, pot move, bill, income or budget uses its person's own
// accounts; a regular payment or a payment between you goes from the payer's account to the other's; a loan is paid
// from the lender's
var ACCOUNT_SIDES_ = {
  transactions: {account: "person", creditAccount: "person"}, moves: {from: "person", to: "person"},
  bills: {account: "person", creditAccount: "person", toAccount: "person"}, income: {account: "person"}, budgets: {account: "person"},
  transfers: {fromAccount: "from", toAccount: "to"}, settlements: {fromAccount: "from", toAccount: "to"}, loans: {account: "lender"}
};
// the accounts money comes out of, on rows either of you can write
var ACCOUNT_OUT_ = {settlements: {fromAccount: true}, loans: {account: true}};
function toBoolCell_(v) { return v === true || /^(true|yes|y|1)$/i.test(String(v === undefined || v === null ? "" : v).trim()); }  // (trimmed, as the engine reads it)

// ---------- what another app's key may do ----------
// Peckish: sees names, its person's budgets and accounts, the splits, and food shops; adds and changes only its own
// food shops (ids t-pk-…, source peckish, for its person). Nothing else: no settings, no bank, no other tabs.
var APP_RULES_ = {
  peckish: {
    write: {transactions: true},
    reads: {people: ["id", "name"], budgets: ["id", "person", "name", "account", "mode"], splits: null, accounts: ["id", "owner", "name", "kind"], transactions: null},
    food: /food|grocer/i
  },
  // Caledonite: no sync, no tables; only app.calendar (the person's own paydays, bills and fun money)
  caledonite: {write: {}, reads: null, actions: {"app.calendar": true}}
};
// app.calendar: what Caledonite shows from Budgie, worked out here from exactly the rows the person's own phone gets
// (so the partner's private bills and pay never come into it), and only the person's own items
var CAL_FUN_RE_ = /fun|entertain|going out|leisure|social|date|treat/i;
function calMoney_(n) {
  var v = Budgie.round(n), neg = v < 0, a = Math.abs(v), whole = Math.floor(a), frac = Math.round((a - whole) * 100);
  var w = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ","), f = frac ? "." + (frac < 10 ? "0" + frac : String(frac)).replace(/0$/, "") : "";
  return (neg ? "-£" : "£") + w + f;
}
function appCalendar_(me, snap) {
  var today = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd"), db = Budgie.load(sync_(me, "", true, snap).rows, today), days = {};
  (Budgie.coming(db, me, Budgie.addDays(today, -14), 120) || []).forEach(function (c) {
    if (!c || !c.date) return;
    var isPay = c.table === "income";   // (a bill called "Payday loan" is still a bill)
    if (!isPay && c.table !== "bills") return;
    (days[c.date] = days[c.date] || []).push({name: isPay ? (c.name || "Payday") : String(c.name), sub: isPay ? (c.amount ? calMoney_(c.amount) : "") : c.amount ? "Bill, " + calMoney_(c.amount) : "Bill", pay: isPay, amount: c.amount || 0});
  });
  var fun = null;
  try {
    // (what Home says is left in those areas: the plan's money, cut to what's really there when even the moves can't
    // cover everything, so the calendar never offers fun money Home doesn't)
    var per = Budgie.periodAt(db, me, today), t = Budgie.today(db, me, today), left = 0, names = [], pc = null;
    try { pc = Budgie.potCheck(db, me, today); } catch (e) { pc = null; }
    var covered = pc && !pc.waiting && !(pc.short > 0.004);
    (t.tiles || []).forEach(function (x) { if (!/^(daily|weekly|oneoff|remainder)$/.test(x.mode || "daily") || !CAL_FUN_RE_.test(x.name || "")) return; left += Math.max(0, +(covered && x.planLeft !== undefined ? x.planLeft : x.left) || 0); names.push(String(x.name).replace(/ \(what's left\)/, "")); });
    if (names.length) fun = {left: Math.round(left * 100) / 100, names: names, until: per.next || null};
  } catch (e) { fun = null; }
  return {ok: true, person: me, name: (Budgie.person(db, me) || {}).name || me, days: days, fun: fun, synced: snap.at};
}
function appAllowed_(app, me, t, op) {
  var rule = APP_RULES_[app]; if (!rule || !rule.write[t]) throw refuse_(NOT_ALLOWED_);
  var id = String(op.id || (op.row && op.row.id) || "");
  if (!/^t-pk-[A-Za-z0-9_-]+$/.test(id)) throw refuse_(NOT_ALLOWED_);
}
// what a Peckish food shop may hold: its person's own food budget, their own account (or none), split half each or not
// at all, and nothing a phone or the bank sets (no review flags, no bank link)
var APP_FIELDS_ = {peckish: ["id", "date", "person", "amount", "budget", "account", "split", "note", "source", "deleted"]};
function appRowOk_(app, me, t, row, existing) {
  if (existing && (existing.person !== me || existing.source !== app)) throw refuse_(NOT_ALLOWED_);
  if (row.person !== me || row.source !== app) throw refuse_(NOT_ALLOWED_);
  var rule = APP_RULES_[app], fields = APP_FIELDS_[app] || [];
  var blank = function (v) { return v === "" || v === undefined || v === null; };
  // anything outside its fields must stay exactly as it was (or blank on a new shop)
  for (var k in row) {
    if (k === "updated" || k === "by" || fields.indexOf(k) >= 0) continue;
    var was = existing ? existing[k] : undefined;
    if (!(was === row[k] || (blank(row[k]) && blank(was)))) throw refuse_(NOT_ALLOWED_ + " (" + k + ")");
  }
  if (toBoolCell_(row.deleted)) return;   // taking its own shop off again is always fine
  var bud = byId_("budgets", row.budget);
  if (!bud || bud.person !== me || toBoolCell_(bud.deleted) || !rule.food.test(String(bud.name || ""))) throw refuse_(NOT_ALLOWED_ + " (only your food budget)");
  if (row.account !== undefined && row.account !== "") { var acc = byId_("accounts", row.account); if (!acc || acc.owner !== me) throw refuse_(NOT_ALLOWED_ + " (only your own account)"); }
  if (row.split !== undefined && row.split !== "" && String(row.split).toLowerCase() !== "half") throw refuse_(NOT_ALLOWED_ + " (split half each or not at all)");
  var amt = +row.amount;
  // a real day (a time after it is fine, and dropped), saved as just the day: anything else would be kept as text that
  // no phone reads as a date, so the shop would quietly never count
  var dm = String(row.date === undefined || row.date === null ? "" : row.date).match(/^(\d{4}-\d{2}-\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
  var day = dm && Budgie.parseDate(dm[1]) === dm[1] ? dm[1] : "", today = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd");
  if (!(amt > 0 && amt <= 2000) || !day || day < Budgie.addDays(today, -400) || day > Budgie.addDays(today, 31)) throw refuse_(NOT_ALLOWED_ + " (amount or date)");
  row.date = day;
}
function appSync_(me, app, since, full, snap) {
  // always the whole (small) picture, never changes since last time: a row that stops being a food shop, or stops
  // being shared, simply isn't in the next answer, and the app never hears about rows it was never allowed to see
  var rule = APP_RULES_[app], at = snap.at, tables = snap.tables, recent = function () { return true; };
  full = true;
  var personRow = function (id) { return tables.people.filter(function (p) { return p.id === id; })[0] || null; };
  var partner = (personRow(me) || {}).partner || "", pr = personRow(partner);
  if (!partner || partner === me || !pr || pr.partner !== me) partner = "";
  var sharing = partner ? sharingIn_(tables.settings, partner) : {}, mine = sharingIn_(tables.settings, me);
  var budName = {}; tables.budgets.forEach(function (b) { budName[b.id] = String(b.name || ""); });
  var pick = function (r, cols) { if (!cols) return r; var o = {}; cols.concat(["deleted", "updated"]).forEach(function (c) { if (r[c] !== undefined) o[c] = r[c]; }); return o; };
  var mineOnly = {budgets: "person", accounts: "owner"}, rows = {}, count = 0;
  if (!full && tables.people.some(recent)) full = true;
  Object.keys(rule.reads).forEach(function (t) {
    rows[t] = [];
    tables[t].forEach(function (r) {
      if (!(full || recent(r))) return;
      if (mineOnly[t] && r[mineOnly[t]] !== me) return;
      if (t === "budgets" && !rule.food.test(String(r.name || ""))) return;   // only the food budgets: Peckish never needs the rest
      if (t === "transactions") {
        if (!canSee_(me, t, r, sharing) || toBoolCell_(r.deleted)) return;
        // Peckish's shop list is shared by both of you, so your own food payments only go there if your partner
        // could see them in Budgie anyway: split ones, ones Peckish logged, or all of them if you share each payment
        if (r.person === me && !(r.split || r.source === app || mine.payments)) return;
        if (r.source === app || rule.food.test(budName[r.budget] || "")) rows[t].push(pick(r, ["id", "date", "person", "amount", "budget", "split", "note", "source"]));
        return;
      }
      rows[t].push(pick(r, rule.reads[t]));
    });
    count += rows[t].length;
  });
  var today = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd");
  return {ok: true, person: me, app: app, keyType: "app", now: at, today: today, full: full, rows: rows, count: count, partnerSummary: null, engine: Budgie.VERSION, schema: SCHEMA_VERSION};
}

// ---------- sync ----------
// a copy of every tab, and the time it was taken (before reading, so nothing written after it is missed)
function snapshot_() { var at = Date.now(); return {at: at, tables: allTables_()}; }
// Budgie never removes a row from a tab (taking one off marks it deleted), so a tab with fewer rows than last time had
// rows deleted, or cleared, by hand in the sheet. Phones only fetch what changed, so they'd keep those rows for good:
// every phone fetches everything once on its next sync instead (as for a row typed private), and drops them.
// (Rows deleted and as many added between two syncs, a minute apart, aren't seen; a Full refresh in Settings puts that right.)
function rowsGone_(snap) {
  var props = PropertiesService.getScriptProperties(), was = {}, now = {}, gone = false, changed = false;
  try { was = JSON.parse(props.getProperty("ROW_COUNTS") || "{}") || {}; } catch (e) { was = {}; }
  Object.keys(snap.tables).forEach(function (t) {
    now[t] = snap.tables[t].length + ((CACHE_[t] && CACHE_[t].dupes) || []).length;
    if (typeof was[t] === "number" && now[t] < was[t]) gone = true;
    if (was[t] !== now[t]) changed = true;
  });
  // (sync_ sends everything to a phone whose last sync was before this copy of the tabs: that's since < at, as it
  // allows 5 seconds for a slow clock)
  if (gone) props.setProperty("HIDDEN_ROWS_DROPPED", String(Math.max(snap.at - 5000, +props.getProperty("HIDDEN_ROWS_DROPPED") || 0)));
  if (changed) props.setProperty("ROW_COUNTS", JSON.stringify(now));
  return gone;
}
// a row with no "updated" time was put into the sheet by something other than the app or someone typing (a script, or
// the Sheets API), so the sheet's edit trigger never dated it and phones that have already synced would never get it.
// It's dated the first time a sync sees it, just before the copy is taken (with the lock held): old enough that the
// phone asking now isn't sent it twice, new enough that every phone that synced before now fetches it.
function dateUndated_(at) {
  var when = at - 5000;
  Object.keys(SCHEMA).forEach(function (t) {
    if (t === "meta") return;
    var tab = readTable_(t), uc = tab.head.indexOf("updated") + 1; if (!tab.sheet || !uc) return;
    // written a run of rows at a time (rows put in together sit together)
    var run = [], flush = function () { if (run.length) tab.sheet.getRange(run[0]._row, uc, run.length, 1).setValues(run.map(function () { return [when]; })); run = []; };
    tab.rows.forEach(function (r) {
      if (+r.updated || r.id === "" || r.id === undefined) return;
      if (run.length && run[run.length - 1]._row !== r._row - 1) flush();
      run.push(r); r.updated = when;
    });
    flush();
  });
}
// tables where one row can stop being visible on its own (a split taken off, a budget moved off a LISA)
// (a joint goal made just one person's, a balance moved off a LISA)
var HIDE_ROWS_ = {transactions: true, bills: true, budgets: true, income: true, moves: true, amounts: true, exceptions: true, goals: true, valuations: true};
// what someone shares, as their partner sees it
function sharingOf_(p) { return sharingIn_(readTable_("settings").rows, p); }
// from a list of settings rows; a setting that's been taken off (deleted) doesn't count, as in the app and the engine
function sharingIn_(rows, p) { var s = {}; rows.forEach(function (r) { if (r.person === p && /^share\./.test(String(r.key)) && !toBoolCell_(r.deleted)) s[String(r.key).slice(6)] = /^(true|yes|on|1)$/i.test(String(r.value)); }); return s; }
function partnerOf_(p) {
  var me = byId_("people", p), q = me && me.partner ? byId_("people", me.partner) : null;
  return q && q.id !== p && q.partner === p ? q.id : "";
}
// a row someone could see that they now can't (a split taken off, a budget moved off a LISA): their phone is told to
// drop it on its next sync. Only these are sent, so a partner never learns that private rows exist.
// Kept in Script Properties, newest 60, for 60 days.
function hiddenLog_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("HIDDEN_ROWS") || "[]"); } catch (e) { return []; } }
function noteHidden_(t, before, after) {
  var owners = owner_(t, before) || [], now = Date.now(), add = [];
  readTable_("people").rows.forEach(function (q) {
    if (!q.id) return;
    // the partner of someone the row belonged to (with what that person shares), or someone it belonged to
    // who it no longer does (a joint goal made just one person's)
    var o = owners.filter(function (x) { return x !== q.id && partnerOf_(q.id) === x; })[0];
    if (!o && owners.indexOf(q.id) < 0) return;
    var sh = o ? sharingOf_(o) : {};
    if (canSee_(q.id, t, before, sh) && !canSee_(q.id, t, after, sh)) {
      add.push({t: t, i: before.id, q: q.id, a: now});
      // the changes to a bill or budget go with it
      if (t === "bills" || t === "budgets" || t === "income") ["amounts", "exceptions"].forEach(function (k) { readTable_(k).rows.forEach(function (r) { if (r.item === before.id) add.push({t: k, i: r.id, q: q.id, a: now}); }); });
      // (a payment's refunds are shared as it is: they go with it)
      if (t === "transactions") readTable_("transactions").rows.forEach(function (r) { if (r.id && String(r.refundOf) === String(before.id) && String(r.person) === String(before.person)) add.push({t: "transactions", i: r.id, q: q.id, a: now}); });
      // (and a pooled bill's records of how its months settled)
      if (t === "bills") readTable_("settings").rows.forEach(function (r) { if (r.id && String(r.person) === String(before.person) && String(r.key).indexOf("pool:" + before.id + ":") === 0) add.push({t: "settings", i: r.id, q: q.id, a: now}); });
    }
    // a pooled bill that's no longer shared or pooled takes its real payments with it (the ones not shared anyway)
    if (t === "bills" && o && poolBillShared_(before) && !poolBillShared_(after)) readTable_("transactions").rows.forEach(function (r) { if (r.budget === before.id && String(r.person) === String(before.person) && !r.split && !sh.payments) add.push({t: "transactions", i: r.id, q: q.id, a: now}); });
  });
  if (!add.length) return;
  var props = PropertiesService.getScriptProperties(), log = hiddenLog_().concat(add), cut = now - 60 * 86400000, dropped = 0;
  // an entry dropped for its age counts as dropped too, so a phone that last synced before it fetches everything
  log = log.filter(function (e) { if (e.a > cut) return true; dropped = Math.max(dropped, e.a); return false; });
  while (log.length > 60 || JSON.stringify(log).length > 8000) { dropped = Math.max(dropped, log[0].a); log.shift(); }
  props.setProperty("HIDDEN_ROWS", JSON.stringify(log));
  if (dropped) props.setProperty("HIDDEN_ROWS_DROPPED", String(Math.max(dropped, +props.getProperty("HIDDEN_ROWS_DROPPED") || 0)));
}
function sync_(me, since, full, snap) {
  snap = snap || snapshot_();
  var at = snap.at, tables = snap.tables, recent = function (r) { return (+r.updated || 0) > +since - 5000; };
  var sharingOf = function (p) { return sharingIn_(tables.settings, p); };
  var personRow = function (id) { return tables.people.filter(function (p) { return p.id === id; })[0] || null; };
  // your partner is whoever your row names, as long as their row names you back (and it isn't you)
  var partner = (personRow(me) || {}).partner || "", pr = personRow(partner);
  if (!partner || partner === me || !pr || pr.partner !== me) partner = "";
  var sharing = partner ? sharingOf(partner) : {};
  var today = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd"), key = dataKey_(tables);
  // (the tabs worked out by the engine at most once per sync, and only when something it's needed for isn't already kept)
  var loaded = null, loadDb = function () { return loaded || (loaded = Budgie.load(tables, today)); };
  // Both phones see the same itemised liability without disclosing the lender's private purchases/refunds.
  var loanCredits = loanCredits_(tables, today, key, loadDb);
  full = full || !since;
  // the list of rows to drop was trimmed past this phone's last sync: send everything instead
  if (!full && (+PropertiesService.getScriptProperties().getProperty("HIDDEN_ROWS_DROPPED") || 0) > +since - 5000) full = true;
  // what your partner shares, who is whose partner, or what kind an account is changed: send everything again,
  // so rows that just became visible arrive and rows that just became private go
  if (!full && (tables.settings.some(function (r) { return r.person === partner && /^share\./.test(r.key) && recent(r); }) || tables.people.some(recent) || tables.accounts.some(recent))) full = true;
  var rows = {}, count = 0, needStub = {};
  Object.keys(tables).forEach(function (t) {
    rows[t] = [];
    tables[t].forEach(function (r) {
      if (!(full || recent(r) || t === "meta" || t === "loanItems")) return;
      if (canSee_(me, t, r, sharing)) {
        // (the bank's own name for your partner's payment is theirs: they see the note you gave it)
        rows[t].push(t === "loanItems" ? Object.assign({}, r, {refundCredit: loanCredits[r.id] || 0}) : t === "transactions" && r.person !== me && r.bankName ? Object.assign({}, r, {bankName: ""}) : r);
        // your partner's split payment names their budget, so the app can match it to yours ("Food")
        if (t === "transactions" && r.person !== me && r.budget) needStub[r.budget] = true;
      }
    });
  });
  // rows you could see before and now can't
  if (!full) {
    var hid = {}; hiddenLog_().forEach(function (e) { if (e.q === me && e.a > +since - 5000 && rows[e.t]) hid[e.t + "|" + e.i] = e; });
    Object.keys(hid).forEach(function (k) {
      var e = hid[k], r = tables[e.t].filter(function (x) { return x.id === e.i; })[0];
      if (!r || canSee_(me, e.t, r, sharing) || rows[e.t].some(function (x) { return x.id === e.i; })) return;
      rows[e.t].push({id: e.i, deleted: true});
    });
  }
  // a bill, pay or budget that has just become visible (a split added, say) brings its price changes and one-off
  // changes with it, even though they didn't change themselves, so both phones work it out the same
  if (!full) {
    var items = {}; ["bills", "income", "budgets"].forEach(function (t) { rows[t].forEach(function (r) { if (!r.deleted && !r.hidden && r.id) items[r.id] = true; }); });
    ["amounts", "exceptions"].forEach(function (k) {
      var have = {}; rows[k].forEach(function (x) { have[x.id] = true; });
      tables[k].forEach(function (x) { if (items[x.item] && !have[x.id] && canSee_(me, k, x, sharing)) rows[k].push(x); });
    });
    // and a pooled bill that's just become visible brings the records of how its months settled
    var billsSent = {}; rows.bills.forEach(function (r) { if (!r.deleted && !r.hidden && r.id) billsSent[r.id] = r; });
    var haveSet = {}; rows.settings.forEach(function (x) { haveSet[x.id] = true; });
    tables.settings.forEach(function (x) { var m = String(x.key || "").match(/^pool:(.+):\d{4}-\d{2}-\d{2}$/); if (m && billsSent[m[1]] && !haveSet[x.id] && canSee_(me, "settings", x, sharing)) rows.settings.push(x); });
    // and a pooled bill that's just become shared brings its real payments
    var pooled = {}; rows.bills.forEach(function (r) { if (!r.deleted && r.person !== me && poolBillShared_(r)) pooled[r.id] = true; });
    var haveTx = {}; rows.transactions.forEach(function (x) { haveTx[x.id] = true; });
    tables.transactions.forEach(function (x) { if (pooled[x.budget] && !haveTx[x.id] && canSee_(me, "transactions", x, sharing)) { rows.transactions.push(x); haveTx[x.id] = true; } });
    // and a payment that's just become shared (split after its refund came in) brings its refunds
    var paidSent = {}; rows.transactions.forEach(function (r) { if (!r.deleted && r.id && r.person !== me) paidSent[r.id] = true; });
    tables.transactions.forEach(function (x) { if (x.refundOf && paidSent[x.refundOf] && !haveTx[x.id] && canSee_(me, "transactions", x, sharing)) { rows.transactions.push(x); haveTx[x.id] = true; } });
  }
  // the partner's budgets you can't see, cut down to what matching needs
  var sent = {}; rows.budgets.forEach(function (r) { if (!r.deleted) sent[r.id] = true; });
  rows.budgets = rows.budgets.filter(function (r) { return !(r.deleted && needStub[r.id]); });
  tables.budgets.forEach(function (b) { if (needStub[b.id] && !sent[b.id]) rows.budgets.push({id: b.id, person: b.person, name: b.name, hidden: true, updated: b.updated, deleted: b.deleted}); });
  Object.keys(rows).forEach(function (t) { count += rows[t].length; });
  var summary = null;
  if (partner) summary = partnerSummary_(tables, partner, today, key, loadDb);
  // (when nothing new has come from your partner since an earlier day, their phone or their bank, the day it last did, so
  // their tab can say how old the figures are: a day only, and only once it's before today)
  if (summary && !summary.error && (summary.status || summary.tiles || summary.leftToSpend !== undefined)) { var fr = freshDay_(partner); summary = Object.assign({}, summary); if (fr && fr < today) summary.fresh = fr; else delete summary.fresh; }
  // (your own bank's accounts that aren't matched in Budgie, so Home's Needs you knows without the Bank screen: yours only)
  var loose; try { loose = typeof bankLoose_ === "function" ? bankLoose_(me, tables.settings) : undefined; } catch (e) { loose = undefined; }
  return {ok: true, person: me, keyType: "full", now: at, today: today, full: full, rows: rows, count: count, partnerSummary: summary, bankLoose: loose, engine: Budgie.VERSION, schema: SCHEMA_VERSION};
}
// what the tabs hold, in a few characters: the newest change to any row and how many rows each tab has (so a row deleted
// by hand in the sheet, which changes no row's time, still counts as a change)
function dataKey_(tables) {
  var latest = 0, counts = [];
  Object.keys(tables).sort().forEach(function (t) { counts.push(tables[t].length); tables[t].forEach(function (r) { var u = +r.updated || 0; if (u > latest) latest = u; }); });
  return latest + ":" + counts.join(".");
}
// the last time each person's phone synced (kept to ten minutes, so it isn't written every minute)
function seen_(me) {
  var props = PropertiesService.getScriptProperties(), k = "SEEN_" + me, was = +props.getProperty(k) || 0, now = Date.now();
  if (now - was > 10 * 60 * 1000) props.setProperty(k, String(now));
}
// the last day anything new came from a person: their phone's last sync, or their bank's last read, whichever is later
// ("" when neither is known yet)
function freshDay_(p) {
  var t = +PropertiesService.getScriptProperties().getProperty("SEEN_" + p) || 0;
  try { if (typeof bankStatus_ === "function") t = Math.max(t, +bankStatus_(p).lastSync || 0); } catch (x) {}
  return t ? Utilities.formatDate(new Date(t), tz_(), "yyyy-MM-dd") : "";
}
// worked out once per change and day, then kept for a few hours (each phone asks every minute)
function partnerSummary_(tables, partner, today, key, loadDb) {
  key = "sum:" + Budgie.VERSION + ":" + partner + ":" + today + ":" + (key || dataKey_(tables));
  var cache = null;
  try { cache = typeof CacheService !== "undefined" ? CacheService.getScriptCache() : null; var hit = cache && cache.get(key); if (hit) return JSON.parse(hit); } catch (x) { cache = null; }
  var summary;
  try { summary = Budgie.summary(loadDb ? loadDb() : Budgie.load(tables, today), partner, today); summary.asOf = today; } catch (x) { return {error: String(x)}; }
  try { if (cache) cache.put(key, JSON.stringify(summary), 21600); } catch (x) {}
  return summary;
}
// what each IOU item's refunds have taken off it (refundCredit), the same way: worked out once per change and day
function loanCredits_(tables, today, key, loadDb) {
  var out = Object.create(null);
  if (!(tables.loanItems || []).length) return out;
  var ck = "lc:" + Budgie.VERSION + ":" + today + ":" + (key || dataKey_(tables)), cache = null;
  try { cache = typeof CacheService !== "undefined" ? CacheService.getScriptCache() : null; var hit = cache && cache.get(ck); if (hit) { var o = JSON.parse(hit); Object.keys(o).forEach(function (k) { out[k] = o[k]; }); return out; } } catch (x) { cache = null; }
  (loadDb ? loadDb() : Budgie.load(tables, today)).loanItems.forEach(function (item) { out[item.id] = Budgie.round((+item.originalShare || 0) - (+item.share || 0)); });
  try { if (cache) cache.put(ck, JSON.stringify(out), 21600); } catch (x) {}
  return out;
}

// edits typed straight into the sheet get a new "updated" time, so phones pick them up on their next sync
// (a simple trigger: Apps Script runs it by itself, nothing to install)
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sh = e.range.getSheet(), t = sh.getName(); if (!own_(SCHEMA, t) || t === "meta") return;
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), uc = head.indexOf("updated") + 1, bc = head.indexOf("by") + 1;
    if (!uc) return;
    var r0 = Math.max(2, e.range.getRow()), r1 = e.range.getLastRow(); if (r1 < r0) return;
    if (e.range.getColumn() >= uc && e.range.getLastColumn() <= uc) return;   // only the updated column itself
    var now = Date.now(), times = [], who = [];
    for (var r = r0; r <= r1; r++) { times.push([now]); who.push(["sheet"]); }
    sh.getRange(r0, uc, times.length, 1).setValues(times);
    if (bc && !(e.range.getColumn() <= bc && e.range.getLastColumn() >= bc)) sh.getRange(r0, bc, who.length, 1).setValues(who);
    // a typed change can make a row private (a split taken off, say) without Budgie seeing what it was before,
    // so every phone fetches everything once on its next sync, and drops what it can't see now
    if (HIDE_ROWS_[t]) PropertiesService.getScriptProperties().setProperty("HIDDEN_ROWS_DROPPED", String(now));
  } catch (x) {}
}

// ---------- the official budget tabs ("Ethan budget", "Sophie budget") ----------
function maybeRefreshViews_() {
  var props = PropertiesService.getScriptProperties(), last = +props.getProperty("VIEWS_AT") || 0;
  if (Date.now() - last < 60000) return;
  // noted first, so a refresh that keeps failing is tried at most once a minute, not after every change
  props.setProperty("VIEWS_AT", String(Date.now()));
  refreshBudgetTabs();
}
// The phone already calculates its current budget. Rebuilding the formatted sheet tabs is slower and must
// not hold up acknowledgement of a saved payment. One pending trigger coalesces edits from both phones.
function queueBudgetViews_() {
  var lock = LockService.getScriptLock(); lock.waitLock(5000);
  try {
    if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "refreshBudgetViewsPending"; })) {
      ScriptApp.newTrigger("refreshBudgetViewsPending").timeBased().after(1000).create();
      PropertiesService.getScriptProperties().setProperty("VIEWS_QUEUED_AT", String(Date.now()));
    }
  } finally { lock.releaseLock(); }
}
// A one-off trigger stays in the project's list after it has run until it's deleted, and while it's there no new one is
// queued. So it's deleted first, before anything that can fail: waiting for the lock (the bank feed can hold it for
// minutes) used to come first, and a wait that ran out left it there for good, so the budget tabs never followed a
// change from a phone again. (Deleting one queued a moment ago is fine: this run is about to work out the tabs anyway.)
function refreshBudgetViewsPending() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "refreshBudgetViewsPending") ScriptApp.deleteTrigger(t); });
  CACHE_ = {}; maybeRefreshViews_();
}
// A pooled bill's bills month (the flat bills) is settled up the day after it ends, and two days after that the sheet
// records how (settings "pool:<bill>:<start>", once, Budgie.poolToFreeze), so a later change (the pool date, pooling
// turned off, an old payment) never settles it again. Run every hour with the budget tabs, so it doesn't wait for a
// phone. Returns how many it recorded.
function poolFreeze_(db, today) {
  var todo = [];
  db.people.forEach(function (p) {
    // (with a bank connected, the day it was last read: a month isn't recorded until it's been read since the month ended)
    var sync = "";
    try { if (typeof bankGet_ === "function" && bankGet_(bankKey_("TOKEN", p.id))) { var ls = +bankStatus_(p.id).lastSync || 0; sync = ls ? Utilities.formatDate(new Date(ls), tz_(), "yyyy-MM-dd") : "2000-01-01"; } } catch (e) {}
    Budgie.poolToFreeze(db, p.id, today, sync).forEach(function (f) { todo.push({p: p.id, f: f}); });
  });
  if (!todo.length) return 0;
  var lock = LockService.getScriptLock(); try { lock.waitLock(10000); } catch (e) { return 0; }
  try {
    CACHE_ = {}; var now = Date.now(), n = 0, have = {};
    readTable_("settings").rows.forEach(function (r) { if (!toBoolCell_(r.deleted)) have[r.person + "|" + r.key] = true; });
    todo.forEach(function (x) {
      if (have[x.p + "|" + x.f.key]) return;
      applyOne_(x.p, {op: "put", table: "settings", row: {id: x.p + ":" + x.f.key, person: x.p, key: x.f.key, value: x.f.value}}, now, "sheet", {sys: true}); n++;
    });
    return n;
  } finally { lock.releaseLock(); }
}
function refreshBudgetTabs() {
  CACHE_ = {};
  try { healTriggers_(false); } catch (e) { Logger.log("Checking the scheduled runs failed: " + (e && e.message || e)); }
  try { ensureSchema_(); } catch (e) { Logger.log("Updating the tabs failed: " + (e && e.message || e)); }
  var layout = sheetLayout_(); if (layout.length) { Logger.log("The budget tabs weren't updated. " + SHEET_STOP_ + layout.map(function (x) { return x.text; }).join(" ")); return; }
  var today = Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd"), db = Budgie.load(allTables_(), today), ss = ss_();
  try { if (poolFreeze_(db, today)) { CACHE_ = {}; db = Budgie.load(allTables_(), today); } } catch (e) { Logger.log("Recording settled bills months failed: " + (e && e.message || e)); }
  db.people.forEach(function (p) {
    var name = p.name + " budget", sh = ss.getSheetByName(name) || ss.insertSheet(name, 0);
    var cur = Budgie.periodAt(db, p.id, today), list = [cur], per = cur;
    for (var i = 0; i < 5; i++) { per = Budgie.nextPeriod(db, p.id, per); list.push(per); }
    var views = list.map(function (pk) { return Budgie.monthView(db, p.id, pk); });
    var head = ["", ].concat(list.map(function (pk) { return pk.name; }));
    var out = [[p.name + "'s budget (worked out by Budgie, don't type here)"].concat(list.map(function () { return ""; })), head,
      ["Starts"].concat(list.map(function (pk) { return Budgie.nice(pk.start); })), ["Next payday"].concat(list.map(function (pk) { return Budgie.nice(pk.next); }))];
    // the same four kinds of money as the Money tab, in its words and colours: money put by for a yearly bill is under
    // bills, a top-up of the pot that covers going over is saved, and what's left over is carried into next month.
    // Each kind's heading has its total for each month, as the app shows it.
    var sections = [["in", "Coming in", "#1F7A4D"], ["bill", "Bills to pay", "#6B4FBB"], ["spend", "What you can spend", "#2369A8"], ["save", "What's saved", "#B07A12"]];
    var kt = views.map(function (v) { return Budgie.kinds(v.lines); }), blank = function () { return [""].concat(list.map(function () { return ""; })); }, heads = {};
    sections.forEach(function (sec) {
      var names = [];
      views.forEach(function (v) { v.lines.forEach(function (l) { if (Budgie.kindOf(l) === sec[0] && names.indexOf(l.name) < 0) names.push(l.name); }); });
      if (!names.length) return;
      out.push(blank()); heads[out.length] = sec[2]; out.push([sec[1]].concat(kt.map(function (t) { return t[sec[0]]; })));
      names.forEach(function (n) {
        out.push([n].concat(views.map(function (v) { var t = 0; v.lines.forEach(function (l) { if (Budgie.kindOf(l) === sec[0] && l.name === n) t += l.amount; }); return Budgie.round(t); })));
        if (sec[0] === "spend") out.push(["   spent so far"].concat(views.map(function (v) { var l = v.lines.filter(function (x) { return x.kind === "spend" && x.name === n; })[0]; return l && l.spent !== undefined ? l.spent : ""; })));
      });
    });
    out.push(blank(), ["Left over"].concat(kt.map(function (t) { return Math.max(0, t.left); })), ["Short of money"].concat(views.map(function (v) { return v.plan.shortfall || ""; })));
    out.push(["", "Updated " + Utilities.formatDate(new Date(), tz_(), "d MMM yyyy HH:mm")].concat(list.slice(1).map(function () { return ""; })));
    // names come from both phones: one that looks like a formula (=IMPORTXML…) is written as text, as in the data tabs
    out = out.map(function (r) { return r.map(cell_); });
    sh.clear(); sh.getRange(1, 1, out.length, out[0].length).setValues(out);
    sh.getRange(1, 1).setFontWeight("bold").setFontSize(13); sh.getRange(2, 1, 1, out[0].length).setFontWeight("bold");
    sh.getRange(3, 2, out.length - 2, out[0].length - 1).setNumberFormat("£#,##0.00;-£#,##0.00;-");
    sh.getRange(3, 2, 2, out[0].length - 1).setNumberFormat("@");
    out.forEach(function (r, i) {
      if (heads[i] || /^(Left over|Short of money)$/.test(r[0])) sh.getRange(i + 1, 1, 1, r.length).setFontWeight("bold");
      if (heads[i]) sh.getRange(i + 1, 1).setFontColor(heads[i]);
      if (/^   spent/.test(r[0])) sh.getRange(i + 1, 1, 1, r.length).setFontColor("#566273");
    });
    sh.setColumnWidth(1, 260); sh.setFrozenColumns(1); sh.setFrozenRows(2);
    // one warning over the tab, not a new one every refresh (they'd pile up by the thousand)
    try { sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (pr) { if (pr.getDescription() === "Budgie") pr.remove(); }); } catch (x) {}
    sh.getRange(1, 1, out.length, out[0].length).protect().setDescription("Budgie").setWarningOnly(true);
  });
}
// ---------- the scheduled runs keep themselves right ----------
// Each scheduled run Budgie needs is there exactly once: one deleted by hand in the editor's Triggers page (or lost) is
// made again, and one installed twice (run in the editor as well as by its install function, say) is made one again, so
// nothing runs twice (two backups a day keep half as many weeks; two bank reads use the daily allowance twice). Checked at
// most once an hour, from a phone's sync, the hourly budget tabs and the bank read, so any one of them puts the others
// right. A run is wanted once its install function has been run (or it was there when this came in), and the bank read
// whenever a bank is connected. The fund prices trigger (Prices.gs) and anything else are never touched.
var TRIGGER_MAKERS_ = {refreshBudgetTabs: function (b) { return b.everyHours(1); }, bankPoll: function (b) { return b.everyMinutes(15); }};
var TRIGGER_CHECK_EVERY_ = 3600000;
function triggerMakers_() {
  var all = {}; Object.keys(TRIGGER_MAKERS_).forEach(function (k) { all[k] = TRIGGER_MAKERS_[k]; });
  if (typeof EXTRAS_TRIGGERS_ !== "undefined") EXTRAS_TRIGGERS_.forEach(function (x) { all[x.fn] = function (b) { return x.make(b).inTimezone(tz_()); }; });
  return all;
}
function triggersWanted_() { try { var w = JSON.parse(PropertiesService.getScriptProperties().getProperty("TRIGGERS_WANTED") || "[]"); return Array.isArray(w) ? w : []; } catch (e) { return []; } }
function wantTriggers_(fns) { var w = triggersWanted_(); fns.forEach(function (f) { if (w.indexOf(f) < 0) w.push(f); }); PropertiesService.getScriptProperties().setProperty("TRIGGERS_WANTED", JSON.stringify(w.sort())); }
function healTriggers_(force) {
  var props = PropertiesService.getScriptProperties();
  if (!force && Date.now() - (+props.getProperty("TRIGGERS_AT") || 0) < TRIGGER_CHECK_EVERY_) return null;
  props.setProperty("TRIGGERS_AT", String(Date.now()));
  var makers = triggerMakers_(), by = {}, want = {}, made = [], removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) { var f = t.getHandlerFunction(); if (own_(makers, f)) (by[f] = by[f] || []).push(t); });
  triggersWanted_().forEach(function (f) { if (own_(makers, f)) want[f] = true; });
  Object.keys(by).forEach(function (f) { want[f] = true; });
  try { if (typeof bankPeople_ === "function" && bankPeople_().length) want.bankPoll = true; } catch (e) {}
  Object.keys(want).sort().forEach(function (f) {
    var have = by[f] || [];
    have.slice(1).forEach(function (t) { ScriptApp.deleteTrigger(t); removed++; });
    if (!have.length) { makers[f](ScriptApp.newTrigger(f).timeBased()).create(); made.push(f); }
  });
  // (and a one-off budget tabs run that should have gone a minute after it was queued, still in the list: left there by an
  // older Budgie whose run couldn't get the lock, it stops any more being queued)
  var queued = +props.getProperty("VIEWS_QUEUED_AT") || 0;
  if (Date.now() - queued > 10 * 60000) ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "refreshBudgetViewsPending") { ScriptApp.deleteTrigger(t); removed++; } });
  props.setProperty("TRIGGERS_WANTED", JSON.stringify(Object.keys(want).sort()));
  if (made.length || removed) Logger.log("Scheduled runs put right:" + (made.length ? " made again " + made.join(", ") + "." : "") + (removed ? " " + removed + " extra one" + (removed === 1 ? "" : "s") + " taken off." : ""));
  return {made: made, removed: removed};
}
// replaces only its own trigger, so the daily fund prices trigger (Prices.gs) keeps running
function installTriggers() {
  // (the bank feed's 15-minute trigger, installBankTrigger, and the prices trigger are left as they are)
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "refreshBudgetTabs") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("refreshBudgetTabs").timeBased().everyHours(1).create();
  wantTriggers_(["refreshBudgetTabs"]);
  Logger.log("The budget tabs now refresh every hour, and a minute after any change from the app.");
}
