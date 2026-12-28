/* Budgie app: screens, syncing and offline queue. The maths lives in engine.js. */
(function () {
  "use strict";
  var B = window.Budgie, TH = window.BudgieThemes, APP_VERSION = "2.7.0";
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); };
  // wiped: Budgie's copy at the old address has been wiped (it's moving across), so nothing is saved here again
  var wiped = false;
  var LS = {get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set: function (k, v) { if (wiped) return false; try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }};
  var todayIso = function () { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  var newId = function (p) { return (p || "r") + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var ICON = {
    // (Budgie 2's More: shops, the weekly check-in and budget health had no picture of their own)
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>', heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    check: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>', chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9.5" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 1.8 6 5"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', back: '<path d="M15 6l-6 6 6 6"/>', chev: '<path d="M9 6l6 6-6 6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    pay: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>', pot: '<path d="M5 9h14l-1.5 10a2 2 0 0 1-2 1.7h-7a2 2 0 0 1-2-1.7z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    lisa: '<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>', house: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>', scale: '<path d="M12 3v18M5 7h14M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z"/>',
    out: '<path d="M7 17L17 7M9 7h8v8"/>', debt: '<path d="M4 7h16M4 12h16M4 17h10"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
    cool: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5"/>',
    basket: '<path d="M3 9h18l-2 11H5zM7 9l5-6 5 6M9 13v3M15 13v3"/>', fuel: '<rect x="4" y="3" width="10" height="17" rx="1.5"/><path d="M6 7h6M2 21h14M14 10h2a2 2 0 0 1 2 2v4a2 2 0 0 0 4 0V7l-3-3M19 4v5h3"/>',
    gift: '<rect x="3" y="9" width="18" height="12" rx="1.5"/><path d="M3 13h18M12 9v12M12 9c-2-4-6-4-6-1.5S10 9 12 9zM12 9c2-4 6-4 6-1.5S14 9 12 9z"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'
  };
  var icon = function (n, size) { return '<svg width="' + (size || 22) + '" height="' + (size || 22) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[n] || "") + "</svg>"; };

  // ---------- storage (IndexedDB, falling back to localStorage) ----------
  var store = {
    db: null, revision: 0,
    open: function () { return new Promise(function (res) { try { var r = indexedDB.open("budgie", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { store.db = r.result; res(); }; r.onerror = function () { res(); }; } catch (e) { res(); } }); },
    get: function (k) { return new Promise(function (res) { var fallback = LS.get("budgie.kv." + k, null), finish = function (value) { store.revision = Math.max(store.revision, +(value || {}).savedAt || 0); res(value); }; if (!store.db) return finish(fallback); try { var q = store.db.transaction("kv").objectStore("kv").get(k); q.onsuccess = function () { var value = q.result; finish(fallback && (!value || (+fallback.savedAt || 0) > (+value.savedAt || 0)) ? fallback : value || null); }; q.onerror = function () { finish(fallback); }; } catch (e) { finish(fallback); } }); },
    set: function (k, v) {
      if (wiped) return;
      if (k === "data") { store.revision = Math.max(Date.now(), store.revision + 1, (+v.savedAt || 0) + 1); v.savedAt = store.revision; }
      var stamp = +v.savedAt || 0, done = false, failed = function () { if (done) return; done = true; if (k === "data" && v !== S.data) return; var saved = LS.set("budgie.kv." + k, v); if (k === "data") { S.storageError = saved ? "" : "This phone could not save your changes. Keep Budgie open and sync now."; if (!saved) render(true); } };
      if (!store.db) { failed(); return; }
      try { var tx = store.db.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.onerror = tx.onabort = failed; tx.oncomplete = function () { if (done) return; done = true; if (k === "data" && v === S.data && (+v.savedAt || 0) <= stamp) S.storageError = ""; var old = LS.get("budgie.kv." + k, null); if (old && (+old.savedAt || 0) <= stamp) { try { localStorage.removeItem("budgie.kv." + k); } catch (e) {} } }; } catch (e) { failed(); }
    }
  };

  // ---------- state ----------
  var S = {
    cfg: LS.get("budgie.cfg", null),
    prefs: Object.assign({mode: "system", colour: "", special: "", easy: null, size: "normal", hide: false, demo: false}, LS.get("budgie.prefs", {})),
    data: {tables: {}, since: 0, me: "", summary: null, queue: []},
    demo: null, stack: [], view: {s: "today", p: {}},
    ui: {money: "month", monthOff: 0, calOff: 0, keys: "", add: {}, reveal: false, house: {}},
    syncing: false, lastError: "", lastSync: 0
  };
  var DB = null, last = {todo: [], coming: {}};
  var demoOn = function () { return !!S.prefs.demo; };
  var tables = function () { return demoOn() ? S.demo.tables : S.data.tables; };
  var me = function () { return demoOn() ? S.demo.me : S.data.me; };
  // worked out again once the date changes, so a phone left open overnight (or offline) isn't a day behind
  // (Budgie 2's plan goes by the balances, as its Pots does; the old layout's plan counts its own To do's payday moves)
  var db = function () { var t = todayIso(); if (!DB || DB.today !== t) { B.byBalance(LS.get("budgie.classic", false) !== true); DB = B.load(tables(), t); } return DB; };
  var dirty = function () { DB = null; };
  var savePrefs = function () { LS.set("budgie.prefs", S.prefs); };
  var persist = function () { if (!demoOn()) store.set("data", S.data); };
  // (with no argument it's you; an empty id, from partner() when no partner is linked, is nobody, never you)
  var person = function (id) { return B.person(db(), id === undefined || id === null ? me() : id); };
  var partner = function () { return B.partnerOf(db(), me()); };
  var potWord = function (plural) { var w = person().potWord || "pot"; return plural ? w + "s" : w; };

  // ---------- money display ----------
  var M = function (n) { return S.prefs.hide && !S.ui.reveal ? "£••••" : B.money(n); };
  // the engine's own sentences ("Pay Sophie £40.00") are covered too
  var MT = function (s) { return S.prefs.hide && !S.ui.reveal ? String(s === undefined || s === null ? "" : s).replace(/-?£\d[\d,]*(\.\d+)?/g, "£••••") : s; };
  var M0 = function (n) { var r = Math.round(+n || 0); return S.prefs.hide && !S.ui.reveal ? "£••••" : (r < 0 ? "−£" : "£") + Math.abs(r).toLocaleString("en-GB"); };

  // ---------- changes ----------
  function upsert(t, row) {
    var list = tables()[t] = tables()[t] || [], key = t === "meta" ? "key" : "id";
    var i = list.findIndex(function (r) { return r[key] === row[key]; });
    if (i >= 0) list[i] = Object.assign({}, list[i], row); else list.push(row);
  }
  function put(t, row, quiet) {
    // (what this phone last had of the row, and which fields this edit changes: if the row changed elsewhere since, only
    // those fields are written, so an old edit synced late never undoes a newer one or brings back a deleted row)
    var keyF = t === "meta" ? "key" : "id", was = (tables()[t] || []).filter(function (r) { return r[keyF] === row[keyF]; })[0], changed = [];
    if (was) Object.keys(row).forEach(function (k) { if (k !== "updated" && k !== "by" && k !== "_base" && k !== "_changed" && JSON.stringify(row[k]) !== JSON.stringify(was[k])) changed.push(k); });
    // (the sheet's own time for the row, as it last sent it: a row this phone has changed and not sent yet keeps the
    // sheet's time it was changed from, never this phone's clock, which may be ahead of the sheet's)
    var base = was ? (was._base !== undefined ? +was._base || 0 : +was.updated || 0) : 0;
    row = Object.assign({}, row, {updated: Date.now(), by: me()});
    row._base = base;   // (0 for a row the sheet hasn't seen yet: it's all this phone's)
    delete row._changed;
    // a budget that builds up over months keeps how many in its carry column (the engine reads the number back)
    if (t === "budgets" && row.carry === true && +row.carryMonths > 0) row.carry = +row.carryMonths;
    if (t === "budgets") delete row.carryMonths;
    // a setting, or a change to one date, has an id made from what it is: making it again after it was taken off
    // (Undo, or in the sheet) brings it back, rather than leaving it off on the phone and in the sheet
    if ((t === "settings" || t === "exceptions") && row.deleted === undefined) row.deleted = false;
    upsert(t, row);
    if (!demoOn()) { S.data.queue.push({op: "put", table: t, row: was ? Object.assign({}, row, {_base: base, _changed: changed}) : row}); persist(); syncSoon(); }
    dirty(); if (!quiet) render();
    return row;
  }
  function del(t, id, quiet, ifBankId) {
    upsert(t, {id: id, deleted: true, updated: Date.now()});
    if (!demoOn()) { var op = {op: "delete", table: t, id: id}; if (ifBankId) op.ifBankId = ifBankId; S.data.queue.push(op); persist(); syncSoon(); }
    dirty(); if (!quiet) render();
  }
  function setting(key, value) { var id = me() + ":" + key; put("settings", {id: id, person: me(), key: key, value: String(value)}, true); }
  function getSetting(key, d) { return B.setting(db(), me(), key, d); }
  function getSettingFor(p, key, d) { return B.setting(db(), p, key, d); }

  // ---------- sync ----------
  var syncTimer = null;
  function syncSoon() { clearTimeout(syncTimer); syncTimer = setTimeout(function () { sync(false); }, 400); }
  // (says whether anything changed: a row the phone didn't have, or one that's different now)
  function merge(rows, full) {
    var T = S.data.tables, changed = !!full;
    if (full) { T = S.data.tables = {}; }
    Object.keys(rows || {}).forEach(function (t) {
      T[t] = T[t] || [];
      rows[t].forEach(function (r) { var k = rowKey(t, r), i = T[t].findIndex(function (x) { return rowKey(t, x) === k; }); if (i >= 0) { if (!changed && JSON.stringify(T[t][i]) !== JSON.stringify(r)) changed = true; T[t][i] = r; } else { T[t].push(r); changed = true; } });
    });
    // changes still waiting to go up stay applied on top
    S.data.queue.forEach(function (op) {
      var list = T[op.table] = T[op.table] || [], id = op.op === "put" ? op.row.id : op.id, i = list.findIndex(function (x) { return x.id === id; });
      if (op.op === "put") { if (i >= 0) list[i] = Object.assign({}, list[i], op.row); else list.push(op.row); }
      else if (op.op === "delete" && i >= 0) list[i] = Object.assign({}, list[i], {deleted: true});
    });
    return changed;
  }
  // what one row is known by: its id (a setting typed into the sheet without one is known by whose it is and its key,
  // so two of them don't overwrite each other on the phone)
  function rowKey(t, r) { if (t === "meta") return "m:" + r.key; var id = r.id; return id === undefined || id === null || id === "" ? (t === "settings" ? "s:" + r.person + ":" + r.key : "") : "i:" + id; }
  function sheetIssues(j) { if (Array.isArray(j.sheetIssues) && j.sheetIssues.length) S.data.sheetIssues = j.sheetIssues.slice(0, 12); else delete S.data.sheetIssues; }
  function newer(a, b) { var x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
  // one request to the sheet. A phone signal that drops, or Google answering with a page of its own instead of Budgie's
  // answer (busy, or signed out), says so in plain words rather than the browser's own
  async function askSheet(body, signal) {
    var res;
    try { res = await fetch(S.cfg.u, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body), signal: signal}); }
    catch (e) { if (e && e.name === "AbortError") throw e; throw new Error("Couldn't reach your Google Sheet. Check your signal and try again."); }
    try { return await res.json(); } catch (e) { if (e && e.name === "AbortError") throw e; throw new Error("Your Google Sheet didn't answer properly (Google may be busy). Try again in a minute."); }
  }
  // what the sheet said no with, in plain words (a key that's been changed, after a lost phone, says what to do)
  function sheetSaid(j) { var e = String(j && j.error || ""); return /^(Wrong|No) app key$/.test(e) ? "This phone's connect link has stopped working, as a new one was made. Open the newest connect link from your Google Sheet." : e || "The sheet said no"; }
  async function sync(full) {
    if (demoOn() || !S.cfg) return;
    // one at a time: a full one asked for meanwhile (Full refresh, a new link) runs as soon as this one is done
    // (changes made meanwhile go up straight after a sync anyway)
    if (S.syncing) { if (full) S.syncAgain = true; return; }
    S.syncing = true; var syncStarted = Date.now(); renderTop();
    var cfgAt = S.cfg, dataAt = S.data;
    // a request that never answers (a phone signal that drops mid-way) mustn't leave Budgie "Syncing…" for good;
    // anything it carried is sent again next time, and the sheet only ever saves a change once
    var ctl = typeof AbortController === "function" ? new AbortController() : null, slow = ctl ? setTimeout(function () { ctl.abort(); }, 90000) : null;
    try {
      var ops = S.data.queue.slice(0, 40);
      var j = await askSheet({key: S.cfg.k, since: full ? 0 : S.data.since, full: !!full || !S.data.since, ops: ops}, ctl ? ctl.signal : undefined);
      if (S.cfg !== cfgAt || S.data !== dataAt) return; // disconnected or switched sheets while this was on its way
      if (!j.ok) { if (Array.isArray(j.sheetIssues)) { sheetIssues(j); persist(); } throw new Error(sheetSaid(j)); }
      // a change the sheet couldn't save for a passing reason (retry) goes back in the queue. It's only given up on once
      // it has failed a few times over several hours, so a Google hiccup (which can last a while, with a few things
      // logged during it) never loses anything; changes the sheet turned down are dropped (the sheet's copy comes back
      // in a full refresh) so they can't block the rest
      var tNow = Date.now();
      var again = [], rej = (j.rejected || []).filter(function (r) { var op = ops[r.i]; if (r.retry && op) { if (!r.notTried) { op.tries = (op.tries || 0) + 1; op.failedAt = op.failedAt || tNow; op.error = r.error || "Your sheet is busy"; } again.push(op); return false; } return true; });
      S.data.queue = again.concat(S.data.queue.slice(ops.length));
      // changes made on this phone before it was given a new link for the same person and sheet go up now
      if (S.data.carry) { var cr = S.data.carry; delete S.data.carry; if (cr.me === j.person) S.data.queue = S.data.queue.concat(cr.queue); else { S.ui.carryNote = cr.queue.length + " change" + (cr.queue.length === 1 ? "" : "s") + " made as " + (cr.name || cr.me) + " weren't sent, because this link is for someone else."; toast(S.ui.carryNote); } }
      if (rej.length) { S.lastRejected = rej.map(function (r) { return r.error || "A change was turned down"; }); toast(rej.length === 1 ? "The sheet turned down a change: " + S.lastRejected[0] : rej.length + " changes were turned down by the sheet"); }
      // (a sync that brought nothing new leaves the tables as they were, so the engine's figures are kept: working them
      // all out again after every minute's sync took a slow phone about a third of a second each time)
      var brought = merge(j.rows, j.full);
      S.data.since = rej.length && !j.full ? 0 : j.now; S.data.me = j.person; S.data.summary = j.partnerSummary;
      // (your bank's accounts not matched in Budgie, from the sheet's saved bank status, so Home can say so straight away)
      if (Array.isArray(j.bankLoose)) S.data.bankLoose = j.bankLoose; else delete S.data.bankLoose;
      // (what in the sheet needs putting right by hand, a row pasted in twice say: Home's Needs you says so)
      sheetIssues(j);
      S.newVersion = j.engine && newer(j.engine, B.VERSION) ? j.engine : null; // only when the sheet is ahead of this phone
      // when the sheet's code is updated, fetch everything once: it may now send things it didn't before (new tabs, say)
      var upgraded = !!(j.engine && S.data.serverEngine !== j.engine && !j.full); if (j.engine) S.data.serverEngine = j.engine;
      persist(); if (brought) dirty(); S.lastSync = Date.now(); S.lastSyncMs = S.lastSync - syncStarted; S.lastError = again.length ? "Your sheet couldn't save " + again.length + " change" + (again.length === 1 ? "" : "s") + " yet. They are kept on this phone and will be tried again." : "";
      applyPersonPrefs();
      if (!S.bankAsked || (S.bank && Date.now() - (+S.bank.at || 0) >= 300000)) { S.bankAsked = true; setTimeout(bankRefresh, 300); }
      // (what's waiting to be tried again waits for the next sync, a minute or the next change, rather than straight away)
      if (S.data.queue.length > again.length || ((rej.length || upgraded) && !j.full)) setTimeout(function () { sync((rej.length || upgraded) && !j.full); }, 60); // a full refresh puts back the sheet's copy of anything turned down
    } catch (e) { S.lastError = navigator.onLine === false ? "Offline: changes will sync when you're back online" : e && e.name === "AbortError" ? "Your sheet took too long to answer. Budgie will try again." : String(e && e.message || e); }
    finally {
      clearTimeout(slow); S.syncing = false; render(true);
      if (S.syncAgain) { S.syncAgain = false; setTimeout(function () { sync(true); }, 0); }
    }
  }

  // ---------- themes ----------
  function applyPersonPrefs() {
    if (demoOn() || !me()) return;
    var d = db(), s = d.set[me()] || {};
    // (the look follows the person to a new phone, or back after the app's storage was cleared: text size too)
    if (s["theme.mode"] && !S.prefs._local) { S.prefs.mode = s["theme.mode"]; S.prefs.colour = s["theme.colour"] || ""; S.prefs.special = s["theme.special"] || ""; if (/^(small|normal|large|larger)$/.test(s["theme.size"] || "")) S.prefs.size = s["theme.size"]; }
    if (S.prefs.easy === null && s.easy !== undefined) S.prefs.easy = /^true$/i.test(String(s.easy));
    applyTheme();
  }
  function applyTheme() {
    var col = S.prefs.colour || (me() === "sophie" || me() === "sam" ? "green" : "blue");
    var easy = S.prefs.easy === null ? (demoOn() ? me() === "sam" : false) : S.prefs.easy;
    TH.apply({mode: S.prefs.mode, colour: col, special: S.prefs.special, easy: easy, size: S.prefs.size});
  }
  var isEasy = function () { return document.body.classList.contains("easy"); };
  // Easy read writes every date in full, whichever screen wrote it: "Wed 23 Dec" reads "Wednesday 23 December",
  // "Dec 2026" reads "December 2026". Only date-shaped words change (a day before a number, a month next to one).
  var FULL_DAY = {Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday"};
  var FULL_MONTH = {Jan: "January", Feb: "February", Mar: "March", Apr: "April", Jun: "June", Jul: "July", Aug: "August", Sep: "September", Sept: "September", Oct: "October", Nov: "November", Dec: "December"};
  var EASY_DATE = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?= \d)|(\d )(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\b|\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)(?= \d{4}\b)/g;
  // It also reads a dot between two bits of a line ("Every 4 weeks · next Friday") as the comma it stands for.
  function easyDates(root) {
    if (!root || !isEasy()) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, t;
    while ((n = w.nextNode())) {
      t = n.nodeValue; if (!/(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec| \u00b7 )/.test(t)) continue;
      var u = t.replace(EASY_DATE, function (all, dd, pre, mm, my) { return dd ? FULL_DAY[dd] : mm ? pre + FULL_MONTH[mm] : FULL_MONTH[my]; }).replace(/ \u00b7 /g, ", ");
      if (u !== t) n.nodeValue = u;
    }
  }
  if (window.MutationObserver) new MutationObserver(function () { if (!isEasy()) return; ["top", "main", "sheets", "toast"].forEach(function (id) { easyDates(document.getElementById(id)); }); })
    .observe(document.documentElement, {childList: true, subtree: true, characterData: true});

  // ---------- navigation ----------
  // History: the phone's Back button walks back through screens and sheets. `depth` counts the history
  // entries Budgie has added above the first one, so Back never needs more presses than there are steps.
  // Budgie 2's tabs; the old layout (Today, Money, Add, partner, More) stays one switch away in More
  var CLASSIC = LS.get("budgie.classic", false) === true;
  var TABS = CLASSIC ? ["today", "money", "add", "partner", "more"] : ["today", "pots", "partner", "plan", "more"];
  var NAV = {depth: 0, sheet: false, ignore: 0};
  function histPush() { try { history.pushState({b: 1}, ""); NAV.depth++; } catch (e) {} }
  function histBack(n) { n = Math.min(n, NAV.depth); if (n <= 0) return; NAV.ignore++; NAV.depth -= n; try { history.go(-n); } catch (e) { NAV.ignore--; } }
  function go(s, p) {
    if (editGuard(function () { go(s, p); })) return;
    var hadSheet = NAV.sheet; $("#sheets").innerHTML = ""; NAV.sheet = false;
    if (TABS.indexOf(s) >= 0) {
      S.stack = [];
      if (s === "today") histBack(NAV.depth); else if (NAV.depth === 0) histPush(); else histBack(NAV.depth - 1);
    } else {
      S.stack.push(S.view);
      if (!hadSheet) histPush(); // the sheet's history entry becomes this screen's
    }
    S.view = {s: s, p: p || {}};
    render(); window.scrollTo(0, 0);
  }
  // one step back: closes a sheet, or goes back a screen (header Back button, or after saving)
  function back() { if (sheetOpen() || NAV.sheet) { closeSheet(); return; } leave(); }
  // closes any sheet and goes back a screen, in one step
  function leave() {
    if (editGuard(leave)) return;
    var n = 0;
    if (NAV.sheet) n++; $("#sheets").innerHTML = ""; NAV.sheet = false;
    if (S.stack.length) { S.view = S.stack.pop(); n++; } else if (S.view.s !== "today") { S.view = {s: "today", p: {}}; n++; }
    histBack(n); render(); window.scrollTo(0, 0);
  }
  window.addEventListener("popstate", function () {
    if (location.hash.indexOf("#connect=") >= 0) return;   // (a connect link opened on this page, not Back: see hashchange)
    if (NAV.ignore) { NAV.ignore--; return; }
    NAV.depth = Math.max(0, NAV.depth - 1);
    if (sheetOpen() || NAV.sheet) { $("#sheets").innerHTML = ""; NAV.sheet = false; return; }
    if (S.view.s === "edit" && editDirty()) { histPush(); editGuard(leave); }   // (the phone's Back, on a form with changes: ask first)
    else if (S.stack.length) { S.view = S.stack.pop(); render(); window.scrollTo(0, 0); }
    else if (S.view.s !== "today") { S.view = {s: "today", p: {}}; render(); window.scrollTo(0, 0); }
    else { try { history.back(); } catch (e) {} } // nothing left in Budgie: let the phone leave the app
  });
  // A form with changes that haven't been saved isn't lost to a tap on a tab, the Back button or the phone's Back:
  // Budgie asks first. (What the form held when it opened is kept, and compared with what it holds now.)
  function editSnap() {
    var m = $("#main"); if (!m) return "";
    return [].map.call(m.querySelectorAll("[data-f],[data-fm],[data-sh]"), function (el) { return (el.dataset.f || el.dataset.fm || el.dataset.sh) + "=" + (el.type === "checkbox" ? el.checked : el.value); }).join("|") + "|" + JSON.stringify(EDIT.items || []) + JSON.stringify(EDIT.removed || []);
  }
  function editDirty() { return S.view.s === "edit" && !EDIT.done && EDIT.snap !== undefined && editSnap() !== EDIT.snap; }
  function editGuard(then) {
    if (!editDirty()) return false;
    S.ui.leaveThen = then;
    openSheet('<h2>Leave without saving?</h2><p class="muted">Your changes here haven\'t been saved.</p><button type="button" class="btn wide" data-a="sheetclose">Keep changing it</button><button type="button" class="btn ghost wide" style="margin-top:10px" data-a="editleave">Leave without saving</button>');
    return true;
  }
  function leaveSaved() { EDIT.done = true; leave(); }
  document.addEventListener("keydown", function (e) {
    if (!sheetOpen()) return;
    if (e.key === "Escape") { e.preventDefault(); closeSheet(); return; }
    if (e.key !== "Tab") return;
    var dialog = $("#sheets .sheet"), controls = Array.prototype.slice.call(dialog.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')).filter(function (x) { return !x.disabled && x.tabIndex >= 0 && x.getClientRects().length; }), first = controls[0], last = controls[controls.length - 1];
    if (!first) { e.preventDefault(); dialog.focus(); }
    else if (!dialog.contains(document.activeElement) || e.shiftKey && document.activeElement === first) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // ---------- sheets and toasts ----------
  var sheetOpen = function () { return !!$("#sheets").firstChild; }, sheetReturnFocus = null;
  // explanations that are good to know but needn't always be on show: a small (i) beside a heading opens them
  var INFO = {
    outs: ["Payments out", "Everything that goes out in this pay period: bills, regular payments, loan repayments and the payments you've made. Paid means you ticked it or your bank showed it going out. Not seen means its day has gone and your bank hasn't shown it yet. Tap one to change it, tick it or put it right."],
    pace: ["Paced week by week", "Budgets like Food are paced week by week, so a big shop at the start of a week isn't counted as over."],
    between: ["How it's worked out", "Shared bills are split by your rules and settled by month. Split payments count straight away. Money lent between you is paid back as each loan says."],
    sheet: ["Where your pay goes", "This is your budget for one pay period, payday to payday: what comes in, the bills it pays, what you can spend and what you save. It's the same as your budget tab in the Google Sheet, worked out from the same rules. What's left over is carried into next month. If it says Short, more goes out than comes in."],
    bankmap: ["Which is which", "Tell Budgie which of its accounts each one is. Moves between them tick off your payday list by themselves."],
    modes: ["How budgets work", "Day to day builds up each day. Weekly is paced week by week, good for food shops. One-offs have no daily pace. Saving is moved on payday. Whatever is left gets what's left after everything else."],
    rate: ["Saving rate", "How much of what comes in each month is saved. Coming in is your pay and money paid to you, not money carried over from last month. Money put by for yearly bills isn't counted as saved. The month still going is the lighter bar."],
    carry: ["Unspent on payday", "Keep it: what you don't spend stays in this budget's pot for next month, up to one month's worth. Let it go: on payday it counts as already in the pot, so less is moved in and the same amount more goes to whatever is left. Build up (one-off budgets like Unplanned): what you don't spend keeps adding up, to the number of months you pick, so there's money there when something comes up."],
    changes: ["Changes coming", "A change counts from its date. Months before it keep what they had. Budgets are worked out a pay period at a time, so a change counts from the first pay period that is mostly after its date."],
    direct: ["Straight to this goal", "When this is on, one-off money into your bank (with no budget) and what your partner pays back to you show up in To do, to move into this goal's first account as soon as it lands. Payday then leaves that money out of what's left, so it's never counted twice. It starts from the day you turn it on."],
    pots: ["Where this comes from", "Budgie works out what should be in each one from your rules and what you've logged. Tap one if your bank app shows something different, and tell Budgie what it says."]
  };
  function infoBtn(k) { return '<button type="button" class="info" data-a="info" data-v="' + k + '" aria-label="' + esc(INFO[k][0]) + '">' + icon("info", 18) + "</button>"; }
  function openSheet(html) {
    if (!sheetOpen()) sheetReturnFocus = document.activeElement;
    var t = (html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1];
    $("#sheets").innerHTML = '<div class="sheet-bg" data-a="sheetbg"><div class="sheet" role="dialog" aria-modal="true" tabindex="-1"' + (t ? ' aria-label="' + esc(t.replace(/<[^>]+>/g, "")) + '"' : "") + ">" + html + "</div></div>";
    if (!NAV.sheet) { histPush(); NAV.sheet = true; }
    var f = $("#sheets").querySelector("input,select,button.btn") || $("#sheets .sheet"); setTimeout(function () { if(f.isConnected)f.focus({preventScroll: f.tagName === "BUTTON"}); }, 60);
  }
  // closing a sheet ourselves undoes the history entry it added, without going back a screen
  function closeSheet() { if (!sheetOpen() && !NAV.sheet) return; $("#sheets").innerHTML = ""; if (NAV.sheet) { NAV.sheet = false; histBack(1); } if(sheetReturnFocus&&sheetReturnFocus.isConnected)sheetReturnFocus.focus({preventScroll:true});sheetReturnFocus=null; }
  var toastTimer = null;
  function toast(msg, undo) {
    var el = $("#toast"); el.innerHTML = '<div class="toast"><span>' + esc(msg) + "</span>" + (undo ? '<button type="button" data-a="undo">Undo</button>' : "") + "</div>";
    S.ui.undo = undo || null; clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.innerHTML = ""; S.ui.undo = null; }, undo ? 6000 : 3000);
  }

  // ---------- small building blocks ----------
  var card = function (inner, cls) { return '<section class="card ' + (cls || "") + '">' + inner + "</section>"; };
  var bar = function (pct, mark, col) { return '<div class="bar wrap" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, pct)) + "%" + (col ? ";background:" + col : "") + '"></i>' + (mark !== undefined && mark !== null ? '<b style="left:calc(' + Math.min(100, mark) + '% - 1px)"></b>' : "") + "</div>"; };
  var dateBox = function (iso, k) { var p = B.nice(iso).split(" "); return '<span class="date' + (k ? " k-" + k : "") + '">' + esc(p[0]) + "<br>" + esc(p[1]) + "</span>"; };
  var chev = function () { return '<span class="chev">' + icon("chev", 18) + "</span>"; };
  var li = function (what, why, right, act, val) {
    var inner = '<span class="grow"><span class="what">' + what + "</span>" + (why ? '<span class="why">' + why + "</span>" : "") + "</span>" + (right || "");
    return act ? '<button type="button" class="li" data-a="' + act + '" data-v="' + esc(val || "") + '">' + inner + chev() + "</button>" : '<div class="li">' + inner + "</div>";
  };
  // A group of buttons is never ragged: each .fit group takes the first of these in which every label fits on one
  // line: all side by side; equal lines of three or two (only when they come out even); or one under another.
  // data-lead puts the first one on a line of its own, above the rest side by side or in even lines.
  function fitRows() {
    var groups = document.querySelectorAll(".fit");
    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi], kids = [].filter.call(g.children, function (k) { return k.getClientRects().length > 0; }), n = kids.length;
      if (!n || !g.getClientRects().length) continue;
      var gap = parseFloat(getComputedStyle(g).columnGap) || 0, lead = g.hasAttribute("data-lead") && n > 2, plans = [[n]];
      var even = function (m, k) { var r = []; for (var i = 0; i < m / k; i++) r.push(k); return r; };
      if (lead) plans.push([1, n - 1]);
      [3, 2].forEach(function (k) { if (k < n && n % k === 0) plans.push(even(n, k)); if (lead && k < n - 1 && (n - 1) % k === 0) plans.push([1].concat(even(n - 1, k))); });
      plans.push(even(n, 1));
      g.classList.remove("loose");
      for (var pi = 0; pi < plans.length; pi++) {
        var i = 0;
        plans[pi].forEach(function (c) { for (var j = 0; j < c; j++, i++) kids[i].style.flex = "0 0 calc((100% - " + (c - 1) * gap + "px) / " + c + " - .1px)"; });
        if (kids.every(roomFor)) break;
        if (pi === plans.length - 1) g.classList.add("loose"); // (one under another and still too long: it wraps)
      }
    }
  }
  // a label has room when it stays inside the button's padding (it may use a few pixels of it)
  function roomFor(k) {
    var cs = getComputedStyle(k), r = document.createRange(); r.selectNodeContents(k);
    return k.scrollWidth <= k.clientWidth && r.getBoundingClientRect().width <= k.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 4;
  }
  var fitSoon = 0;
  new MutationObserver(function () { fitRows(); }).observe(document.body, {childList: true, subtree: true});
  window.addEventListener("resize", function () { cancelAnimationFrame(fitSoon); fitSoon = requestAnimationFrame(fitRows); });
  try { document.fonts.ready.then(fitRows); document.fonts.addEventListener("loadingdone", fitRows); } catch (e) {}
  // a short name for tight places (the tab bar, a button): the first name
  var shortName = function (n) { return String(n || "").trim().split(/\s+/)[0]; };
  var num = function (n, cls) { return '<span class="num ' + (cls || "") + '">' + n + "</span>"; };
  var accOptions = function (sel, owner, kinds) {
    return B.accountsOf(db(), owner || me()).filter(function (a) { return !kinds || kinds.test(a.kind || "pot"); }).map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === sel ? " selected" : "") + ">" + esc(a.name) + "</option>"; }).join("");
  };
  function chart(vals, w, h, opts) {
    opts = opts || {};
    if (!vals.length) return "";
    var max = Math.max.apply(null, vals.concat(opts.extra || [])), min = Math.min.apply(null, vals.concat(opts.extra || []));
    if (max === min) { max += 1; min -= 1; }
    var y = function (v) { return 8 + (h - 16) * (1 - (v - min) / (max - min)); }, x = function (i, n) { return (i / Math.max(1, n - 1)) * w; };
    var line = function (vs) { return "M" + vs.map(function (v, i) { return x(i, vs.length).toFixed(1) + " " + y(v).toFixed(1); }).join(" L"); };
    var l = line(vals);
    return '<svg viewBox="0 0 ' + w + " " + h + '" width="100%" height="' + h + '" preserveAspectRatio="none" role="img" aria-label="' + esc(opts.label || "Chart") + '"><path d="' + l + " L" + w + " " + h + " L0 " + h + ' Z" fill="var(--soft)"/>' +
      (opts.second ? '<path d="' + line(opts.second) + '" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>' : "") +
      '<path d="' + l + '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
  }

  // ---------- header and nav ----------
  var TITLES = {
    today: function () { return ["Hi " + (person().name || ""), B.nice(todayIso()).replace(/^(\w+)/, function (d) { return {Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday"}[d] || d; })]; },
    money: function () { return ["Money", S.ui.money === "year" ? "Your plan for the year" : "Your plan, payday to payday"]; }, add: function () { return ["Add", "Log a payment or a bill"]; }, partner: function () { return [person(partner()).name || "Partner", partner() ? "How you're both doing" : "Sharing with a partner"]; },
    more: function () { return ["More", "All your money tools"]; }, payday: function () { return ["Payday", "Sort your pay"]; }, pots: function () { return [cap(potWord(true)), "What should be where"]; },
    bills: function () { return ["Bills", "Calendar and subscriptions"]; }, goals: function () { return ["Goals", "Saving for things"]; }, lisa: function () { return ["Lifetime ISA", "What's in it and the bonus"]; },
    house: function () { return ["House", "Deposit and mortgage"]; }, networth: function () { return ["Net worth", "Own minus owe"]; }, debts: function () { return ["Money owed", "Who owes what"]; },
    insights: function () { return ["Insights", "How your spending is going"]; }, gifts: function () { return ["Gifts", "Ideas and what you've bought"]; }, settings: function () { return ["Settings", person().name]; },
    checks: function () { return ["Things to check", fromTitle()]; },
    edit: function () { return [S.view.p.title || "Edit", fromTitle()]; }, list: function () { return [S.view.p.title || ({budgets:"Budgets",accounts:"Accounts",income:"Money coming in",splits:"Splits",transfers:"Regular payments"})[S.view.p.table] || "Rules", fromTitle()]; }, themes: function () { return ["Themes", "How Budgie looks"]; },
    pool: function () { return ["Bills month", fromTitle()]; },
    payments: function () { var d = db(), pp = S.view.p, b = pp.budget ? d.byId[pp.budget] : null, per = B.periodAt(d, me(), pp.start || todayIso()); return ["Payments", (b ? b.name.replace(/ \(what's left\)/, "") + " · " : "") + (isEasy() ? "Pay month from " + B.nice(per.start) : per.name)]; },   // (Easy read: a pay month by when it starts, so December's is never called January)
    emailset: function () { return ["Emails", "Settings"]; }, linked: function () { return ["Linked apps", "Settings"]; },
    bank: function () { return ["Bank connection", "Settings"]; }, review: function () { return ["New payments", "From " + bankName()]; },
    sharing: function () { return ["Partner and sharing", "What " + (person(partner()).name || "your partner") + " sees"]; }, sync: function () { return ["Google Sheet", "Sync and backup"]; }, importcsv: function () { return ["Import", "Bank statement"]; },
    connect: function () { return ["Budgie", "Connect your sheet"]; }, account: function () { return ["Your account", "Settings"]; }
  };
  // (the screen you came from, by its name: Home's own title is a greeting, so a screen opened from Home says "Home")
  function fromTitle() { var v = S.stack[S.stack.length - 1]; if (!v || v.s === S.view.s || !TITLES[v.s]) return "Settings"; if (v.s === "today") return CLASSIC ? "Today" : "Home"; try { return TITLES[v.s]()[0]; } catch (e) { return "Settings"; } }
  var cap = function (s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); };
  function renderTop() {
    var t = (TITLES[S.view.s] || TITLES.today)(), back = S.stack.length > 0;
    var status = demoOn() ? "Show and tell" : S.syncing ? "Syncing…" : S.data.queue.length ? S.data.queue.length + " change" + (S.data.queue.length > 1 ? "s" : "") + " waiting" : S.lastError ? "Not synced" : "";
    $("#top").innerHTML = (back ? '<button type="button" class="round" data-a="back" aria-label="Back">' + icon("back", 20) + "</button>" : "") +
      '<div class="t"><div class="sub">' + esc(t[1]) + (status ? ' · <span class="' + (S.lastError && !S.syncing ? "warn" : "") + '">' + esc(status) + "</span>" : "") + "</div><h1>" + esc(t[0]) + "</h1></div>" +
      (S.prefs.hide ? '<button type="button" class="round" data-a="reveal" aria-label="' + (S.ui.reveal ? "Hide amounts" : "Show amounts") + '" aria-pressed="' + S.ui.reveal + '">' + icon("eye", 20) + "</button>" : "") +
      (me() ? '<button type="button" class="round avatar" data-a="who" aria-label="Account">' + esc((person().name || "?").charAt(0)) + "</button>" : "");
  }
  function renderNav() {
    if (!me()) { $("#nav").innerHTML = ""; return; }
    var cur = S.view.s, inMore = TABS.indexOf(cur) < 0 || cur === "more";
    var b = function (s, label, ic, on) { return '<button type="button" data-a="tab" data-v="' + s + '"' + (on ? ' aria-current="page"' : "") + ">" + icon(ic, 24) + "<span>" + esc(label) + "</span></button>"; };
    if (CLASSIC) { $("#nav").innerHTML = '<div class="in">' + b("today", "Today", "home", cur === "today") + b("money", "Money", "chart", cur === "money") +
      '<button type="button" data-a="tab" data-v="add" aria-label="Add a payment"' + (cur === "add" ? ' aria-current="page"' : "") + '><span class="plus">' + icon("plus", 26) + "</span></button>" +
      b("partner", shortName(person(partner()).name) || "Partner", "people", cur === "partner") + b("more", "More", "grid", inMore && cur !== "today" && cur !== "money" && cur !== "add" && cur !== "partner") + "</div>"; return; }
    $("#nav").innerHTML = '<div class="in">' + b("today", "Home", "home", cur === "today") + b("pots", cap(potWord(true)), "basket", cur === "pots") +
      b("partner", shortName(person(partner()).name) || "Partner", "people", cur === "partner") + b("plan", "Plan", "cal", cur === "plan") + b("more", "More", "grid", inMore && TABS.indexOf(cur) < 0 || cur === "more") + "</div>";
  }
  // a background refresh (sync, coming back to the app) mustn't wipe a half-filled form or close the keyboard
  function formBusy() {
    if (S.view.s === "edit" || S.view.s === "importcsv") return true;
    var a = document.activeElement; return !!(a && $("#main").contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  }
  // ---------- the picture of Home shown while Budgie starts (boot.js) ----------
  // Taken away the moment Budgie draws anything itself. Saved a moment after Home is drawn (not in Show and tell, with
  // the fingerprint lock, or with hidden amounts shown for a moment), so the next opening can show it straight away.
  var snapUp = !!document.querySelector("#main[data-snap]"), snapTimer = null;
  function unsnap() {
    if (!snapUp) return; snapUp = false;
    ["top", "nav", "main"].forEach(function (id) { var el = document.getElementById(id); el.removeAttribute("inert"); el.removeAttribute("data-snap"); el.removeAttribute("aria-busy"); });
    [].forEach.call(document.querySelectorAll("style[data-snap]"), function (el) { el.remove(); });
  }
  function dropSnap() { clearTimeout(snapTimer); try { localStorage.removeItem("budgie.snap"); } catch (e) {} }
  function saveSnapSoon() {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(function () {
      if (S.view.s !== "today" || demoOn() || !me() || !S.cfg || lockOn() || LOCK.locked || (S.prefs.hide && S.ui.reveal) || !$("#main .n-status")) return;
      var styles = [].slice.call(document.querySelectorAll("head style")).slice(1).map(function (el) { return el.textContent; }), css = {list: styles};
      if (JSON.stringify(css) !== JSON.stringify(LS.get("budgie.snapcss", null))) LS.set("budgie.snapcss", css);
      LS.set("budgie.snap", {v: 1, day: todayIso(), me: me(), hidden: !!S.prefs.hide, root: document.documentElement.getAttribute("style") || "", body: document.body.className,
        top: $("#top").innerHTML, nav: $("#nav").innerHTML, main: $("#main").innerHTML});
    }, 1200);
  }
  function render(background) {
    unsnap();
    if (isOldHome()) { movedScreen(); return; }   // even after a sync while moving across: no app at the old address
    applyTheme();
    if (LOCK.locked) { $("#main").innerHTML = ""; $("#nav").innerHTML = ""; $("#top").innerHTML = ""; $("#sheets").innerHTML = ""; return; } // nothing on screen until it's you
    if (!me()) { S.view = {s: "connect", p: {}}; } else if (S.view.s === "connect") S.view = {s: "today", p: {}};
    renderTop(); renderNav();
    if (background && formBusy() && S.view.s !== "connect") return;
    if (S.view.s === "edit" && $("#main").querySelector("[data-f]")) readForm();
    // (and mustn't close a fold you've opened: the ones open stay open, found by their names)
    var opened = background ? [].map.call($("#main").querySelectorAll("details[open] > summary"), function (x) { return x.textContent; }) : [];
    var fn = SCREENS[S.view.s] || SCREENS.today, html = "";
    try { html = fn(S.view.p); } catch (e) { html = card('<h2>Something went wrong</h2><p class="muted small">' + esc(e && e.message) + '</p><button class="btn ghost sm" type="button" data-a="tab" data-v="today">Back to Today</button>'); console.error(e); }
    $("#main").innerHTML = ((S.newVersion || S.updateReady) && !demoOn() ? '<button type="button" class="banner li" data-a="reload" style="padding:10px 14px;border:0"><span class="grow"><span class="what">A new version of Budgie is ready</span><span class="why">Tap to update. It takes a second.</span></span></button>' : "") + (demoOn() ? '<button type="button" class="banner demo li" data-a="demoinfo" style="padding:10px 14px;border:0;color:var(--accent-ink)"><span class="grow"><span class="what">Show and tell is on</span><span class="why" style="color:inherit;opacity:.9">Made-up people and money. Tap to switch person or turn it off.</span></span></button>' : "") + (S.bankSyncing ? '<div class="banner small" role="status">' + esc(S.bankSyncing) + "</div>" : "") + html;
    if (opened.length) [].forEach.call($("#main").querySelectorAll("details > summary"), function (x) { if (opened.indexOf(x.textContent) >= 0) x.parentNode.open = true; });
    if (S.view.s === "edit" && EDIT.snap === undefined) EDIT.snap = editSnap();
    if (S.view.s === "today") saveSnapSoon();
    // the first time on this phone: a short walkthrough (it comes first; the things to check follow)
    if (false && S.view.s === "today" && !S.ui.tourShown && !sheetOpen() && S.lastSync && tourDue()) { S.ui.tourShown = true; setTimeout(function () { if (!sheetOpen() && S.view.s === "today" && tourDue()) { LS.set(tourKey(), true); S.ui.tourI = 0; tourSheet(); } else S.ui.tourShown = false; }, 500); }
    // once a day, until they're all confirmed, pop up the figures Budgie guessed (the old layout only: Budgie 2 never
    // opens on a list to check, its Home has one quiet line for them instead)
    if (CLASSIC && S.view.s === "today" && !S.ui.checkShown && !sheetOpen() && !tourDue() && S.lastSync && LS.get("budgie.checkSeen", "") !== todayIso() && checkList().length) {
      S.ui.checkShown = true; LS.set("budgie.checkSeen", todayIso()); setTimeout(function () { if (!sheetOpen() && S.view.s === "today") checksSheet(); }, 500);
    }
  }

  // ---------- screens ----------
  var SCREENS = {};

  SCREENS.connect = function () {
    return card('<h2 style="font-size:22px">Welcome to Budgie</h2><p class="muted">Budgie works from your own Google Sheet. Open the connect link from your sheet on this phone, or paste it here.</p>' +
      '<label class="f">Connect link<input id="connectLink" type="url" placeholder="https://budgie-money.github.io/#connect=…" autocomplete="off"></label>' +
      '<button type="button" class="btn wide" style="margin-top:12px" data-a="connect">Connect</button>' + (S.lastError ? '<p class="bad small">' + esc(S.lastError) + "</p>" : "")) +
      card('<h2>Just looking?</h2><p class="muted">Try Budgie with a made-up household. Nothing is saved.</p><button type="button" class="btn ghost wide" data-a="demo" data-v="on">Show me sample data</button>');
  };

  // ----- Today
  SCREENS.today = function () {
    var d = db(), p = me(), now = todayIso();
    // first run: nothing to work from yet, so say what to set up rather than invent a payday
    if (!d.income.some(function (x) { return x.person === p && (x.isPay === true || /^true$/i.test(String(x.isPay))); })) {
      var hasBud = d.budgets.some(function (b) { return b.person === p; });
      return card('<h2 style="font-size:20px">Let\'s set up Budgie</h2><p class="muted">Budgie works everything out from your pay, bills and budgets. Add these and Today fills itself in.</p><div class="list">' +
        li("1. Your pay", "How much and when it lands", "", "new", "income") + li("2. Your bills", "Rent, phone, subscriptions", "", "go", "bills") + li("3. Your budgets", hasBud ? "Done: change them any time" : "Food, fuel, fun and the rest", "", "go", "list:budgets") + "</div>");
    }
    // (once pay is set up, the Home screen is drawn by clarity.js; this is only the first-run card above)
    return "";
  };
  // ----- Walkthrough
  // Five short cards the first time someone opens Budgie on a phone (once per person per phone), and any time from More.
  // Each is one sentence and a small picture made from the same pieces the screens use.
  function tourKey() { return "budgie.tour." + me(); }
  function tourDue() { return !!me() && !demoOn() && !LS.get(tourKey(), false); }
  function tourCards() {
    var q = partner(), qn = q ? shortName(person(q).name) : "", col = q === "sophie" || q === "sam" ? "#2F7D6D" : "#2E5E8C";
    var cards = [
      {t: "Today", s: "See what you can spend today, and a short list of what to do.",
        m: '<div class="hero card" style="margin:0"><div class="small" style="opacity:.92">You can spend today</div><div class="big">£24.50</div><div class="small" style="opacity:.92">Payday in 9 days</div></div>'},
      {t: "To do", s: "Tick things off as you do them, and Budgie keeps everything in step.",
        m: '<div class="card" style="margin:0"><div class="list"><div class="li"><input type="checkbox" class="tick" tabindex="-1" disabled><span class="grow"><span class="what">Move £120 to your Bills pot</span></span></div><div class="li"><input type="checkbox" class="tick" tabindex="-1" checked disabled><span class="grow"><span class="what">Pay the water bill</span></span></div></div></div>'},
      {t: "Money", s: "See your pay period: what comes in, what goes out and what's left.",
        m: '<div class="card" style="margin:0"><div class="mstrip"><div class="mc"><div class="n">Money in</div><div class="v">£2,000</div></div><div class="mc"><div class="n">Going out</div><div class="v">£1,700</div></div><div class="mc"><div class="n">Left over</div><div class="v">£300</div></div></div>' + kindBar({in: 2000, bill: 900, spend: 600, save: 200}, "big") + "</div>"}
    ];
    if (q) cards.push({t: qn, s: "See how " + qn + " is getting on, and what you owe each other.",
      m: '<div class="card" style="margin:0"><div style="display:flex;gap:12px;align-items:center"><span class="round avatar" style="background:' + col + ';color:#fff;width:40px;height:40px;border-radius:20px">' + esc((person(q).name || "?").charAt(0)) + '</span><div class="grow"><div style="font-weight:800">' + esc(qn) + ' is on track</div><div class="small muted">All square on shared bills</div></div></div></div>'});
    cards.push({t: "Goals", s: "Watch your goals grow, and see the date you're on course for.",
      m: '<div class="card" style="margin:0"><div class="row"><span class="what">Holiday</span><span class="num">60%</span></div><div style="margin:8px 0 6px">' + bar(60, null, "var(--k-save)") + '</div><div class="small muted">On course for Jun 2027</div></div>'});
    return cards;
  }
  function tourSheet() {
    var cs = tourCards(), i = Math.max(0, Math.min(cs.length - 1, S.ui.tourI || 0)), c = cs[i], last = i === cs.length - 1;
    var dots = cs.map(function (x, k) { return "<i" + (k === i ? ' class="on"' : "") + "></i>"; }).join("");
    openSheet("<h2>" + esc(c.t) + '</h2><div class="tourmock" aria-hidden="true">' + (c.show ? c.m.replace(/<button\b[^>]*>([\s\S]*?)<\/button>/g, '<div class="what">$1</div>') : c.m) + '</div><p class="tourtxt">' + esc(c.s) + '</p>' + (c.show ? '<button type="button" class="btn ghost wide" data-a="extourShow" data-v="' + esc(c.show) + '">Show me</button>' : '') + '<div class="dots" role="img" aria-label="Step ' + (i + 1) + " of " + cs.length + '">' + dots + "</div>" +
      (last ? '<button type="button" class="btn wide" data-a="tourskip">Got it</button>' : '<div class="two fit"><button type="button" class="btn ghost" data-a="tourskip">Skip</button><button type="button" class="btn" data-a="tournext">Next</button></div>'));
  }
  // how "You can spend today" is worked out, from the same figures: cash in the accounts the budgets spend from, what's
  // still to go out before payday, and the days left. The lower of what the cash allows and what the budgets allow.
  function heroSheet() {
    var d = db(), p = me(), t = B.today(d, p, todayIso());
    var r = function (what, why, v, cls) { return '<div class="li"><span class="grow"><span class="what">' + what + "</span>" + (why ? '<span class="why">' + why + "</span>" : "") + "</span>" + num(v, cls) + "</div>"; };
    var days = t.allowanceDays + (t.allowanceDays === 1 ? " day" : " days");
    openSheet("<h2>You can spend today</h2>" + '<div class="list" style="margin-top:6px">' +
      r("Cash available", "In the accounts your budgets spend from", M(t.cash)) +
      r("Still needed before payday", "Bills and payments due, and money put by", M(t.needed)) +
      r("Free to spend", "Allowance set on " + B.nice(t.allowanceFrom), M(t.cashFree)) +
      r("Your cash allows", "A day, using " + days + " from the last change", M(t.cashDay)) +
      r("Your budgets allow", "A day, from what's left in each", M(t.budgetDay)) +
      r("You can spend today", "The lower of the two", M(t.safe), "good") + '</div><div class="two fit" style="margin-top:12px"><button type="button" class="btn ghost" data-a="go" data-v="pots">Where it is</button><button type="button" class="btn" data-a="sheetclose">Got it</button></div>');
  }
  // "food, fuel and fun", but "food, fuel, fun and spending" when the last one already has an "and" in it
  function joinWords(a) { if (a.length < 2) return a.join(""); var last = a[a.length - 1]; return a.slice(0, -1).join(", ") + (/ and /.test(last) ? ", " : " and ") + last; }
  // what a payment or money in is called: what you wrote, else what it was for
  function txName(d, x) { var b = d.byId[x.budget]; return x.note || (b ? budName(b) : +x.amount < 0 ? "Money in" : "Payment"); }
  // money in (a sale, a refund) is a payment of less than nothing
  function txAmount(x) { return +x.amount < 0 ? num("+" + M(-x.amount), "good") : num(M(x.amount)); }
  // your latest payments and money in, logged by you or from the bank, newest first; tap one to check it or change it
  function recentCard() {
    var d = db(), p = me(), list = d.transactions.filter(function (x) { return x.person === p; })
      .sort(function (a, c) { return a.date < c.date ? 1 : a.date > c.date ? -1 : (+c.updated || 0) - (+a.updated || 0); }).slice(0, 10);
    var rows = list.map(function (x) {
      var b = d.byId[x.budget], inn = +x.amount < 0;
      return '<button type="button" class="li" data-a="payedit1" data-v="' + esc(x.id) + '">' + dateBox(x.date, inn ? "in" : "") + '<span class="grow"><span class="what">' + esc(txName(d, x)) + '</span><span class="why">' +
        esc((x.note && b ? budName(b) + " · " : "") + (inn ? "Into " : "") + B.accName(d, x.account || B.mainOf(d, p))) + "</span></span>" + txAmount(x) + "</button>";
    }).join("");
    return card('<div class="row"><h2>Recent</h2>' + (rows ? '<button type="button" class="linkbtn" data-a="payments" data-v="' + todayIso() + '|">See all</button>' : "") + "</div>" + (rows ? '<div class="list">' + rows + "</div>" : '<p class="muted">Nothing logged yet. Tap + to log a payment.</p>'));
  }
  // whose is it: only the person a row belongs to can change it (loans and splits belong to both of you)
  function canEditRow(table, r) {
    if (!r) return false;
    if (table === "loans" || table === "splits") return true;
    if (table === "transfers") return r.from === me();
    if (table === "accounts") return r.owner === me();
    if (table === "goals") return String(r.owners || "").split(/[,\s]+/).indexOf(me()) >= 0;
    return r.person === me();
  }
  function canEditItem(c) { var it = db().byId[c.item]; if (!it) return false; if (c.table === "loans") return true; return it.person === me() || it.from === me(); }

  // ----- Money (month / year)
  // The plan for one pay period, payday to payday (the same as the budget tab in the Google Sheet), by kind of money:
  // what's coming in, the bills it pays, what you can spend and what's saved. Each kind has its own colour (themes.js),
  // the same wherever it shows. Money put by for a yearly bill is bills money; a top-up of the pot that covers going
  // over is saving. What comes in always equals what goes out plus what's left over (or short).
  var KINDS = {in: "pay", bill: "cal", spend: "basket", save: "pot"};
  var kchip = function (k) { return '<span class="kchip k-' + k + '" aria-hidden="true">' + icon(KINDS[k], 18) + "</span>"; };
  // (the kinds, and what's new money in, are the engine's: the budget tab in the sheet sorts them the same way)
  function sortPlan(lines) {
    var g = {in: [], bill: [], spend: [], save: []};
    lines.forEach(function (l) { var k = B.kindOf(l); if (g[k]) g[k].push(l); });
    return {lines: g, tot: B.kinds(lines)};
  }
  // a bar of what goes where: bills, spending and saving, out of what comes in (or out of what goes out, when it's more)
  function kindBar(t, cls) {
    var base = Math.max(t.in, t.bill + t.spend + t.save, 0.01), seg = function (k) { return t[k] > 0.004 ? '<i class="k-' + k + '" style="width:' + (t[k] / base * 100).toFixed(2) + '%;background:var(--kc)"></i>' : ""; };
    return '<div class="split2 ' + (cls || "") + '" aria-hidden="true">' + seg("bill") + seg("spend") + seg("save") + "</div>";
  }
  SCREENS.money = function () {
    var d = db(), p = me(), now = todayIso(), html = '<div class="seg" role="group" aria-label="View"><button type="button" data-a="moneyview" data-v="month" aria-pressed="' + (S.ui.money === "month") + '">Month</button><button type="button" data-a="moneyview" data-v="year" aria-pressed="' + (S.ui.money === "year") + '">Year</button></div>';
    if (S.ui.money === "year") return html + yearView(d, p, now);
    var per = B.periodAt(d, p, now), st = B.startOf(d, p);
    for (var i = 0; i < Math.abs(S.ui.monthOff); i++) per = S.ui.monthOff > 0 ? B.nextPeriod(d, p, per) : B.prevPeriod(d, p, per);
    var mv = B.monthView(d, p, per), pl = mv.plan, g = sortPlan(mv.lines), t = g.tot, end = B.addDays(per.next, -1);
    // the first month is short (it starts when you started Budgie): the dates say so
    var dates = per.opening ? "Started " + B.nice(st > per.start ? st : per.start) + " · ends " + B.nice(end) : B.nice(per.start) + " to " + B.nice(end);
    html += '<div class="row" style="margin:14px 0 0;align-items:center"><button type="button" class="round" data-a="month" data-v="-1" aria-label="Earlier month">' + icon("back", 18) + '</button><div style="text-align:center"><div style="font-weight:800">' + esc(per.name) + infoBtn("sheet") + '</div><div class="small muted">' + esc(dates) + '</div></div><button type="button" class="round" data-a="month" data-v="1" aria-label="Later month" style="transform:scaleX(-1)">' + icon("back", 18) + "</button></div>";
    // at a glance: what comes in, what goes out, and what's left (or short), then how the going out splits
    var cell = function (label, v, cls) { return '<div class="mc"><div class="n">' + label + '</div><div class="v' + (cls ? " " + cls : "") + '">' + M0(v) + "</div></div>"; };
    // "whatever is left" going into savings (a Cash ISA, say) is what's left over, not part of what goes out: the strip
    // shows it as that, so it's never just £0 because the plan put everything somewhere
    var remL = (pl.remainderBudget && pl.remainder > 0.004) ? mv.lines.filter(function (l) { return l.remainder && l.kind === "save"; })[0] : null, rem = remL ? B.round(pl.remainder) : 0;
    var goes = B.round(t.bill + t.spend + t.save - rem), short = pl.shortfall > 0.004;
    var key = function (k, label) { return '<div class="k-' + k + '"><span class="kdot"></span><span>' + label + "<b>" + M0(t[k]) + "</b></span></div>"; };
    html += card('<div class="mstrip" role="group" aria-label="This pay period">' + cell("Money in", t.in) + cell("Going out", goes) + (short ? cell("Short", pl.shortfall, "bad") : cell(rem ? "Left to save" : "Left over", rem || Math.max(0, t.left))) + "</div>" + kindBar(t, "big") +
      '<div class="legend3">' + key("bill", "Bills") + key("spend", "Spending") + key("save", "Saving") + "</div>");
    var row = function (l) {
      var right = num(M(l.amount)), why = "", tbl = l.kind === "in" ? (l.id === "opening" ? "" : (d.byId[l.id] && d.income.indexOf(d.byId[l.id]) >= 0 ? "income" : "transfers")) : l.kind === "bill" ? (l.transfer ? "transfers" : l.loan ? "loans" : "bills") : l.kind === "topup" || l.setAside ? "" : "budgets", name = l.name;
      if (l.kind === "spend" && l.spent !== undefined) {
        var left = B.round(l.avail - l.spent); name = budName(l);
        why = M(l.spent) + " spent · " + (left < -0.004 ? '<span class="bad">' + M(-left) + " over</span>" : M(left) + " left") + bar(l.avail ? l.spent / l.avail * 100 : (l.spent > 0 ? 100 : 0), null, "var(--k-spend)");
      }
      else if (l.id === "opening") { name = "What you started with"; why = "In your account and " + esc(potWord(true)) + " on " + esc(B.nice(l.date)); }
      else if (l.pool && d.byId[l.id] && B.poolMonthAt(d, d.byId[l.id], l.sched || l.date)) {
        // an estimate the real bills count against: how far its bills month has got
        var pm = B.poolMonthAt(d, d.byId[l.id], l.sched || l.date);
        return li(esc(name), (pm.closed ? "Came to " + M(pm.actual) : M(pm.actual) + " paid so far") + bar(pm.estimate > 0 ? pm.actual / pm.estimate * 100 : 100, null, "var(--k-bill)"), right, "pool", l.id + "|" + pm.start);
      }
      else if (l.date) why = esc(B.nice(l.date)) + (l.actual ? " · actual" : "");
      else if (l.setAside && l.due) why = "Due " + esc(B.nice(l.due));
      else if (l.kind === "topup") why = "Puts back what covered going over budget";
      else if (l.catchup) why = "It ended last month short";
      else if (l.remainder && l.amount < 0.005) why = per.opening ? "Starts on payday" : "Nothing left over this month";
      if (l.kind === "spend" && l.id && d.byId[l.id]) return li(esc(name), why, right, "payments", per.start + "|" + l.id);
      return tbl && l.id && d.byId[l.id] && canEditRow(tbl, d.byId[l.id]) ? li(esc(name), why, right, "edit", tbl + ":" + l.id) : li(esc(name), why, right);
    };
    var sec = function (k, title, extra) {
      var ls = g.lines[k]; if (!ls.length && !extra) return "";
      return card('<div class="row" style="align-items:center"><span class="khead">' + kchip(k) + "<h2>" + title + "</h2></span>" + num(M(t[k])) + '</div><div class="list" style="margin-top:6px">' + ls.map(row).join("") + (extra || "") + "</div>");
    };
    // what's budgeted for spending, and what's put by for yearly bills, sit with the payments out (they're money going out too)
    var spendLs = g.lines.spend, putBy = g.lines.bill.filter(function (l) { return l.setAside; }), sub = function (title, tot, ls) { return ls.length ? '<div class="ghead"><span>' + title + "</span>" + num(M(tot)) + '</div><div class="list">' + ls.map(row).join("") + "</div>" : ""; };
    var extra = sub("Budgets", t.spend, spendLs) + sub("Put by for yearly bills", B.round(putBy.reduce(function (a, l) { return a + l.amount; }, 0)), putBy);
    html += sec("in", "Coming in") + outCard(d, p, per, now, extra) + potsCard(d, p, per, g, now) + goalsCard(d, p, now);
    return html;
  };
  // Payments out: everything that goes out in the pay period shown (bills, regular payments, loan repayments due and the
  // payments made, logged or from the bank) in one list to sort by date, amount or pot. Each says where it stands, and a tap
  // opens the same sheet as anywhere else for it, to change it, tick it paid or put it right.
  var OUT_WORD = {paid: "Paid", due: "Due", skipped: "Skipped"};
  var OUT_CAT = {home: "Home", subscription: "Subscription", phone: "Phone", car: "Car", health: "Health", work: "Work and fees", insurance: "Insurance", other: "Other"};
  function outSortGet() { var v = LS.get("budgie.outSort", "date"); return v === "amount" || v === "pot" ? v : "date"; }
  function bankSeen() { return (tables().transactions || []).some(function (x) { return x.person === me() && !x.deleted && isBankTx(x); }); }
  function outCard(d, p, per, now, extra) {
    var rows = B.outgoings(d, p, per, now), sort = outSortGet(), seen = bankSeen(), tot = 0;
    last.out = {};
    rows.forEach(function (r) {
      last.out[r.id] = r;
      if (r.kind === "payment") { var b = d.byId[r.budget]; r.name = r.note || (b ? budName(b) : "Payment"); r.cat = b && r.name !== budName(b) ? budName(b) : (b ? "" : "No budget yet"); }
      else r.cat = r.kind === "bill" ? (OUT_CAT[String(r.category).toLowerCase()] || "Bill") : r.kind === "transfer" ? "Regular payment" : "Loan · " + r.category;
      if (r.status !== "skipped") tot += r.amount;
    });
    var one = function (r, grouped) {
      var word = r.status === "late" ? (seen ? "Not seen" : "Late") : OUT_WORD[r.status];
      var why = r.pool ? (r.pool.closed ? "Came to " + M(r.pool.actual) : M(r.pool.actual) + " paid so far") : esc([grouped ? "" : B.accName(d, r.account), r.cat].filter(Boolean).join(" · "));
      return '<button type="button" class="li outrow" data-a="outrow" data-v="' + esc(r.id) + '">' + dateBox(r.date) + '<span class="grow"><span class="what' + (r.status === "skipped" ? " skipped" : "") + '">' + esc(r.name) + "</span>" + (why ? '<span class="why">' + why + "</span>" : "") + '</span><span class="rt">' +
        num(M(r.amount), r.status === "skipped" ? "skipped" : "") + '<span class="st ' + r.status + '">' + word + "</span></span></button>";
    };
    var byDate = function (a, c) { return a.date < c.date ? -1 : a.date > c.date ? 1 : a.name < c.name ? -1 : a.name > c.name ? 1 : 0; };
    var body = "";
    if (!rows.length) body = '<p class="empty" style="padding:18px 0 8px">Nothing goes out this month.</p>';
    else if (sort === "pot") {
      var order = B.accountsOf(d, p).map(function (a) { return a.id; }), groups = {}, ids = [];
      rows.forEach(function (r) { if (!groups[r.account]) { groups[r.account] = []; ids.push(r.account); } groups[r.account].push(r); });
      ids.sort(function (a, c) { var x = order.indexOf(a), y = order.indexOf(c); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); });
      body = ids.map(function (id) {
        var gs = groups[id].sort(byDate), sub = 0; gs.forEach(function (r) { if (r.status !== "skipped") sub += r.amount; });
        return '<div class="ghead"><span>' + esc(B.accName(d, id)) + "</span>" + num(M(B.round(sub))) + '</div><div class="list">' + gs.map(function (r) { return one(r, true); }).join("") + "</div>";
      }).join("");
    } else body = '<div class="list">' + rows.sort(sort === "amount" ? function (a, c) { return c.amount - a.amount || byDate(a, c); } : byDate).map(function (r) { return one(r, false); }).join("") + "</div>";
    var seg = function (v, label) { return '<button type="button" data-a="outsort" data-v="' + v + '" aria-pressed="' + (sort === v) + '">' + label + "</button>"; };
    return card('<div class="row" style="align-items:center"><span class="khead"><span class="kchip k-bill" aria-hidden="true">' + icon("out", 18) + "</span><h2>Payments out" + infoBtn("outs") + "</h2></span>" + num(M(B.round(tot))) + "</div>" +
      (rows.length ? '<div class="seg" role="group" aria-label="Sort payments out" style="margin-top:10px">' + seg("date", "Date") + seg("amount", "Amount") + seg("pot", cap(potWord())) + "</div>" : "") + body + (extra || ""));
  }
  // Pots: each account and pot with what's in it, where Budgie says it should be once the To do is done (this pay period),
  // what goes in this month, and an Update for when the bank's or provider's app says something different
  function potsCard(d, p, per, g, now) {
    var cur = per.start <= now && now < per.next, date = per.next <= now ? B.addDays(per.next, -1) : now, bal = B.balances(d, date), into = {};
    g.lines.save.forEach(function (l) { var a = l.account || B.mainOf(d, p); into[a] = (into[a] || 0) + l.amount; });
    var pots = cur ? B.pots(d, p, now) : [], byPot = {}; pots.forEach(function (x) { byPot[x.id] = x; });
    var accs = B.accountsOf(d, p).filter(function (a) { return byPot[a.id] || /saving|isa|lisa|pension/.test(a.kind || "") || into[a.id] !== undefined; });
    if (!accs.length) return "";
    var tot = 0, nextPl = null;
    var rows = accs.map(function (a) {
      var v = bal[a.id] || 0, x = byPot[a.id];
      if (a.kind === "lisa" && date === now) { var Mo = lisaModel(a); if (Mo.value) v = Mo.value(now); }
      tot += v;
      var inn = B.round(into[a.id] || 0), bits = [], rl = g.lines.save.filter(function (l) { return l.remainder && l.account === a.id; })[0];
      if (a.purpose) bits.push(esc(a.purpose));
      if (x && x.fallback) bits.push("covers going over");
      if (x && Math.abs(x.pending) > 0.004) bits.push('<span class="' + (x.pending > 0 ? "warn" : "muted") + '">Should be ' + M(x.should) + "</span>");
      if (inn > 0.004) bits.push("+" + M(inn) + " this month");
      else if (rl && per.opening) { nextPl = nextPl || B.planFor(d, p, B.nextPeriod(d, p, per)); var nl = nextPl.lines.filter(function (y) { return y.remainder; })[0]; bits.push("Starts on payday" + (nl && nl.amount > 0.004 ? ": " + M(nl.amount) : "")); }
      else if (rl) bits.push("Nothing left over for it this month");
      else if (!x) { var lv = d.valuations.filter(function (y) { return y.account === a.id && y.date <= date; }).map(function (y) { return y.date; }).sort().pop(); if (lv) bits.push("Checked " + esc(B.nice(lv))); }
      return '<div class="li"><span class="grow"><span class="what">' + esc(a.name) + "</span>" + (bits.length ? '<span class="why">' + bits.join(" · ") + "</span>" : "") + '</span><span class="valup">' + num(M(v)) + '<button type="button" class="linkbtn" data-a="potcheck" data-v="' + esc(a.id) + '" aria-label="Update ' + esc(a.name) + '">Update</button></span></div>';
    }).join("");
    return card('<div class="row" style="align-items:center"><span class="khead">' + kchip("save") + "<h2>" + esc(cap(potWord(true))) + infoBtn("pots") + "</h2></span>" + num(M(tot)) + '</div><div class="list" style="margin-top:6px">' + rows + "</div>");
  }
  // Goals: how far each has got, and the date it's on course for; tap one to open it
  function goalsCard(d, p, now) {
    var gs = B.goals(d, p, now); if (!gs.length) return "";
    var rows = gs.map(function (g) {
      var pr = B.goalProgress(d, p, g.id, now), sub = pr && pr.reached ? "Reached" : pr && pr.eta ? "On course for " + monthYear(pr.eta) : g.due ? "By " + monthYear(String(g.due).slice(0, 10)) : "";
      return '<button type="button" class="li" style="display:block" data-a="edit" data-v="goals:' + esc(g.id) + '"><div class="row" style="flex-wrap:wrap;row-gap:2px"><span class="what">' + esc(g.name) + "</span>" + num(M0(g.saved) + " of " + M0(g.target)) + '</div><div style="margin-top:6px">' + bar(g.pct, null, "var(--k-save)") + "</div>" + (sub ? '<div class="small muted" style="margin-top:4px">' + esc(sub) + "</div>" : "") + "</button>";
    }).join("");
    return card('<div class="row" style="align-items:center"><span class="khead">' + kchip("save") + "<h2>Goals</h2></span>" + '<button type="button" class="linkbtn" data-a="go" data-v="goals">See all</button></div><div class="list" style="margin-top:6px">' + rows + "</div>");
  }
  function yearView(d, p, now) {
    var ys = B.year(d, p, now).map(function (y) { return Object.assign({k: B.kinds(B.planFor(d, p, y.period).lines)}, y); }), cur = 0;
    ys.forEach(function (y, i) { if (y.current) cur = i; });
    var max = Math.max.apply(null, ys.map(function (y) { return y.k.save; }).concat([1])), totSave = 0, totIn = 0, totSpent = 0;
    ys.forEach(function (y) { totSave += y.saved; totIn += y.fresh; totSpent += y.past || y.current ? y.spent : 0; });
    var bars = ys.map(function (y) { return '<div title="' + esc(y.period.name + ": " + M(y.k.save)) + '"><i class="' + (y.past ? "" : "plan") + '" style="height:' + Math.max(2, Math.round(y.k.save / max * 110)) + 'px"></i><span>' + esc(y.period.name.slice(0, 1)) + "</span></div>"; }).join("");
    var key = function (k, label) { return '<span class="k-' + k + '" style="display:inline-flex;align-items:center;gap:5px"><span class="kdot"></span>' + label + "</span>"; };
    return card('<div class="row" style="align-items:center"><span class="khead">' + kchip("save") + "<h2>Saved each month</h2></span>" + num(M0(totSave)) + '</div><div class="bars k-save">' + bars + '</div><p class="tiny muted" style="margin:8px 0 0">Lighter bars are still to come.</p>') +
      card('<h2>Over these 12 months</h2><div class="list" style="margin-top:6px">' + li("Coming in", "Pay and money paid to you", num(M0(totIn))) + li("Saved", totIn ? Math.round(totSave / totIn * 100) + "% of what comes in" : "", num(M0(totSave))) + li("Spent so far (day to day)", "", num(M0(totSpent))) + "</div>") +
      card('<div class="row"><h2>Month by month</h2></div><div class="chart-key" style="margin-top:4px">' + key("bill", "Bills") + key("spend", "Spending") + key("save", "Saved") + '</div><div class="list" style="margin-top:4px">' + ys.map(function (y, i) {
        return '<button type="button" class="li" style="display:block" data-a="moneyjump" data-v="' + (i - cur) + '"><span class="row" style="align-items:center"><span class="what">' + esc(y.period.name) + "</span><span style=\"display:flex;align-items:center;gap:6px\">" + num(M0(y.k.save)) + chev() + '</span></span><span style="display:block;margin-top:6px">' + kindBar(y.k) + "</span></button>";
      }).join("") + "</div>");
  }

  // ----- Add
  // Logging a payment should take a few seconds: type the amount, tap what it was for, log it. Everything else
  // (where it came from, the date, splitting, a note) is worked out and shown as one line you only touch if it's wrong.
  var BUD_ICON = [[/food|grocer|shop/i, "basket"], [/fuel|petrol|car|travel|train|bus/i, "car"], [/fun|spend|entertain|treat|going out/i, "spark"], [/house|home/i, "house"], [/gift|birthday|christmas/i, "gift"], [/health|gym|beauty/i, "heart"], [/eat|takeaway|lunch|coffee/i, "cup"]];
  ICON.basket = '<path d="M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z"/><path d="M8.5 9l3.5-5 3.5 5"/>';
  ICON.car = '<path d="M3 15v-3l2-5h9l4 5h2a1 1 0 0 1 1 1v2h-2"/><path d="M8 15h7"/><circle cx="6" cy="16" r="2"/><circle cx="17" cy="16" r="2"/><path d="M5.5 12h12"/>';
  ICON.heart = '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>';
  ICON.cup = '<path d="M5 8h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h2a2 2 0 0 1 0 4h-2"/>';
  ICON.tag = '<path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8" cy="8" r="1.5"/>';
  function budIcon(name) { var m = BUD_ICON.filter(function (x) { return x[0].test(name); })[0]; return m ? m[1] : "tag"; }
  var budName = function (b) { return String(b.name || "").replace(/ \(what's left\)/, ""); };
  // the budgets you use most come first; the rest are one tap away
  function addBudgets(date) {
    var d = db(), p = me(), buds = spendBudgets(date), since = B.addDays(todayIso(), -90), use = {};
    d.transactions.forEach(function (x) { if (x.person === p && x.date >= since && x.budget) use[x.budget] = (use[x.budget] || 0) + 1; });
    return buds.map(function (b, i) { return {b: b, i: i, n: use[b.id] || 0}; }).sort(function (x, y) { return y.n - x.n || x.i - y.i; }).map(function (x) { return x.b; });
  }
  // where a payment for this budget usually comes from, and whether it's usually split
  function addDefaults(budId) {
    var d = db(), p = me(), b = d.byId[budId] || {}, acc = d.byId[b.account], recent = d.transactions.filter(function (x) { return x.person === p && x.budget === budId && x.source !== "import"; }).sort(function (x, y) { return x.date < y.date ? 1 : -1; }).slice(0, 5);
    var from = acc && /main|pot|saving|credit/.test(acc.kind || "pot") && acc.owner === p ? acc.id : B.mainOf(d, p);
    var counts = {}; recent.forEach(function (x) { if (x.account) counts[x.account] = (counts[x.account] || 0) + 1; });
    var top = Object.keys(counts).sort(function (x, y) { return counts[y] - counts[x]; })[0]; if (top && counts[top] >= 2 && d.byId[top]) from = top;
    var splitN = recent.filter(function (x) { return x.split; }).length, lastSplit = (recent.filter(function (x) { return x.split; })[0] || {}).split;
    return {account: from, split: !!partner() && recent.length >= 2 && splitN * 2 > recent.length, splitId: lastSplit || "half"};
  }
  SCREENS.add = function () {
    var a = S.ui.add, d = db(), p = me(), mode = a.mode || "spend", date = a.date || todayIso();
    var amount = '<label class="amount-in"><span class="sr">Amount</span><span class="cur" aria-hidden="true">£</span><input id="addAmt" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="0.00" data-c="addamt" value="' + esc(S.ui.keys || "") + '"></label>';
    if (mode === "bill") return addBillScreen(amount);
    var buds = addBudgets(date);
    if (!buds.length) return amount + card('<h2>Set up a budget first</h2><p class="muted small">Budgie needs at least one budget (like Food or Fun) to log a payment against.</p><button type="button" class="btn wide" data-a="new" data-v="budgets">Add a budget</button>');
    if (!a.budget || !buds.some(function (b) { return b.id === a.budget; })) { a.budget = buds[0].id; a.touched = {}; }
    a.touched = a.touched || {};
    var def = addDefaults(a.budget);
    if (!a.touched.account) a.account = def.account;
    if (!a.touched.split) { a.split = def.split; a.splitId = def.splitId; }
    var shownN = buds.length <= 6 ? buds.length : 5, shown = buds.slice(0, shownN);
    if (buds.indexOf(d.byId[a.budget]) >= shownN) shown[shownN - 1] = d.byId[a.budget]; // keep the chosen one in view
    var html = amount + '<div class="budgrid' + (shown.length + (buds.length > shownN ? 1 : 0) <= 4 ? " two" : "") + '" role="group" aria-label="What for">' + shown.map(function (b) {
      return '<button type="button" class="budtile" data-a="addbud" data-v="' + esc(b.id) + '" aria-pressed="' + (a.budget === b.id) + '">' + icon(budIcon(b.name), 22) + budLabel(b) + "</button>";
    }).join("") + (buds.length > shownN ? '<button type="button" class="budtile others" data-a="addmorebud">' + icon("grid", 22) + "<span>More</span></button>" : "") + "</div>";
    // the details, as one line of things you can tap
    var q = shortName(person(partner()).name) || "partner", accName = B.accName(d, a.account);
    var bits = ['<button type="button" class="detail" data-a="addfrom">' + "From " + esc(accName) + "</button>",
      '<button type="button" class="detail" data-a="adddatepick">' + esc(date === todayIso() ? "Today" : date === B.addDays(todayIso(), -1) ? "Yesterday" : B.nice(date)) + "</button>"];
    if (partner()) bits.push('<button type="button" class="detail' + (a.split ? " on" : "") + '" data-a="addsplit2" aria-pressed="' + !!a.split + '">' + (a.split ? "Split with " + esc(q) : "Not split") + "</button>");
    bits.push('<button type="button" class="detail" data-a="addnotepick">' + (a.note ? "“" + esc(a.note.length > 18 ? a.note.slice(0, 17) + "…" : a.note) + "”" : "Add a note") + "</button>");
    html += '<div class="details fit" data-lead>' + bits.join("") + "</div>";
    html += '<button type="button" class="btn wide logit" data-a="addsave">Log it</button>';
    html += '<p style="text-align:center;margin:14px 0 0"><button type="button" class="linkbtn" data-a="addmode" data-v="bill">Log a bill\'s real amount</button></p>';
    return html;
  };
  function addBillScreen(amount) {
    var a = S.ui.add, d = db(), p = me();
    // bills that change (energy, water) first; nothing picked until you choose, so the rent can't be overwritten by accident
    var isVar = function (b) { return b.variable === true || /^true$/i.test(String(b.variable)); };
    var myBills = d.bills.filter(function (b) { return b.person === p; }).sort(function (x, y) { return (isVar(y) ? 1 : 0) - (isVar(x) ? 1 : 0); });
    var varBills = myBills.filter(isVar), showAll = a.allBills || !varBills.length, shown = showAll ? myBills : varBills;
    if (a.bill && !shown.some(function (b) { return b.id === a.bill; })) a.bill = "";
    var html = '<p class="small muted" style="margin:0 4px 10px">The real amount of a bill that changes, like energy. It replaces the estimate (and re-splits it if it\'s shared).</p>' + amount;
    if (!myBills.length) return html + '<p class="empty">You don\'t have any bills yet.</p><button type="button" class="btn dash" data-a="new" data-v="bills">Add a bill</button>';
    html += '<div style="font-weight:700;margin:14px 4px 8px">Which bill</div><div class="chips fit">' + shown.map(function (b) { return '<button type="button" class="chip" data-a="addpick" data-v="bill:' + esc(b.id) + '" aria-pressed="' + (a.bill === b.id) + '">' + esc(b.name) + "</button>"; }).join("") +
      (!showAll ? '<button type="button" class="chip" data-a="addallbills" style="border-style:dashed">Another bill…</button>' : "") + "</div>";
    html += '<div class="details" style="margin-top:12px"><button type="button" class="detail" data-a="adddatepick">' + esc((a.date || todayIso()) === todayIso() ? "Today" : B.nice(a.date)) + "</button></div>";
    html += '<button type="button" class="btn wide logit" data-a="addsave">Save the bill</button>';
    html += '<p style="text-align:center;margin:14px 0 0"><button type="button" class="linkbtn" data-a="addmode" data-v="spend">Back to logging a payment</button></p>';
    return html;
  }

  // ----- Partner
  // this calendar month's shared bills in one or two sentences: your share (or theirs, of the bills you pay), what's been
  // paid towards it, and what's still to pay and when, so "what's my share and have I paid it?" is answered in one place
  function monthShares(d, p, q, now, mo) {
    var m0 = now.slice(0, 8) + "01", m1 = B.addDays(m0, 32).slice(0, 8) + "01", month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][+now.slice(5, 7) - 1];
    var share = {}; share[p] = 0; share[q] = 0;
    d.bills.forEach(function (b) {
      if (!b.split || (b.person !== p && b.person !== q)) return; var who = b.person === p ? q : p;
      B.occurrences(d, b, m0, m1).forEach(function (o) { var at = o.sched || o.date; if (at >= m0 && at < m1 && !o.skipped) share[who] += B.shareOf(d, b.split, who, o.amount, b.person, o.date); });
    });
    // (the next payment still to come this month from the one who pays a share)
    // (one due today that's already counted as paid, as Between you two counts it, isn't the next one)
    var nextFrom = function (from, to) { var n = null; d.transfers.forEach(function (t) { if (t.from !== from || t.to !== to || t.towards === "none") return; B.occurrences(d, t, now, m1).forEach(function (o) { if (!o.paid && !o.skipped && o.date >= now && !(o.date <= now && B.shareMade(d, t, o)) && (!n || o.date < n)) n = o.date; }); }); return n; };
    var qn = esc(person(q).name), out = [];
    [[p, mo ? mo.paidOut : 0, "Your share", "You\u2019ve paid", "you\u2019ve paid", nextFrom(p, q), "to pay"], [q, mo ? mo.paidIn : 0, qn + "\u2019s share", qn + " has paid", "they\u2019ve paid", nextFrom(q, p), "to come"]].forEach(function (w) {
      var sh = B.round(share[w[0]]); if (!(sh > 0.004)) return; var paid = B.round(w[1] || 0), left = B.round(sh - paid);
      out.push(w[2] + " of the shared bills in " + month + " is " + M(sh) + ". " + (left <= 0.004 ? (paid > 0.004 ? w[3] + " it all." : "") : (paid > 0.004 ? w[3] + " " + M(paid) + ". " : "") + M(left) + " is still " + w[6] + (w[5] ? ", next on " + B.nice(w[5]) : ", when you next settle up") + "."));
    });
    return out.length ? '<p class="small" style="margin:4px 0 8px">' + out.join(" ") + "</p>" : "";
  }
  SCREENS.partner = function () {
    var d = db(), p = me(), q = partner(), now = todayIso();
    if (!q) return card("<p>No partner is linked yet. Add them on the people tab of your Google Sheet.</p>");
    var sm = demoOn() ? B.summary(d, q, now) : (S.data.summary || {});
    var qp = person(q), col = q === "sophie" || q === "sam" ? "#2F7D6D" : "#2E5E8C", html = "";
    var statusWord = sm.status ? sm.status.toLowerCase() : "";
    html += card('<div style="display:flex;gap:12px;align-items:center"><span class="round avatar" style="background:' + col + ';color:#fff;width:48px;height:48px;border-radius:24px">' + esc((qp.name || "?").charAt(0)) + '</span><div class="grow"><div style="font-weight:800;font-size:19px">' + esc(qp.name) + (statusWord ? " is " + esc(statusWord) : "") + '</div><div class="small muted">' + (sm.nextPay ? (function (n) { return n < 0 ? "" : n === 0 ? "Paid today" : n === 1 ? "Paid tomorrow" : "Paid in " + n + " days (" + esc(B.nice(sm.nextPay)) + ")"; })(B.diff(now, sm.nextPay)) : "") + "</div></div></div>" +
      (sm.safe !== undefined ? '<div class="two" style="margin-top:14px"><div class="tile" style="background:var(--bg)"><div class="n">Can spend today</div><div class="v">' + M(sm.safe) + '</div></div><div class="tile" style="background:var(--bg)"><div class="n">Saving this month</div><div class="v">' + M(sm.saved || 0) + "</div></div></div>" : "") +
      (sm.tiles ? sm.tiles.map(function (x) { return '<div style="margin-top:12px"><div class="row small"><span style="font-weight:600">' + esc(x.name.replace(/ \(what's left\)/, "")) + '</span><span class="num">' + M(x.spent) + " of " + M(x.amount) + "</span></div>" + '<div style="margin-top:5px">' + bar(x.pct, x.mode === "oneoff" ? null : x.paceMark, col) + "</div></div>"; }).join("") + '<p class="tiny muted" style="margin:12px 0 0">The black line is where they\'d expect to be by today.</p>' : '<p class="small muted">' + esc(qp.name) + " isn't sharing their budget details.</p>"));
    // their own goals and payments, when they've chosen to share them
    (sm.goals || []).forEach(function (g) { html += card('<div class="row"><span style="font-weight:700">' + esc(g.name) + '</span><span class="tiny muted">' + esc(qp.name) + "'s goal</span></div>" + '<div style="margin:8px 0 6px">' + bar(g.pct, null, col) + '</div><div class="row small"><span class="num" style="font-weight:600">' + M0(g.saved) + " of " + M0(g.target) + "</span>" + num(g.pct + "%") + "</div>"); });
    // (a pooled bill's real bills are shown with that bill, not as their payments)
    var theirPays = d.transactions.filter(function (x) { return x.person === q && x.date >= B.addDays(now, -31) && !B.isPoolTx(d, x); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    if (theirPays.some(function (x) { return !x.split; }) && !demoOn()) html += card('<div class="row"><h2>' + esc(qp.name) + "'s payments</h2>" + '<span class="tiny muted">The last month</span></div><div class="list" style="margin-top:6px">' + theirPays.slice(0, 12).map(function (x) { var b = d.byId[x.budget]; return li(esc(x.note || (b ? b.name.replace(/ \(what's left\)/, "") : "Payment")), esc(B.nice(x.date)) + (x.split ? " · split with you" : ""), num(M(x.amount))); }).join("") + "</div>" + '');
    // between you two
    var bt = B.between(d, p, now), mo = bt.month;
    // money lent between you counts too, so "all square" is only said of what it's about (shared bills) when a loan is
    // still being paid back, and what's left on the loans each way is said with the next repayment
    var withQ = function (l) { return l.lender === q || l.borrower === q; };
    var lns = B.loans(d, p, now).filter(function (l) { return l.left > 0.004 && withQ(l); }), loanLines = "";
    [[true, function (a) { return esc(qp.name) + " owes you " + a; }], [false, function (a) { return "You owe " + esc(qp.name) + " " + a; }]].forEach(function (w) {
      var ls = lns.filter(function (l) { return (l.lender === p) === w[0]; }); if (!ls.length) return;
      var left = ls.reduce(function (t, l) { return t + l.left; }, 0), nd = ls.map(function (l) { return l.plan[0] ? l.plan[0].date : ""; }).filter(Boolean).sort()[0], na = 0;
      ls.forEach(function (l) { l.plan.forEach(function (r) { if (r.date === nd) na += r.amount; }); });
      loanLines += '<div style="font-weight:700;margin-top:6px">' + w[1](M(left)) + " to pay back</div>" + (nd ? '<div class="small ' + (nd < now ? "warn" : "muted") + '">' + (nd < now ? M(na) + " was due " + esc(B.nice(nd)) : "Next " + M(na) + " " + esc(whenWord(nd))) + "</div>" : "");
    });
    // (an IOU paid back more than it was for has money to give back: it's said here too, so this never reads "Nothing
    // owed either way" while Needs you asks for it)
    var overs = B.loans(d, p, now).filter(function (l) { return l.left < -0.004 && withQ(l); });
    overs.forEach(function (l) { loanLines += '<div style="font-weight:700;margin-top:6px">' + (l.lender === p ? "Give " + M(-l.left) + " back to " + esc(qp.name) : esc(qp.name) + " gives you " + M(-l.left) + " back") + "</div>" + '<div class="small muted">' + esc(l.name) + " was paid back " + M(-l.left) + " over.</div>"; });
    var bills = lns.length || overs.length ? " for shared bills and payments" : "", line = bt.owedToMe > 0.004 ? esc(qp.name) + " owes you " + M(bt.owedToMe) + bills : bt.iOwe > 0.004 ? "You owe " + esc(qp.name) + " " + M(bt.iOwe) + bills : lns.length || overs.length ? "Nothing owed on shared bills and payments" : "Nothing owed either way";
    html += '<h2 class="h2">Between you two' + infoBtn("between") + "</h2>" + card('<div class="row"><span style="font-weight:800;font-size:18px">' + line + "</span></div>" + loanLines +
      // (this month's shared bills, your share and what's paid, are said with the shared bills themselves, below)
      (bt.owedToMe > 0.004 ? '<button type="button" class="btn ghost sm" style="margin-top:10px" data-a="settle" data-v="in">' + esc(shortName(qp.name)) + " has paid me</button>" : bt.iOwe > 0.004 ? '<button type="button" class="btn ghost sm" style="margin-top:10px" data-a="settle" data-v="out">I\'ve paid ' + esc(shortName(qp.name)) + "</button>" : ""));
    B.loans(d, p, now).forEach(function (l) { if (l.left > 0.004 && withQ(l)) html += loanCard(l, false); });
    var shared = d.bills.filter(function (b) { return b.split && (b.person === p || b.person === q); });
    if (shared.length) html += card('<h2>Shared bills</h2>' + monthShares(d, p, q, now, mo) + '<div class="list" style="margin-top:6px">' + shared.map(function (b) {
      // (the figure on the right is the money that goes between you: your share of a bill your partner pays, their share
      // of one you pay; the line under it says whose share it is, and the other one, in plain sentences)
      var mine = b.person !== p, who = mine ? p : q, other = mine ? q : p, whose = mine ? "Your share" : esc(qp.name) + "’s share";
      // (an estimate the real bills count against: how far this bills month has got, and how the last one settled)
      var pmNow = B.poolOn(d, b) ? B.poolMonthAt(d, b, now) : null;
      if (pmNow) return li(esc(b.name), whose + " of about " + M(pmNow.estimate) + ". " + M(pmNow.actual) + " paid so far.", num(M(B.shareOf(d,b.split,who,pmNow.estimate,b.person,pmNow.start))), "pool", b.id+"|"+pmNow.start);
      var amt = B.amountAt(d,b,now);
      return li(esc(b.name), whose + " of " + M(amt) + ". " + (mine ? esc(qp.name) + "’s is " : "Yours is ") + M(B.shareOf(d,b.split,other,amt,b.person,now)) + ".", num(M(B.shareOf(d,b.split,who,amt,b.person,now))));
    }).join("") + "</div>");
    B.goals(d, p, now).filter(function (g) { return String((d.byId[g.id] || {}).owners || "").split(/[,\s]+/).filter(Boolean).length > 1; }).forEach(function (g) { html += goalCard(g); });
    return html;
  };

  // ----- More
  // a category button's name: a long word ("Subscriptions") is set a little smaller, so it fits without breaking
  function budLabel(b) { var n = budName(b), long = String(n).split(/\s+/).some(function (w) { return w.length > 11; }); return "<span" + (long ? ' class="long"' : "") + ">" + esc(n) + "</span>"; }
  SCREENS.more = function () {
    var items = [["payday", "pay", "Payday", "Sort your pay into " + potWord(true)], ["pots", "pot", cap(potWord(true)), "What should be where"], ["bills", "cal", "Bills", "Calendar and subscriptions"], ["goals", "target", "Goals", "House, car, holidays"],
      ["lisa", "lisa", "LISA tracker", "Balance, bonus, allowance"], ["house", "house", "House", "Deposit and mortgage"], ["networth", "scale", "Net worth", "Own minus owe"], ["debts", "debt", "Debts and IOUs", "Who owes what"],
      ["spare", "pot", "Saving rules", "Buffer and spare money"], ["insights", "spark", "Insights", "Trends and nudges"], ["gifts", "gift", "Gifts", "Christmas and birthdays"], ["settings", "gear", "Settings", "Bills, pay, budgets, themes"], ["tour", "info", "How it works", "A quick tour"]];
    return '<div class="more">' + items.map(function (x) { return '<button type="button" data-a="' + (x[0] === "tour" ? "tour" : "go") + '" data-v="' + x[0] + '"><span class="ic">' + icon(x[1], 20) + '</span><span style="font-weight:700">' + esc(x[2]) + '</span><span class="tiny muted">' + esc(x[3]) + "</span></button>"; }).join("") + "</div>";
  };

  // ----- Payday
  SCREENS.payday = function () {
    var d = db(), p = me(), now = todayIso(), per = B.periodAt(d, p, now);
    // this payday's list stays until every move on it is ticked (Today keeps asking), then the next payday shows
    var curLeft = per.pay && !per.opening && B.payday(d, p, per).moves.some(function (m) { return !B.ticked(d, p, "pay:" + per.start + ":" + m.to); });
    var upcoming = !(per.pay && !per.opening && (B.diff(per.start, now) <= 7 || curLeft));
    if (upcoming) per = B.periodAt(d, p, B.today(d, p, now).nextPay);
    var pd = B.payday(d, p, per), pay = pd.pay, html = "";
    var payOcc = pay && pay.occ ? pay.occ.split("@") : null;
    html += '<section class="hero card"><div class="small" style="opacity:.92">' + (upcoming ? "Next payday: " : "Payday: ") + esc(B.nice(per.start)) + '</div><div class="big">' + (pay ? M(pay.amount) : "–") + "</div>" +
      (pay && payOcc ? '<button type="button" class="btn sm" style="background:color-mix(in srgb, var(--hero-ink) 18%, transparent);color:var(--hero-ink)" data-a="payedit" data-v="' + esc(pay.occ) + '">' + (pay.actual ? "Change the amount" : "Paid a different amount?") + "</button>" : "") + "</section>";
    S.ui.payLeft = remainderName(pd.plan);
    var rows = pd.moves.map(function (m) {
      var key = "pay:" + per.start + ":" + m.to, done = !!B.ticked(d, p, key);
      var waiting = B.payPending(d, p, per, now), available = B.balances(d, now)[m.from] || 0;
      if (!done && (waiting || available < m.amount - 0.004)) m = Object.assign({}, m, {why: waiting ? "Waiting for your pay to arrive" : "Only " + B.money(Math.max(0, available)) + " is available right now. " + m.why});
      return '<label class="li" style="cursor:pointer"><input type="checkbox" class="tick" data-c="paytick" data-v="' + esc(key) + "|" + esc(m.from) + "|" + esc(m.to) + "|" + m.amount + '"' + (done ? " checked" : "") + (upcoming || !done && (waiting || available < m.amount - 0.004) ? " disabled" : "") + '><span class="grow"><span class="what">' + esc(B.accName(d, m.to)) + '</span><span class="why">' + esc(MT(m.why)) + "</span></span>" + num(M(m.amount)) + "</label>";
    }).join("");
    if (pd.cover) {
      var ckey = "pay:" + per.start + ":cover", cdone = !!B.ticked(d, p, ckey);
      // (money that only comes in later in the month isn't a gap in the plan: the pot covers it until then)
      var gapAll = pd.cover.amount + (pd.uncovered || 0), until = pd.soonFor ? esc(pd.soonFor.names.join(" and ")) + " comes in on " + esc(B.nice(pd.soonFor.date)) : "", onlyUntil = until && pd.soon >= gapAll - 0.004;
      html += card('<div class="warn" style="font-weight:700">' + (onlyUntil ? "This pay is " + M(gapAll) + " short until " + until : "This pay is " + M(gapAll) + " short of everything planned") + "</div><p class=\"small muted\" style=\"margin:4px 0 8px\">Your " + esc(B.accName(d, pd.cover.from)) + " covers the gap so your " + esc(B.accName(d, pd.payAccount)) + " doesn't go under" + (onlyUntil ? ", and your next pay tops it back up." : ". To avoid it, lower a budget or saving this month." + (until && pd.soon > 0.004 ? " " + M(pd.soon) + " of it is only until " + until + "." : "")) + "</p>" +
        (pd.uncovered > 0.004 ? '<p class="small bad" style="margin:0 0 8px;font-weight:600">Your ' + esc(B.accName(d, pd.cover.from)) + " only has enough for " + M(pd.cover.amount) + ", so " + M(pd.uncovered) + " is still short. Lower a budget or saving this month, or move money in from elsewhere.</p>" : "") +
        '<label class="li" style="cursor:pointer"><input type="checkbox" class="tick" data-c="paytick" data-v="' + esc(ckey) + "|" + esc(pd.cover.from) + "|" + esc(pd.cover.to) + "|" + pd.cover.amount + '"' + (cdone ? " checked" : "") + (upcoming ? " disabled" : "") + '><span class="grow"><span class="what">' + esc(B.accName(d, pd.cover.from)) + " to " + esc(B.accName(d, pd.cover.to)) + "</span></span>" + num(M(pd.cover.amount)) + "</label>");
    }
    var doneN = pd.moves.filter(function (m) { return B.ticked(d, p, "pay:" + per.start + ":" + m.to); }).length;
    html += card('<div class="row"><h2>Move from ' + esc(B.accName(d, pd.payAccount)) + '</h2><span class="small muted">' + (upcoming ? "On payday" : doneN + " of " + pd.moves.length + " done") + '</span></div><div class="list" style="margin-top:6px">' + (rows || '<p class="muted">Nothing to move.</p>') + "</div>" +
      (!upcoming && pd.moves.length - doneN > 1 ? '<button type="button" class="btn ghost wide" style="margin:6px 0 10px" data-a="payall">I\'ve moved them all</button>' : "") +
      '<div class="row" style="padding-top:10px;border-top:1px solid var(--line2);margin-top:4px"><span>Stays in ' + esc(B.accName(d, pd.payAccount)) + ' <span class="tiny muted">for spending from there</span></span>' + num(M(pd.keeps)) + "</div>");
    var left = pd.plan.lines.filter(function (l) { return l.leftover; })[0];
    // (what's left of a pooled bill's last bills month stays in its pot and is part of that, so it goes to savings instead)
    if (pd.already.length || left) html += '<div class="banner small">Less to move: ' + pd.already.map(function (a) { return M(a.amount) + " is already in your " + esc(a.name) + (a.poolLeft ? " (" + M(a.poolLeft.amount) + " left from " + esc(a.poolLeft.names.join(" and ").toLowerCase()) + ", " + esc(B.dayRange(a.poolLeft.start, a.poolLeft.end)) + ")" : ""); }).concat(left ? [M(left.amount) + " still in your " + esc(B.accName(d, pd.payAccount)) + " from last month counts towards it"] : []).join(", ") + ".</div>";
    if (pd.plan.owe > 0.004) html += '<div class="banner small">' + M(pd.plan.owe) + " you owe " + esc(person(partner()).name || "your partner") + " stays in your " + esc(B.accName(d, B.mainOf(d, p))) + " for settling up.</div>";
    (pd.later || []).forEach(function (m) { html += '<div class="banner small">' + M(m.amount) + " more goes to your " + esc(B.accName(d, m.to)) + " once " + esc(m.names.join(" and ")) + " has come in" + (m.date > per.start ? ", after payday" : "") + ". To do asks for it then.</div>"; });
    if (upcoming && pd.estimate) html += '<p class="tiny muted" style="margin:8px 4px">Estimates until payday, from what should be in your ' + esc(potWord(true)) + " then.</p>";
    if (pd.plan.shortfall > 0.004) html += card('<div class="bad" style="font-weight:700">This pay is ' + M(pd.plan.shortfall) + " short of the plan.</div><p class=\"small muted\">Lower a budget or saving for this month in Settings.</p>");
    return html;
  };
  // "on Thursday" within the week ahead, else "on Thu 26 Nov"
  function whenWord(iso) { var n = B.diff(todayIso(), iso); return n === 0 ? "today" : n === 1 ? "tomorrow" : n > 0 && n < 7 ? "on " + ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(iso + "T12:00:00").getDay()] : "on " + B.nice(iso); }
  function remainderName(pl) { return pl.remainderBudget ? pl.remainderBudget.name.replace(/ \(what's left\)/, "") : "savings"; }

  // ----- Payments you've logged (tap one to fix or delete it)
  SCREENS.payments = function (pp) {
    var d = db(), p = me(), per = B.periodAt(d, p, pp.start || todayIso()), bud = pp.budget ? d.byId[pp.budget] : null;
    // (your share of a split payment your partner made counts against your budget too, so it's listed, but it's theirs to change)
    var theirs = function (x) { return x.person !== p && !!x.split && (!bud || B.sameBudget(d, bud, x)); };
    // (and, with no budget picked, your bank payments filed as moves between your own accounts, so they can be changed back)
    var moved = bud ? [] : (d.movedTx || []).filter(function (x) { return x.person === p && x.date >= per.start && x.date < per.next; });
    var list = d.transactions.filter(function (x) { return (x.person === p ? !bud || x.budget === bud.id : theirs(x)) && x.date >= per.start && x.date < per.next; }).concat(moved)
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (+b.updated || 0) - (+a.updated || 0); });
    var amt = function (x) { return x.moveAcc ? 0 : x.person === p ? +x.amount || 0 : B.myShare(d, p, x); };
    var tot = list.reduce(function (t, x) { return t + amt(x); }, 0), html = "";
    if (bud) { var st = B.budgetState(d, p, per)[bud.id]; if (st) html += card('<div class="row"><span style="font-weight:700">' + esc(bud.name.replace(/ \(what's left\)/, "")) + "</span>" + num(M(st.spent) + " of " + M(st.avail)) + '</div><div style="margin-top:8px">' + bar(st.avail ? st.spent / st.avail * 100 : 0, null, "var(--k-spend)") + "</div>" + (canEditRow("budgets", bud) ? '<button type="button" class="btn ghost sm" style="margin-top:10px" data-a="edit" data-v="budgets:' + esc(bud.id) + '">Change this budget</button>' : "")); }
    var byDay = {}; list.forEach(function (x) { (byDay[x.date] = byDay[x.date] || []).push(x); });
    html += Object.keys(byDay).map(function (day) {
      return '<h2 class="h2" style="font-size:15px">' + esc(B.nice(day)) + "</h2>" + card('<div class="list">' + byDay[day].map(function (x) {
        var b = d.byId[x.budget], sp = x.split ? (d.byId[x.split] || {}).name || "Half each" : "", early = x.date < B.startOf(d, p);
        if (x.person !== p) return li(esc(person(x.person).name + " paid: " + txName(d, x)), esc("Your share, split: " + sp), num(M(B.myShare(d, p, x))));
        if (x.moveAcc) return li(esc(txName(d, x)), esc((+x.amount < 0 ? "Moved from my " : "Moved to my ") + B.accName(d, x.moveAcc)), num(M(Math.abs(x.amount)), "muted"), "payedit1", x.id);
        return li(esc(txName(d, x)), esc([x.note && b ? budName(b) : "", B.accName(d, x.account || B.mainOf(d, p)), sp ? "split: " + sp : "", x.source === "import" ? "imported" : "", early ? "before Budgie started, so not counted" : ""].filter(Boolean).join(" · ")), txAmount(x), "payedit1", x.id);
      }).join("") + "</div>", "flush");
    }).join("");
    if (!list.length) html += '<p class="empty">No payments logged ' + (bud ? "for this " : "this ") + "month yet.</p>";
    else html += '<div class="row" style="margin:14px 4px 0;font-weight:700"><span>Total</span>' + num(M(tot)) + "</div>";
    html += '<div class="row fit" style="margin-top:14px;gap:10px"><button type="button" class="btn ghost sm" data-a="paymonth" data-v="-1">Earlier month</button>' + (per.next <= todayIso() ? '<button type="button" class="btn ghost sm" data-a="paymonth" data-v="1">Later month</button>' : "") + "</div>";
    return html;
  };
  function paymentSheet(id) {
    // (a part of a purchase split across budgets opens the purchase itself)
    var part = db().transactions.filter(function (r) { return r.id === id && r.partOf; })[0]; if (part) id = part.partOf;
    var x = (tables().transactions || []).filter(function (r) { return r.id === id; })[0], d = db(), p = me(); if (!x) return;
    S.ui.payEdit = id;
    var buds = d.budgets.filter(function (b) { return b.person === p && b.mode !== "saving"; });
    // (and a pooled bill of yours: a real bill that counts against its estimate, like the water bill in the flat bills)
    // (a long name is cut short, so it fits the list)
    // (only when its date is in a pooled month: one from before pooling began is paid the old way)
    buds = buds.concat(d.bills.filter(function (b) { return b.person === p && (B.poolOffer(d, b, x.date) || b.id === x.budget); }).map(function (b) { return {id: b.id, name: b.name.length > 22 ? b.name.slice(0, 21).trim() + "…" : b.name}; }));
    var accs = B.accountsOf(d, p).filter(function (a) { return /main|pot|saving|credit/.test(a.kind || "pot"); });
    // one from the bank: the amount, the date and the account are the bank's, so only what it was for and the note change
    var bk = isBankTx(x), lock = bk ? " disabled" : "";
    var inn = +x.amount < 0, cur = String(x.budget || ""), mv = /^move:/.test(cur);
    // a bank payment can be money moved between your own accounts: out of this one to another of yours, or into it from one
    var home = x.account || B.mainOf(d, p), movable = bk ? B.accountsOf(d, p).filter(function (a) { return a.id !== home; }) : [];
    var opt = function (v, t) { return '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") + ">" + esc(t) + "</option>"; };
    var group = function (label, list) { return list.length ? '<optgroup label="' + esc(label) + '">' + list.join("") + "</optgroup>" : ""; };
    // (the rest is about spending, so it isn't asked about a move)
    var hide = mv ? ' style="display:none"' : "";
    openSheet("<h2>" + (inn ? "Money in" : "Change this payment") + "</h2>" + (bk ? '<p class="small muted" style="margin:4px 0 0">From ' + esc(bankName()) + ": the amount, date and account come from your bank.</p>" : "") +
      '<label class="f">Amount<input type="text" inputmode="decimal" id="peAmt" value="' + esc(inn ? -x.amount : x.amount) + '"' + lock + "></label>" +
      '<label class="f">What for<select id="peBud" data-c="pebud">' + opt("", "Not for a budget") + group(inn ? "Money back to a budget" : "Spending", buds.map(function (b) { return opt(b.id, b.name.replace(/ \(what's left\)/, "")); })) +
        group("Moved between my accounts", movable.map(function (a) { return opt("move:" + a.id, (inn ? "Moved from my " : "Moved to my ") + a.name); })) + "</select></label>" +
      '<div class="pe-spend"' + hide + ">" + (canParts(x) ? partsBlock(x, d, p) : "") + "</div>" +
      '<label class="f">' + (inn ? "Paid into" : "Paid from") + '<select id="peAcc"' + lock + ">" + accs.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === x.account ? " selected" : "") + ">" + esc(a.name) + "</option>"; }).join("") + "</select></label>" +
      '<label class="f pe-spend"' + hide + '>Paid using credit (optional)<select id="peCredit"><option value="">Use the recorded account</option>' + accs.filter(function (a) { return a.kind === "credit"; }).map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === x.creditAccount ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</select></label>' +
      '<div class="two"><label class="f">Date<input type="date" id="peDate" value="' + esc(x.date) + '"' + lock + '></label><label class="f">Note<input type="text" id="peNote" value="' + esc(x.note || "") + '"></label></div>' +
      (!inn && partner() && !isPoolBill(x.budget) ? '<label class="f pe-spend"' + hide + '>Split with ' + esc(shortName(person(partner()).name)) + '<select id="peSplit"><option value="">Not split</option>' + [{id: "half", name: "Half each"}].concat(d.splits.filter(function (s) { return s.id !== "half"; })).concat(x.split && !d.byId[x.split] && x.split !== "half" ? [{id: x.split, name: x.split}] : []).map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === x.split ? " selected" : "") + ">" + esc(s.name) + "</option>"; }).join("") + "</select></label>" : "") +
      '<button type="button" class="btn wide" style="margin-top:14px" data-a="pesave">Save</button><button type="button" class="btn danger wide" style="margin-top:10px" data-a="pedel">Delete this ' + (inn ? "one" : "payment") + "</button>");
  }
  function isBankTx(x) { return !!x && (!!x.bankId || /^bk-/.test(String(x.id || ""))); }
  // a bank payment filed as money moved between your own accounts ("move:<account>"), or back from that to a budget. Budgie
  // remembers it for the payment's name, as it does a shop, so the next one is filed the same way; Undo puts both back.
  // (true: saved here, so the usual save doesn't run)
  function moveSave(x, nb) {
    var d = db(), p = me(), acc = B.moveAccOf({budget: nb}), a = acc ? d.byId[acc] : null, inn = +x.amount < 0;
    if (acc && (!a || a.owner !== p || !isBankTx(x))) { toast("Choose one of your own accounts"); return true; }
    var key = shopKey(x), ruleKey = "bank.rule." + key, ruleWas = key ? getSetting(ruleKey, "") : null;
    var was = {budget: x.budget || "", review: x.review, split: x.split || "", parts: x.parts || "", creditAccount: x.creditAccount || "", note: x.note || ""};
    var note = $("#peNote") ? $("#peNote").value : x.note;
    if (!acc) {
      // (moved back to spending: what was remembered for the name goes with it, so the next one isn't a move either)
      if (key && ruleWas === x.budget) setting(ruleKey, nb);
      return false;
    }
    put("transactions", Object.assign({}, x, {budget: nb, review: false, split: "", parts: "", creditAccount: "", note: note}), true);
    if (key) setting(ruleKey, nb);
    closeSheet();
    toast((inn ? "Moved from your " : "Moved to your ") + a.name + (key ? ". The next payment called " + shopName(x) + " will be too" : ""), {fn: function () {
      put("transactions", Object.assign({}, (tables().transactions || []).filter(function (r) { return r.id === x.id; })[0] || x, was), true);
      if (ruleWas !== null) setting(ruleKey, ruleWas);
      toast("Put back as it was"); render();
    }});
    render(); return true;
  }
  // ----- one purchase split across budgets: £5 of chocolates for fun and the rest for Christmas, say. The parts sit
  // under "What for", which keeps whatever's left.
  function canParts(x) { return !!x && +x.amount > 0 && !x.split && !x.billId && !x.loanItem && !x.planId && !x.refundOf && !isPoolBill(x.budget); }
  function partBudgets(d, p) { return d.budgets.filter(function (b) { return b.person === p && b.mode !== "saving"; }); }
  function partRow(pt, d, p) {
    return '<div class="two pe-part"><label class="f">Amount<input type="text" inputmode="decimal" class="pe-pa" value="' + esc(pt.amount === undefined ? "" : pt.amount) + '"></label><label class="f">For<select class="pe-pb"><option value="">Choose</option>' +
      partBudgets(d, p).map(function (b) { return '<option value="' + esc(b.id) + '"' + (b.id === pt.budget ? " selected" : "") + ">" + esc(b.name.replace(/ \(what's left\)/, "")) + "</option>"; }).join("") + "</select></label></div>";
  }
  function partButtons(n) {
    return n ? '<div class="two fit"><button type="button" class="btn ghost" data-a="pepart" data-v="add">Add another</button><button type="button" class="btn ghost" data-a="pepart" data-v="drop">Remove last</button></div><p class="small muted" style="margin:6px 0 0">The rest counts in What for.</p>'
      : '<button type="button" class="btn ghost wide" data-a="pepart" data-v="add">Split across budgets</button>';
  }
  function partsBlock(x, d, p) {
    var pp = B.partsOf(x);
    return '<div id="peParts">' + pp.map(function (pt) { return partRow(pt, d, p); }).join("") + '</div><div id="pePartBtns" style="margin-top:6px">' + partButtons(pp.length) + "</div>";
  }
  function readParts() { var out = []; document.querySelectorAll("#peParts .pe-part").forEach(function (el) { var a = String(el.querySelector(".pe-pa").value || "").replace(/[£,\s]/g, ""), b = el.querySelector(".pe-pb").value; if (a !== "" || b) out.push({budget: b, amount: a === "" ? NaN : B.round(+a)}); }); return out; }

  // ----- Pots
  SCREENS.pots = function () {
    var d = db(), list = B.pots(d, me(), todayIso()), tot = list.reduce(function (s, x) { return s + x.should; }, 0);
    var html = '<section class="hero card"><div class="small" style="opacity:.92">Should be across your account and ' + esc(potWord(true)) + '</div><div class="big">' + M(tot) + '</div><div class="small" style="opacity:.92">Once your To do is done</div></section>';
    // a budget you've gone over: what it was, and whether it's been covered
    B.today(d, me(), todayIso()).overs.forEach(function (o) {
      html += '<div class="banner small">' + (o.covered ? "You went " + M(o.over) + " over your " + esc(o.name) + " budget. Your " + esc(o.from) + " covered it, and your next pay tops it back up." : "You're " + M(o.over) + " over your " + esc(o.name) + " budget" + (o.from ? ". Your To do says what covers it." : ".")) + "</div>";
    });
    // each one now, against where it should be once your To do is done
    list.forEach(function (x) {
      var acc = d.byId[x.id] || {}, off = x.pending;
      html += '<button type="button" class="card li" style="display:block;padding:14px 16px;text-align:left" data-a="potcheck" data-v="' + esc(x.id) + '"><div class="row"><span style="font-weight:700">' + esc(x.name) + (x.fallback ? ' <span class="tiny muted">covers going over</span>' : "") + "</span>" + num(M(x.now)) + "</div>" +
        (acc.purpose ? '<div class="small muted">' + esc(acc.purpose) + "</div>" : "") +
        (Math.abs(off) > 0.004 ? '<div class="small ' + (off > 0 ? "warn" : "muted") + '">Should be ' + M(x.should) + ": " + M(Math.abs(off)) + (off > 0 ? " below" : " above") + ", see To do</div>" : '<div class="small good">Where it should be</div>') + "</button>";
    });
    html += '<p class="small muted" style="margin:12px 4px">Tap a ' + esc(potWord()) + " to set what your " + esc(person().bank || "bank") + " app shows." + infoBtn("pots") + "</p>";
    return html;
  };

  // ----- Bills (calendar + list)
  SCREENS.bills = function () {
    var d = db(), p = me(), now = todayIso(), y = +now.slice(0, 4), m = +now.slice(5, 7) - 1 + S.ui.calOff;
    var first = new Date(y, m, 1), Y = first.getFullYear(), Mo = first.getMonth(), cal = B.calendar(d, p, Y, Mo), dim = new Date(Y, Mo + 1, 0).getDate();
    var lead = (new Date(Y, Mo, 1).getDay() + 6) % 7, cells = "";
    for (var i = 0; i < lead; i++) cells += "<span></span>";
    for (var dd = 1; dd <= dim; dd++) {
      var iso = Y + "-" + String(Mo + 1).padStart(2, "0") + "-" + String(dd).padStart(2, "0"), items = cal[iso] || [];
      var cls = (iso === now ? "today " : "") + (items.length ? "has " : "") + (items.length && items.every(function (x) { return x.sign > 0; }) ? "in" : "");
      cells += '<button type="button" class="' + cls + '" data-a="calday" data-v="' + iso + '" aria-label="' + esc(new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", {weekday: "long", day: "numeric", month: "long", timeZone: "UTC"}) + (items.length ? ", " + (items.length === 1 ? "1 thing" : items.length + " things") : "")) + '">' + dd + (items.length ? "<i></i>" : "") + "</button>";
    }
    var monthName = first.toLocaleDateString("en-GB", {month: "long", year: "numeric"});
    var html = card('<div class="row" style="align-items:center"><button type="button" class="round" data-a="cal" data-v="-1" aria-label="Earlier month">' + icon("back", 18) + '</button><b>' + esc(monthName) + '</b><button type="button" class="round" data-a="cal" data-v="1" aria-label="Later month" style="transform:scaleX(-1)">' + icon("back", 18) + "</button></div>" +
      '<div class="cal">' + ["M", "T", "W", "T", "F", "S", "S"].map(function (x) { return '<span class="h">' + x + "</span>"; }).join("") + cells + '</div><p class="tiny muted" style="margin:8px 0 0">Green dots are money coming in.</p>');
    var mine = d.bills.filter(function (b) { return b.person === p; }), subs = 0;
    mine.forEach(function (b) { if (/sub/i.test(b.category || "")) { B.occurrences(d, b, now, B.addDays(now, 365)).forEach(function (o) { subs += o.amount; }); } });
    var nextOf = function (it) { var o = B.occurrences(d, it, now, B.addDays(now, 400))[0]; return o ? B.nice(o.date) : "no more dates"; };
    // an estimate the real bills count against (the flat bills): where this bills month has got to
    var pooled = mine.map(function (b) { return B.poolOn(d, b) ? B.poolMonthAt(d, b, now) : null; }).filter(Boolean);
    if (pooled.length) html += card('<div class="list">' + pooled.map(poolRow).join("") + "</div>", "flush");
    html += '<h2 class="h2">Your bills</h2>';
    html += card('<div class="list">' + mine.map(function (b) { return li(esc(b.name) + (b.split ? ' <span class="tiny muted">shared</span>' : ""), esc(B.describe(b)) + " · next " + esc(nextOf(b)), num(M(B.amountAt(d, b, now))), "edit", "bills:" + b.id); }).join("") + "</div>" +
      (subs ? '<div class="row" style="padding-top:10px;border-top:1px solid var(--line2);font-weight:700"><span>Subscriptions over a year</span>' + num(M0(subs)) + "</div>" : ""), "flush");
    html += '<button type="button" class="btn dash" data-a="new" data-v="bills">Add a bill</button>';
    var yr = B.yearly ? B.yearly(d, p, now) : [];
    if (yr.length) {
      var perMonth = yr.reduce(function (t, y) { return t + (+y.monthly || 0); }, 0);
      html += '<h2 class="h2">Yearly costs</h2>' + card('<p class="small muted" style="margin:0 0 6px">Budgie puts a bit by each payday so these are covered when they come.' + (perMonth > 0.004 ? " " + M(perMonth) + " this month in all." : " It starts from your next payday.") + "</p>" + '<div class="list">' + yr.map(function (y) {
        var pct = y.amount ? Math.min(100, (+y.saved || 0) / y.amount * 100) : 0;
        var how = y.monthly > 0.004 ? M(y.monthly) + " this month · " + M(y.saved) + " put by" : y.saved > 0.004 ? M(y.saved) + " put by" : "Starts next payday";
        return '<button type="button" class="li" data-a="edit" data-v="bills:' + esc(y.id) + '" style="display:block"><div class="row"><span class="what">' + esc(y.name) + "</span>" + num(M(y.amount)) + '</div><div class="small muted">' + (y.next ? "Next " + esc(B.nice(y.next)) + " · " : "") + how + (y.onTrack === false ? ' · <span class="warn">behind</span>' : "") + '</div><div style="margin-top:6px">' + bar(pct, null, "var(--k-bill)") + "</div></button>";
      }).join("") + "</div>", "flush");
    }
    var tr = d.transfers.filter(function (t) { return t.from === p; });
    if (tr.length) html += '<h2 class="h2">You pay ' + esc(person(partner()).name || "") + "</h2>" + card('<div class="list">' + tr.map(function (t) { return li(esc(t.name), esc(B.describe(t)) + " · next " + esc(nextOf(t)), num(M(B.amountAt(d, t, now))), "edit", "transfers:" + t.id); }).join("") + "</div>", "flush");
    return html;
  };

  // ----- Pooled bills: an estimate the real bills count against (the flat bills). One row says how far this bills
  // month has got, and how the last one settled up, from your side; tapping it shows the month itself.
  function poolSettled(m) {
    var b = m.bill, payer = b.person === me(), qn = shortName(person(payer ? m.partner : b.person).name);
    if (!m.partner) return m.left < -0.004 ? M(-m.left) + " over" : M(m.left) + " left";
    if (m.back > 0.004) return M(m.back) + " back to " + (payer ? esc(qn) : "you");
    if (m.bill.leftover === "keep" && m.left > 0.004) return M(m.left) + " left, stays in the pot";
    if (m.owes > 0.004) return payer ? esc(qn) + " pays " + M(m.owes) + " more" : "you pay " + M(m.owes) + " more";
    return "spot on";
  }
  function poolRow(m) {
    var d = db(), b = m.bill, pct = m.estimate > 0 ? m.actual / m.estimate * 100 : (m.actual > 0 ? 100 : 0);
    var pv = B.poolMonthAt(d, b, B.addDays(m.start, -1)), last = pv && pv.closed && B.poolCounts(d, pv) ? pv : null;
    return '<button type="button" class="li" data-a="pool" data-v="' + esc(b.id + "|" + m.start) + '" style="display:block"><div class="row" style="flex-wrap:wrap;row-gap:2px"><span class="what">' + esc(b.name) + "</span>" + num(M(m.actual) + " of " + M(m.estimate), m.left < -0.004 ? "bad" : "") + "</div>" +
      '<div style="margin-top:8px">' + bar(pct, null, "var(--k-bill)") + '</div><div class="small muted" style="margin-top:6px">' + (m.closed ? "" : "So far, ") + esc(B.dayRange(m.start, m.end)) + "</div>" +
      (last ? '<div class="small" style="margin-top:2px">Last month ' + M(last.actual) + " · " + poolSettled(last) + "</div>" : "") + "</button>";
  }
  SCREENS.pool = function (pp) {
    var d = db(), p = me(), b = d.byId[pp.bill], now = todayIso();
    var m = b && B.poolOn(d, b) ? B.poolMonthAt(d, b, pp.start || now) || B.poolMonths(d, b, "2000-01-01", B.addDays(now, 1)).slice(-1)[0] : null;
    if (!m) return '<p class="empty">This bill isn\'t counted that way any more.</p>';
    var s = m.start, prevM = B.poolMonthAt(d, b, B.addDays(s, -1)), payer = b.person === p, qn = m.partner ? shortName(person(payer ? m.partner : b.person).name) : "", over = m.left < -0.004;
    var html = '<div class="row" style="margin:4px 0 0;align-items:center"><button type="button" class="round" data-a="poolmonth" data-v="-1" aria-label="Earlier bills month"' + (!prevM ? " disabled" : "") + ">" + icon("back", 18) + '</button><div style="text-align:center;font-weight:800">' + esc(B.dayRange(m.start, m.end)) + '</div><button type="button" class="round" data-a="poolmonth" data-v="1" aria-label="Later bills month" style="transform:scaleX(-1)"' + (m.next > now || !B.poolMonthAt(d, b, m.next) ? " disabled" : "") + ">" + icon("back", 18) + "</button></div>";
    var left = B.diff(now, m.next);
    html += card('<div class="row"><span style="font-weight:700;min-width:0">' + esc(b.name) + '</span><span class="small muted" style="white-space:nowrap">' + (m.closed ? "Came to" : left + " day" + (left === 1 ? "" : "s") + " left") + '</span></div><div class="row" style="align-items:baseline;margin-top:2px"><span style="font-size:26px;font-weight:800" class="num' + (over ? " bad" : "") + '">' + M(m.actual) + '</span><span class="num muted">of ' + M(m.estimate) + "</span></div>" +
      '<div style="margin-top:8px">' + bar(m.estimate > 0 ? m.actual / m.estimate * 100 : 100, null, "var(--k-bill)") + "</div>");
    // settled up the day after the bills month: what's left (or gone over), and who has what of it
    if (m.closed) {
      var rows = li(over ? "Gone over" : "Left over", "", num(M(Math.abs(m.left))));
      if (m.partner && m.back > 0.004) rows += li(payer ? "Back to " + esc(qn) : "Back to you", "", num(M(m.back)));
      if (m.partner && m.owes > 0.004) rows += li(payer ? esc(qn) + "'s share" : "Your share", "", num(M(m.owes)));
      // (his share stays in the pot: the next payday puts that much less in, and more into savings)
      if (payer && m.keep > 0.004) rows += li("Yours, to savings on payday", "", '<span class="num" style="color:var(--k-save)">' + M(m.keep) + "</span>");
      if (payer && m.mineOver > 0.004) rows += li("Your share", "", num(M(m.mineOver)));
      html += card('<h2>Settled up ' + esc(B.nice(m.next)) + '</h2><div class="list" style="margin-top:6px">' + rows + "</div>");
    }
    // (a month that's been recorded lists what it had then; one counted in for a recorded month afterwards is listed
    // under the month it went into, as late from its own, so the list always adds up to what it came to)
    var pays = m.payments.slice().sort(function (a, c) { return a.date < c.date ? 1 : a.date > c.date ? -1 : 0; }), late = m.late || [];
    var exists = function (id) { return (tables().transactions || []).some(function (r) { return r.id === id && !r.deleted; }); };
    var row = function (x, why) {
      var acc = x.account && x.account !== m.account ? " · " + esc(B.accName(d, x.account)) : "";
      return payer && exists(x.id) ? li(esc(x.note || b.name), why + acc, num(M(x.amount)), "payedit1", x.id) : li(esc(x.note || b.name), why, num(M(x.amount)));
    };
    var rowsP = pays.map(function (x) { return row(x, esc(B.nice(x.date))); }).concat(late.map(function (x) {
      var t = x.tx || {}, from = x.from ? "Late from " + esc(B.dayRange(x.from, x.end)) : "Late";
      return row({id: x.id, note: x.amount < 0 ? (t.note || b.name) + " (taken off)" : t.note, account: t.account, amount: x.amount}, from);
    }));
    html += card('<div class="row"><h2>Payments</h2><span class="small muted">' + rowsP.length + "</span></div>" + (rowsP.length ? '<div class="list" style="margin-top:6px">' + rowsP.join("") + "</div>" : '<p class="muted" style="margin:8px 0 0">None yet.</p>'));
    return html;
  };
  var maxIso = function (a, b) { return a > b ? a : b; };
  // the pooled bills of yours whose money is kept in an account (the flat bills in the Bills pot)
  // (on a date: a payment from before pooling began isn't asked about)
  function poolsIn(acc, date) { var d = db(), p = me(); return d.bills.filter(function (b) { return b.person === p && B.poolOffer(d, b, date) && (b.account || B.mainOf(d, p)) === acc; }); }
  var isPoolBill = function (id) { var b = db().byId[id]; return !!b && db().bills.indexOf(b) >= 0 && B.poolOn(db(), b); };

  // ----- Goals
  // a goal: how far it's got, the date it's on course for at the current pace, and where this pay period's money for it comes from
  function monthsWord(days) { var m = Math.round(Math.abs(days) / 30.44); return m < 1 ? "a few weeks" : m === 1 ? "1 month" : m < 24 ? m + " months" : Math.round(m / 12 * 10) / 10 + " years"; }
  function goalBody(g) {
    var d = db(), p = me(), now = todayIso(), pr = B.goalProgress(d, p, g.id, now), fl = B.goalFlow(d, p, g.id, now), extra = "";
    if (g.kind === "emergency") { var ess = essentials(); if (ess) extra = '<div class="small muted">Three months of essentials would be about ' + M0(ess * 3) + ".</div>"; }
    var course = "";
    if (pr && pr.reached) course = '<span class="good" style="font-weight:600">Reached</span>';
    else if (pr && pr.basis === "history") course = "Recent account growth: " + M0(pr.perMonth) + " a month";
    var joint = fl && String((d.byId[g.id] || {}).owners || "").split(/[,\s]+/).filter(Boolean).length > 1;
    var flow = fl && fl.lines.length ? '<div class="row small" style="margin-top:10px;font-weight:600"><span>' + (joint ? "Your part this pay period" : "This pay period") + "</span>" + num(M0(fl.total) + " in") + "</div>" + fl.lines.map(function (l) { return '<div class="row tiny muted" style="padding-top:2px"><span>' + esc(l.label) + (l.names && l.names.length ? " (" + esc(l.names.join(", ")) + ")" : "") + (l.kind === "direct-repaid" || l.kind === "direct-oneoff" ? (l.done ? "" : " · to move") : "") + "</span><span>" + M(l.amount) + "</span></div>"; }).join("") : "";
    if (B.goalForecast) flow = '<div class="small muted" style="margin-top:12px">Saved by account</div><div class="list">' + (g.parts || []).map(function(x){return li(esc(x.name),esc(x.owner===me()?'Yours':person(x.owner).name+"’s"),num(M(x.amount)));}).join('') + '</div>';
    return '<div class="row"><span style="font-weight:700">' + esc(g.name) + "</span>" + num(g.pct + "%") + '</div><div style="margin:8px 0 6px">' + bar(g.pct, null, "var(--k-save)") + '</div><div class="row small"><span class="num" style="font-weight:600">' + M0(g.saved) + " of " + M0(g.target) + '</span><span class="muted">' + (g.due ? "by " + esc(monthYear(String(g.due).slice(0, 10))) : "") + "</span></div>" +
      (course ? '<div class="small" style="margin-top:6px">' + course + "</div>" : "") + extra + flow;
  }
  function goalCard(g) {
    return '<button type="button" class="card li" style="display:block;text-align:left;padding:16px" data-a="edit" data-v="goals:' + esc(g.id) + '">' + goalBody(g) + "</button>";
  }
  function essentials() {
    var d = db(), p = me(), per = B.periodAt(d, p, todayIso()), pl = B.planFor(d, p, per), t = 0;
    pl.lines.forEach(function (l) { if (l.kind === "bill" || (l.kind === "spend" && /food|fuel|travel/i.test(l.name))) t += l.amount; });
    return B.round(t);
  }
  SCREENS.goals = function () {
    var gs = B.goals(db(), me(), todayIso());
    return (gs.length ? gs.map(goalCard).join("") : '<p class="empty">No goals yet.</p>') + '<button type="button" class="btn dash" data-a="new" data-v="goals">Add a goal</button>';
  };

  // ----- LISA
  // What it's worth between balance checks: the split across funds (from the provider's app) turned into
  // units, moved along each day by the fund prices the sheet fetches. Money paid in buys more units in the same mix.
  var LISA_FUNDS = [{re: /bond/i, fund: "GB00B58YKH53"}, {re: /propert/i, fund: "GB00B5BFJG71"}, {re: /share|equit|world/i, fund: "GB00BJS8SJ34"}];
  function priceBook() {
    var book = {};
    (tables().prices || []).forEach(function (r) { if (r.deleted || !r.fund || !(+r.price > 0)) return; (book[r.fund] = book[r.fund] || []).push({date: String(r.date).slice(0, 10), price: +r.price, est: /^est/.test(String(r.source || ""))}); });
    Object.keys(book).forEach(function (k) { book[k].sort(function (a, b) { return a.date < b.date ? -1 : 1; }); });
    return book;
  }
  function priceAt(list, date) {
    if (!list || !list.length) return null;
    if (date <= list[0].date) return list[0].price;
    var lastP = list[list.length - 1]; if (date >= lastP.date) return lastP.price;
    for (var i = 1; i < list.length; i++) if (list[i].date >= date) { var a = list[i - 1], b = list[i], span = B.diff(a.date, b.date) || 1; return a.price + (b.price - a.price) * B.diff(a.date, date) / span; }
    return lastP.price;
  }
  function lisaModel(acc) {
    var hold = null; try { hold = JSON.parse(getSettingFor(acc.owner, "lisa.holdings." + acc.id, "") || "null"); } catch (e) {}
    var now = todayIso(), vals = (tables().valuations || []).filter(function (v) { return v.account === acc.id && !v.deleted && v.amount !== "" && v.amount !== undefined; }).map(function (v) { return {date: String(v.date).slice(0, 10), amount: +v.amount}; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var flows = (tables().moves || []).filter(function (m) { return !m.deleted && +m.amount && (m.to === acc.id) !== (m.from === acc.id); })
      .map(function (m) { return {date: String(m.date).slice(0, 10), amount: (m.to === acc.id ? 1 : -1) * (+m.amount), bonus: /^lisa:bonus/.test(m.key || ""), fee: /^lisa:fee/.test(m.key || "")}; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var out = {vals: vals, flows: flows};
    if (!hold || !hold.items || !hold.items.length || !vals.length) return out;
    var book = priceBook(), items = hold.items.map(function (x) { var f = LISA_FUNDS.filter(function (y) { return y.re.test(x[0]); })[0]; return {name: x[0], amount: +x[1] || 0, fund: f && f.fund}; });
    var tot = items.reduce(function (t, x) { return t + x.amount; }, 0);
    if (!tot || items.some(function (x) { return !x.fund || !book[x.fund]; })) return out;
    var hd = String(hold.date || vals[vals.length - 1].date).slice(0, 10), w = items.map(function (x) { return x.amount / tot; });
    var base = items.map(function (x) { return x.amount / priceAt(book[x.fund], hd); });
    var unitsAt = function (t) {
      var u = base.slice();
      flows.forEach(function (f) {
        var sign = f.date > hd && f.date <= t ? 1 : f.date <= hd && f.date > t ? -1 : 0; if (!sign) return;
        items.forEach(function (x, i) { u[i] += sign * f.amount * w[i] / priceAt(book[x.fund], f.date); });
      });
      return u;
    };
    var raw = function (t) { var u = unitsAt(t); return items.reduce(function (s2, x, i) { return s2 + u[i] * priceAt(book[x.fund], t); }, 0); };
    // the latest balance check is the truth on its day; everything else is scaled to match it
    var lastV = vals[vals.length - 1], k = raw(lastV.date) ? lastV.amount / raw(lastV.date) : 1;
    out.k = k; out.items = items; out.book = book;
    out.value = function (t) { return raw(t) * k; };
    out.perFund = function (t) { var u = unitsAt(t); return items.map(function (x, i) { return {name: x.name, amount: u[i] * k * priceAt(book[x.fund], t)}; }); };
    out.priceDate = items.map(function (x) { var l = book[x.fund].filter(function (q) { return q.date <= now && !q.est; }); return l.length ? l[l.length - 1].date : ""; }).sort()[0] || "";
    out.lastCheck = lastV;
    return out;
  }
  // a line chart of value against everything paid in (a dashed line), over time
  function lisaChart(pts) {
    var W = 320, H = 150, P = 8, xs = pts.map(function (q) { return B.diff(pts[0].date, q.date); }), span = Math.max(1, xs[xs.length - 1]);
    var all = []; pts.forEach(function (q) { all.push(q.v, q.p); });
    var mx = Math.max.apply(null, all), mn = Math.min.apply(null, all), pad = (mx - mn) * 0.08 || 50; mx += pad; mn = Math.max(0, mn - pad);
    var X = function (i) { return (xs[i] / span * (W - 2)).toFixed(1); }, Y = function (v) { return (P + (H - 2 * P) * (1 - (v - mn) / (mx - mn))).toFixed(1); };
    var line = function (k) { return pts.map(function (q, i) { return (i ? "L" : "M") + X(i) + " " + Y(q[k]); }).join(" "); };
    var lastI = pts.length - 1;
    return '<div style="position:relative;margin-top:10px"><span class="tiny muted" style="position:absolute;left:2px;top:-2px">' + M0(mx) + '</span><span class="tiny muted" style="position:absolute;left:2px;bottom:2px">' + M0(mn) + "</span>" +
      '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" height="' + H + '" preserveAspectRatio="none" role="img" aria-label="Value over time against money paid in" style="display:block">' +
      '<path d="' + line("v") + " L" + X(lastI) + " " + H + " L0 " + H + ' Z" fill="var(--soft)"/>' +
      '<path d="' + line("p") + '" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>' +
      '<path d="' + line("v") + '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg></div>' +
      '<div class="row tiny muted" style="margin-top:2px"><span>' + esc(monthYear(pts[0].date)) + "</span><span>Today</span></div>";
  }
  function monthYear(iso) { return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", {month: "short", year: "numeric"}); }
  SCREENS.lisa = function () {
    var d = db(), now = todayIso(), accs = d.accounts.filter(function (a) { return a.kind === "lisa"; }), html = "";
    if (!accs.length) return '<p class="empty">Add your Lifetime ISA under Settings, ' + esc(cap(potWord(true))) + ' (kind: LISA).</p>';
    var mineFirst = accs.sort(function (a, b) { return (a.owner === me() ? 0 : 1) - (b.owner === me() ? 0 : 1); });
    var together = 0;
    mineFirst.forEach(function (a) {
      var L = B.lisa(d, a.id, now), Mo = lisaModel(a), whose = a.owner === me() ? "Your" : esc(person(a.owner).name) + "'s";
      var live = Mo.value ? Mo.value(now) : null, value = live !== null ? live : L.balance; together += value;
      // the chart: from the first money we know about (at most two years back) to today
      var chartHtml = "", first = [Mo.flows[0] && Mo.flows[0].date, Mo.vals[0] && Mo.vals[0].date].filter(Boolean).sort()[0];
      if (first && first < now) {
        var from = first < B.addDays(now, -730) ? B.addDays(now, -730) : B.addDays(first, -3), days = B.diff(from, now), step = Math.max(1, Math.round(days / 60)), dates = [];
        for (var i = 0; i <= days; i += step) dates.push(B.addDays(from, i));
        Mo.flows.forEach(function (f) { if (f.date > from && f.date < now) { dates.push(B.addDays(f.date, -1)); dates.push(f.date); } });
        if (dates[dates.length - 1] !== now) dates.push(now);
        dates = dates.filter(function (x, j, arr) { return arr.indexOf(x) === j; }).sort();
        // without fund prices yet, the value line is the balance with no growth (it fills in once prices arrive)
        var lastV = Mo.vals.length ? Mo.vals[Mo.vals.length - 1] : {date: now, amount: L.balance};
        var noGrowth = function (t) { var v = lastV.amount; Mo.flows.forEach(function (f) { if (f.date > t && f.date <= lastV.date) v -= f.amount; if (f.date > lastV.date && f.date <= t) v += f.amount; }); return v; };
        var V = Mo.value || noGrowth, v0 = V(from), paid = 0;
        var pts = dates.map(function (t) { paid = v0; Mo.flows.forEach(function (f) { if (f.date > from && f.date <= t && f.amount > 0) paid += f.amount; }); return {date: t, v: Math.max(0, V(t)), p: paid}; });
        var endP = pts[pts.length - 1], gain = endP.v - endP.p;
        if (pts.length > 2 && Mo.flows.length) {
          chartHtml = '<div class="small" style="font-weight:600;margin-top:14px">Since ' + esc(monthYear(from)) + "</div>" + lisaChart(pts) +
            '<div class="chart-key"><span><i></i>What it\'s worth</span><span><i class="dash"></i>What went in (paid in plus bonuses)</span></div>' +
            (Mo.value ? '<div class="small" style="margin-top:8px">Put in since then: ' + M0(endP.p - v0) + " · " + (gain >= 0 ? '<span class="good">up ' + M0(gain) + "</span>" : '<span class="bad">down ' + M0(-gain) + "</span>") + " on what went in" + (endP.p ? " (" + (gain >= 0 ? "+" : "−") + Math.abs(gain / endP.p * 100).toFixed(1) + "%)" : "") + ", after fees</div>" : '<div class="tiny muted" style="margin-top:6px">The growth line fills in once fund prices arrive from your Google Sheet.</div>');
        }
      }
      var hold = null; try { hold = JSON.parse(getSettingFor(a.owner, "lisa.holdings." + a.id, "") || "null"); } catch (e) {}
      var holdHtml = "";
      if (hold && hold.items && hold.items.length) {
        var parts = Mo.perFund ? Mo.perFund(now) : hold.items.map(function (x) { return {name: x[0], amount: +x[1] || 0}; }), tot = parts.reduce(function (t, x) { return t + x.amount; }, 0);
        holdHtml = '<div class="small" style="font-weight:600;margin-top:14px">What it\'s invested in</div>' +
          parts.map(function (x) { var pc = tot ? Math.round(x.amount / tot * 100) : 0; return '<div style="margin-top:6px"><div class="row small"><span>' + esc(x.name) + '</span><span class="num">' + M0(x.amount) + " · " + pc + "%</span></div>" + bar(pc, null, "var(--k-save)") + "</div>"; }).join("");
      }
      var sub = Mo.value ? "Worth about this today" + (Mo.priceDate ? ", from fund prices on " + esc(B.nice(Mo.priceDate)) : "") + ". Last checked " + M(Mo.lastCheck.amount) + " on " + esc(B.nice(Mo.lastCheck.date)) + "." : Mo.vals.length ? "Last checked " + esc(B.nice(Mo.vals[Mo.vals.length - 1].date)) + ", plus anything paid in since." : "";
      html += card('<div class="small muted">' + whose + " Lifetime ISA</div>" + '<div class="row" style="align-items:center"><span style="font-size:32px;font-weight:800;font-family:var(--head)">' + M0(value) + "</span>" + (a.owner === me() ? '<button type="button" class="btn ghost sm" data-a="potcheck" data-v="' + esc(a.id) + '">Update</button>' : "") + "</div>" +
        (sub ? '<div class="tiny muted">' + sub + "</div>" : "") + chartHtml + holdHtml +
        (L.bonusReceived || L.feesThisYear ? '<div class="small muted" style="margin-top:10px">This tax year: ' + M(L.bonusReceived) + " bonus received · " + M(L.feesThisYear) + " fees</div>" : "") +
        (L.expectedBonus && L.expectedBonus.length ? '<div class="small" style="margin-top:6px">Bonus on its way: about <b>' + M(L.expectedBonusTotal || L.expectedBonus.reduce(function (t, x) { return t + x.amount; }, 0)) + "</b>" + (L.expectedBonus[0].due ? (L.expectedBonus[0].due < now ? ", the first was due by " : ", the first by ") + esc(B.nice(L.expectedBonus[0].due)) : "") + ". Your provider claims it for you.</div>" : "") +
        '<div style="margin-top:12px"><div class="row small"><span style="font-weight:600">This tax year (6 Apr to 5 Apr)</span><span class="num">' + M0(L.paidThisYear) + " of £4,000</span></div>" + '<div style="margin-top:6px">' + bar(L.paidThisYear / 40, null, "var(--k-save)") + '</div><div class="small muted" style="margin-top:4px">' + M0(L.allowanceLeft) + " left you can pay in · bonus on this year's payments about " + M(L.bonusThisYear) + "</div>" +
        (L.planned ? '<div class="small" style="margin-top:8px">On course for ' + M0(L.onCourse) + " by 5 April" + (L.overBy ? '. <span class="warn">That\'s ' + M(L.overBy) + " over the £4,000 limit, and your provider turns away anything over it. Pay in a little less before then.</span>" : L.onCourse >= 3999.5 ? '. <span class="good">That\'s the full £1,000 bonus.</span>' : ".") + "</div>" : "") +
        (a.owner === me() && (L.paidBefore || !Mo.flows.length) ? '<button type="button" class="btn ghost sm" style="margin-top:8px" data-a="lisapaid" data-v="' + esc(a.id) + '">' + (L.paidBefore ? "Earlier contributions" : "Add what's already paid in") + "</button>" : "") + "</div>");
    });
    if (mineFirst.length > 1) html += card('<div class="row"><span style="font-weight:700">Together</span>' + num(M0(together)) + "</div>");
    html += '<div class="banner small"><b>The rules Budgie keeps an eye on.</b> Up to £4,000 a year, plus a 25% government bonus (up to £1,000). For a first home up to £450,000. Taking money out for anything else costs 25%. The government plans to replace the Lifetime ISA with a new first-time-buyer account from April 2028. Lifetime ISAs people already have carry on for now.</div>';
    return html;
  };

  // ----- House
  SCREENS.house = function () {
    var d = db(), now = todayIso(), g = B.goals(d, me(), now).filter(function (x) { return x.kind === "house"; })[0], raw = g ? d.byId[g.id] : null, h = S.ui.house;
    if (!g) return '<p class="empty">Add a goal with the kind "House" to plan your first home.</p><button type="button" class="btn dash" data-a="new" data-v="goals">Add a house goal</button>';
    var price = h.price || +raw.price || 250000, depPct = h.dep || 0, rate = h.rate || 4.5, term = h.term || 30;
    var deposit = depPct ? price * depPct / 100 : Math.max(price * 0.05, g.target - 5000), fees = 5000, need = deposit + fees, borrow = Math.max(0, price - deposit);
    var r = rate / 1200, n = term * 12, monthly = r ? borrow * r / (1 - Math.pow(1 + r, -n)) : borrow / n;
    var monthlyIn = 0; d.budgets.forEach(function (b) { if (b.mode === "saving" && String(raw.accounts || "").indexOf(b.account) >= 0) monthlyIn += B.amountAt(d, b, now) * ((d.byId[b.account] || {}).kind === "lisa" ? 1.25 : 1); });
    var monthsTo = monthlyIn > 0 ? Math.max(0, Math.ceil((need - g.saved) / monthlyIn)) : null, ready = monthsTo !== null ? new Date(new Date().getFullYear(), new Date().getMonth() + monthsTo, 1).toLocaleDateString("en-GB", {month: "short", year: "numeric"}) : "";
    var ltv = Math.round(borrow / price * 100);
    var chips = function (list, cur, act, fmt, lead) { return '<div class="chips fit" style="margin-top:6px"' + (lead ? " data-lead" : "") + ">" + list.map(function (v) { return '<button type="button" class="chip" data-a="' + act + '" data-v="' + v + '" aria-pressed="' + (v === cur) + '">' + fmt(v) + "</button>"; }).join("") + "</div>"; };
    var html = card('<div class="small muted">Your first home' + (g.parts.length > 1 ? ", together" : "") + '</div><div style="font-size:24px;font-weight:800;font-family:var(--head)">' + (ready ? "Ready around " + esc(ready) : M0(g.saved) + " saved") + "</div>" +
      '<div style="margin:10px 0 6px">' + bar(need ? g.saved / need * 100 : 0, null, "var(--k-save)") + '</div><div class="small">' + M0(g.saved) + " saved of " + M0(need) + " needed</div>" +
      (g.parts.length ? '<div class="small muted">' + g.parts.map(function (x) { return esc(x.owner === me() ? "Your " : person(x.owner).name + "'s ") + esc(x.name) + " " + M0(x.amount); }).join(" · ") + "</div>" : "") +
      (monthlyIn ? '<div class="small muted">Going in each month: about ' + M0(monthlyIn) + " including the Lifetime ISA bonus</div>" : ""));
    html += card("<h2>Try the numbers</h2>" + '<div class="small muted" style="margin-top:8px">House price</div>' + chips([200000, 250000, 300000, 350000], price, "hprice", function (v) { return isEasy() ? M0(v) : "£" + v / 1000 + "k"; }) +
      '<div class="small muted" style="margin-top:12px">Deposit</div>' + chips([0, 10, 15, 25, 40], depPct, "hdep", function (v) { return v ? v + "%" : "Your goal"; }, true) +
      '<div class="two"><label class="f">Interest rate %<input type="number" step="0.1" inputmode="decimal" data-c="hrate" value="' + rate + '"></label><label class="f">Years<input type="number" inputmode="numeric" data-c="hterm" value="' + term + '"></label></div>' +
      '<div class="list" style="margin-top:10px">' + li("Deposit", Math.round(deposit / price * 100) + "% of the price", num(M0(deposit))) + li("Fees and moving", "Survey, solicitor, moving van", num(M0(fees))) + li("You need", "", num(M0(need))) +
      li("You borrow", ltv + (isEasy() ? "% of the price" : "% loan to value") + (ltv <= 60 ? ": the cheapest rates" : ltv <= 75 ? ": good rates" : ltv <= 85 ? "" : ": fewer, pricier deals"), num(M0(borrow))) + li("Mortgage each month", rate + "% over " + term + " years", num(M0(monthly))) +
      li("Can you use a Lifetime ISA?", price <= 450000 ? "Yes: the home is under £450,000" : "No: a Lifetime ISA only works for homes up to £450,000", num(price <= 450000 ? "Yes" : "No", price <= 450000 ? "good" : "bad")) + "</div>" +
      '<p class="tiny muted" style="margin:10px 0 0">Estimates only. A mortgage broker will give you the real figures.</p>');
    return html;
  };

  // ----- Net worth
  SCREENS.networth = function () {
    var d = db(), p = me(), now = todayIso(), nw = B.netWorth(d, p, now), vals = [];
    for (var i = 11; i >= 0; i--) { var dt = new Date(); dt.setMonth(dt.getMonth() - i, 1); var iso = i ? dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-01" : now; if (iso >= B.startOf(d, p)) vals.push(B.netWorth(d, p, iso).total); }
    var own = nw.rows.filter(function (r) { return !r.owe; }), owe = nw.rows.filter(function (r) { return r.owe; });
    return card('<div class="small muted">Everything you own, minus what you owe</div><div style="font-size:34px;font-weight:800;font-family:var(--head)">' + M0(nw.total) + "</div>" + (vals.length > 1 ? chart(vals, 320, 110, {label: "Net worth over the year"}) : "")) +
      card('<div class="row"><h2>You own</h2>' + num(M0(nw.own)) + '</div><div class="list" style="margin-top:6px">' + own.map(function (r) { return li(esc(r.name), "", num(M0(r.amount))); }).join("") + "</div>") +
      (owe.length ? card('<div class="row"><h2>You owe</h2>' + num(M0(nw.owe)) + '</div><div class="list" style="margin-top:6px">' + owe.map(function (r) { return li(esc(r.name), "", num(M0(-r.amount))); }).join("") + "</div>") : "");
  };

  // ----- Debts
  SCREENS.debts = function () {
    var d = db(), p = me(), now = todayIso(), html = "", ls = B.loans(d, p, now);
    ls.forEach(function (l) { html += loanCard(l, true); });
    // (what's owed for shared bills and split payments is money owed too: said here as the partner tab says it, with the
    // same way to settle it, so this list isn't short of it)
    var q = partner(), bt = q ? B.between(d, p, now) : null, nm = q ? esc(person(q).name || "your partner") : "";
    if (bt && (bt.owedToMe > 0.004 || bt.iOwe > 0.004)) html += card('<div class="row"><span style="font-weight:700">Shared bills and payments</span>' + num(M(bt.owedToMe > 0.004 ? bt.owedToMe : bt.iOwe)) + '</div><div class="small muted">' + (bt.owedToMe > 0.004 ? nm + " owes you" : "You owe " + nm) + "</div>" +
      '<button type="button" class="btn ghost sm" style="margin-top:10px" data-a="settle" data-v="' + (bt.owedToMe > 0.004 ? "in" : "out") + '">' + (bt.owedToMe > 0.004 ? esc(shortName(person(q).name)) + " has paid me" : "I've paid " + esc(shortName(person(q).name))) + "</button>");
    B.accountsOf(d, p).filter(function (a) { return a.kind === "credit"; }).forEach(function (a) { var v = B.balances(d, now)[a.id] || 0; html += card('<div class="row"><span style="font-weight:700">' + esc(a.name) + "</span>" + num(M(-v)) + '</div><div class="small muted">' + esc(a.purpose || "") + "</div>"); });
    return (html || '<p class="empty">No debts or IOUs. Nice.</p>') + '<button type="button" class="btn dash" data-a="new" data-v="loans">Add money owed</button>';
  };

  // ----- Insights
  // How the money's going, from when you started Budgie: this week against the same days last month, where each
  // budget is heading by payday, the days you spent nothing, the food shop month by month and how much of what comes
  // in is saved. The engine works each one out (spendWeek, forecast, noSpend, savingRates); anything set against a
  // "usual" uses full months only, as the first month is short.
  SCREENS.insights = function () {
    var d = db(), p = me(), now = todayIso(), st = B.startOf(d, p), per = B.periodAt(d, p, now), pers = [per], html = "";
    html += weekCard(d, p, now) + forecastCard(d, p, now) + noSpendCard(d, p, now);
    for (var i = 0; i < 5; i++) { var pv = B.prevPeriod(d, p, pers[0]); if (!pv || pv.start >= pers[0].start || pv.next <= st) break; pers.unshift(pv); }
    var buds = d.budgets.filter(function (b) { return b.person === p && b.mode !== "saving"; });
    var focus = buds.filter(function (b) { return /food/i.test(b.name); })[0] || buds[0];
    if (focus) {
      // (the month still going is the lighter bar)
      if (isEasy()) pers = pers.slice(-3);
      var vals = pers.map(function (pk) { var s = B.budgetState(d, p, pk)[focus.id]; return s ? s.spent : 0; }), max = Math.max.apply(null, vals.concat([1]));
      html += card(khead("spend", esc(budName(focus)) + " each month") + '<div class="bars k-spend" style="height:150px">' + vals.map(function (v, i) { return '<div><span class="num" style="font-size:11px">' + M0(v) + '</span><i class="' + (i === vals.length - 1 ? "plan" : "") + '" style="height:' + Math.max(2, Math.round(v / max * 100)) + 'px"></i><span>' + esc(monthLabel(pers[i].name)) + "</span></div>"; }).join("") + "</div>");
    }
    html += rateCard(d, p, now);
    var subs = 0, subNames = []; d.bills.forEach(function (b) { if (b.person === p && /sub/i.test(b.category || "")) { var y = 0; B.occurrences(d, b, now, B.addDays(now, 365)).forEach(function (o) { y += o.amount; }); subs += y; subNames.push([b.name, y]); } });
    html += yearCard(taxYearStart(now), true);
    return html;
  };
  // a card's heading with its kind of money's chip, and something on the right (a total, say)
  var khead = function (k, title, right) { return '<div class="row" style="align-items:center"><span class="khead">' + kchip(k) + "<h2>" + title + "</h2></span>" + (right || "") + "</div>"; };
  var dayRange = function (a, b) { return a === b ? B.nice(a) : a.slice(0, 7) === b.slice(0, 7) ? (+a.slice(8)) + " to " + B.nice(b).replace(/^\w+ /, "") : B.nice(a).replace(/^\w+ /, "") + " to " + B.nice(b).replace(/^\w+ /, ""); };
  // this week (counted from payday, as weekly budgets are) against the same days last month, and the budgets that
  // changed most
  function weekCard(d, p, now) {
    var w = B.spendWeek(d, p, now), pv = w.prev;
    var line = (w.from === now ? "Today" : "Since " + B.nice(w.from)) + (pv ? " · " + M0(pv.total) + " by now last month" : "");
    var rows = w.budgets.slice(0, 3).map(function (r) {
      var why = r.change === null ? "" : Math.abs(r.change) < 0.5 ? "Same as last month" : M0(Math.abs(r.change)) + (r.change > 0 ? " more" : " less") + " than last month";
      return li(esc(budName(r)), why, num(M0(r.now)));
    }).join("");
    return card(khead("spend", "Spending this week", num(M0(w.total))) + '<p class="small muted" style="margin:6px 0 0">' + esc(line) + "</p>" + (rows ? '<div class="list" style="margin-top:4px">' + rows + "</div>" : ""));
  }
  // where each budget is heading by payday: spent so far (solid), where it's heading (lighter) and the budget (the mark)
  function forecastCard(d, p, now) {
    var f = B.forecast(d, p, now); if (!f.budgets.length) return "";
    var rows = f.budgets.map(function (b) {
      var end = b.end === null ? b.spent : b.end, top = Math.max(b.avail, end, b.spent, 0.01), right = "";
      var track = '<div class="bar wrap" aria-hidden="true" style="margin-top:6px"><i style="width:' + Math.min(100, end / top * 100).toFixed(1) + '%;background:color-mix(in srgb, var(--k-spend) 30%, var(--card))"></i><i style="width:' + Math.min(100, b.spent / top * 100).toFixed(1) + '%;background:var(--k-spend)"></i>' + (top > b.avail + 0.004 ? '<b style="left:calc(' + (b.avail / top * 100).toFixed(1) + '% - 1px)"></b>' : "") + "</div>";
      if (b.under !== null) right = b.under <= -0.5 ? num(M0(-b.under) + " over", "bad") : b.mode === "oneoff" ? num(M0(b.under) + " left") : b.under >= 0.5 ? num(M0(b.under) + " under", "good") : num("On budget");
      var why = M0(b.spent) + " of " + M0(b.avail) + (b.usual !== null ? " · usually " + M0(b.usual) : "") + track;
      return li(esc(budName(b)), why, right, "payments", f.period.start + "|" + b.id);
    }).join("");
    return card(khead("spend", "By payday", '<span class="small muted">' + esc(B.nice(f.period.next)) + "</span>") + (f.early ? '<p class="small muted" style="margin:6px 0 0">Too early to tell until ' + esc(B.nice(f.sure)) + ".</p>" : "") + '<div class="list" style="margin-top:4px">' + rows + "</div>");
  }
  // the days you spent nothing this month, one mark a day (the rest of the month still to come), and the longest run
  function noSpendCard(d, p, now) {
    var n = B.noSpend(d, p, now); if (!n.days) return "";
    var togo = Math.max(0, B.diff(n.from, B.periodAt(d, p, now).next) - n.days), L = n.longest, marks = n.list.map(function (x) { return x.spent ? "<i></i>" : '<i class="on"></i>'; }).join("");
    for (var i = 0; i < togo; i++) marks += '<i class="to"></i>';
    var line = "This month" + (L.days ? " · longest run since you started " + L.days + " day" + (L.days === 1 ? "" : "s") + ", " + dayRange(L.from, L.to) : "");
    return card(khead("spend", "No-spend days", num(String(n.count))) + '<div class="days k-spend" aria-hidden="true">' + marks + '</div><p class="small muted" style="margin:8px 0 0">' + esc(line) + "</p>");
  }
  // what's saved out of new money in, month by month (the month still going is the lighter bar)
  // (in Easy read, only the last three months, so their names fit in full: see monthLabel)
  function rateCard(d, p, now) {
    var rs = B.savingRates(d, p, now, 6); if (!rs.length) return "";
    if (isEasy()) rs = rs.slice(-3);
    var cur = rs[rs.length - 1], pc = function (r) { return r.pct === null ? "–" : r.pct + "%"; }, max = Math.max.apply(null, rs.map(function (r) { return r.pct || 0; }).concat([1]));
    return card(khead("save", "Recorded saving rate", num(pc(cur))) + '<div class="bars k-save" style="height:150px">' + rs.map(function (r) { return '<div><span class="num" style="font-size:11px">' + pc(r) + '</span><i class="' + (r.current ? "plan" : "") + '" style="height:' + Math.max(2, Math.round((r.pct || 0) / max * 100)) + 'px"></i><span>' + esc(monthLabel(r.period.name)) + "</span></div>"; }).join("") + "</div>");
  }
  // a pay month's name under a bar ("Dec 2026"): its month, in full for Easy read
  function monthLabel(name) { var m = String(name || "").slice(0, 3); return isEasy() ? FULL_MONTH[m] || m : m; }
  function taxYearStart(iso) { var y = +iso.slice(0, 4); return (iso.slice(5) >= "04-06" ? y : y - 1) + "-04-06"; }
  // the tax year in money: in Insights all year ("so far"), and on Today for the first weeks after 6 April
  function yearCard(start, soFar) {
    if (!B.yearReview) return "";
    var r; try { r = B.yearReview(db(), me(), start); } catch (e) { return ""; }
    if (!r || !(r.in > 0)) return ""; // nothing to show until a payday has happened in the year
    // ("2026/27" is shorthand: Easy read says which April to which April)
    var y = +start.slice(0, 4), label = isEasy() ? "tax year, April " + y + " to April " + (y + 1) : y + "/" + String(y + 1).slice(2);
    var top = (r.spent || []).slice().sort(function (a, b) { return b.amount - a.amount; }).slice(0, 3);
    return '<h2 class="h2">' + (soFar ? "This tax year so far" : "Your " + label + " in money") + "</h2>" + card('<div class="list">' +
      li("Money in", soFar ? (isEasy() ? "From " + esc(B.nice(r.from)) + " " + esc(r.from.slice(0, 4)) : esc(label) + ", from " + esc(B.nice(r.from))) : "", num(M0(r.in))) +
      (r.saved >= 0 ? li("Saved", r.savedPct !== undefined ? r.savedPct + "% of what came in" : "", num(M0(r.saved))) : li("Took out of savings", "More came out of savings than went in", num(M0(-r.saved), "warn"))) +
      (top.length ? li("Where most of it went", top.map(function (x) { return esc(x.name) + " " + M0(x.amount); }).join(" · "), "") : "") +
      (r.lisa && (r.lisa.paidIn || r.lisa.bonus) ? li("Lifetime ISA", "Paid in " + M0(r.lisa.paidIn) + " · bonus " + M0(r.lisa.bonus), "") : "") +
      (r.biggestMonth ? li("Biggest month", esc(r.biggestMonth.name || r.biggestMonth.month), num(M0(r.biggestMonth.amount))) : "") +
      (r.noSpendDays ? li("No-spend days", "", num(String(r.noSpendDays))) : "") + "</div>", "flush");
  }

  // ----- Gifts
  SCREENS.gifts = function () {
    var d = db(), gs = (tables().gifts || []).filter(function (g) { return g.person === me() && !g.deleted; }), by = {}, html = "";
    gs.forEach(function (g) { (by[g.occasion || "Other"] = by[g.occasion || "Other"] || []).push(g); });
    Object.keys(by).forEach(function (occ) {
      var list = by[occ], plan = 0, spent = 0; list.forEach(function (g) { plan += +g.limit || 0; if (g.bought === true || g.bought === "TRUE" || g.bought === "true") spent += +g.cost || +g.limit || 0; });
      html += '<h2 class="h2">' + esc(occ) + ' <span class="small muted" style="font-weight:500">' + M0(spent) + " of " + M0(plan) + "</span></h2>" + card('<div class="list">' + list.map(function (g) { var bought = g.bought === true || /^true$/i.test(String(g.bought)); return li(esc(g.name) + (bought ? ' <span class="tiny good">bought</span>' : ""), esc(g.idea || "") + (g.date ? " · " + esc(B.nice(B.parseDate(g.date))) : ""), num(M0(bought ? (+g.cost || +g.limit || 0) : (+g.limit || 0))), "edit", "gifts:" + g.id); }).join("") + "</div>", "flush");
    });
    return (html || '<p class="empty">No gift ideas yet. Only you can see your list, so surprises stay surprises.</p>') + '<button type="button" class="btn dash" data-a="new" data-v="gifts">Add a gift idea</button>';
  };

  // ----- Things to check (figures Budgie had to guess when it was set up)
  function checkList() { return demoOn() || !me() ? [] : B.checks(db(), me(), todayIso()); }
  function checkRows(list) {
    return list.map(function (c) {
      return '<div class="li" style="flex-wrap:wrap;gap:8px"><span class="grow" style="min-width:200px"><span class="what">' + esc(MT(c.text)) + "</span></span>" +
        '<span style="display:flex;gap:8px;margin-left:auto">' + (c.action ? '<button type="button" class="btn sm" data-a="chk" data-v="' + esc(c.id) + '">' + (c.action === "go" ? "Check" : "Change") + "</button>" : "") +
        '<button type="button" class="btn ghost sm" data-a="chkok" data-v="' + esc(c.id) + '">' + (c.action ? "It's right" : "Done") + "</button></span></div>";
    }).join("");
  }
  SCREENS.checks = function () {
    var list = checkList();
    if (!list.length) return '<p class="empty">All checked. Nice. Everything Budgie guessed has been confirmed.</p>';
    // (a Lifetime ISA or cash ISA due its monthly look is no guess from setting up: said as what it is)
    var monthly = list.filter(function (c) { return /^(lisa|isa)-month-/.test(String(c.id)); }).length, guessed = list.length - monthly;
    return '<p class="small muted" style="margin:0 4px 10px">' + (guessed ? "When Budgie was set up it had to guess a few figures. Change them, or tell Budgie they\'re right." + (monthly ? " " : "") : "") + (monthly ? "Update what\'s in your ISA" + (monthly > 1 ? "s" : "") + " from " + (monthly > 1 ? "their apps" : "its app") + "." : "") + "</p>" + card('<div class="list">' + checkRows(list) + "</div>", "flush");
  };
  function checksSheet() {
    var list = checkList(); if (!list.length) return;
    openSheet('<h2>A few things to check</h2><p class="muted">Budgie guessed these when it was set up. Change any that are wrong, or tell it they\'re right. You can find them later in Settings.</p><div class="list">' + checkRows(list) + '</div><button type="button" class="btn ghost wide" style="margin-top:12px" data-a="sheetclose">Later</button>');
  }
  function markChecked(id) { if (id && !demoOn() && /^\{/.test(String(getSetting("check:" + id, "")))) setting("check:" + id, "done"); }

  // ----- Settings
  SCREENS.settings = function () {
    var w = cap(potWord(true)), todo = checkList(), groups = [
      ["You", [["list:income", "Pay and money coming in", "Paydays, pay rises, one-offs"], ["account", "Your account", (person().name || "") + " · " + (person().bank || "")], ["bank", "Bank connection", bankLabel()], ["emailset", "Emails", /^true$/i.test(String(getSetting("email.sunday", ""))) ? "Sunday email on: to " + getSetting("email.to", "") : (CLASSIC ? "Sunday round-up and To do reminders" : "The Sunday email, and moves to make")]]],
      ["Your money", [["bills", "Bills and subscriptions", "Add, change or stop a bill"], ["list:budgets", "Budgets", "Food, fun and the rest"], ["list:accounts", w, "What each one is for"], ["goals", "Goals", "House, car, holidays"], ["gifts", "Gifts", "Ideas and spending"]]],
      ["Together", [["sharing", "Partner and sharing", "What " + (person(partner()).name || "your partner") + " can see"], ["list:splits", "How you split things", "For example 2 parts to 1"], ["list:transfers", "Regular payments to " + (person(partner()).name || "partner"), "Like your rent share"], ["debts", "Money owed between you", "Things one of you paid for, paid back"]]],
      ["Linked apps", [["linked", "Peckish and Caledonite", "Food shops from Peckish, and paydays and bills in your calendar"]]],
      ["App", [["themes", "Themes", themeLabel()], ].concat(CLASSIC || openChallenges() ? [["challenges", "Questions about moves", challengeLabel()]] : []).concat([["toggle:easy", "Easy read", isEasy() ? "On: simpler screens in an easy-to-read font" : "Simpler screens in an easy-to-read font"], ["toggle:lock", "Fingerprint lock", lockOn() ? "On: Budgie checks it's you when you open it" : "Check it's you before showing anything"], ["toggle:hide", "Hide amounts", S.prefs.hide ? "On: tap the eye to peek" : "Cover numbers with £••••"], ["toggle:demo", "Show and tell", demoOn() ? "On: sample data" : "Show Budgie to someone, with made-up money"], ["sync", "Google Sheet and sync", demoOn() ? "Not used in Show and tell" : syncLabel()], ["importcsv", "Import a bank statement", "Add payments from a CSV file"]])]
    ];
    var todoG = todo.filter(function (c) { return !/^(lisa|isa)-month-/.test(String(c.id)); }).length;
    if (todo.length) groups.unshift(["To check", [["checks", todo.length + " thing" + (todo.length === 1 ? "" : "s") + (todoG === todo.length ? " Budgie guessed" : " to check"), todoG === todo.length ? "Confirm or change them" : todoG ? "Confirm them, and update what's in your ISAs" : "Update what's in your ISAs"]]]);
    // (Budgie 2: Settings is how Budgie is set up for you. Bills, goals, gifts, money owed and the look are each in More
    // once, so the two lists never repeat each other)
    if (!CLASSIC) groups.forEach(function (g) { g[1] = g[1].filter(function (it) { return ["bills", "goals", "gifts", "debts", "themes"].indexOf(it[0]) < 0; }); });
    // (questioning a move's workings is in the old layout's To do: in the new one the row is only there while something waits)
    if (!CLASSIC && !(db().challenges || []).some(function (c) { return c.person === me() && c.status !== "done"; })) groups.forEach(function (g) { g[1] = g[1].filter(function (it) { return it[0] !== "challenges"; }); });
    return groups.map(function (g) {
      return '<div class="secthead">' + esc(g[0]) + "</div>" + card('<div class="list">' + g[1].map(function (it) {
        if (/^toggle:/.test(it[0])) { var k = it[0].slice(7), on = k === "easy" ? isEasy() : k === "hide" ? S.prefs.hide : k === "lock" ? lockOn() : demoOn(); return '<label class="li check" style="padding:12px 0"><span class="grow"><span class="what">' + esc(it[1]) + '</span><span class="why">' + esc(it[2]) + '</span></span><input type="checkbox" data-c="toggle" data-v="' + k + '"' + (on ? " checked" : "") + "></label>"; }
        return li(esc(it[1]), esc(it[2]), "", "go", it[0]);
      }).join("") + "</div>", "flush");
    }).join("") + '<p class="tiny muted" style="text-align:center;margin:18px 0">Budgie ' + APP_VERSION + " · engine " + B.VERSION + "</p>";
  };
  function openChallenges() { return (db().challenges || []).filter(function (c) { return c.person === me() && c.status !== "done"; }).length; }
  function challengeLabel() { var n = openChallenges(); return n ? n + " waiting for a look" : "Moves you said don't look right"; }
  function themeLabel() { var sp = Object.prototype.hasOwnProperty.call(TH.SPECIAL, S.prefs.special) ? TH.SPECIAL[S.prefs.special] : null; return sp ? sp.name : (S.prefs.mode === "dark" ? "Dark" : S.prefs.mode === "light" ? "Light" : "Matches your phone") + ", " + ((Object.prototype.hasOwnProperty.call(TH.COLOURS, S.prefs.colour) ? TH.COLOURS[S.prefs.colour] : {}).name || (/^#/.test(S.prefs.colour || "") ? (TH.nameOf(S.prefs.colour) || "your own colour") : "standard colour")); }
  function syncLabel() { return S.lastError ? "Not synced: " + S.lastError : S.lastSync ? "Synced " + ago(S.lastSync) : "Connected"; }
  function ago(t) { var s = Math.round((Date.now() - t) / 1000); return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago"; }

  SCREENS.themes = function () {
    var p = S.prefs, cur = String(p.colour || (me() === "sophie" || me() === "sam" ? "green" : "blue")), own = Object.prototype.hasOwnProperty;
    var keyOf = function (hex) { var k = Object.keys(TH.COLOURS).filter(function (n) { return TH.COLOURS[n].light.toUpperCase() === hex.toUpperCase(); })[0]; return k || hex.toUpperCase(); };
    var curHex = own.call(TH.COLOURS, cur) ? TH.COLOURS[cur].light : /^#[0-9a-f]{6}$/i.test(cur) ? cur.toUpperCase() : TH.COLOURS.blue.light;
    var onPalette = TH.PALETTE.some(function (h) { return h.toUpperCase() === curHex.toUpperCase(); });
    var html = card('<h2>Light or dark</h2><div class="seg" style="margin-top:10px" role="group">' + [["light", "Light"], ["dark", "Dark"], ["system", "Auto", "Match your phone"]].map(function (m) { return '<button type="button" data-a="tmode" data-v="' + m[0] + '"' + (m[2] ? ' aria-label="' + m[2] + '"' : "") + ' aria-pressed="' + (p.mode === m[0] && !p.special) + '">' + m[1] + "</button>"; }).join("") + "</div>" +
      '<h2 style="margin-top:20px">Colour</h2><div class="swatches" role="group" aria-label="Colours">' + TH.PALETTE.map(function (h) { var k = keyOf(h), nm = TH.nameOf(h) || (own.call(TH.COLOURS, k) ? TH.COLOURS[k].name : "Colour"); return '<button type="button" data-a="tcolour" data-v="' + k + '" aria-label="' + esc(nm) + '" title="' + esc(nm) + '" aria-pressed="' + (!p.special && h.toUpperCase() === curHex.toUpperCase()) + '" style="background:' + h + '"></button>'; }).join("") + "</div>" +
      (!p.special && onPalette ? '<p class="swname">' + esc(TH.nameOf(curHex) || "") + "</p>" : "") +
      '<label class="pickcol' + (!p.special && !onPalette ? " on" : "") + '"><span class="dot"' + (!p.special && !onPalette ? ' style="background:' + curHex + '"' : "") + '></span><span class="grow"><span class="what">Pick any colour</span><span class="why">' + (!onPalette ? "Yours: " + curHex : "Everything takes a hint of it") + '</span></span><input type="color" data-c="tcustom" value="' + curHex.toLowerCase() + '" aria-label="Pick any colour"></label>');
    // the themes, in three groups: the one you're using opens first
    var curSp = own.call(TH.SPECIAL, p.special) ? TH.SPECIAL[p.special] : null, grp = S.ui.tgroup || (curSp && curSp.group) || "light";
    var inGrp = Object.keys(TH.SPECIAL).filter(function (k) { return TH.SPECIAL[k].group === grp; });
    html += '<h2 class="h2">Themes</h2><div class="seg tgroups" role="group" aria-label="Kinds of theme">' + TH.GROUPS.map(function (g) {
      var n = Object.keys(TH.SPECIAL).filter(function (k) { return TH.SPECIAL[k].group === g[0]; }).length;
      return '<button type="button" data-a="tgroup" data-v="' + g[0] + '" aria-label="' + esc(g[1]) + ", " + n + ' themes" aria-pressed="' + (grp === g[0]) + '">' + esc(g[1].split(" ")[0]) + "</button>";
    }).join("") + '</div><div class="tgrid">' + inGrp.map(function (k) {
      var t = TH.SPECIAL[k], v = t.vars;
      return '<button type="button" class="tcard" data-a="tspecial" data-v="' + k + '" aria-pressed="' + (p.special === k) + '"><span class="tprev" style="background:' + v.bg + ";border-radius:" + v.radius + '"><span class="tbar" style="background:' + v.hero + ";color:" + v["hero-ink"] + ";font-family:" + v.head + '">£245</span><span class="tmini" style="background:' + v.card + ";color:" + v.ink + ";border:1px solid " + v.line + '"><i style="background:' + v.good + '"></i><i style="background:' + v.bad + '"></i><b style="background:' + v.accent + '"></b></span></span>' +
        '<span class="what" style="font-family:' + v.head + '">' + esc(t.name) + '</span><span class="why">' + esc(t.note) + "</span></button>";
    }).join("") + "</div>" + (p.special ? '<button type="button" class="btn ghost wide" style="margin-top:12px" data-a="tspecial" data-v="">Back to my colour</button>' : "");
    html += card('<h2>Text size</h2><div class="seg fit" style="margin-top:10px" role="group">' + [["small", "Small"], ["normal", "Normal"], ["large", "Large"], ["larger", "Larger"]].map(function (s) { return '<button type="button" data-a="tsize" data-v="' + s[0] + '" aria-pressed="' + ((p.size || "normal") === s[0]) + '">' + s[1] + "</button>"; }).join("") + "</div>" +
      '<label class="li check" style="margin-top:6px"><span class="grow"><span class="what">Easy read</span><span class="why">The Lexend font, simpler screens, fewer extra numbers</span></span><input type="checkbox" data-c="toggle" data-v="easy"' + (isEasy() ? " checked" : "") + "></label>");
    return html;
  };

  // ----- Bank connection (read-only: balances, payments, pots or Spaces)
  async function bankCall(action, extra, signal) {
    if (demoOn() || !S.cfg) throw new Error("Not connected to your sheet");
    var j = await askSheet(Object.assign({key: S.cfg.k, action: action}, extra || {}), signal); if (!j.ok) throw new Error(sheetSaid(j));
    return j;
  }
  function bankRefresh() { if (S.bankRefreshing) return S.bankRefreshing; S.bankRefreshing = bankCall("bank.status").then(function (j) { S.bank = j.bank || {}; S.bank.at = Date.now(); render(true); return S.bank; }, function (e) { S.bank = Object.assign(S.bank || {}, {err: e.message}); render(true); }).finally(function () { S.bankRefreshing = null; }); return S.bankRefreshing; }
  // Opening Budgie reads your bank first (at most every 10 minutes on this phone), so a move you've just made in your
  // bank app is in To do as done, rather than waiting for the 15-minute read. Quiet: it only redraws if something changed.
  function quietBankCheck() {
    if (demoOn() || !S.cfg || S.bankSyncing || S.quietBank || (S.bank && (S.bank.needsReconnect || S.bank.provider === ""))) return;
    var last = +LS.get("budgie.bankAuto", 0) || 0; if (Date.now() - last < 10 * 60000) return;
    LS.set("budgie.bankAuto", Date.now());
    S.quietBank = bankCall("bank.syncNow", {}).then(function (j) { if (j && (j.added || j.updated)) return sync(false); }, function () {}).then(function () { S.quietBank = null; render(true); });
  }
  function bankName() { var b = (S.bank && S.bank.provider) || (/starling/i.test(person().bank || "") ? "starling" : "monzo"); return b === "starling" ? "Starling" : "Monzo"; }
  function bankLabel() { var b = S.bank; if (demoOn()) return "Not used in Show and tell"; if (!b || !b.provider) return "Payments and balances from " + (person().bank || "your bank") + ", read-only"; if (b.needsReconnect) return bankName() + ": needs reconnecting"; return bankName() + (b.connected ? ": connected" + (b.lastSync ? ", checked " + ago(b.lastSync) : "") : ": not finished setting up"); }
  // the ones Budgie couldn't place at all: its guesses already count, so only these need you
  function unplacedRows() { return reviewRows().filter(function (x) { return !x.budget && !x.billId && !x.partOf && +x.amount > 0; }); }
  function reviewRows() { var p = me(); return (tables().transactions || []).filter(function (x) { return x.person === p && !x.deleted && (x.review === true || /^true$/i.test(String(x.review))); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }); }
  SCREENS.bank = function () {
    if (demoOn()) return card("<p>Show and tell is on, so there's no bank to connect.</p>");
    var b = S.bank, name = person().bank || "your bank", isStarling = /starling/i.test(name) || (b && b.provider === "starling");
    if (!b) { bankRefresh(); return '<p class="empty">Checking…</p>'; }
    var safety = '<div class="banner small"><b>Read-only.</b> Budgie only reads your balances, payments and ' + (isStarling ? "Spaces" : "pots") + ". It can't move or send money. Your " + (isStarling ? "key" : "sign-in") + " is kept inside your Google Sheet's script, never on this phone or anywhere else, and you can switch it off at any time" + (isStarling ? " by deleting the key on Starling's developer site." : " by disconnecting here or in the Monzo app.") + "</div>";
    if (b.err && !b.provider) return card('<p class="bad small">' + esc(b.err) + '</p><button type="button" class="btn ghost sm" data-a="bankre">Try again</button>');
    if (b.waitingForApproval) return safety + card('<h2>Nearly there</h2><p class="muted">Open the Monzo app and approve Budgie. Once you have, Budgie brings in your payments within a minute or two.</p><button type="button" class="btn ghost wide" data-a="bankre">I\'ve approved it</button>');
    // needing reconnecting isn't the same as never connected: that screen has Reconnect (Monzo) and Disconnect
    if (!b.connected && !b.needsReconnect) {
      var url = esc((S.cfg || {}).u || "");
      if (isStarling) return safety + card('<h2>Connect Starling</h2><ol class="steps">' +
        '<li>On a computer or your phone\'s browser, go to <b>developer.starlingbank.com</b> and sign up with the email you use for Starling.</li>' +
        '<li>Open <b>Personal access</b>, link your account and approve it in the Starling app.</li>' +
        '<li>Create a <b>personal access token</b>. Tick only boxes that end in <b>:read</b>: you need <b>account-list:read</b>, <b>balance:read</b> and <b>transaction:read</b>, and <b>account:read</b>, <b>savings-goal:read</b> and <b>space:read</b> help with Spaces. Leave everything else unticked. Budgie turns away a key that could move money.</li>' +
        '<li>Copy the token and paste it here.</li></ol>' +
        '<label class="f">Your token<input type="text" class="secret" id="stTok" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste it here"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="bankstarling">Connect</button><p class="tiny muted" style="margin:8px 0 0">The token goes straight to your Google Sheet\'s script and is never shown again. Afterwards, clear your keyboard\'s clipboard history so it isn\'t kept there.</p>');
      return safety + card('<h2>Connect Monzo</h2><ol class="steps">' +
        '<li>Go to <b>developers.monzo.com</b> and sign in with your Monzo email, then approve it in the Monzo app.</li>' +
        '<li>Open <b>Clients</b> and make a <b>New OAuth Client</b>. Name: Budgie. Logo: leave empty. Redirect URL: <span class="copy">' + url + '</span> <button type="button" class="linkbtn" data-a="bankcopy">Copy</button>. Confidentiality: <b>Confidential</b>.</li>' +
        '<li>Copy the <b>Client ID</b> and <b>Client secret</b> into the boxes below and tap Connect.</li>' +
        '<li>Monzo opens: sign in, then approve Budgie in the Monzo app. Budgie fetches your history straight away.</li></ol>' +
        '<label class="f">Client ID<input type="text" id="mzId" autocomplete="off" autocapitalize="off" spellcheck="false"></label><label class="f">Client secret<input type="text" class="secret" id="mzSecret" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>' +
        '<button type="button" class="btn wide" style="margin-top:12px" data-a="bankmonzo">Connect Monzo</button><p class="tiny muted" style="margin:8px 0 0">Every 90 days Monzo asks you to approve Budgie again in the Monzo app. Budgie reminds you a week before.</p>');
    }
    var d = db(), accs = B.accountsOf(d, me());
    // not matched yet: suggest the Budgie account with the same name ("Food" and "Food pot")
    var words = function (n) { return String(n || "").toLowerCase().replace(/\b(pot|space|account|the|my)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim(); };
    // (a credit account at the bank, like Monzo Flex, only goes with a credit account in Budgie, and the other way round:
    // with just one credit account, that's the one)
    var fits = function (x) { return accs.filter(function (a) { return (a.kind === "credit") === (x.kind === "credit"); }); };
    // (never one already matched, or suggested for another: one Budgie account is one account at the bank)
    var taken = {}; (b.accounts || []).forEach(function (x) { if (x.mappedTo) taken[x.mappedTo] = true; });
    // (nor a Lifetime ISA, ISA or pension kept with its own provider, whose value you type in from its app: a pot called
    // "LISA" at the bank is money on its way there, and matched, the bank's pot balance would replace the account's value)
    var ownValue = function (a) { return /^(lisa|isa|pension)$/.test(a.kind) && (d.valuations || []).some(function (v) { return v.account === a.id && !/^bk-/.test(String(v.id)); }); };
    var guess = function (x) { var pool = fits(x).filter(function (a) { return !taken[a.id] && !ownValue(a); }), hit = null; if (x.kind === "main") hit = pool.filter(function (a) { return a.id === B.mainOf(d, me()); })[0]; else if (x.kind === "credit" && pool.length === 1) hit = pool[0]; else { var w = words(x.name); hit = pool.filter(function (a) { return w && words(a.name) === w; })[0] || pool.filter(function (a) { var aw = words(a.name); return w && aw && (aw.indexOf(w) >= 0 || w.indexOf(aw) >= 0); })[0]; } if (hit) taken[hit.id] = true; return hit ? hit.id : ""; };
    S.ui.bankGuess = {};
    var rows = (b.accounts || []).map(function (x) {
      var unset = x.mappedTo === null || x.mappedTo === undefined, sug = unset ? guess(x) : "", cur = unset ? null : x.mappedTo, suggested = !!sug;
      if (suggested) S.ui.bankGuess[x.extId] = sug;
      return '<div class="li" style="flex-wrap:wrap;gap:6px"><span class="grow"><span class="what">' + esc(x.name) + '</span><span class="why">' + esc(({main: "Main account", pot: "Pot", space: "Space", credit: "Credit"})[x.kind] || "") + (x.balance !== undefined && x.balance !== null ? " · " + M(x.balance) : "") + (suggested ? ' · <span class="warn">looks like ' + esc(B.accName(d, sug)) + "</span>" : unset ? ' · <span class="warn">not matched yet</span>' : "") + "</span></span>" +
        '<select data-c="bankmap" data-v="' + esc(x.extId) + '" aria-label="Which Budgie account is ' + esc(x.name) + '" style="flex:1 1 100%;min-width:0;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--card);padding:0 8px;max-width:100%">' + (unset ? '<option value="" selected disabled>Choose…</option>' : "") + '<option value=""' + (cur === "" ? " selected" : "") + ">Ignore it</option>" + fits(x).map(function (a) { return '<option value="' + esc(a.id) + '"' + (cur === a.id ? " selected" : "") + ">" + esc(a.name) + "</option>"; }).join("") + "</select></div>";
    }).join("");
    var nGuess = Object.keys(S.ui.bankGuess).length;
    var reN = unplacedRows().length;
    return card('<div class="row"><h2>' + esc(bankName()) + '</h2><span class="small ' + (b.needsReconnect ? "bad" : "good") + '" style="font-weight:700">' + (b.needsReconnect ? "Needs reconnecting" : "Connected") + "</span></div>" +
        '<div class="small muted">' + (b.lastSync ? "Last checked " + esc(ago(b.lastSync)) + ". " : "") + "Budgie checks every 15 minutes." + (b.reapproveBy ? " Approve it again in the Monzo app by " + esc(B.nice(String(b.reapproveBy).slice(0, 10))) + "." : "") + "</div>" +
        (b.lastError ? '<p class="small bad">' + esc(b.lastError) + "</p>" : "") +
        (reN ? '<button type="button" class="btn wide" style="margin-top:12px" data-a="go" data-v="review">Place ' + reN + " payment" + (reN === 1 ? "" : "s") + "</button>" : "") +
        '<div class="two fit" style="margin-top:12px"><button type="button" class="btn ghost" data-a="banksync"' + (S.bankSyncing ? ' disabled aria-busy="true"' : "") + '>' + (S.bankSyncing ? "Checking…" : "Check now") + '</button>' + (b.needsReconnect && b.provider === "monzo" ? '<button type="button" class="btn" data-a="bankmonzo2">Reconnect</button>' : "") + "</div>") +
      (rows ? '<h2 class="h2">Which is which' + infoBtn("bankmap") + "</h2>" + card('<div class="list">' + rows + "</div>", "flush") + (nGuess ? '<button type="button" class="btn wide" style="margin-top:10px" data-a="bankguess">Match ' + (nGuess === 1 ? "it" : "all " + nGuess) + " as suggested</button>" : "") : "") +
      safety + '<button type="button" class="btn danger wide" style="margin-top:14px" data-a="bankoff">Disconnect ' + esc(bankName()) + "</button>";
  };
  // new payments from the bank: check what they were for
  SCREENS.review = function () {
    var d = db(), list = reviewRows(), buds = spendBudgets(), q = shortName(person(partner()).name);
    if (!list.length) return '<p class="empty">All checked. Nice.</p>';
    var all = addBudgets(todayIso()), top = all.length > 4 ? all.slice(0, 3) : all;
    return '<p class="small muted" style="margin:0 4px 10px">Tap what each one was for. Budgie remembers for next time.</p>' + list.slice(0, 30).map(function (x) {
      // a payee Budgie hasn't seen before taking money from a pooled bill's pot (the flat bills): is it one of them?
      var pb = poolsIn(x.account, x.date)[0];
      if (pb && !isPoolBill(x.budget) && !getSetting("bank.rule." + shopKey(x), "") && !(S.ui.revNoPool || {})[x.id])
        return card('<div class="row"><span style="font-weight:700">' + esc(x.note || "Payment") + "</span>" + num(M(x.amount)) + '</div><div class="small muted">' + esc(B.nice(x.date)) + " · " + esc(B.accName(d, x.account)) + "</div>" +
          '<div style="font-weight:700;margin-top:10px">Part of ' + esc(String(pb.name).toLowerCase()) + '?</div><div class="two fit" style="margin-top:8px"><button type="button" class="btn sm" data-a="revpool" data-v="' + esc(x.id + "|" + pb.id) + '">Yes</button><button type="button" class="btn ghost sm" data-a="revpool" data-v="' + esc(x.id + "|") + '">No</button></div>');
      // (what it's down as now is always one of them)
      var opts = top.slice(); if (x.budget && !opts.some(function (b) { return b.id === x.budget; }) && d.byId[x.budget]) { if (all.length > 4) opts.pop(); opts.unshift(d.byId[x.budget]); }
      return card('<div class="row"><span style="font-weight:700">' + esc(x.note || "Payment") + "</span>" + num(M(x.amount)) + '</div><div class="small muted">' + esc(B.nice(x.date)) + " · " + esc(B.accName(d, x.account)) + "</div>" +
        '<div class="chips fit" style="margin-top:8px">' + opts.map(function (b) { return '<button type="button" class="chip" data-a="revbud" data-v="' + esc(x.id) + "|" + esc(b.id) + '" aria-pressed="' + (x.budget === b.id) + '">' + esc(budName(b)) + "</button>"; }).join("") +
        (buds.length > opts.length ? '<button type="button" class="chip" style="border-style:dashed" data-a="revmore" data-v="' + esc(x.id) + '">Other…</button>' : "") + "</div>" +
        '<div class="row' + (partner() ? " fit" : "") + '" style="margin-top:8px;align-items:center;gap:8px">' + (partner() ? '<button type="button" class="detail' + (revSplit(x) ? " on" : "") + '" data-a="revsplit" data-v="' + esc(x.id) + '">' + (revSplit(x) ? "Split with " + esc(q) : "Not split") + "</button>" : "<span></span>") +
        '<button type="button" class="btn sm" data-a="revok" data-v="' + esc(x.id) + '"' + (x.budget ? "" : " disabled") + ">Right</button></div>");
    }).join("") + (list.some(function (x) { return x.budget; }) ? '<button type="button" class="btn ghost wide" style="margin-top:12px" data-a="revall">All the rest look right</button>' : "");
  };
  // the same as the sheet's bankMerchantKey_: store numbers and the like are dropped
  // the split a learned rule suggests for this payment ("budget|split"), applied only when you confirm it
  function splitHint(x) { if (x.splitHint) return String(x.splitHint); var r = String(getSetting("bank.rule." + shopKey(x), "") || ""), k = r.split("|"); return k[1] || ""; }
  function revSplit(x) { var o = (S.ui.revSplit || {})[x.id]; return o !== undefined ? o : (x.split || splitHint(x)); }
  // ("(Peckish)" on a shop Peckish logged isn't part of the shop's name; the same words as the sheet's bank feed)
  function merchantKey(name) { return String(name || "").toLowerCase().replace(/[^a-z]+/g, " ").replace(/\b(stores?|ltd|limited|plc|uk|gb|london|www|com|co|peckish)\b/g, " ").replace(/\s+/g, " ").trim(); }
  // the shop a payment was at as the bank names it (one you logged keeps your note, with the bank's name beside it), so
  // what you say about it is learned for the bank's next payment there
  function shopKey(x) { return merchantKey(x && (x.bankName || x.note)); }
  function shopName(x) { return String(x && (x.bankName || x.note) || ""); }
  function reviewSave(id, patch, learn) {
    var x = (tables().transactions || []).filter(function (r) { return r.id === id; })[0]; if (!x) return;
    var row = put("transactions", Object.assign({}, x, patch), true);
    // (a note with no letters, "12345678" say, names no shop: a rule for it would take every payment like that)
    if (learn && row.budget && shopKey(x)) setting("bank.rule." + shopKey(x), row.budget + (row.split ? "|" + row.split : ""));
    return row;
  }

  // ----- Linked apps: each gets its own limited link, never Budgie's full one
  var APPS = [["peckish", "Peckish", "Food shops you log in either app show in both, split half each. Peckish can only add food shops and see your food budget, nothing else.", "https://alertrobot.github.io/es-kitchen/", "Settings, then Linked apps, then Budgie"],
    ["caledonite", "Caledonite", "Your paydays and bills show in your calendar, plus what's left for fun until payday. Caledonite can only see those, and can't change anything.", "https://alertrobot.github.io/caledonite/", "Settings, then Linked apps, then Budgie"]];
  SCREENS.linked = function () {
    if (demoOn()) return card("<p>Show and tell is on, so there's nothing to link.</p>");
    var st = S.appsState || {};
    if (!S.appsState) bankCall("app.status").then(function (j) { S.appsState = j.apps || {}; render(true); }, function () { S.appsState = {}; render(true); });
    return '<p class="small muted" style="margin:0 4px 10px">Each app gets its own link that only lets it do its one job. Making a new link switches off the old one.</p>' + APPS.map(function (a) {
      var on = !!st[a[0]], made = S.ui.appLink && S.ui.appLink.app === a[0] ? S.ui.appLink.link : "";
      return card('<div class="row"><h2>' + a[1] + '</h2><span class="small ' + (on ? "good" : "muted") + '" style="font-weight:700">' + (on ? "Linked" : "Not linked") + '</span></div><p class="small muted">' + esc(a[2]) + "</p>" +
        (made ? '<label class="f">Your link for ' + a[1] + '<input type="text" class="secret" readonly value="' + esc(made) + '" id="appLinkOut"></label><div class="two fit" style="margin-top:8px"><button type="button" class="btn" data-a="applinkcopy">Copy it</button><a class="btn ghost fitlink" href="' + a[3] + '" target="_blank" rel="noopener">Open ' + a[1] + '</a></div><p class="tiny muted" style="margin:8px 0 0">In ' + a[1] + ": " + esc(a[4]) + ", and paste it. Then clear your clipboard.</p>" :
          '<div class="two fit" style="margin-top:8px"><button type="button" class="btn' + (on ? " ghost" : "") + '" data-a="applink" data-v="' + a[0] + '">' + (on ? "Make a new link" : "Link " + a[1]) + "</button>" + (on ? '<button type="button" class="btn danger" data-a="appunlink" data-v="' + a[0] + '">Unlink</button>' : "") + "</div>"));
    }).join("");
  };

  SCREENS.emailset = function () {
    var on = /^true$/i.test(String(getSetting("email.sunday", ""))), to = getSetting("email.to", "");
    return '<p class="small muted" style="margin:0 4px 10px">Every Sunday evening: your week, what\'s left until payday, bills coming up and anything to sort. Only what you\'d see in the app.</p>' +
      card('<label class="li check"><span class="grow"><span class="what">Send me the Sunday email</span></span><input type="checkbox" data-c="emailon"' + (on ? " checked" : "") + '></label><label class="li check"><span class="grow"><span class="what">' + (CLASSIC ? "To do reminders" : "Move reminders") + '</span><span class="why">' + (CLASSIC ? "An email when something new is in To do" : "An email when there\'s a new move to make, or money to pay back") + '</span></span><input type="checkbox" data-c="emailpots"' + (!/^(off|false|no|0)$/i.test(String(getSetting("email.pots", ""))) ? " checked" : "") + '></label><label class="f">Your email address<input type="email" id="emailTo" inputmode="email" autocomplete="email" value="' + esc(to) + '" placeholder="you@example.com"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="emailsave">Save</button>');
  };
  SCREENS.sharing = function () {
    var keys = [["balance", "Your Main account balance", "The last balance, without your payments"], ["bills", "Your bills, one by one", "Each bill's name, date and amount this pay month"], ["totals", "Your totals", "What you're saving, and your spending money each day"], ["cats", "Your budgets", "Food, fun and the rest: what's spent and what's left"], ["goals", "Your own goals", "Progress on goals that are just yours"], ["payments", "Each payment", "Every payment you log with its note, plus your pay, bills, budgets and balances"]];
    return '<p class="small muted" style="margin:0 4px 10px">Shared bills, split payments, money between you and joint goals are always shared. Gift lists never are.</p>' + card('<div class="list">' + keys.map(function (k) {
      var on = /^(true|yes|on|1)$/i.test(String(getSetting("share." + k[0], /^(payments|balance|bills)$/.test(k[0]) ? "false" : "true")));
      return '<label class="li check"><span class="grow"><span class="what">' + k[1] + '</span><span class="why">' + k[2] + '</span></span><input type="checkbox" data-c="share" data-v="' + k[0] + '"' + (on ? " checked" : "") + "></label>";
    }).join("") + "</div>", "flush");
  };

  SCREENS.sync = function () {
    if (demoOn()) return card("<p>Show and tell is on, so nothing is synced. Turn it off in Settings to go back to your own data.</p>");
    var c = S.cfg || {};
    return card('<div class="list">' + li("Status", esc(syncLabel()), "") + li("Waiting to sync", S.data.queue.length + " change" + (S.data.queue.length === 1 ? "" : "s"), "") + li("Signed in as", esc(person().name || "?"), "") + (S.lastSyncMs ? li("Last sync", (S.lastSyncMs / 1000).toFixed(1) + " seconds", "") : "") + "</div>" +
      '<div class="two fit" style="margin-top:10px"><button type="button" class="btn" data-a="syncnow">Sync now</button><button type="button" class="btn ghost" data-a="syncfull">Full refresh</button></div>') +
      '<div class="banner small">Your data lives in the <b>Budgie data</b> Google Sheet. Each tab is a table you can read, sort or back up. The formatted budget tabs refresh in the background. This phone keeps a copy so the app works offline. Bank imports run separately every 15 minutes; Sync now fetches the latest saved data.</div>' +
      card('<h2>Move to another phone</h2><p class="small muted">Open your connect link on the new phone. Keep it private: it lets anyone with it see your budget.</p><button type="button" class="btn danger sm" data-a="disconnect">Disconnect this phone</button>');
  };

  SCREENS.account = function () {
    var p = person();
    return card('<div class="list">' + li("Name", esc(p.name), "") + li("Bank", esc(p.bank || ""), "") + li("Calls them", esc(cap(potWord(true))), "") + li("Partner", esc(person(partner()).name || "None"), "") + "</div>") + '<p class="small muted" style="margin:10px 4px">Change these on the people tab of your Google Sheet.</p>';
  };

  // ----- generic lists and editors
  var LISTS = {
    income: {title: "Pay and money coming in", filter: function (r) { return r.person === me(); }, row: function (r) { return [r.name + (r.isPay ? " (payday)" : ""), B.describe(r), M(B.amountAt(db(), r, todayIso()))]; }, add: "Add money coming in"},
    budgets: {title: "Budgets", filter: function (r) { return r.person === me(); }, row: function (r) { return [r.name, ({daily: "Builds up each day", weekly: "Paced week by week", oneoff: "For one-offs", saving: "Saved on payday", remainder: "Gets whatever is left"})[r.mode || "daily"] + " · " + B.accName(db(), r.account), r.mode === "remainder" ? "What's left" : M(B.amountAt(db(), r, todayIso()))]; }, add: "Add a budget"},
    accounts: {title: "Accounts and " + "pots", filter: function (r) { return r.owner === me(); }, row: function (r) { return [r.name + (r.fallback ? " (covers going over)" : ""), ({main: "Main account", pot: "Pot or Space", saving: "Savings", isa: "ISA", lisa: "Lifetime ISA", pension: "Pension", credit: "Credit or overdraft"})[r.kind || "pot"] + (r.purpose ? " · " + r.purpose : ""), ""]; }, add: "Add an account"},
    splits: {title: "How you split things", filter: function () { return true; }, row: function (r) { return [r.name, describeShares(B.sharesAt(db(), r.id, todayIso())), ""]; }, add: "Add a split"},
    transfers: {title: "Regular payments", filter: function (r) { return r.from === me(); }, row: function (r) { return [r.name, B.describe(r) + " · to " + person(r.to).name, M(B.amountAt(db(), r, todayIso()))]; }, add: "Add a regular payment"}
  };
  function describeShares(s) {
    var d = db(), names = function (id) { return person(id).name || id; }, txt = String(s || "");
    var fixed = txt.match(/([a-z]+)\s*=\s*([\d.]+)/i); if (fixed) return names(fixed[1].toLowerCase()) + " pays " + M(+fixed[2]) + ", the rest by the other";
    var parts = []; txt.replace(/([a-z]+)\s*:\s*([\d.]+)/gi, function (_, a, b) { parts.push(names(a.toLowerCase()) + " " + b); }); return parts.length ? parts.join(" : ") + " parts" : "Half each";
  }
  // ----- dated changes: what a bill, pay, payment or budget will be from a date, listed and changed in one place
  function changesComing() { var now = todayIso(); return (tables().amounts || []).filter(function (x) { return x.item === EDIT.id && !x.deleted && x.amount !== "" && x.amount !== undefined && x.amount !== null && !x.shares && x.start > now; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; }); }
  function changesBlock() {
    var list = changesComing();
    return (list.length ? '<div class="row" style="margin-top:14px"><span style="font-size:13px;font-weight:600;color:var(--muted)">Changes coming</span>' + infoBtn("changes") + '</div><div class="list">' + list.map(function (x) { return li(esc(B.nice(x.start)), "", num(M(x.amount)), "chgedit", x.id); }).join("") + "</div>" : "") +
      '<button type="button" class="btn dash" data-a="chgnew">Change from a date</button>';
  }
  function chgSheet(id) {
    var x = id ? changesComing().filter(function (c) { return c.id === id; })[0] : null, tomorrow = B.addDays(todayIso(), 1);
    S.ui.chg = x ? x.id : "";
    openSheet('<h2>Change from a date</h2><label class="f">From<input type="date" id="chgDate" min="' + tomorrow + '" value="' + esc(x ? x.start : "") + '"></label><label class="f">New amount<input type="text" inputmode="decimal" id="chgAmt" placeholder="£" value="' + esc(x ? x.amount : "") + '"></label>' +
      '<button type="button" class="btn wide" style="margin-top:14px" data-a="chgsave">Save</button>' + (x ? '<button type="button" class="btn danger wide" style="margin-top:10px" data-a="chgdel">Remove this change</button>' : ""));
  }

  // ----- IOUs: what one is made of
  // who the IOU is owed by, as the form or the engine says it (direction: "in" means your partner owes you)
  function iouBorrower(direction) { var mine = direction === "out" || direction === "else", q = person(partner()); return {mine: mine, name: mine ? "You" : shortName(q.name)}; }
  // one item: its name and share, then the date, the full cost and how it is shared, then how much of it has been paid off
  function itemRow(x, bw, act) {
    var how = x.how === "half" ? "half " + M(x.share) : x.how === "all" ? "all " + (bw.mine ? "yours" : esc(bw.name) + "'s") : x.cost !== null && x.cost !== "" ? M(x.share) + " of it" : "";
    var det = [x.date ? esc(B.nice(x.date)) : "", x.cost !== null && x.cost !== "" ? M(x.cost) : "", how].filter(Boolean).join(" · ");
    var st = x.state === "paid" ? '<span class="why good">Paid off</span>' : x.state === "part" ? '<span class="why">' + M(x.left) + " of " + M(x.share) + " left</span>" : x.state === "credit" ? '<span class="why">Takes off ' + M(-x.share) + "</span>" : '<span class="why">Not started</span>';
    var inner = '<span class="grow"><span class="what">' + esc(x.name || "Item") + "</span>" + (det ? '<span class="why">' + det + "</span>" : "") + st + "</span>" + num(M(x.share));
    return act ? '<button type="button" class="li" data-a="' + act + '" data-v="' + esc(x.id) + '">' + inner + chev() + "</button>" : '<div class="li" style="padding:8px 0">' + inner + "</div>";
  }
  // an IOU as a card (Debts and Between you two): who owes whom, how much is left, what it's made of, what's next
  function loanCard(l, full) {
    var d = db(), p = me(), now = todayIso(), qp = person(l.lender === p ? l.borrower : l.lender), bw = {mine: l.borrower === p, name: shortName(person(l.borrower).name)};
    if (l.left < -0.004) return card('<h2>' + esc(l.name) + '</h2><div class="what">' + (l.lender === p ? "Return " + M(-l.left) + " to " + esc(qp.name) : esc(qp.name) + " returns " + M(-l.left) + " to you") + '</div><p class="small muted">It was paid back ' + M(-l.left) + ' more than it was for. Your Needs you list keeps track until it is given back.</p>');
    var who = l.lender === p ? esc(qp.name) + " owes you" : "You owe " + esc(qp.name), next = l.plan[0];
    var parts = l.items.length ? [] : l.notes.split(/\s*[;\n]\s*/).filter(Boolean);
    return '<button type="button" class="card li" style="display:block;text-align:left;padding:16px" data-a="edit" data-v="loans:' + esc(l.id) + '"><div class="row"><span style="font-weight:700">' + esc(l.name) + "</span>" + num(M(l.left)) + '</div><div class="small muted">' +
      (full ? who + " · " + M(l.paid) + " paid so far" : (l.lender === p ? esc(qp.name) + " pays you" : "You pay " + esc(qp.name)) + (next ? " " + M(next.amount) + " on " + esc(B.nice(next.date)) : "")) + "</div>" +
      (parts.length ? '<div class="tiny muted" style="margin-top:4px">' + parts.map(esc).join("<br>") + "</div>" : "") + '<div style="margin:8px 0">' + bar(l.pct) + "</div>" +
      (l.items.length ? '<div class="list">' + l.items.map(function (x) { return itemRow(x, bw); }).join("") + '</div><div class="row small" style="padding-top:8px;border-top:1px solid var(--line2);font-weight:700"><span>Total ' + M(l.amount) + '</span><span class="muted" style="font-weight:600">' + M(l.paid) + " of " + M(l.amount) + " paid back</span></div>" : "") +
      (full ? l.plan.slice(0, 4).map(function (r) { return '<div class="row small" style="padding:4px 0"><span>' + esc(B.nice(r.date) + (String(r.date).slice(0, 4) !== todayIso().slice(0, 4) ? " " + String(r.date).slice(0, 4) : "")) + "</span>" + num(M(r.amount)) + "</div>"; }).join("") : "") + "</button>";
  }
  // add, change or take off one item of the IOU being edited (kept in the draft until the IOU is saved)
  function itemSheet(id, draft) {
    var x = draft || null, bw = iouBorrower(EDIT.row.direction), its = EDIT.items;
    if (!x) {
      var old = id ? its.filter(function (i) { return i.id === id; })[0] : null;
      if (old) x = {id: old.id, name: old.name, date: old.date || "", cost: old.cost === "" ? "" : String(old.cost), share: String(old.share), note: old.note || "", mode: B.itemStates([old], 0)[0].how};
      // the first item of an IOU that has an amount already: it starts as that amount, under the IOU's name
      else x = {id: "", name: its.length ? "" : EDIT.row.name || "", date: "", cost: "", share: !its.length && +EDIT.row.amount > 0 ? String(EDIT.row.amount) : "", note: "", mode: "custom"};
    }
    S.ui.item = x;
    var cost = +String(x.cost).replace(/[£,\s]/g, "") || 0, shown = x.mode === "half" ? B.round(cost / 2) : x.mode === "all" ? B.round(cost) : null;
    var owes = bw.mine ? "What you owe for it" : "What " + esc(bw.name) + " owes for it", seg = function (m, t) { return '<button type="button" data-a="itemmode" data-v="' + m + '" aria-pressed="' + (x.mode === m) + '">' + t + "</button>"; };
    openSheet("<h2>" + (id || x.id ? "Change item" : "Add an item") + '</h2><label class="f">What it was<input type="text" id="liName" value="' + esc(x.name) + '"></label>' +
      '<div class="two"><label class="f">Date (optional)<input type="date" id="liDate" value="' + esc(x.date) + '"></label><label class="f">Full cost (optional)<input type="text" inputmode="decimal" id="liCost" placeholder="£" value="' + esc(x.cost) + '"></label></div>' +
      '<div class="seg fit" style="margin-top:14px" role="group" aria-label="How it is shared">' + seg("half", "Split half") + seg("all", bw.mine ? "All mine" : "All theirs") + seg("custom", "Custom") + "</div>" +
      (shown === null ? '<label class="f">' + owes + '<input type="text" inputmode="decimal" id="liShare" placeholder="£, or -£ if it takes off" value="' + esc(x.share) + '"></label>' : '<div class="row" style="margin-top:12px"><span class="small muted">' + owes + '</span><span class="num" id="liPrev">' + M(shown) + "</span></div>") +
      '<label class="f">Note (optional)<input type="text" id="liNote" value="' + esc(x.note) + '"></label>' +
      '<button type="button" class="btn wide" style="margin-top:14px" data-a="itemsave">Save item</button>' + (id || x.id ? '<button type="button" class="btn danger wide" style="margin-top:10px" data-a="itemdel">Remove item</button>' : ""));
  }
  function itemRead() {
    var x = S.ui.item || {}, g = function (i) { var el = $("#" + i); return el ? el.value : null; };
    ["Name", "Date", "Cost", "Share", "Note"].forEach(function (k) { var v = g("li" + k); if (v !== null) x[k.toLowerCase()] = v; });
    return x;
  }
  function loanItemsSave(loanId) {
    EDIT.items.forEach(function (x) {
      var was = EDIT.itemsOrig.filter(function (o) { return o.id === x.id; })[0];
      if (!was || JSON.stringify(was) !== JSON.stringify(x)) put("loanItems", {id: x.id, loan: loanId, name: x.name, date: x.date || "", cost: x.cost === "" ? "" : x.cost, share: x.share, note: x.note || ""}, true);
    });
    EDIT.removed.forEach(function (id) { del("loanItems", id, true); });
  }
  SCREENS.list = function (p) {
    var L = LISTS[p.table], rows = (db()[p.table] || []).filter(L.filter);
    S.view.p.title = L.title.replace("pots", potWord(true));
    return card('<div class="list">' + (rows.length ? rows.map(function (r) { var x = L.row(r); return li(esc(x[0]), esc(x[1]), x[2] ? num(x[2]) : "", "edit", p.table + ":" + r.id); }).join("") : '<p class="muted">Nothing here yet.</p>') + "</div>", "flush") + '<button type="button" class="btn dash" data-a="new" data-v="' + p.table + '">' + esc(L.add) + "</button>";
  };

  var SCHED = function () { return [{k: "unit", t: "how"}, {k: "start", t: "date", l: "Starts (or the first date)"}, {k: "end", t: "date", l: "Ends (leave empty for never)"}]; };
  var FORMS = {
    bills: {title: "Bill", fields: function () { return [{k: "name", t: "text", l: "Name"}, {k: "amount", t: "money", l: "Amount"}].concat(SCHED()).concat([{k: "account", t: "account", l: "Comes out of"}, {k: "category", t: "select", l: "Type", o: [["home", "Home and flat bills"], ["subscription", "Subscription"], ["phone", "Phone"], ["car", "Car"], ["health", "Health"], ["work", "Work and fees"], ["insurance", "Insurance"], ["other", "Other"]]}, {k: "split", t: "split", l: "Shared with your partner?"}, {k: "variable", t: "check", l: "The amount changes each time (like energy)"}, {k: "pool", t: "pool"}, {k: "setAside", t: "setaside"}, {k: "notes", t: "text", l: "Notes"}]); }, owner: "person"},
    income: {title: "Money coming in", fields: function () { return [{k: "name", t: "text", l: "Name"}, {k: "amount", t: "money", l: "Amount (after tax)"}].concat(SCHED()).concat([{k: "account", t: "account", l: "Goes into"}, {k: "isPay", t: "check", l: "This is my pay (it sets my pay periods)"}, {k: "notes", t: "text", l: "Notes"}]); }, owner: "person"},
    budgets: {title: "Budget", fields: function () { return [{k: "name", t: "text", l: "Name"}, {k: "amount", t: "money", l: "Amount each pay month (leave empty for whatever is left)"}, {k: "mode", t: "select", l: "How it works", info: "modes", o: [["daily", "Day to day"], ["weekly", "Weekly (food shops)"], ["oneoff", "One-offs"], ["saving", "Saving on payday"], ["remainder", "Whatever is left"]]}, {k: "account", t: "account", l: "Kept in", all: true}, {k: "carry", t: "unspent"}, {k: "start", t: "date", l: "Starts (optional)"}, {k: "end", t: "date", l: "Ends (optional)"}]; }, owner: "person"},
    accounts: {title: "Account", fields: function () { return [{k: "name", t: "text", l: "Name"}, {k: "kind", t: "select", l: "Kind", o: [["main", "Main account"], ["pot", "Pot or Space"], ["saving", "Savings pot"], ["isa", "ISA"], ["lisa", "Lifetime ISA"], ["pension", "Pension"], ["credit", "Credit or overdraft"]]}, {k: "purpose", t: "text", l: "What it's for"}, {k: "holdIn", t: "holdin", l: "Keep its money in"}, {k: "holdDays", t: "holddays", l: "Move it across"}, {k: "fallback", t: "check", l: "Covers going over budget (only one should)"}, {k: "order", t: "number", l: "Order on screen"}]; }, owner: "owner"},
    goals: {title: "Goal", fields: function () { return [{k: "name", t: "text", l: "Name"}, {k: "target", t: "money", l: "Target"}, {k: "due", t: "date", l: "Target date (optional)"}, {k: "kind", t: "select", l: "Kind", o: [["savings", "Saving for something"], ["house", "House deposit"], ["emergency", "Emergency fund"], ["car", "Car"], ["holiday", "Holiday"], ["other", "Other"]]}, {k: "accounts", t: "accounts", l: "Which accounts count towards it"}, {k: "extra", t: "money", l: "Plus money kept elsewhere (optional)"}, {k: "owners", t: "owners", l: "Whose goal"}, {k: "price", t: "money", l: "House price you're aiming for (house goals)"}, {k: "directOn", t: "directgoal"}, {k: "notes", t: "text", l: "Notes"}]; }, owner: "owners"},
    splits: {title: "Split", fields: function () { return [{k: "name", t: "text", l: "Name (for example Flat bills)"}, {k: "shares", t: "shares", l: "How it's shared"}]; }, owner: null},
    transfers: {title: "Regular payment", fields: function () { return [{k: "name", t: "text", l: "Name (for example Rent share)"}, {k: "amount", t: "money", l: "Amount"}].concat(SCHED()).concat([{k: "fromAccount", t: "account", l: "From your"}, {k: "toAccount", t: "account", l: "Into their", owner: partner()}, {k: "towards", t: "select", l: "Counts towards", o: [["", "Shared bills that month"]].concat(db().bills.filter(function (b) { return b.person === partner() && b.split; }).map(function (b) { return [b.id, "Next " + b.name]; })).concat([["none", "Not for shared bills"]])}, {k: "notes", t: "text", l: "Notes"}]); }, owner: "from"},
    loans: {title: "Money owed", fields: function () { return [{k: "name", t: "text", l: "What for"}, {k: "amount", t: "loanitems", l: "Total"}, {k: "direction", t: "select", l: "Who owes who", o: [["in", shortName(person(partner()).name) + " owes me"], ["out", "I owe " + shortName(person(partner()).name)], ["else", "I owe someone else"]]}, {k: "lenderName", t: "lender", l: "Who you owe"}, {k: "date", t: "date", l: "Date"}, {k: "account", t: "account", l: "Paid from (optional)", optional: true}, {k: "repay", t: "money", l: "Paid back each month"}, {k: "repayFrom", t: "date", l: "First repayment"}, {k: "repayDay", t: "number", l: "Day of the month"}, {k: "notes", t: "text", l: "Notes"}]; }, owner: "loan"},
    gifts: {title: "Gift", fields: function () { return [{k: "name", t: "text", l: "Who for"}, {k: "idea", t: "text", l: "Idea"}, {k: "occasion", t: "text", l: "Occasion (for example Christmas)"}, {k: "date", t: "date", l: "When"}, {k: "limit", t: "money", l: "Spend up to"}, {k: "bought", t: "check", l: "Bought"}, {k: "cost", t: "money", l: "What it cost"}, {k: "notes", t: "text", l: "Notes"}]; }, owner: "person"}
  };
  var EDIT = {};
  var DATED = /^(bills|income|transfers|budgets)$/;
  // a split that a bill or a payment from before today uses
  function splitUsed(id) { var d = db(), now = todayIso(); return d.bills.some(function (b) { return b.split === id && (b.start || "") < now; }) || d.transactions.some(function (x) { return x.split === id && x.date < now; }); }
  function openEditor(table, id) {
    var row = id ? Object.assign({}, (tables()[table] || []).filter(function (r) { return r.id === id; })[0] || {}) : {};
    // (a new row can start filled in, from an offer like "Add an Unplanned budget")
    if (!id && S.ui.preset && S.ui.preset.table === table) { Object.assign(row, S.ui.preset.row); S.ui.preset = null; }
    // (a split shows how it's shared today, which may come from a dated change)
    if (table === "splits" && id) row.shares = B.sharesAt(db(), id, todayIso());
    if (id && !canEditRow(table, row)) { toast("That belongs to " + (person(row.person || row.from || row.owner).name || "your partner") + ", so only they can change it"); return; }
    // (a loan from someone outside Budgie, Dad say, is kept by their name: you're the one paying it back)
    if (table === "loans" && row.id) { row.direction = row.lender === me() ? "in" : B.outsider(db(), row.lender) ? "else" : "out"; if (row.direction === "else") row.lenderName = person(row.lender).name; }
    // what an IOU is made of is edited as a draft and saved with it
    var iou = table === "loans" && id ? B.loans(db(), me(), todayIso()).filter(function (l) { return l.id === id; })[0] : null;
    if (iou) row.amount = iou.amount;
    if (table === "goals" && id) row.directOn = !!B.parseDate(getSetting("goal.direct." + id, ""));
    if (table === "accounts" && id) { row.holdIn = getSetting("hold." + id, ""); row.holdDays = String(B.holdDays(db(), id)); }
    // show what it costs today, which may come from a dated price change rather than the first amount
    var nowAmt = null;
    if (id && !(+row.dailyIncrease > 0) && DATED.test(table) && row.amount !== "" && row.amount !== undefined) { var live = db().byId[id]; nowAmt = live ? B.amountAt(db(), live, todayIso()) : +row.amount; row.amount = nowAmt; }
    EDIT = {table: table, id: id, row: row, orig: JSON.parse(JSON.stringify(row)), nowAmt: nowAmt}; S.ui.onTouched = false;
    if (table === "loans") {
      EDIT.items = iou ? iou.items.map(function (x) { return {id: x.id, name: x.name, date: x.date, cost: x.cost === null ? "" : x.cost, share: x.originalShare === undefined ? x.share : x.originalShare, note: x.note}; }) : [];
      EDIT.itemsOrig = JSON.parse(JSON.stringify(EDIT.items)); EDIT.paid = iou ? iou.paid : 0; EDIT.removed = [];
    }
    go("edit", {title: (id ? "Change " : "New ") + FORMS[table].title.toLowerCase()});
  }
  // what else uses a row that's about to be deleted. A pot or a split that something still coming round uses can't go
  // (its money would quietly drop out of every figure): it says what uses it. A budget with payments in it can, and
  // says they'll show as not counted.
  function deleteUses(t, id) {
    var d = db(), now = todayIso(), live = function (x) { return !(B.isIso(x.end) && x.end < now); }, out = {list: []};
    var name = function (x) { return x.name || ""; }, add = function (x, kind) { out.list.push([name(x), kind]); };
    if (t === "accounts") {
      var a = d.byId[id] || {};
      d.budgets.filter(function (b) { return live(b) && (b.account === id || b.to === id); }).forEach(function (b) { add(b, "Budget"); });
      d.bills.filter(function (b) { return live(b) && b.account === id; }).forEach(function (b) { add(b, "Bill"); });
      d.income.filter(function (b) { return live(b) && b.account === id; }).forEach(function (b) { add(b, "Money coming in"); });
      d.transfers.filter(function (b) { return live(b) && (b.fromAccount === id || b.toAccount === id); }).forEach(function (b) { add(b, "Regular payment"); });
      d.goals.filter(function (g) { return String(g.accounts || "").split(/[,\s]+/).indexOf(id) >= 0; }).forEach(function (g) { add(g, "Goal"); });
      if (out.list.length) { out.block = (a.name || "It") + " is still used"; out.fix = "Choose another " + potWord() + " or account for " + (out.list.length === 1 ? "it" : "them") + " first, then delete it."; }
      else if (a.fallback && B.fallbackOf(d, a.owner || me()) === id) { out.block = (a.name || "It") + " covers going over budget"; out.fix = "Tick that on another " + potWord() + " first, then delete this one."; }
      else if (a.kind === "main" && B.mainOf(d, a.owner || me()) === id) { out.block = "It's your main account"; out.fix = "Budgie needs a main account. Rename it instead."; }
      var n = d.transactions.filter(function (x) { return x.account === id; }).length;
      if (!out.block && n) out.note = n + " payment" + (n === 1 ? " was" : "s were") + " paid from it. They stay, but its balance stops counting.";
    } else if (t === "splits") {
      d.bills.filter(function (b) { return live(b) && b.split === id; }).forEach(function (b) { add(b, "Bill"); });
      if (out.list.length) { out.block = "It's still used"; out.fix = "Choose another way of sharing for " + (out.list.length === 1 ? "it" : "them") + " first, then delete it."; }
    } else if (t === "budgets") {
      var pays = d.transactions.filter(function (x) { return x.budget === id; }), tot = B.round(pays.reduce(function (s, x) { return s + (+x.amount || 0); }, 0));
      if (pays.length) out.note = (pays.length === 1 ? "1 payment (" : pays.length + " payments (") + M(tot) + ") " + (pays.length === 1 ? "is" : "are") + " filed to it. " + (pays.length === 1 ? "It" : "They") + " will show as not counted until you move " + (pays.length === 1 ? "it" : "them") + ".";
    }
    return out;
  }
  SCREENS.edit = function () {
    var F = FORMS[EDIT.table], r = EDIT.row, html = "";
    if (EDIT.table === "goals" && EDIT.id) { var gg = B.goals(db(), me(), todayIso()).filter(function (x) { return x.id === EDIT.id; })[0]; if (gg) html += '<div style="padding-bottom:6px;border-bottom:1px solid var(--line2);margin-bottom:4px">' + goalBody(gg) + "</div>"; }
    F.fields().forEach(function (f) { html += field(f, r); if (f.k === "amount" && EDIT.id && DATED.test(EDIT.table) && !(EDIT.table === "budgets" && r.mode === "remainder")) html += changesBlock(); });
    var canStop = EDIT.id && /bills|income|transfers|budgets/.test(EDIT.table);
    html += '<button type="button" class="btn wide" style="margin-top:18px" data-a="editsave">Save</button>';
    if (EDIT.id) html += '<div class="two fit" style="margin-top:10px">' + (canStop ? '<button type="button" class="btn line" data-a="editstop">' + (EDIT.table === "budgets" ? "Stop at next payday" : "Stop from today") + "</button>" : "") + '<button type="button" class="btn danger" data-a="editdelete">Delete</button></div>';
    return card(html);
  };
  function field(f, r) {
    var v = r[f.k] === undefined || r[f.k] === null ? "" : r[f.k], id = "fe-" + f.k, L = '<label class="f" for="' + id + '">' + esc(f.l || "") + "</label>";
    var input = function (type, extra) { return '<label class="f">' + esc(f.l) + '<input id="' + id + '" type="' + type + '" data-f="' + f.k + '" value="' + esc(v) + '"' + (extra || "") + "></label>"; };
    switch (f.t) {
      case "text": return input("text");
      case "number": return input("number", ' inputmode="numeric"');
      case "money": return input("text", ' inputmode="decimal" placeholder="£"');
      case "date": return input("date");
      case "holdin":
        // a pot can keep its money in a savings pot of yours (earning interest) until a few days before it pays out
        if (!EDIT.id || !/^(pot|saving)$/.test(String(r.kind || "pot"))) return "";
        var holders = B.accountsOf(db(), me()).filter(function (a) { return a.id !== EDIT.id && /^(pot|saving)$/.test(String(a.kind || "pot")) && !getSetting("hold." + a.id, ""); });
        if (!holders.length || B.accountsOf(db(), me()).some(function (a) { return getSetting("hold." + a.id, "") === EDIT.id; })) return "";
        return '<label class="f">' + esc(f.l) + '<select id="' + id + '" data-f="holdIn"><option value="">This pot</option>' + holders.map(function (a) { return '<option value="' + esc(a.id) + '"' + (v === a.id ? " selected" : "") + ">" + esc(a.name) + "</option>"; }).join("") + "</select></label>";
      case "holddays":
        if (!EDIT.id || !r.holdIn) return "";
        return '<label class="f">' + esc(f.l) + '<select id="' + id + '" data-f="holdDays">' + [1, 2, 3, 5, 7].map(function (n) { return '<option value="' + n + '"' + (String(v) === String(n) ? " selected" : "") + ">" + n + (n === 1 ? " day" : " days") + " before</option>"; }).join("") + "</select></label>";
      case "directgoal":
        // only when one of the goal's accounts is yours and isn't your main account (that's where it would be sent)
        var mineAcc = String(r.accounts || "").split(/[,\s]+/).some(function (id) { var a = db().byId[id]; return a && a.owner === me() && a.kind !== "main" && a.kind !== "credit"; });
        if (!mineAcc) return "";
        return '<label class="check"><input type="checkbox" data-f="directOn"' + (v === true ? " checked" : "") + ">Send one-off money and repayments here straight away" + "</label>" + '<div style="margin:-6px 0 0 36px">' + infoBtn("direct") + "</div>";
      case "unspent":
        // only for budgets that can have something left: day to day and weekly. Where it goes is the "whatever is left" budget
        // a one-off budget (Unplanned, Car upkeep) can build up over months instead of starting fresh
        if (r.mode === "oneoff") {
          var cm = (v === true || /^true$/i.test(String(v))) ? (+r.carryMonths || 0) : (+v > 0 ? +v : 0);
          return '<label class="f">Unspent on payday' + infoBtn("carry") + '<select data-f="carry">' + [[0, "Start fresh each month"], [3, "Build up, keep up to 3 months spare"], [6, "Build up, keep up to 6 months spare"], [12, "Build up, keep up to 12 months spare"]].map(function (o) {
            return '<option value="' + o[0] + '"' + (o[0] === cm || (cm && [3, 6, 12].indexOf(cm) < 0 && o[0] === 6) ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>";
        }
        if (!/^(daily|weekly)$/.test(r.mode || "daily")) return "";
        var rem = B.budgetsIn(db(), me(), B.periodAt(db(), me(), todayIso())).filter(function (b) { return b.person === me() && b.mode === "remainder"; })[0], keeps = v === true || /^true$/i.test(String(v)) || +v > 0;
        return '<label class="f">Unspent on payday' + infoBtn("carry") + '<select data-f="carry"><option value="true"' + (keeps ? " selected" : "") + '>Keep it for next month</option><option value="false"' + (keeps ? "" : " selected") + ">Let it go to " + esc(rem ? budName(rem) : "what\'s left") + "</option></select></label>";
      case "loanitems":
        var its = EDIT.items || [], sts = B.itemStates(its, EDIT.paid || 0), bw = iouBorrower(r.direction), tot = B.round(its.reduce(function (t, x) { return t + (+x.share || 0); }, 0));
        return (sts.length ? '<div class="f" style="font-size:13px;font-weight:600;color:var(--muted);margin-top:12px">What it\'s made of</div><div class="list">' + sts.map(function (x) { return itemRow(x, bw, "itemedit"); }).join("") + "</div>" : "") +
          (sts.length ? '<div class="row" style="margin-top:8px;padding-top:10px;border-top:1px solid var(--line2);font-weight:800"><span>Total</span><span class="num" id="iouTotal">' + M(tot) + "</span></div>" : input("text", ' inputmode="decimal" placeholder="£"')) +
          '<button type="button" class="btn dash" data-a="itemnew">Add an item</button>';
      case "pool":
        // an estimate the real bills count against (the flat bills): settled up each bills month, which starts on the day
        // chosen. Turned on (or the day changed), it counts from the bills month going now: never back over months paid
        // the old way
        // (a change to it counts from the next bills month that hasn't started, which it says)
        var sg = B.poolSegs({pool: EDIT.orig.pool}), lastSg = sg[sg.length - 1], onNow = !!lastSg && !lastSg.off;
        var pon = r.poolOn !== undefined ? r.poolOn === true : onNow, pday = poolDayOf(r), dopts = "", pend = lastSg && lastSg.from > todayIso() ? lastSg : null;
        for (var di = 1; di <= 28; di++) dopts += '<option value="' + di + '"' + (pday === di ? " selected" : "") + ">The " + ordinal(di) + "</option>";
        return '<label class="check"><input type="checkbox" data-f="poolOn"' + (pon ? " checked" : "") + ">It's an estimate: the real bills count against it</label>" +
          (pon ? '<label class="f">Bills months start on<select data-f="poolDay">' + dopts + "</select></label>" : "") +
          // (shared: what's left of a month goes back between you, or stays in the pot, for a holiday say)
          (pon && r.split ? '<label class="f">What\'s left each month<select data-f="leftover"><option value=""' + (r.leftover === "keep" ? "" : " selected") + '>Shared back between you</option><option value="keep"' + (r.leftover === "keep" ? " selected" : "") + ">Stays in the pot</option></select></label>" : "") +
          (pend ? '<p class="small muted" style="margin:6px 0 0">' + (pend.off ? "Stops" : "Changes") + " from " + esc(B.nice(pend.from)) + ".</p>" : "");
      case "setaside":
        // only for bills that come round once a year or every few months
        var rare = r.unit === "year" || r.unit === "once" ? r.unit === "year" : r.unit === "month" && +r.every >= 3;
        if (!rare) return "";
        var sa = !(r.setAside === false || /^false$/i.test(String(r.setAside)));
        return '<label class="check"><input type="checkbox" data-f="setAside"' + (sa ? " checked" : "") + '>Put a bit by each month so it\'s there when it comes</label>';
      case "check": return '<label class="check"><input type="checkbox" data-f="' + f.k + '"' + (v === true || /^true$/i.test(String(v)) ? " checked" : "") + ">" + esc(f.l) + "</label>";
      case "select": return '<label class="f">' + esc(f.l) + (f.info ? infoBtn(f.info) : "") + '<select data-f="' + f.k + '">' + f.o.map(function (o) { return '<option value="' + o[0] + '"' + (String(v || f.o[0][0]) === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>";
      // who you owe, when it's someone outside Budgie (their name only: Budgie never has their account)
      case "lender": return r.direction === "else" ? input("text", ' autocomplete="off" placeholder="For example Dad"') : "";
      case "account":
        // a loan is paid from the lender's account: only theirs to choose, so it's asked only when you lent it
        if (EDIT.table === "loans" && (r.direction === "out" || r.direction === "else")) return "";
        var own = f.owner || me(); return '<label class="f">' + esc(f.l) + '<select data-f="' + f.k + '">' + (f.optional ? '<option value="">None</option>' : "") + accOptions(v || (f.optional ? "" : B.mainOf(db(), own)), own, f.all ? null : /main|pot|saving|credit|isa|lisa|pension/) + "</select></label>";
      case "accounts": var sel = String(v).split(/[,\s]+/); return '<div class="f" style="font-size:13px;font-weight:600;color:var(--muted);margin-top:12px">' + esc(f.l) + "</div>" + db().accounts.map(function (a) { return '<label class="check" style="padding:6px 0"><input type="checkbox" data-fm="' + f.k + '" value="' + esc(a.id) + '"' + (sel.indexOf(a.id) >= 0 ? " checked" : "") + ">" + esc((a.owner === me() ? "" : person(a.owner).name + "'s ") + a.name) + "</label>"; }).join("");
      case "owners": var both = String(v || me()).split(/[,\s]+/).filter(Boolean).length > 1; return '<label class="f">' + esc(f.l) + '<select data-f="owners"><option value="' + esc(me()) + '">Just mine</option><option value="' + esc(me() + ", " + partner()) + '"' + (both ? " selected" : "") + ">Ours together</option></select></label>";
      case "split": return '<label class="f">' + esc(f.l) + '<select data-f="split"><option value="">No, it\'s just mine</option>' + db().splits.map(function (s) { return '<option value="' + esc(s.id) + '"' + (v === s.id ? " selected" : "") + ">" + esc(s.name) + "</option>"; }).join("") + "</select></label>";
      case "shares":
        var ppl = db().people, fixed = /=/.test(v), vals = {}; String(v).replace(/([a-z]+)\s*[:=]\s*([\d.]+)/gi, function (_, a, b) { vals[a.toLowerCase()] = b; });
        return '<label class="f">How<select data-sh="mode"><option value="parts">In parts (like 2 to 1)</option><option value="fixed"' + (fixed ? " selected" : "") + ">A fixed amount</option></select></label>" +
          '<div class="two">' + ppl.map(function (x) { return '<label class="f">' + esc(x.name) + '<input type="text" inputmode="decimal" data-sh="' + esc(x.id) + '" value="' + esc(vals[x.id] || "") + '" placeholder="' + (fixed ? "£ or empty" : "parts") + '"></label>'; }).join("") + "</div>";
      case "how":
        var unit = r.unit || "month", every = +r.every || 1, how = unit === "month" && every === 3 ? "quarter" : unit === "week" ? "week" : unit;
        var onV = r.on !== undefined && r.on !== "" ? String(r.on) : String(+(r.start || todayIso()).slice(8, 10));
        var days = ""; for (var i = 1; i <= 31; i++) days += '<option value="' + i + '"' + (onV === String(i) ? " selected" : "") + ">" + ordinal(i) + "</option>";
        var specials = ["last", "last working day", "first working day", "last friday", "last thursday", "first monday"].map(function (o) { return '<option value="' + o + '"' + (onV.toLowerCase() === o ? " selected" : "") + ">The " + o + "</option>"; }).join("");
        return '<label class="f">How often<select data-f="how"><option value="month"' + (how === "month" ? " selected" : "") + '>Every month</option><option value="day"' + (how === "day" ? " selected" : "") + '>Every day</option><option value="quarter"' + (how === "quarter" ? " selected" : "") + '>Every 3 months</option><option value="week"' + (how === "week" ? " selected" : "") + '>Every few weeks</option><option value="year"' + (how === "year" ? " selected" : "") + '>Every year</option><option value="once"' + (how === "once" ? " selected" : "") + '>Just once</option><option value="dates"' + (how === "dates" ? " selected" : "") + ">On set dates</option></select></label>" +
          (how === "month" || how === "quarter" ? '<label class="f">On<select data-f="on">' + days + specials + "</select></label>" : "") +
          (how === "week" ? '<label class="f">Every how many weeks<input type="number" inputmode="numeric" data-f="every" value="' + every + '"></label>' : "") +
          (how === "dates" ? '<label class="f">Dates (one per line)<textarea data-f="dates">' + esc(String(r.dates || "").split(/[,;]\s*/).join("\n")) + "</textarea></label>" : "") +
          (how !== "dates" && how !== "once" ? '<label class="f">If it lands on a weekend or bank holiday<select data-f="shift"><option value="">Stays on that day</option><option value="next working day"' + (/next/.test(r.shift || "") ? " selected" : "") + '>Next working day</option><option value="previous working day"' + (/prev/.test(r.shift || "") ? " selected" : "") + ">Working day before</option></select></label>" : "");
    }
    return "";
  }
  // the day a bill's bills months start on: its pool date's, else the day it's due (up to the 28th), else the 1st
  function poolDayOf(r) { if (r.poolDay) return +r.poolDay; var on = B.poolSegs({pool: EDIT.orig ? EDIT.orig.pool : r.pool}).filter(function (x) { return !x.off; }).slice(-1)[0]; if (on) return on.day; var d = parseInt(r.on, 10); return d >= 1 && d <= 28 ? d : 1; }
  function ordinal(n) { return n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"); }
  function readForm() {
    var r = EDIT.row, root = $("#main");
    root.querySelectorAll("[data-f]").forEach(function (el) {
      var k = el.dataset.f, v = el.type === "checkbox" ? el.checked : el.value;
      if (k === "how") { r.unit = v === "quarter" ? "month" : v; if (v !== "day") r.dailyIncrease = ""; if (v === "quarter") r.every = 3; else if (v !== "week") r.every = ""; return; }
      if (k === "dates") v = v.split(/\n+/).map(function (x) { return B.parseDate(x.trim()) || x.trim(); }).filter(Boolean).join(", ");
      r[k] = v;
    });
    var multi = {}; root.querySelectorAll("[data-fm]").forEach(function (el) { multi[el.dataset.fm] = multi[el.dataset.fm] || []; if (el.checked) multi[el.dataset.fm].push(el.value); });
    Object.keys(multi).forEach(function (k) { r[k] = multi[k].join(", "); });
    var sh = root.querySelector('[data-sh="mode"]');
    if (sh) { var fixed = sh.value === "fixed", bits = []; root.querySelectorAll("[data-sh]").forEach(function (el) { if (el.dataset.sh !== "mode" && el.value.trim()) bits.push(el.dataset.sh + (fixed ? "=" : ":") + el.value.trim().replace(/[£,]/g, "")); }); r.shares = bits.join(", "); }
    if (EDIT.table === "budgets" && r.carry !== undefined) { if (/^\d+$/.test(String(r.carry))) { r.carry = +r.carry > 0 ? +r.carry : false; delete r.carryMonths; } else { r.carry = r.carry === true || r.carry === "true"; delete r.carryMonths; } }
    // (a typo isn't saved as £0: it's kept as typed, and saving says so)
    EDIT.badNum = ""; EDIT.negNum = "";
    // (and nothing here is ever below £0: a minus typed by mistake would turn a bill into money coming in)
    ["amount", "target", "extra", "limit", "cost", "repay", "price"].forEach(function (k) { if (r[k] !== undefined && r[k] !== "") { var n = +String(r[k]).replace(/[£,\s]/g, ""); if (!isFinite(n) || Math.abs(n) > 1e7) EDIT.badNum = k; else { r[k] = B.round(n); if (n < 0 && !EDIT.negNum) EDIT.negNum = k; } } });
    return r;
  }
  function saveEditor() {
    var t = EDIT.table, r = readForm(), F = FORMS[t], now = todayIso();
    // (what's wrong is said, and the box it's in gets the focus)
    var bad = function (msg, k) { toast(msg); var el = k && document.querySelector('#main [data-f="' + k + '"]'); if (el) el.focus(); };
    if (EDIT.badNum) return bad("Check the amount: it isn't a number", EDIT.badNum);
    if (EDIT.negNum) return bad("Check the amount: it can't be below £0", EDIT.negNum);
    if (typeof r.name === "string") r.name = r.name.trim();
    if (!r.name && t !== "splits") return bad("Give it a name first", "name");
    // an amount is needed for anything that comes round (a budget only when it isn't "whatever is left")
    var needsAmount = /^(bills|income|transfers)$/.test(t) || (t === "budgets" && r.mode !== "remainder") || (t === "loans" && !(EDIT.items || []).length);
    if (needsAmount && (r.amount === "" || r.amount === undefined)) return bad(t === "budgets" ? "Type an amount, or choose Whatever is left" : "Type the amount", "amount");
    if (t === "goals" && !(+r.target > 0)) return bad("Type the target", "target");
    if (t === "loans" && !(EDIT.items || []).length && !(+r.amount > 0)) return bad("Type the total", "amount");
    // dates that can't happen: an end before the start, a list with something in it that isn't a date, every 0 weeks
    if (B.isIso(r.start) && B.isIso(r.end) && r.end < r.start) return bad("It ends before it starts. Check the dates.", "end");
    if (/^(bills|income|transfers)$/.test(t) && r.unit === "dates") {
      var ds = String(r.dates || "").split(/[,;]\s*/).filter(Boolean);
      if (!ds.length || ds.some(function (x) { return !B.isIso(x); })) return bad("Check the dates: one on each line, like 11 January 2027", "dates");
    }
    if (/^(bills|income|transfers)$/.test(t) && r.unit === "week" && !(/^\d+$/.test(String(r.every).trim()) && +r.every >= 1)) return bad("Every how many weeks: type a whole number, like 2", "every");
    // only one "whatever is left" budget each: a second would quietly get nothing
    if (t === "budgets" && r.mode === "remainder") {
      var rem2 = db().budgets.filter(function (b) { return b.person === (r.person || me()) && b.mode === "remainder" && b.id !== EDIT.id && !(B.isIso(b.end) && b.end < now); })[0];
      if (rem2) return bad(budName(rem2) + " already gets whatever is left. Choose another way for this one.", "mode");
    }
    // only one main account each: the engine only ever uses the first, so a second would quietly count as a pot
    if (t === "accounts" && r.kind === "main") {
      var main2 = db().accounts.filter(function (a) { return a.owner === (r.owner || (EDIT.id && (db().byId[EDIT.id] || {}).owner) || me()) && a.kind === "main" && a.id !== EDIT.id; })[0];
      if (main2) return bad(main2.name + " is already your main account. Choose another kind for this one.", "kind");
    }
    // (an amount paid back each month with no first repayment would plan nothing, and the IOU would look on track for ever)
    if (t === "loans" && r.direction === "else" && !String(r.lenderName || "").trim()) { toast("Say who you owe it to"); var ln0 = document.querySelector('#main [data-f="lenderName"]'); if (ln0) ln0.focus(); return; }
    if (t === "loans" && +r.repay > 0 && !B.isIso(r.repayFrom)) { toast("Say when the first repayment is"); var fr = document.querySelector('#main [data-f="repayFrom"]'); if (fr) fr.focus(); return; }
    if (!EDIT.id) r.id = newId(t.slice(0, 3));
    var savedNote = "";
    // a new budget counts from this pay month: with no start it would count in every month before it too, so a budget that
    // builds up (Unplanned, say) would start with money carried from months it didn't exist in, and old months would change
    if (!EDIT.id && t === "budgets" && !r.start) { var perNow = B.periodAt(db(), me(), now); if (perNow && perNow.start) r.start = perNow.start; }
    // a pooled bill turned on or off, or a new day: from the bills month going now (on), or the next one that hasn't
    // started (off, or a new day), as the engine works it out
    if (t === "bills" && r.poolOn !== undefined) { var lastS = B.poolSegs({pool: EDIT.orig.pool}).slice(-1)[0]; if (r.poolOn !== !!(lastS && !lastS.off) || (r.poolOn && +r.poolDay !== lastS.day)) r.pool = B.poolChange(db(), {id: r.id || "new", pool: EDIT.orig.pool || ""}, r.poolOn, +r.poolDay || poolDayOf(r), now); }
    delete r.poolOn; delete r.poolDay;
    // a split's shares can come from a dated change (amounts): the editor shows today's, but the split's own row keeps its
    // own, so earlier months keep theirs. Changing just the name changes only the name. Shared differently: from today
    // (a new dated change), or a mistake (corrected where today's shares come from: the dated change, or the split's row)
    if (t === "splits" && EDIT.id) {
      var baseS = (tables().splits || []).filter(function (x) { return x.id === r.id; })[0] || {}, newSh = String(r.shares || "");
      var curS = (tables().amounts || []).filter(function (x) { return x.item === r.id && x.shares && !x.deleted && x.start <= now; }).sort(function (a, b) { return a.start < b.start ? 1 : -1; })[0];
      if (newSh === String(EDIT.orig.shares || "") || (!curS && !splitUsed(r.id))) {
        if (newSh === String(EDIT.orig.shares || "")) r.shares = baseS.shares;
        put(t, r, true); toast("Saved"); leaveSaved(); return;
      }
      S.ui.amtFinish = function (fromToday) {
        if (fromToday) put("amounts", {id: newId("amt"), item: r.id, start: now, shares: newSh}, true);
        else if (curS) put("amounts", Object.assign({}, curS, {shares: newSh}), true);
        r.shares = fromToday || curS ? baseS.shares : newSh;
        put(t, r, true); toast("Saved" + (fromToday ? ": the new split counts from today" : "")); leaveSaved();
      };
      openSheet('<h2>From when?</h2><p class="muted">From today, earlier months keep the split they had. If it was a mistake, it\'s corrected ' + (curS ? "from " + esc(B.nice(curS.start)) : "for every month") + '.</p><button type="button" class="btn wide" data-a="amtwhen" data-v="today">From today</button><button type="button" class="btn ghost wide" style="margin-top:10px" data-a="amtwhen" data-v="always">It was a mistake</button>');
      return;
    }
    if (t === "goals") {
      var dKey = "goal.direct." + r.id, dNow = !!B.parseDate(getSetting(dKey, ""));
      if (!B.spareRules(db(), me(), now)) { if (r.directOn && !dNow) setting(dKey, now); else if (!r.directOn && dNow) setting(dKey, "off"); }
      delete r.directOn;
    }
    if (t === "accounts") {
      if (EDIT.id && "holdIn" in r) {
        var hNow = getSetting("hold." + r.id, ""), hNew = /^(pot|saving)$/.test(String(r.kind || "pot")) ? String(r.holdIn || "") : "";
        if (hNew !== hNow) setting("hold." + r.id, hNew);
        if (hNew && String(r.holdDays || "3") !== String(B.holdDays(db(), r.id))) setting("hold." + r.id + ".days", String(r.holdDays || "3"));
      }
      delete r.holdIn; delete r.holdDays;
      // only one pot covers going over budget: ticking it on another moves it there (the engine would only ever use one)
      if (r.fallback === true) {
        var fbWas = B.fallbackOf(db(), r.owner || me()), fbRow = fbWas && fbWas !== EDIT.id ? (tables().accounts || []).filter(function (x) { return x.id === fbWas; })[0] : null;
        if (fbRow) { put("accounts", Object.assign({}, fbRow, {fallback: false}), true); savedNote = ". It covers going over budget now, instead of " + fbRow.name; }
      }
    }
    if (F.owner === "person") r.person = r.person || me();
    if (F.owner === "owner") r.owner = r.owner || me();
    if (F.owner === "owners") r.owners = r.owners || me();
    if (F.owner === "from" && !EDIT.id) { r.from = me(); r.to = partner(); }
    if (t === "loans" && EDIT.items.length) r.amount = B.round(EDIT.items.reduce(function (a, x) { return a + (+x.share || 0); }, 0));
    if (t === "loans") { if (r.direction === "else") { r.lender = "out:" + String(r.lenderName).trim().replace(/\s+/g, " ").slice(0, 60); r.borrower = me(); } else if (r.direction === "out") { r.lender = partner(); r.borrower = me(); } else { r.lender = me(); r.borrower = partner(); } delete r.direction; delete r.lenderName; if (r.account && (db().byId[r.account] || {}).owner !== r.lender) r.account = ""; }
    if (/bills|income|transfers/.test(t) && !r.start) r.start = now;
    if (/bills|income|transfers/.test(t) && r.unit === "month" && (!r.on || (!EDIT.id && !S.ui.onTouched))) r.on = String(+r.start.slice(8, 10));
    // a day picked for "every month" means nothing once it's yearly, weekly or on set dates (a yearly one follows its start date)
    if (/bills|income|transfers/.test(t) && r.unit && r.unit !== "month" && (!EDIT.id || String(EDIT.orig.unit || "month") !== r.unit)) r.on = "";
    // a new amount on something that's been running: keep history, change from today
    var was = EDIT.nowAmt, base = (tables()[t] || []).filter(function (x) { return x.id === r.id; })[0] || {};
    var amountChanged = EDIT.id && DATED.test(t) && was !== null && r.amount !== "" && Math.abs(+was - +r.amount) > 0.004 && (EDIT.orig.start || "2000-01-01") < now;
    // the dated change (if any) that today's amount comes from
    var current = (tables().amounts || []).filter(function (x) { return x.item === r.id && !x.deleted && x.start <= now; }).sort(function (a, b) { return a.start < b.start ? 1 : -1; })[0];
    var finish = function (fromToday) {
      if (EDIT.id && DATED.test(t) && was !== null && r.amount !== "") {
        var newAmt = r.amount, differs = Math.abs(+was - +newAmt) > 0.004;
        r.amount = base.amount; // the first amount stays as it was unless it's the one being corrected
        if (!differs) {}
        else if (fromToday) put("amounts", {id: newId("amt"), item: r.id, start: now, amount: newAmt}, true);
        else if (current) put("amounts", Object.assign({}, current, {amount: newAmt}), true);
        else r.amount = newAmt;
      }
      put(t, r, true); if (t === "loans") loanItemsSave(r.id); markChecked(r.id); toast("Saved" + (fromToday ? ": the new amount counts from today" : "") + savedNote); leaveSaved();
    };
    if (amountChanged) {
      openSheet('<h2>From when?</h2><p class="muted">You changed it from ' + M(was) + " to " + M(r.amount) + ". From today, earlier months keep " + M(was) + ". If " + M(was) + " was a mistake, it\'s corrected " + (current ? "from " + esc(B.nice(current.start)) : "for every month") + '.</p><button type="button" class="btn wide" data-a="amtwhen" data-v="today">From today</button><button type="button" class="btn ghost wide" style="margin-top:10px" data-a="amtwhen" data-v="always">It was a mistake</button>');
      S.ui.amtFinish = finish; return;
    }
    finish(false);
  }

  // budgets you can log a payment against (not savings, and not a "what's left" that goes into an ISA)
  function spendBudgets(onDate) {
    var d = db(), p = me(), per = onDate ? B.periodAt(d, p, onDate) : null;
    // which budgets apply in a period is the engine's call (it uses the middle of the period)
    var list = per ? B.budgetsIn(d, p, per) : d.budgets;
    return list.filter(function (b) { return b.person === p && !b.hidden && b.mode !== "saving" && !(b.mode === "remainder" && /isa|lisa|saving|pension/.test((d.byId[b.account] || {}).kind || "")); });
  }
  // ----- import a bank statement
  SCREENS.importcsv = function () {
    var im = S.ui.imp, html = card('<p class="small muted" style="margin-top:0">Export a CSV from your ' + esc(person().bank || "bank") + ' app, then choose it here. Budgie skips anything you\'ve already logged and any bill it already knows about.</p><label class="f">CSV file<input type="file" accept=".csv,text/csv" data-c="csvfile"></label><label class="f">Which account is it from<select data-c="csvacc">' + accOptions((im && im.account) || B.mainOf(db(), me()), me(), /main|pot|credit/) + "</select></label>");
    if (im && im.rows) {
      var buds = spendBudgets();
      html += card('<div class="row"><h2>' + im.rows.length + " new payment" + (im.rows.length === 1 ? "" : "s") + '</h2><span class="small muted">' + im.skipped + " already in</span></div>" + '<div class="list" style="margin-top:6px">' + im.rows.map(function (r, i) {
        return '<div style="padding:8px 0"><label class="li" style="cursor:pointer;padding:4px 0"><input type="checkbox" class="tick" data-c="impon" data-v="' + i + '"' + (r.on ? " checked" : "") + '><span class="grow"><span class="what">' + esc(r.name) + '</span><span class="why">' + esc(B.nice(r.date)) + (r.why ? ' · <span class="warn">' + esc(r.why) + "</span>" : "") + "</span></span>" + num(M(r.amount)) + '</label><select data-c="impbud" data-v="' + i + '" aria-label="Budget for ' + esc(r.name) + '" style="width:calc(100% - 36px);min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--card);margin-left:36px;padding:0 8px">' + buds.map(function (b) { return '<option value="' + esc(b.id) + '"' + (b.id === r.budget ? " selected" : "") + ">" + esc(b.name.replace(/ \(what's left\)/, "")) + "</option>"; }).join("") + "</select></div>";
      }).join("") + '</div><button type="button" class="btn wide" style="margin-top:12px" data-a="impsave">Add the ticked ones</button>');
    }
    return html;
  };
  function parseCsv(text) {
    var rows = [], row = [], cur = "", q = false;
    for (var i = 0; i < text.length; i++) { var c = text[i]; if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; } else cur += c; }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x.trim(); }); });
  }
  function readStatement(text, account) {
    var rows = parseCsv(text), head = (rows.shift() || []).map(function (h) { return h.trim().toLowerCase(); });
    var col = function (re) { return head.findIndex(function (h) { return re.test(h); }); };
    var cD = col(/^date$|transaction date/), cA = col(/^amount|amount \(gbp\)|^value/), cN = col(/^name$|counter ?party|description|merchant|payee/), cT = col(/^type$|transaction type/);
    if (cD < 0 || cA < 0) throw new Error("Couldn't find the date and amount columns in that file");
    var d = db(), p = me(), out = [], skipped = 0, buds = spendBudgets();
    // money moving between your own pots, or to your partner, isn't spending: show it but leave it unticked
    var mine = B.accountsOf(d, p).map(function (a) { return a.name.toLowerCase(); }), q = (person(partner()).name || "").toLowerCase();
    var notSpend = function (name, type) { var n = String(name || "").toLowerCase(), t = String(type || "").toLowerCase(); return /pot transfer|space transfer|savings? transfer|flex|round.?up/.test(t + " " + n) || mine.some(function (m) { return m && n === m; }) || (q && (n === q || n.indexOf(q + " ") === 0)); };
    // (a shop Budgie has learned, from a payment you moved, goes where you said; eating out and takeaways are food, as
    // the bank feed files them; a chemist is fun)
    var guess = function (name) {
      var n = name.toLowerCase(), pick = function (re) { var b = buds.filter(function (x) { return re.test(x.name); })[0]; return b && b.id; };
      var key = merchantKey(name), rule = key ? String(getSetting("bank.rule." + key, "") || "").split("|")[0] : "";
      if (rule && buds.some(function (b) { return b.id === rule; })) return rule;
      return (/tesco|aldi|lidl|sainsbury|asda|morrisons|co-?op|waitrose|iceland|m&s|greggs|deliveroo|just eat|uber ?eats|mcdonald|domino|kfc|nando|burger king|pizza|takeaway/.test(n) && pick(/food|grocer/i)) ||
        (/shell|bp |esso|texaco|fuel|petrol/.test(n) && pick(/fuel|car/i)) || (/uber|trainline|bus|rail|tfl/.test(n) && pick(/travel/i)) ||
        (/boots|superdrug|cinema|netflix/.test(n) && pick(/fun|entertain/i)) || everyday || (buds[0] || {}).id;
    };
    // (a shop nothing knows goes to your everyday spending, as the bank feed files it: your choice in settings, or the
    // budget called fun or spending)
    var dflt = String(getSetting("bank.default", "") || ""), everyday = (buds.filter(function (b) { return b.id === dflt; })[0] || buds.filter(function (b) { return /fun|spend/i.test(b.name) && b.mode !== "oneoff"; })[0] || {}).id;
    rows.forEach(function (r) {
      var date = B.parseDate(r[cD]), amt = +String(r[cA]).replace(/[£,\s]/g, ""); if (!date || !(amt < 0)) return;
      amt = B.round(-amt); var name = cN >= 0 ? r[cN] : "Payment";
      var dup = d.transactions.some(function (x) { return x.person === p && Math.abs((+x.amount || 0) - amt) < 0.005 && Math.abs(B.diff(x.date, date)) <= 1; }) ||
        d.bills.some(function (b) { return b.person === p && B.occurrences(d, b, B.addDays(date, -3), B.addDays(date, 4)).some(function (o) { return Math.abs(o.amount - amt) < 0.5; }); });
      if (dup) { skipped++; return; }
      var skip = notSpend(name, cT >= 0 ? r[cT] : "");
      out.push({date: date, amount: amt, name: name, budget: guess(name), on: !skip, why: skip ? "Looks like a move between accounts, not spending" : ""});
    });
    return {rows: out, skipped: skipped, account: account};
  }

  // ----- the occurrence sheet (Coming up, calendar)
  function occSheet(key) {
    var c = last.coming[key]; if (!c) return;
    var it = db().byId[c.item], orig = key.split(/[@+]/)[1] || c.date, mine = canEditItem(c), html = "<h2>" + esc(c.name) + '</h2><p class="muted" style="margin:4px 0 10px">' + esc(B.nice(c.date)) + " · " + M(c.amount) + (c.account ? " · " + esc(c.account) : "") + (c.skipId ? " · Skipped" : c.paid ? " · Paid" + (c.via === "bank" ? " (seen at your bank)" : "") : "") + "</p>";
    if (c.table === "loans") {
      var l = db().byId[c.item];
      html += '<button type="button" class="btn wide" data-a="loanpaid" data-v="' + esc(key) + '">' + (l.lender === me() ? "It's been paid to me" : "I've paid it") + "</button>";
    } else if (mine) {
      var what = c.table === "income" ? "income" : c.table === "transfers" ? "regular payment" : "bill", edit = li("Change the " + what, "Amount, dates, where it comes from", "", "occdo", "edit|" + key);
      // a skipped one can be put back; one marked paid can have the tick taken off (not one the bank saw: it can see it)
      if (c.skipId) html += '<div class="list">' + li("Put it back", "It counts again", "", "occdo", "restore|" + key) + edit + "</div>";
      else html += '<div class="list">' + (c.table === "income" ? "" : c.paid ? (c.via === "bank" ? "" : li("It hasn't been paid", "Take the tick off", "", "occdo", "unpaid|" + key)) : li("It's been paid", "Just this one", "", "occdo", "paid|" + key)) +
        li("It didn't happen", "Just this one; the rest carry on", "", "occdo", "skip|" + key) + li("It was a different amount", "Just this one", "", "occdo", "amount|" + key) + li("It's on a different day", "Just this one", "", "occdo", "move|" + key) +
        edit + li("Stop it from today", "No more after today", "", "occdo", "stop|" + key) + "</div>";
    } else html += '<p class="small muted">This one belongs to ' + esc(person((it || {}).person || (it || {}).from).name) + ", so only they can change it.</p>";
    S.ui.occ = {key: key, c: c, orig: orig, it: it};
    openSheet(html + '<button type="button" class="btn ghost wide" style="margin-top:12px" data-a="sheetclose">Close</button>');
  }
  function occDo(kind) {
    var o = S.ui.occ, c = o.c, id = "x-" + c.item + "-" + o.orig;
    if (kind === "skip") { put("exceptions", {id: id + "-skip", item: c.item, date: o.orig, action: "skip"}); closeSheet(); toast(c.name + " on " + B.nice(c.date) + " won't count", {t: "exceptions", ids: [id + "-skip"]}); return; }
    if (kind === "paid") { put("exceptions", {id: id + "-paid", item: c.item, date: o.orig, action: "paid"}); closeSheet(); toast(c.name + " marked as paid", {t: "exceptions", ids: [id + "-paid"]}); return; }
    if (kind === "unpaid" && c.paidId) { del("exceptions", c.paidId, true); closeSheet(); toast("Tick taken off", {t: "exceptions", ids: [c.paidId], restore: true}); render(); return; }
    if (kind === "restore" && c.skipId) { del("exceptions", c.skipId, true); closeSheet(); toast(c.name + " is back", {t: "exceptions", ids: [c.skipId], restore: true}); render(); return; }
    if (kind === "amount") { openSheet("<h2>" + esc(c.name) + '</h2><label class="f">What it really was<input type="text" inputmode="decimal" id="occAmt" value="' + c.amount + '"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="occsave" data-v="amount">Save</button>'); return; }
    if (kind === "move") { openSheet("<h2>" + esc(c.name) + '</h2><label class="f">New date<input type="date" id="occDate" value="' + c.date + '"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="occsave" data-v="move">Save</button>'); return; }
    if (kind === "edit") { openEditor(c.table, c.item); return; }
    if (kind === "stop") { var r = Object.assign({}, db().byId[c.item]); var row = (tables()[c.table] || []).filter(function (x) { return x.id === c.item; })[0]; put(c.table, Object.assign({}, row, {end: B.addDays(todayIso(), 0)})); closeSheet(); toast(c.name + " stopped"); }
  }
  function calDay(iso) {
    var items = B.calendar(db(), me(), +iso.slice(0, 4), +iso.slice(5, 7) - 1)[iso] || [];
    items.forEach(function (c) { last.coming[c.key] = c; });
    openSheet("<h2>" + esc(B.nice(iso)) + "</h2>" + (items.length ? '<div class="list" style="margin-top:8px">' + items.map(function (c) { return li(esc(c.name), esc(c.account || ""), num((c.sign > 0 ? "+" : "−") + M(c.amount), c.sign > 0 ? "good" : ""), "occ", c.key); }).join("") + "</div>" : '<p class="muted">Nothing due.</p>') + '<button type="button" class="btn ghost wide" style="margin-top:12px" data-a="sheetclose">Close</button>');
  }

  // ---------- actions ----------
  var ACT = {
    tab: function (v) { go(v); if (v === "add") { var el = $("#addAmt"); if (el && !el.value) try { el.focus({preventScroll: true}); } catch (e) {} } }, // Add goes straight to typing the amount
    go: function (v) { if (/^list:/.test(v)) go("list", {table: v.slice(5)}); else go(v); }, back: back,
    sheetbg: function (v, el, e) { if (e.target === el) closeSheet(); }, sheetclose: function () { closeSheet(); },
    info: function (v) { var x = INFO[v]; if (x) openSheet("<h2>" + esc(x[0]) + '</h2><p class="muted">' + esc(x[1]) + '</p><button type="button" class="btn wide" data-a="sheetclose">Got it</button>'); },
    reveal: function () { S.ui.reveal = !S.ui.reveal; render(); },
    who: function () {
      if (demoOn()) { ACT.demoinfo(); return; }
      openSheet("<h2>" + esc(person().name) + '</h2><p class="muted">Signed in on this phone. ' + esc(syncLabel()) + '</p><button type="button" class="btn ghost wide" data-a="sheetgo" data-v="settings">Settings</button><button type="button" class="btn ghost wide" style="margin-top:10px" data-a="sheetgo" data-v="sync">Sync and backup</button>');
    },
    sheetgo: function (v) { go(v); },
    demoinfo: function () { openSheet('<h2>Show and tell</h2><p class="muted">Everything here is made up. Switch who you\'re looking at, or turn it off to go back to your own money.</p><div class="two fit"><button type="button" class="btn ghost" data-a="demoas" data-v="alex">See Alex</button><button type="button" class="btn ghost" data-a="demoas" data-v="sam">See Sam</button></div><button type="button" class="btn wide" style="margin-top:10px" data-a="demo" data-v="off">Turn off Show and tell</button>'); },
    demoas: function (v) { S.demo.me = v; dirty(); S.prefs.easy = null; go("today"); },
    demo: function (v) { setDemo(v === "on"); go("today"); },
    connect: function () { var v = ($("#connectLink") || {}).value || ""; connectFrom(v); },
    connectswitch: function () { closeSheet(); S.ui.connectOk = true; connectFrom(S.ui.pendingLink || ""); },
    moneyview: function (v) { S.ui.money = v; render(); }, moneyjump: function (v) { S.ui.money = "month"; S.ui.monthOff = +v || 0; render(); window.scrollTo(0, 0); }, month: function (v) { S.ui.monthOff += +v; render(); }, cal: function (v) { S.ui.calOff += +v; render(); },
    herosheet: function () { heroSheet(); },
    tour: function () { S.ui.tourI = 0; tourSheet(); },
    tournext: function () { S.ui.tourI = (S.ui.tourI || 0) + 1; if (S.ui.tourI >= tourCards().length) closeSheet(); else tourSheet(); },
    tourskip: function () { closeSheet(); },
    todomore: function () { S.ui.todoAll = !S.ui.todoAll; render(); },
    outsort: function (v) { LS.set("budgie.outSort", v === "amount" || v === "pot" ? v : "date"); render(); },
    outrow: function (v) {
      var r = (last.out || {})[v], d = db(); if (!r) return;
      if (r.kind === "payment") { paymentSheet(r.id); return; }
      if (r.pool) { go("pool", {bill: r.item, start: r.pool.start}); return; }
      if (r.kind === "loan" && r.status === "paid") { openEditor("loans", r.item); return; }
      last.coming[r.key] = {date: r.date, key: r.key, item: r.item, table: r.table, name: r.name, amount: r.kind === "loan" ? r.left : r.amount, sign: -1, account: B.accName(d, r.account), changed: r.changed,
        paid: r.status === "paid", via: r.via, skipId: r.skipId, paidId: r.paidId};
      occSheet(r.key);
    },
    calday: function (v) { calDay(v); }, occ: function (v) { occSheet(v); }, occskip: function (v) { occSheet(v); occDo("skip"); }, occdo: function (v) { var k = v.split("|"); occDo(k[0]); },
    occsave: function (v) {
      var o = S.ui.occ, c = o.c, id = "x-" + c.item + "-" + o.orig;
      if (v === "amount") { var raw = String(($("#occAmt") || {}).value || "").replace(/[£,\s]/g, ""), a = +raw; if (raw === "" || !(a >= 0)) return; put("exceptions", {id: id + "-amount", item: c.item, date: o.orig, action: "amount", amount: B.round(a)}); }
      if (v === "move") { var nd = ($("#occDate") || {}).value; if (!nd) return; put("exceptions", {id: id + "-move", item: c.item, date: o.orig, action: "move", newDate: nd}); }
      closeSheet(); toast("Saved. Your budget has updated.");
    },
    loanpaid: function (v) {
      var c = last.coming[v], l = db().byId[c.item];
      put("settlements", {id: newId("set"), date: todayIso(), from: l.borrower, to: l.lender, amount: c.amount, loan: l.id, key: v, note: l.name}); closeSheet(); toast("Marked as paid");
    },
    tick: function (v) { tickItem(last.todo[+v]); },
    payments: function (v) { var k = v.split("|"); go("payments", {start: k[0], budget: k[1] || ""}); },
    pool: function (v) { var k = v.split("|"); go("pool", {bill: k[0], start: k[1] || ""}); },
    poolmonth: function (v) { var d = db(), b = d.byId[S.view.p.bill]; if (!b) return; var m = B.poolMonthAt(d, b, S.view.p.start || todayIso()); if (!m) return; var to = +v > 0 ? B.poolMonthAt(d, b, m.next) : B.poolMonthAt(d, b, B.addDays(m.start, -1)); if (to) { S.view.p.start = to.start; render(); window.scrollTo(0, 0); } },
    // a new payee taking money from a pooled bill's pot: part of it, or not (asked once: Budgie remembers the payee)
    revpool: function (v) { var k = v.split("|"); if (k[1]) { reviewSave(k[0], {budget: k[1], split: "", review: false}, true); toast("Counted in " + ((db().byId[k[1]] || {}).name || "the bill")); } else { S.ui.revNoPool = S.ui.revNoPool || {}; S.ui.revNoPool[k[0]] = true; } render(); },
    paymonth: function (v) { var d = db(), per = B.periodAt(d, me(), S.view.p.start || todayIso()); per = +v > 0 ? B.nextPeriod(d, me(), per) : B.prevPeriod(d, me(), per); if (per) { S.view.p.start = per.start; render(); window.scrollTo(0, 0); } },
    payedit1: function (v) { paymentSheet(v); },
    // ticks every move still to do on the Payday screen at once (not the cover for a short pay: that one is its own call)
    payall: function () {
      var ids = [];
      $("#main").querySelectorAll('input[data-c="paytick"]:not(:checked):not(:disabled)').forEach(function (el) {
        var k = el.dataset.v.split("|"); if (/:cover$/.test(k[0])) return;
        if ((B.balances(db(), todayIso())[k[1]] || 0) < +k[3] - 0.004) return;
        ids.push(put("moves", {id: newId("mv"), date: payTickDate(k[0], k[1], k[2]), person: me(), from: k[1], to: k[2], amount: +k[3], key: k[0]}, true).id);
      });
      if (ids.length) { toast("Done", {t: "moves", ids: ids}); render(); }
    },
    pesave: function () {
      var x = (tables().transactions || []).filter(function (r) { return r.id === S.ui.payEdit; })[0]; if (!x) return;
      // (counted in a pooled bill, or not any more: that's remembered for the payee, as checking a new payment is)
      var nb = $("#peBud").value, poolSwap = isPoolBill(nb) !== isPoolBill(x.budget);
      if (/^move:/.test(nb) || /^move:/.test(String(x.budget || ""))) { if (moveSave(x, nb)) return; }
      if (poolSwap && isBankTx(x) && shopKey(x)) setting("bank.rule." + shopKey(x), nb);
      var sp = $("#peSplit") ? {split: $("#peSplit").value} : {};
      // (split across budgets: each part needs a budget and an amount, and together no more than the payment)
      var parts = $("#peParts") ? readParts() : null, total = isBankTx(x) ? +x.amount : +String(($("#peAmt") || {}).value || "").replace(/[£,\s]/g, "");
      if (parts && parts.length) {
        if (parts.some(function (pt) { return !pt.budget || !(pt.amount > 0); })) { toast("Give each part an amount and a budget"); return; }
        if (parts.reduce(function (n, pt) { return n + pt.amount; }, 0) > total + 0.005) { toast("The parts add up to more than " + M(total)); return; }
        if (sp.split) { toast("A shared payment can't be split across budgets too"); return; }
      }
      if (parts) sp.parts = parts.length ? JSON.stringify(parts.map(function (pt) { return {budget: pt.budget, amount: pt.amount}; })) : "";
      var done = parts && parts.length ? "Split across " + (parts.length + 1) + " budgets" : "Payment changed";
      if (isBankTx(x)) { put("transactions", Object.assign({}, x, {budget: nb, note: $("#peNote").value, creditAccount: $("#peCredit").value}, sp, isPoolBill(nb) ? {split: "", parts: ""} : {}), true); closeSheet(); toast(done); render(); return; }
      var a = +String(($("#peAmt") || {}).value || "").replace(/[£,\s]/g, ""); if (!(a > 0)) { toast("Type the amount first"); return; }
      put("transactions", Object.assign({}, x, {amount: B.round(+x.amount < 0 ? -a : a), budget: nb, account: $("#peAcc").value, date: $("#peDate").value || x.date, note: $("#peNote").value, creditAccount: $("#peCredit").value}, sp, isPoolBill(nb) ? {split: "", parts: ""} : {}), true);
      closeSheet(); toast(done); render();
    },
    pepart: function (v) {
      var box = $("#peParts"), d = db(), p = me(); if (!box) return;
      if (v === "add") box.insertAdjacentHTML("beforeend", partRow({budget: ""}, d, p)); else if (box.lastElementChild) box.removeChild(box.lastElementChild);
      $("#pePartBtns").innerHTML = partButtons(box.children.length);
      if (v === "add") { var ins = box.querySelectorAll(".pe-pa"); if (ins.length) ins[ins.length - 1].focus(); }
    },
    pedel: function () { var id = S.ui.payEdit; del("transactions", id, true); closeSheet(); toast("Payment deleted", {t: "transactions", ids: [id], restore: true}); render(); },
    settle: function (v) {
      var bt = B.between(db(), me(), todayIso()), q = person(partner()).name || "your partner", amt = v === "in" ? bt.owedToMe : bt.iOwe;
      // (an IOU between you isn't settled by this: said by its name, so "nothing" isn't read as the IOU paid off too)
      var ious = B.loans(db(), me(), todayIso()).filter(function (l) { return l.left > 0.004 && (l.lender === partner() || l.borrower === partner()); }).map(function (l) { return l.name; });
      var keep = ious.length ? " What\u2019s left to pay back for " + esc(joinWords(ious)) + " doesn\u2019t change." : "";
      openSheet("<h2>" + (v === "in" ? esc(q) + " has paid you " + M(amt) + "?" : "You've paid " + esc(q) + " " + M(amt) + "?") + '</h2><p class="muted">Only tap yes once the money has actually moved. ' + (ious.length ? "It sets what you owe each other for shared bills and payments back to nothing." + keep : "It resets what you owe each other to nothing.") + '</p><button type="button" class="btn wide" data-a="settle2" data-v="' + v + "|" + amt + '">Yes, ' + (v === "in" ? "it's arrived" : "I've sent it") + '</button><button type="button" class="btn ghost wide" style="margin-top:10px" data-a="sheetclose">Not yet</button>');
    },
    settle2: function (v) {
      // (the amount the sheet asked about is the money that moved, even if a sync since has brought something new)
      var k = String(v).split("|"), shown = B.round(+k[1] || 0), bt = B.between(db(), me(), todayIso()), q = partner(), row; v = k[0];
      if (shown > 0.004) { if (v === "in") bt.owedToMe = shown; else bt.iOwe = shown; }
      // (keyed like To do's settling up, so the sheet can tell if you both ticked the same one)
      if (v === "in") row = put("settlements", {id: newId("set"), date: todayIso(), from: q, to: me(), amount: bt.owedToMe, key: "split:" + todayIso(), note: "Settled up"}, true);
      else row = put("settlements", {id: newId("set"), date: todayIso(), from: me(), to: q, amount: bt.iOwe, key: "split:" + todayIso(), note: "Settled up"}, true);
      closeSheet(); toast("All square", {t: "settlements", ids: [row.id]}); render();
    },
    payedit: function (v) {
      // the occurrence by its own date, even when it moved (Christmas pay comes early), so a pay rise shows
      var bits = v.split("@"), inc = db().byId[bits[0]], cur = (B.occurrences(db(), inc, B.addDays(bits[1], -40), B.addDays(bits[1], 41)).filter(function (o) { return o.orig === bits[1]; })[0] || {}).amount || inc.amount;
      S.ui.payOcc = {item: bits[0], date: bits[1]};
      openSheet('<h2>What did you get paid?</h2><p class="muted">Check your payslip or ' + esc(person().bank || "bank") + ' app. Everything re-sorts around it, and what\'s left (' + esc(S.ui.payLeft || "savings") + ') goes up or down.</p><label class="f">Amount<input type="text" inputmode="decimal" id="payAmt" value="' + cur + '"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="paysave">Save</button>');
    },
    paysave: function () {
      var a = +String(($("#payAmt") || {}).value || "").replace(/[£,\s]/g, ""), o = S.ui.payOcc; if (!(a > 0)) return;
      put("exceptions", {id: "x-" + o.item + "-" + o.date + "-amount", item: o.item, date: o.date, action: "amount", amount: B.round(a)}); closeSheet(); toast("Pay set to " + M(a) + ". Everything has re-sorted.");
    },
    // a pot or account: what the bank's app shows. An ISA, LISA or pension: what it's worth in the provider's app
    potcheck: function (v) {
      var a = db().byId[v]; if (!a) return; S.ui.potCheck = v;
      var inv = /lisa|isa|pension/.test(a.kind || ""), dated = inv || /saving/.test(a.kind || ""), now = B.balances(db(), todayIso())[v];
      openSheet("<h2>" + esc(a.name) + '</h2><p class="muted">' + (inv ? "What's it worth in your provider's app today?" : "What does your " + esc(person().bank || "bank") + " app show right now?") + " Budgie starts again from this.</p>" +
        '<label class="f">' + (inv ? "Worth" : "Balance") + '<input type="text" inputmode="decimal" id="potBal" placeholder="' + esc(now !== undefined && !(S.prefs.hide && !S.ui.reveal) ? B.money(now) : "£") + '"></label>' +
        (dated ? '<label class="f">On<input type="date" id="potDate" value="' + todayIso() + '" max="' + todayIso() + '"></label>' + (a.kind === "lisa" ? '<p class="tiny muted" style="margin:6px 0 0">You can add past values too (say, the last day of each month) to fill in the chart.</p>' : "") : "") +
        '<button type="button" class="btn wide" style="margin-top:12px" data-a="potsave">Save</button>');
    },
    potsave: function () { var a = +String(($("#potBal") || {}).value || "").replace(/[£,\s]/g, ""); if (isNaN(a) || ($("#potBal") || {}).value === "") return; var vd = (($("#potDate") || {}).value || todayIso()); put("valuations", {id: newId("val"), account: S.ui.potCheck, date: vd > todayIso() ? todayIso() : vd, amount: B.round(a)}, true); markChecked(S.ui.potCheck); closeSheet(); toast("Thanks. Budgie has caught up."); render(); },
    chk: function (v) {
      var c = checkList().filter(function (x) { return x.id === v; })[0]; if (!c) return;
      if (c.action === "edit") { var k = c.value.split(":"); openEditor(k[0], k[1]); }
      else if (c.action === "potcheck") ACT.potcheck(c.value);
      else if (c.action === "lisapaid") ACT.lisapaid(c.value);
      else if (c.action === "go") go(c.value);
    },
    chkok: function (v) { setting("check:" + v, "done"); if (sheetOpen() && checkList().length) checksSheet(); else closeSheet(); toast("Thanks"); render(); },
    lisapaid: function (v) {
      S.ui.lisaAcc = v; var cur = getSetting("lisa.paidBefore." + v, "");
      openSheet('<h2>Paid in since 6 April</h2><p class="muted">Your LISA app shows how much has gone in this tax year (yours and anyone else\'s). Budgie adds what comes next, so it can warn you before you go over £4,000.</p><label class="f">Paid in before ' + esc(B.nice(B.startOf(db(), me()))) + '<input type="text" inputmode="decimal" id="lisaPaid" value="' + esc(cur) + '" placeholder="£"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="lisapaidsave">Save</button>');
    },
    lisapaidsave: function () { var raw = ($("#lisaPaid") || {}).value || "", a = +String(raw).replace(/[£,\s]/g, ""); if (raw === "" || isNaN(a)) return; setting("lisa.paidBefore." + S.ui.lisaAcc, B.round(a)); markChecked("lisapaid-" + S.ui.lisaAcc); closeSheet(); toast("Saved"); render(); },
    edit: function (v) { var k = v.split(":"); openEditor(k[0], k[1]); }, "new": function (v) { openEditor(v, null); },
    editsave: function () { saveEditor(); },
    chgnew: function () { chgSheet(""); }, chgedit: function (v) { chgSheet(v); },
    chgsave: function () {
      var d = ($("#chgDate") || {}).value, raw = String(($("#chgAmt") || {}).value || "").replace(/[£,\s]/g, ""), a = +raw;
      if (!B.isIso(d) || d <= todayIso()) { toast("Pick a date after today. To change it from today, change the amount above."); return; }
      if (raw === "" || isNaN(a) || a < 0) { toast("Type the new amount"); return; }
      // one change a day: a second on the same day replaces the first
      var same = changesComing().filter(function (c) { return c.start === d && c.id !== S.ui.chg; })[0], id = S.ui.chg || (same && same.id) || newId("amt");
      if (same && S.ui.chg) del("amounts", same.id, true);
      put("amounts", {id: id, item: EDIT.id, start: d, amount: B.round(a)}, true); closeSheet(); toast("Saved: " + M(a) + " from " + B.nice(d)); render();
    },
    chgdel: function () { if (S.ui.chg) del("amounts", S.ui.chg, true); closeSheet(); toast("Change removed"); render(); },
    itemnew: function () { itemSheet(""); }, itemedit: function (v) { itemSheet(v); },
    itemmode: function (v) { var x = itemRead(); x.mode = v; itemSheet(x.id, x); },
    itemsave: function () {
      var x = itemRead(), num2 = function (v) { var n = +String(v).replace(/[£,\s]/g, ""); return isNaN(n) ? NaN : n; };
      if (!String(x.name || "").trim()) { toast("Say what it was first"); return; }
      var cost = String(x.cost).trim() === "" ? "" : num2(x.cost); if (cost !== "" && (isNaN(cost) || cost < 0)) { toast("Check the full cost"); return; }
      var share;
      if (x.mode === "half" || x.mode === "all") { if (cost === "" || !(cost > 0)) { toast("Type the full cost first"); return; } share = x.mode === "half" ? B.round(cost / 2) : B.round(cost); }
      else { share = String(x.share).trim() === "" ? NaN : num2(x.share); if (isNaN(share)) { toast("Type what is owed for it"); return; } share = B.round(share); }
      var row = {id: x.id || newId("li"), name: String(x.name).trim(), date: B.isIso(x.date) ? x.date : "", cost: cost === "" ? "" : B.round(cost), share: share, note: String(x.note || "").trim()}, at = EDIT.items.findIndex(function (i) { return i.id === row.id; });
      if (at >= 0) EDIT.items[at] = row; else EDIT.items.push(row);
      closeSheet(); render();
    },
    itemdel: function () {
      var x = S.ui.item || {}, at = EDIT.items.findIndex(function (i) { return i.id === x.id; }); if (at < 0) { closeSheet(); return; }
      // the last one taken off leaves the IOU as the total it was, to type over
      if (EDIT.items.length === 1) EDIT.row.amount = 0;
      if (EDIT.itemsOrig.some(function (o) { return o.id === x.id; })) EDIT.removed.push(x.id);
      EDIT.items.splice(at, 1); closeSheet(); render();
    },
    amtwhen: function (v) { if (S.ui.amtFinish) S.ui.amtFinish(v === "today"); },
    editstop: function () {
      var stored = (tables()[EDIT.table] || []).filter(function (x) { return x.id === EDIT.id; })[0] || EDIT.orig, end = todayIso();
      // a budget belongs to a whole pay period (its pay was sorted on payday), so it stops once this one ends
      var bud = EDIT.table === "budgets"; if (bud) end = B.addDays(B.periodAt(db(), me(), end).next, -1);
      put(EDIT.table, Object.assign({}, stored, {end: end}), true); toast(bud ? "Stops at your next payday" : "Stopped from today"); leaveSaved();
    },
    editdelete: function () {
      var u = deleteUses(EDIT.table, EDIT.id), canStop = /^(bills|income|transfers|budgets)$/.test(EDIT.table), keep = '<button type="button" class="btn ghost wide" style="margin-top:10px" data-a="sheetclose">Keep it</button>';
      // still in use by something that comes round: deleting it would quietly drop that money from every figure
      if (u.block) { openSheet("<h2>" + esc(u.block) + '</h2><div class="list">' + u.list.map(function (x) { return li(esc(x[0]), esc(x[1]), ""); }).join("") + '</div><p class="muted">' + esc(u.fix) + "</p>" + keep.replace(' style="margin-top:10px"', "")); return; }
      openSheet('<h2>Delete this?</h2><p class="muted">' + (canStop ? 'It will stop counting everywhere, including past months. To keep the past, use "' + (EDIT.table === "budgets" ? "Stop at next payday" : "Stop from today") + '" instead.' : EDIT.table === "accounts" ? "Its balance will stop counting everywhere." : "It will stop counting everywhere.") + "</p>" +
        (u.note ? '<p class="warn small" style="font-weight:600">' + esc(u.note) + "</p>" : "") + '<button type="button" class="btn danger wide" data-a="editdelete2">Delete</button>' + keep);
    },
    editleave: function () { var then = S.ui.leaveThen; S.ui.leaveThen = null; EDIT.done = true; if (then) then(); },
    editdelete2: function () { var t = EDIT.table, id = EDIT.id; del(t, id, true); toast("Deleted", {t: t, ids: [id], restore: true}); leaveSaved(); },
    addmode: function (v) { S.ui.add.mode = v; render(); window.scrollTo(0, 0); },
    addbud: function (v) { var a = S.ui.add; if (a.budget !== v) { a.budget = v; a.touched = {}; } closeSheet(); render(); },
    addmorebud: function () {
      var a = S.ui.add, buds = addBudgets(a.date || todayIso());
      openSheet('<h2>What was it for?</h2><div class="budgrid" style="margin-top:12px">' + buds.map(function (b) { return '<button type="button" class="budtile" data-a="addbud" data-v="' + esc(b.id) + '" aria-pressed="' + (a.budget === b.id) + '">' + icon(budIcon(b.name), 22) + budLabel(b) + "</button>"; }).join("") + "</div>");
    },
    addfrom: function () {
      var a = S.ui.add, d = db(), accs = B.accountsOf(d, me()).filter(function (x) { return /main|pot|saving|credit/.test(x.kind || "pot"); });
      openSheet("<h2>Paid from</h2><div class=\"list\" style=\"margin-top:6px\">" + accs.map(function (x) { return '<button type="button" class="li" data-a="addfrom2" data-v="' + esc(x.id) + '"><span class="grow"><span class="what">' + esc(x.name) + "</span>" + (x.purpose ? '<span class="why">' + esc(x.purpose) + "</span>" : "") + "</span>" + (a.account === x.id ? '<span class="good" style="font-weight:700">✓</span>' : "") + "</button>"; }).join("") + "</div>");
    },
    addfrom2: function (v) { S.ui.add.account = v; S.ui.add.touched = Object.assign(S.ui.add.touched || {}, {account: true}); closeSheet(); render(); },
    adddatepick: function () {
      var t = todayIso(), cur = S.ui.add.date || t;
      openSheet('<h2>When was it?</h2><div class="chips fit" style="margin-top:10px"><button type="button" class="chip" data-a="adddate2" data-v="' + t + '" aria-pressed="' + (cur === t) + '">Today</button><button type="button" class="chip" data-a="adddate2" data-v="' + B.addDays(t, -1) + '" aria-pressed="' + (cur === B.addDays(t, -1)) + '">Yesterday</button></div><label class="f">Another day<input type="date" id="addDateIn" value="' + esc(cur) + '" max="' + t + '"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="adddate2">Done</button>');
    },
    adddate2: function (v) { var x = v || (($("#addDateIn") || {}).value) || todayIso(); S.ui.add.date = x > todayIso() ? todayIso() : x; closeSheet(); render(); },
    addsplit2: function () {
      var a = S.ui.add, d = db(), splits = d.splits.filter(function (s) { return !/=/.test(String(s.shares || "")) && s.id !== "half"; });
      a.touched = Object.assign(a.touched || {}, {split: true});
      if (!splits.length || a.split) { a.split = !a.split; a.splitId = a.splitId || "half"; render(); return; }
      openSheet("<h2>Split with " + esc(shortName(person(partner()).name) || "your partner") + '</h2><div class="list" style="margin-top:6px">' + [{id: "half", name: "Half each"}].concat(splits).map(function (s) { return '<button type="button" class="li" data-a="addsplit3" data-v="' + esc(s.id) + '"><span class="grow"><span class="what">' + esc(s.name) + "</span>" + (s.shares ? '<span class="why">' + esc(describeShares(s.shares)) + "</span>" : "") + "</span></button>"; }).join("") + "</div>");
    },
    addsplit3: function (v) { S.ui.add.split = true; S.ui.add.splitId = v; closeSheet(); render(); },
    addnotepick: function () { openSheet('<h2>Add a note</h2><label class="f">Note<input type="text" id="addNoteIn" value="' + esc(S.ui.add.note || "") + '" placeholder="For example: Tesco big shop" maxlength="80"></label><button type="button" class="btn wide" style="margin-top:12px" data-a="addnote2">Done</button>'); },
    addnote2: function () { S.ui.add.note = (($("#addNoteIn") || {}).value || "").trim(); closeSheet(); render(); },
    addpick: function (v) { var k = v.split(":"); S.ui.add[k[0]] = k[1]; render(); },
    addallbills: function () { S.ui.add.allBills = true; render(); },
    addsave: function () {
      var el = $("#addAmt"); if (el) S.ui.keys = el.value;
      var a = S.ui.add, amt = B.round(+String(S.ui.keys || "").replace(/[£,\s]/g, "")); if (!(amt > 0)) { toast("Type the amount first"); if (el) el.focus(); return; }
      if (amt > 100000) { toast("That looks too big. Check the amount"); return; }
      var date = a.date || todayIso();
      if (a.mode === "bill") {
        var b = db().byId[a.bill]; if (!b) { toast("Choose which bill it was"); return; }
        // (one of the real bills of an estimate, like the water bill in the flat bills: a payment counted against it)
        if (B.poolOffer(db(), b, date)) {
          var pr = put("transactions", {id: newId("t"), date: date, person: me(), amount: amt, budget: b.id, account: b.account || B.mainOf(db(), me()), split: "", note: a.note || "", source: "app"}, true);
          toast("Counted in " + b.name, {t: "transactions", ids: [pr.id]});
          S.ui.keys = ""; S.ui.add = {mode: "spend"}; if (document.activeElement) document.activeElement.blur(); go("today"); return;
        }
        // the one it was ("When was it?"): the latest on or before that day, or failing that the next one due
        var near = B.occurrences(db(), b, B.addDays(date, -25), B.addDays(date, 26)), was = near.filter(function (o) { return o.date <= date; });
        var occ = was.length ? was[was.length - 1] : near[0];
        if (!occ) { toast("That bill isn't due near that date"); return; }
        var orig = occ.key.split(/[@+]/)[1];
        put("exceptions", {id: "x-" + b.id + "-" + orig + "-amount", item: b.id, date: orig, action: "amount", amount: amt});
        toast(b.name + " on " + B.nice(occ.date) + " saved as " + M(amt) + (b.split ? " and re-split" : ""));
      } else {
        var row = put("transactions", {id: newId("t"), date: date, person: me(), amount: amt, budget: a.budget, account: a.account || B.mainOf(db(), me()), split: a.split ? (a.splitId || "half") : "", note: a.note || "", source: "app"}, true);
        toast("Logged " + M(amt), {t: "transactions", ids: [row.id]});
      }
      S.ui.keys = ""; S.ui.add = {mode: a.mode === "bill" ? "spend" : a.mode}; if (document.activeElement) document.activeElement.blur(); go("today");
    },
    undo: function () {
      var u = S.ui.undo; if (!u) return;
      // (a change that knows how to put itself back: moving a payment to another area, say)
      if (u.fn) { S.ui.undo = null; $("#toast").innerHTML = ""; u.fn(); render(); return; }
      u.ids.forEach(function (id) {
        if (u.restore) { var r = (tables()[u.t] || []).filter(function (x) { return x.id === id; })[0]; if (r) put(u.t, Object.assign({}, r, {deleted: false}), true); }
        else del(u.t, id, true);
      });
      $("#toast").innerHTML = ""; S.ui.undo = null; render();
    },
    syncnow: function () { if (sheetOpen()) closeSheet(); sync(false); }, syncfull: function () { sync(true); },
    unlock: function () { unlock(); },
    applink: function (v) { bankCall("app.link", {app: v}).then(function (j) { S.ui.appLink = {app: v, link: j.link}; S.appsState = Object.assign(S.appsState || {}, (function () { var o = {}; o[v] = true; return o; })()); render(); }, function (e) { toast(e.message); }); },
    applinkcopy: function () { var v = ($("#appLinkOut") || {}).value || ""; try { navigator.clipboard.writeText(v).then(function () { toast("Copied. Paste it into the other app."); }); } catch (e) { toast("Press and hold the link to copy it"); } },
    appunlink: function (v) { bankCall("app.unlink", {app: v}).then(function () { if (S.appsState) S.appsState[v] = false; S.ui.appLink = null; toast("Unlinked"); render(); }, function (e) { toast(e.message); }); },
    bankre: function () { S.bank = null; render(); },
    bankcopy: function () { try { navigator.clipboard.writeText((S.cfg || {}).u || ""); toast("Copied"); } catch (e) { toast("Couldn't copy. Press and hold to copy it."); } },
    bankmonzo: function () {
      var id = String(($("#mzId") || {}).value || "").trim(), sec = String(($("#mzSecret") || {}).value || "").trim();
      if (!id || !sec) { toast("Paste the Client ID and the Client secret first"); return; }
      var w = window.open("about:blank", "_blank"); // opened straight from the tap so the phone doesn't block it
      try { if (w) w.opener = null; } catch (e) {}   // the sign-in pages can't reach back into Budgie
      ($("#mzSecret") || {}).value = "";   // the secret doesn't stay on the screen, whatever Monzo says
      bankCall("bank.monzo.setClient", {clientId: id, clientSecret: sec}).then(function () { return bankCall("bank.monzo.authUrl"); }).then(function (j) {
        if (w) w.location = j.url; else location.href = j.url;
        S.bank = null; toast("Approve Budgie in the Monzo app, then come back here");
      }, function (e) { if (w) w.close(); toast(e.message); });
    },
    bankmonzo2: function () { var w = window.open("about:blank", "_blank"); try { if (w) w.opener = null; } catch (e) {} bankCall("bank.monzo.authUrl").then(function (j) { if (w) w.location = j.url; else location.href = j.url; S.bank = null; }, function (e) { if (w) w.close(); toast(e.message); }); },
    bankstarling: function () {
      var t = String(($("#stTok") || {}).value || "").trim(); if (!t) { toast("Paste your token first"); return; }
      toast("Checking the token…"); ($("#stTok") || {}).value = "";   // the token doesn't stay on the screen, whatever Starling says
      bankCall("bank.starling.setToken", {token: t}).then(function () { toast("Connected to Starling"); return bankRefresh(); }).then(function () { sync(false); }, function (e) { toast(e.message); });
    },
    bankguess: function () {
      var g = S.ui.bankGuess || {}, ids = Object.keys(g); if (!ids.length) return;
      toast("Saving…");
      ids.reduce(function (pr, id) { return pr.then(function () { return bankCall("bank.map", {extId: id, account: g[id]}); }); }, Promise.resolve()).then(function () { toast("Saved"); return bankRefresh(); }, function (e) { toast(e.message); });
    },
    banksync: async function () {
      if (S.bankSyncing) return;
      var cfgAt = S.cfg, dataAt = S.data, ctl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { ctl.abort(); }, 90000) : null;
      S.bankSyncing = "1 of 3 · Reading " + bankName() + (bankName() === "Starling" ? " (account and Spaces)…" : " (account, pots and Flex)…"); render();
      try {
        var j = await bankCall("bank.syncNow", {}, ctl ? ctl.signal : undefined);
        if (S.cfg !== cfgAt || S.data !== dataAt) return;
        S.bankSyncing = "2 of 3 · " + (j.added || j.updated ? (j.added || 0) + " new, " + (j.updated || 0) + " changed. Updating your budget…" : "Nothing new. Updating your budget…"); render(true);
        // An earlier sheet sync may have started before the bank import finished.
        // Let it finish, then fetch the ledger produced by this bank check.
        var until = Date.now() + 95000;
        while (S.syncing && Date.now() < until) await new Promise(function (resolve) { setTimeout(resolve, 100); });
        if (S.cfg !== cfgAt || S.data !== dataAt) return;
        if (S.syncing) throw new Error("Bank checked, but your budget is still syncing. Try Sync now shortly.");
        await sync(false);
        if (S.cfg !== cfgAt || S.data !== dataAt) return;
        if (S.lastError) throw new Error("Bank checked, but your budget could not update: " + S.lastError);
        // Do not reuse a status request that began before this import.
        if (S.bankRefreshing) await S.bankRefreshing;
        S.bankSyncing = "3 of 3 · Checking the " + bankName() + " connection…"; render(true);
        await bankRefresh();
        if (S.bank && S.bank.err) throw new Error("Budget updated, but bank status could not refresh: " + S.bank.err);
        toast(j.added || j.updated ? "Bank checked and budget updated: " + (j.added || 0) + " new, " + (j.updated || 0) + " updated" : "Bank checked and budget updated. Nothing new.");
      } catch (e) {
        toast(e && e.name === "AbortError" ? "The bank check took too long. It may still finish; check again shortly." : e.message);
      } finally { clearTimeout(timer); S.bankSyncing = ""; render(true); }
    },
    bankoff: function () { openSheet("<h2>Disconnect " + esc(bankName()) + '?</h2><p class="muted">Budgie stops reading your bank and forgets its key. Payments it already brought in stay.' + (bankName() === "Starling" ? " Also delete the token on developer.starlingbank.com, so it can't be used again." : "") + "</p>" + '<button type="button" class="btn danger wide" data-a="bankoff2">Disconnect</button><button type="button" class="btn ghost wide" style="margin-top:10px" data-a="sheetclose">Keep it</button>'); },
    bankoff2: function () { closeSheet(); bankCall("bank.disconnect").then(function () { toast("Disconnected"); return bankRefresh(); }, function (e) { toast(e.message); }); },
    revbud: function (v) { var k = v.split("|"); reviewSave(k[0], {budget: k[1]}, false); closeSheet(); render(); },
    revmore: function (v) { var x = (tables().transactions || []).filter(function (r) { return r.id === v; })[0] || {}; openSheet('<h2>What was it for?</h2><div class="budgrid" style="margin-top:12px">' + spendBudgets().map(function (b) { return '<button type="button" class="budtile" data-a="revbud" data-v="' + esc(v) + "|" + esc(b.id) + '" aria-pressed="' + (x.budget === b.id) + '">' + icon(budIcon(b.name), 22) + budLabel(b) + "</button>"; }).join("") + "</div>"); },
    revsplit: function (v) { var x = (tables().transactions || []).filter(function (r) { return r.id === v; })[0]; if (!x) return; S.ui.revSplit = S.ui.revSplit || {}; S.ui.revSplit[v] = revSplit(x) ? "" : (splitHint(x) || "half"); render(); },
    revok: function (v) { var x = (tables().transactions || []).filter(function (r) { return r.id === v; })[0]; if (!x) return; reviewSave(v, {review: false, split: revSplit(x)}, true); toast("Got it"); render(); },
    revall: function () { var n = 0; reviewRows().forEach(function (x) { if (x.budget) { reviewSave(x.id, {review: false, split: revSplit(x)}, true); n++; } }); toast(n + " done"); render(); },
    emailsave: function () {
      var to = String(($("#emailTo") || {}).value || "").trim(), on = !!($('[data-c="emailon"]') || {}).checked;
      if (on && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { toast("That email address doesn't look right"); return; }
      var pots = !!($('[data-c="emailpots"]') || {}).checked;
      if (pots && !on && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { toast("Add your email address for the reminders"); return; }
      setting("email.to", to); setting("email.sunday", on); setting("email.pots", pots ? "on" : "off"); toast(on ? "Done. Your first one comes on Sunday." : "Saved"); leave();
    },
    // (a new set of files already saved on the phone: straight in. The sheet ahead of this phone: the copy saved on the
    // phone is checked against the web first, as Budgie opens from that copy)
    reload: function () {
      if (S.updateReady) { location.reload(); return; }
      toast("Updating…");
      var done = function () { location.reload(); }, sw = navigator.serviceWorker;
      try {
        if (!sw || !sw.controller || typeof MessageChannel !== "function") { done(); return; }
        var ch = new MessageChannel(), t = setTimeout(done, 10000); ch.port1.onmessage = function () { clearTimeout(t); done(); };
        sw.controller.postMessage({type: "budgie-check"}, [ch.port2]);
        sw.getRegistration().then(function (r) { return r && r.update(); }).catch(function () {});
      } catch (e) { done(); }
    },
    disconnect: function () {
      var n = S.data.queue.length + (S.data.carry ? S.data.carry.queue.length : 0);
      openSheet('<h2>Disconnect this phone?</h2>' + (n ? '<p class="bad" style="font-weight:600">' + n + " change" + (n === 1 ? " hasn't" : "s haven't") + " reached your Google Sheet yet. Disconnecting now would lose " + (n === 1 ? "it" : "them") + '.</p><button type="button" class="btn wide" data-a="syncnow">Sync now</button>' : '<p class="muted">Your data stays safe in the Google Sheet. You\'ll need your connect link to come back.</p>') +
        '<button type="button" class="btn danger wide" style="margin-top:10px" data-a="disconnect2">' + (n ? "Disconnect anyway" : "Disconnect") + "</button>");
    },
    disconnect2: function () { dropSnap(); S.cfg = null; LS.set("budgie.cfg", null); S.data = {tables: {}, since: 0, me: "", summary: null, queue: []}; store.set("data", S.data); dirty(); go("today"); },
    tmode: function (v) { S.prefs.mode = v; S.prefs.special = ""; themeSaved(); }, tcolour: function (v) { S.prefs.colour = v; S.prefs.special = ""; themeSaved(); },
    tspecial: function (v) { S.prefs.special = v; themeSaved(); }, tgroup: function (v) { S.ui.tgroup = v; render(); }, tsize: function (v) { S.prefs.size = v; themeSaved(); },
    hprice: function (v) { S.ui.house.price = +v; render(); }, hdep: function (v) { S.ui.house.dep = +v; render(); },
    impsave: function () {
      var im = S.ui.imp, n = 0; im.rows.forEach(function (r) { if (!r.on) return; put("transactions", {id: newId("t"), date: r.date, person: me(), amount: r.amount, budget: r.budget, account: im.account, note: r.name, source: "import"}, true); n++; });
      S.ui.imp = null; toast("Added " + n + " payment" + (n === 1 ? "" : "s")); go("today");
    }
  };
  // a payday move belongs to its payday, but one ticked after a balance you checked of either account since then is
  // dated today: on payday it would count as already in that balance, when it's only just been moved
  function payTickDate(key, from, to) {
    var now = todayIso(), dd = B.moveDate ? B.moveDate(key, now) : now;
    return dd < now && db().valuations.some(function (x) { return (x.account === from || x.account === to) && x.date > dd && x.date <= now; }) ? now : dd;
  }
  function themeSaved() { S.prefs._local = true; savePrefs(); applyTheme(); if (!demoOn() && me()) { setting("theme.mode", S.prefs.mode); setting("theme.colour", S.prefs.colour); setting("theme.special", S.prefs.special); setting("theme.size", S.prefs.size || "normal"); } render(); }
  function tickItem(it) {
    if (!it) return;
    if (it.type === "move" && (it.short || it.waiting || (B.balances(db(), todayIso())[it.from] || 0) < it.amount - 0.004)) { toast(it.waiting ? "Wait until your pay arrives" : "There isn't enough available to make this move yet"); render(); return; }
    var now = todayIso(), ids = [], batch = newId("batch");
    if (it.type === "move") it.keys.forEach(function (k) { ids.push(put("moves", {id: newId("mv"), date: now, person: me(), from: k.from || it.from, to: k.to || it.to, amount: k.amount, key: k.key, batch: batch}, true).id); });
    else if (it.type === "loan") ids.push(put("settlements", {id: newId("set"), date: now, from: it.borrower, to: it.lender, amount: it.amount, loan: it.loan, key: it.key}, true).id);
    else if (it.type === "settle") ids.push(put("settlements", {id: newId("set"), date: now, from: it.from, to: it.to, amount: it.amount, key: it.key, note: "Settled up"}, true).id);
    else if (it.type === "warn") ids.push(put("moves", {id: newId("mv"), date: now, person: me(), amount: 0, key: it.key, note: "dismissed"}, true).id);
    toast("Done", {t: it.type === "loan" || it.type === "settle" ? "settlements" : "moves", ids: ids});
    render();
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-a]"); if (!el) return;
    var fn = ACT[el.dataset.a]; if (!fn) return;
    if (el.tagName === "A") e.preventDefault();
    fn(el.dataset.v, el, e);
  });
  document.addEventListener("change", function (e) {
    var el = e.target, c = el.dataset && el.dataset.c;
    // the editor's fields (data-f): picking a day yourself, and the questions that follow "How often"
    if (!c && el.dataset && el.dataset.fm === "accounts" && EDIT.table === "goals") { render(); return; }
    if (!c && el.dataset && el.dataset.f) {
      if (el.dataset.f === "on") S.ui.onTouched = true;
      // a new bill's day follows its start date until you pick a day yourself
      if (el.dataset.f === "start" && !EDIT.id && !S.ui.onTouched && B.isIso(el.value)) { var onEl = $("#main").querySelector('[data-f="on"]'); if (onEl) onEl.value = String(+el.value.slice(8, 10)); }
      if (el.dataset.f === "how" || el.dataset.f === "poolOn" || (el.dataset.f === "direction" && EDIT.table === "loans") || (el.dataset.f === "mode" && EDIT.table === "budgets")) render();   // render reads the form first, so nothing typed is lost
      return;
    }
    if (!c) return;
    var v = el.dataset.v;
    if (c === "tick") { tickItem(last.todo[+v]); return; }
    if (c === "paytick") { var k = v.split("|"); if (el.checked && (B.balances(db(), todayIso())[k[1]] || 0) < +k[3] - 0.004) { el.checked = false; toast("There is not enough available for this move yet"); return; } if (el.checked) put("moves", {id: newId("mv"), date: payTickDate(k[0], k[1], k[2]), person: me(), from: k[1], to: k[2], amount: +k[3], key: k[0]}); else { (db().moves || []).filter(function (m) { return m.key === k[0] && m.person === me(); }).forEach(function (m) { del("moves", m.id); }); } return; }
    if (c === "toggle") {
      if (v === "easy") { S.prefs.easy = el.checked; savePrefs(); if (!demoOn() && me()) setting("easy", el.checked); applyTheme(); render(); }
      if (v === "hide") { S.prefs.hide = el.checked; S.ui.reveal = false; savePrefs(); render(); }
      if (v === "lock") { if (el.checked) lockEnable().then(function () { render(); }); else lockDisable().then(function () { render(); }); }
      if (v === "demo") { setDemo(el.checked); go("today"); }
      return;
    }
    if (c === "tcustom") { if (/^#[0-9a-f]{6}$/i.test(el.value)) { S.prefs.colour = el.value.toUpperCase(); S.prefs.special = ""; themeSaved(); } return; }
    if (c === "share") { setting("share." + v, el.checked); render(); return; }
    if (c === "pebud") { var isMv = /^move:/.test(el.value); document.querySelectorAll("#sheets .pe-spend").forEach(function (n) { n.style.display = isMv ? "none" : ""; }); fitRows(); return; }
    if (c === "bankmap") { var val = el.value; bankCall("bank.map", {extId: v, account: val}).then(function () { toast("Saved"); return bankRefresh(); }, function (e) { toast(e.message); }); return; }
    if (c === "emailon") return;
    if (c === "addsplit") { S.ui.add.split = el.checked; render(); return; }
    if (c === "adddate") { S.ui.add.date = el.value; render(); return; }
    if (c === "addnote") { S.ui.add.note = el.value; return; }
    if (c === "addamt") { S.ui.keys = el.value; return; }
    if (c === "hrate") { S.ui.house.rate = +el.value || 4.5; render(); return; }
    if (c === "hterm") { S.ui.house.term = +el.value || 30; render(); return; }
    if (c === "csvacc") { S.ui.imp = Object.assign(S.ui.imp || {}, {account: el.value}); return; }
    if (c === "csvfile") {
      var f = el.files && el.files[0]; if (!f) return;
      f.text().then(function (txt) { try { S.ui.imp = readStatement(txt, ($('[data-c="csvacc"]') || {}).value || B.mainOf(db(), me())); } catch (err) { toast(err.message); } render(); });
      return;
    }
    if (c === "impon") { S.ui.imp.rows[+v].on = el.checked; return; }
    if (c === "impbud") { S.ui.imp.rows[+v].budget = el.value; return; }
  });
  // the "how often" control re-draws the form so the right questions show
  document.addEventListener("input", function (e) {
    var c = e.target.dataset && e.target.dataset.c;
    if (e.target.id === "liCost" && S.ui.item && /^(half|all)$/.test(S.ui.item.mode) && $("#liPrev")) { var cc = +String(e.target.value).replace(/[£,\s]/g, "") || 0; $("#liPrev").textContent = M(S.ui.item.mode === "half" ? B.round(cc / 2) : B.round(cc)); }
    if (c === "addnote") S.ui.add.note = e.target.value;
    if (c === "addamt") { var v = e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").replace(/^(\d*\.\d{0,2}).*$/, "$1").slice(0, 9); if (v !== e.target.value) e.target.value = v; S.ui.keys = v; }
  });
  // Done on the number keyboard just puts it away, so you can pick what it was for
  document.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target && e.target.id === "addAmt") { e.preventDefault(); e.target.blur(); } });

  // swipe a Coming up row to reveal its buttons
  var sw = null;
  document.addEventListener("touchstart", function (e) { var f = e.target.closest(".swipe .face"); if (!f || !f.parentNode.querySelector(".acts")) return; sw = {f: f, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, open: f.style.transform && f.style.transform !== "translateX(0px)"}; }, {passive: true});
  document.addEventListener("touchmove", function (e) { if (!sw) return; var dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y; if (Math.abs(dy) > Math.abs(dx) && !sw.moved) { sw = null; return; } sw.moved = true; sw.f.parentNode.classList.add("open"); sw.dx = Math.max(-168, Math.min(0, dx + (sw.open ? -168 : 0))); sw.f.style.transition = "none"; sw.f.style.transform = "translateX(" + sw.dx + "px)"; }, {passive: true});
  document.addEventListener("touchend", function () { if (!sw) return; var f = sw.f; f.style.transition = ""; var openIt = sw.moved ? sw.dx < -60 : false; f.style.transform = "translateX(" + (openIt ? -168 : 0) + "px)"; if (!openIt) { var row = f.parentNode; setTimeout(function () { if (row && !/-168/.test(f.style.transform)) row.classList.remove("open"); }, 200); } if (sw.moved) { f.dataset.swiped = "1"; setTimeout(function () { delete f.dataset.swiped; }, 350); } sw = null; });
  document.addEventListener("click", function (e) { var f = e.target.closest(".swipe .face"); if (f && f.dataset.swiped) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  // ---------- fingerprint lock ----------
  // Budgie asks the phone to check your fingerprint (or face, or screen-lock PIN) before it shows anything.
  // It uses the phone's built-in passkey check; nothing about your fingerprint ever leaves the phone.
  // When Budgie goes into the background the screen is covered straight away (so it doesn't show in the
  // app switcher), and coming back after more than a minute asks again.
  var LOCK = {cred: LS.get("budgie.lock", null), locked: false, hiddenAt: 0, busy: false, GRACE: 60000};
  // on whenever it's been set up, Show and tell included: otherwise turning Show and tell off would get round it
  var lockOn = function () { return !!(LOCK.cred && LOCK.cred.id); };
  var rnd = function (n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; };
  var b64u = function (buf) { var s2 = "", a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s2 += String.fromCharCode(a[i]); return btoa(s2).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  var unb64u = function (s2) { s2 = s2.replace(/-/g, "+").replace(/_/g, "/"); var bin = atob(s2 + "===".slice((s2.length + 3) % 4)), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
  async function lockSupported() { try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } }
  async function lockEnable() {
    if (!(await lockSupported())) { toast("This phone can't check a fingerprint for Budgie. Make sure it has a fingerprint or screen lock set up."); return false; }
    try {
      var cred = await navigator.credentials.create({publicKey: {challenge: rnd(32), rp: {name: "Budgie", id: location.hostname}, user: {id: rnd(16), name: (person().name || "Budgie") + " on this phone", displayName: person().name || "Budgie"},
        pubKeyCredParams: [{type: "public-key", alg: -7}, {type: "public-key", alg: -257}], authenticatorSelection: {authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged"}, timeout: 60000, attestation: "none"}});
      if (!cred) return false;
      LOCK.cred = {id: b64u(cred.rawId), at: Date.now()}; LS.set("budgie.lock", LOCK.cred); dropSnap(); toast("Fingerprint lock is on"); return true;
    } catch (e) { toast(e && e.name === "NotAllowedError" ? "Fingerprint lock wasn't turned on" : "Couldn't set up the fingerprint lock: " + (e && e.message || e)); return false; }
  }
  // turning the lock off needs your fingerprint too
  async function lockDisable() {
    if (!(await lockCheck())) { toast("Fingerprint lock is still on"); return false; }
    LOCK.cred = null; LS.set("budgie.lock", null); LOCK.locked = false; showLock(false); toast("Fingerprint lock is off"); return true;
  }
  function showLock(on, waiting) {
    var el = $("#lock");
    ["#app", "#nav", "#sheets", "#toast"].forEach(function (q) { var x = $(q); if (!x) return; x.inert = !!on; if (on) x.setAttribute("aria-hidden", "true"); else x.removeAttribute("aria-hidden"); });
    if (!on) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "lock"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Budgie is locked"); document.body.appendChild(el); }
    el.innerHTML = '<div class="in"><img src="icon-192.png" alt="" width="72" height="72" style="border-radius:18px"><h1>Budgie is locked</h1>' + (waiting ? "" : '<button type="button" class="btn wide" data-a="unlock">Unlock with your fingerprint</button><p class="small" style="opacity:.8;margin-top:10px">Or your face or screen lock, whichever your phone uses.</p>') + "</div>";
  }
  // ask the phone to check it's you; true only if it says it did (flag 0x04 in its answer)
  async function lockCheck() {
    if (!lockOn()) return true;
    try {
      var a = await navigator.credentials.get({publicKey: {challenge: rnd(32), rpId: location.hostname, allowCredentials: [{type: "public-key", id: unb64u(LOCK.cred.id), transports: ["internal"]}], userVerification: "required", timeout: 60000}});
      var flags = a && a.response && a.response.authenticatorData ? new Uint8Array(a.response.authenticatorData)[32] : 0;
      return !!(a && (flags & 0x04));
    } catch (e) { if (e && e.name === "InvalidStateError") toast("This phone no longer knows Budgie's lock. Check your phone's passkeys."); return false; }
  }
  async function unlock() {
    if (LOCK.busy || !lockOn()) return;
    LOCK.busy = true;
    try { if (await lockCheck()) { LOCK.locked = false; showLock(false); render(); } else showLock(true); }
    finally { LOCK.busy = false; }
  }
  // once a peek ends, amounts still showing where the screen isn't drawn again (an open sheet, a toast, a form being
  // filled in) are covered too; what's typed into a box is left as it is
  function coverMoney() {
    ["#main", "#sheets", "#toast"].forEach(function (q) {
      var root = $(q); if (!root) return;
      var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
      while ((n = w.nextNode())) { var v = MT(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
      root.querySelectorAll("[aria-label],[title]").forEach(function (el) { ["aria-label", "title"].forEach(function (a) { var x = el.getAttribute(a); if (x !== null && MT(x) !== x) el.setAttribute(a, MT(x)); }); });
    });
  }
  function lockNow() { if (!lockOn()) return; LOCK.locked = true; showLock(true); }
  document.addEventListener("visibilitychange", function () {
    // a peek at the amounts (the eye) lasts until Budgie goes into the background, so coming back shows £•••• again
    if (document.visibilityState === "hidden" && S.ui.reveal) { S.ui.reveal = false; render(true); coverMoney(); }
    if (!lockOn()) return;
    if (document.visibilityState === "hidden") { LOCK.hiddenAt = Date.now(); if (!LOCK.locked) showLock(true, true); }
    else if (LOCK.locked || Date.now() - LOCK.hiddenAt > LOCK.GRACE) { LOCK.locked = true; render(); showLock(true); unlock(); }
    else showLock(false);
  });

  // ---------- start ----------
  function setDemo(on) {
    S.prefs.demo = on; S.prefs.easy = null; savePrefs();
    if (on) S.demo = {tables: window.BudgieDemo.make(todayIso()), me: "alex"};
    dirty(); applyTheme();
  }
  function connectFrom(text) {
    // a link Budgie won't use: say why (as a note too if this phone is already connected), and keep things as they were
    var refuse = function (msg) { S.lastError = msg; try { history.replaceState(null, "", location.pathname); } catch (e) {} render(); if (S.cfg) toast(msg); return false; };
    var m = String(text || "").match(/#connect=([A-Za-z0-9_\-=]+)/); if (!m) return refuse("That doesn't look like a connect link");
    var j;
    try { var b64 = m[1].replace(/-/g, "+").replace(/_/g, "/"); j = JSON.parse(decodeURIComponent(escape(atob(b64 + "===".slice((b64.length + 3) % 4))))); if (!j.u || !j.k) throw 0; }
    catch (e) { return refuse("That connect link didn't work. Copy it again from your sheet."); }
    // only ever talk to a Google Apps Script web app (or this computer while testing)
    var host = "", proto = ""; try { var U = new URL(j.u); host = U.hostname; proto = U.protocol; } catch (e) {}
    var local = /^(localhost|127\.0\.0\.1)$/.test(host) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);   // only while testing on a computer
    if (!(/^(script\.google\.com|script\.googleusercontent\.com)$/.test(host) && proto === "https:") && !local) return refuse("That connect link doesn't point at a Google Sheet, so Budgie won't use it.");
    if (!/^[0-9a-f]{64}$/.test(String(j.k))) return refuse("That link is for another app, not for Budgie itself.");
    var same = S.cfg && S.cfg.u === j.u && S.cfg.k === j.k;
    // a link to a different Google Sheet than the one this phone uses could be someone else's: ask first
    if (S.cfg && S.cfg.u !== j.u && !S.ui.connectOk) {
      S.ui.pendingLink = text;
      try { history.replaceState(null, "", location.pathname); } catch (e) {}
      render();
      openSheet('<h2>Switch to a different sheet?</h2><p class="muted">This link points to a different Google Sheet from the one Budgie uses on this phone. Only switch if you set up a new sheet yourself. A link from anyone else could send your details to them.</p>' + (S.data.queue.length ? '<p class="bad small" style="font-weight:600">' + S.data.queue.length + " change" + (S.data.queue.length === 1 ? " hasn't" : "s haven't") + " reached your sheet yet and would be lost.</p>" : "") + '<button type="button" class="btn ghost wide" data-a="sheetclose">Keep my sheet</button><button type="button" class="btn danger wide" style="margin-top:10px" data-a="connectswitch">Switch anyway</button>');
      return true;
    }
    S.ui.connectOk = false;
    // a new link for the same sheet (a new key, say): anything still waiting goes up once the sheet says it's the same person
    var waiting = S.data.queue.concat(S.data.carry && S.data.carry.queue || []), carry = !same && S.cfg && S.cfg.u === j.u && waiting.length && (S.data.me || (S.data.carry || {}).me) ? {me: S.data.me || S.data.carry.me, name: S.data.me ? person().name : S.data.carry.name, queue: waiting} : null;
    S.cfg = {u: j.u, k: j.k}; LS.set("budgie.cfg", S.cfg);
    // opening the same link again keeps anything still waiting to sync
    if (!same) { dropSnap(); S.data = {tables: {}, since: 0, me: "", summary: null, queue: []}; if (carry) S.data.carry = carry; store.set("data", S.data); }
    dirty(); S.lastError = "";
    if (demoOn()) setDemo(false);
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
    $("#main").innerHTML = '<p class="empty">Connecting to your sheet…</p>';
    sync(true).then(function () { if (S.data.me) toast("Connected. Hi " + person().name + "!" + (S.ui.carryNote ? " " + S.ui.carryNote : "")); S.ui.carryNote = ""; go("today"); });
    return true;
  }
  // ---------- Budgie's new home ----------
  // Budgie used to live at alertrobot.github.io/budgie, next to Peckish and Caledonite. It now has a web address of
  // its own, so nothing else can read its data. Opening the old address offers to carry this phone across: it sends
  // anything waiting, opens the new address with this phone's connect link, then wipes Budgie's copy at the old one.
  var HOME = "https://budgie-money.github.io/";
  var isOldHome = function () { return /^alertrobot\.github\.io$/i.test(location.hostname); };
  function movedScreen() {
    unsnap();
    $("#top").innerHTML = '<div class="t"><div class="sub">Budgie</div><h1>Budgie has moved</h1></div>'; $("#nav").innerHTML = "";
    $("#main").innerHTML = card('<h2 style="font-size:20px">A new home, just for Budgie</h2><p class="muted">Budgie now lives at <b>budgie-money.github.io</b>, on its own, so no other app can read your money. Your data is safe in your Google Sheet; this just moves this phone across.</p>' +
      (S.cfg ? '<button type="button" class="btn wide" data-a="moveme">Move this phone across</button><p class="tiny muted" style="margin:8px 0 0">Anything waiting to sync goes first. Then Budgie opens at its new address, signed in, and clears its old copy here. Afterwards, add the new Budgie to your home screen and remove the old one' + (lockOn() ? ", and turn the fingerprint lock back on in Settings" : "") + ".</p>" : '<a class="btn wide" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="' + HOME + '">Open the new Budgie</a>'));
  }
  async function moveMe() {
    if (lockOn() && !(await lockCheck())) { toast("Budgie needs to check it's you first"); return; }
    toast("Sending anything waiting…");
    S.prefs.demo = false;   // (Show and tell left on here would stop anything being sent; it isn't saved, as this copy is wiped)
    for (var i = 0; i < 5 && S.data.queue.length; i++) { await sync(false); if (S.data.queue.length) await new Promise(function (r) { setTimeout(r, 1500); }); }
    // (what the sheet said, when it answered: a link whose key has been changed can't move across, whatever the signal)
    if (S.data.queue.length) { toast(S.lastError && !/^Offline/.test(S.lastError) ? S.lastError : "Couldn't reach your sheet yet. Try again when you have signal."); return; }
    var link = HOME + "#connect=" + btoa(unescape(encodeURIComponent(JSON.stringify({u: S.cfg.u, k: S.cfg.k})))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    // wipe the old copy so nothing at this address can read it. From here nothing is saved at this address again, and
    // a sync still on its way (one fetching everything again after a refused change, say) is dropped when it answers
    wiped = true; clearTimeout(syncTimer); S.cfg = null;
    try { Object.keys(localStorage).forEach(function (k) { if (/^budgie\./.test(k)) localStorage.removeItem(k); }); } catch (e) {}
    try { if (store.db) store.db.close(); indexedDB.deleteDatabase("budgie"); } catch (e) {}
    try { (await caches.keys()).forEach(function (k) { if (/^budgie-/.test(k)) caches.delete(k); }); } catch (e) {}
    try { (await navigator.serviceWorker.getRegistrations()).forEach(function (r) { if (/\/budgie\//.test(r.scope)) r.unregister(); }); } catch (e) {}
    location.replace(link);
  }

  // ---------- a new version of Budgie ----------
  // Budgie opens from the copy of its files saved on the phone, and the service worker checks the web for a newer one
  // in the background. When it has saved one, Budgie reloads itself where that loses nothing: at once if it has only just
  // opened and hasn't been touched, or else the next time you leave it (so it's new when you come back). Never with a
  // form or a sheet open, or with changes still to go up to the sheet. Until then the "new version" line offers it.
  var UPD = {at: Date.now(), touched: false, ready: false};
  function calmToReload() { return !formBusy() && !sheetOpen() && !S.data.queue.length && !LOCK.locked; }   // (a change on its way up stays in the queue until the sheet has it)
  function updateReady() {
    if (UPD.ready || document.visibilityState === "hidden") { UPD.ready = true; return; }
    UPD.ready = true;
    if (!UPD.touched && Date.now() - UPD.at < 10000 && calmToReload()) { location.reload(); return; }
    S.updateReady = true; render(true);
  }
  function watchUpdates() {
    var sw = navigator.serviceWorker, had = !!sw.controller;
    ["pointerdown", "keydown"].forEach(function (ev) { document.addEventListener(ev, function () { UPD.touched = true; }, true); });
    sw.addEventListener("message", function (e) { if (e.data && e.data.type === "budgie-updated") updateReady(); });
    // (a new service worker taking over is a new version too; the very first one, on a new phone, isn't)
    sw.addEventListener("controllerchange", function () { if (had) updateReady(); had = true; });
    // (left: a moment later, so a page that's closing isn't reloaded instead. Back again: that's an opening too, and if
    // the phone kept Budgie asleep meanwhile, the new version comes in now, before it's touched)
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") { if (UPD.ready) setTimeout(function () { if (document.visibilityState === "hidden" && calmToReload()) location.reload(); }, 400); return; }
      UPD.at = Date.now(); UPD.touched = false;
      if (UPD.ready && calmToReload()) location.reload();
    });
  }
  async function start() {
    if (isOldHome()) {
      // only open the old copy if there's a phone to move, so a visit after moving leaves nothing behind
      if (S.cfg) { await store.open(); var old = await store.get("data"); if (old && old.tables) S.data = Object.assign(S.data, old); }
      document.addEventListener("click", function (e) { var el = e.target.closest('[data-a="moveme"]'); if (el) moveMe(); }); movedScreen(); return;
    }
    await store.open();
    var saved = await store.get("data"); if (saved && saved.tables) S.data = Object.assign(S.data, saved);
    if (S.prefs.demo) setDemo(true);
    if (lockOn()) { lockNow(); unlock(); }
    setInterval(function () { if (document.visibilityState === "visible") sync(false); }, 60000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { sync(false); render(true); quietBankCheck(); } });
    setTimeout(quietBankCheck, 4000);
    window.addEventListener("online", function () { sync(false); });
    if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
    if ("serviceWorker" in navigator) { navigator.serviceWorker.register("sw.js").catch(function () {}); watchUpdates(); }
    try { history.replaceState({b: 0}, ""); } catch (e) {}
    // (a connect link opened while Budgie is already open, in the same tab or window, only changes the address's #part:
    // the page isn't loaded again, so Budgie listens for it)
    window.addEventListener("hashchange", function () { if (location.hash.indexOf("#connect=") >= 0) connectFrom(location.hash); });
    if (location.hash.indexOf("#connect=") >= 0 && connectFrom(location.hash)) return;
    // long-press the app icon: Log a payment, Payday, Today
    var jump = (location.search.match(/[?&]go=([a-z]+)/) || [])[1];
    if (jump) { try { history.replaceState({b: 0}, "", location.pathname); } catch (e) {} }
    render();
    if (jump && me() && (jump === "add" || jump === "payday" || TABS.indexOf(jump) >= 0) && jump !== "today") go(jump);
    sync(false);
  }
  if (window.BudgieExperience) window.BudgieExperience.install({B: B, S: S, ACT: ACT, SCREENS: SCREENS, TITLES: TITLES, FORMS: FORMS, editRow: function () { return EDIT.row || {}; }, db: db, me: me, partner: partner, person: person, potWord: potWord, tables: tables, today: todayIso, M: M, M0: M0, MT: MT, esc: esc, card: card, li: li, num: num, icon: icon, bar: bar, go: go, render: render, put: put, del: del, setting: setting, getSetting: getSetting, newId: newId, openSheet: openSheet, closeSheet: closeSheet, toast: toast, tick: tickItem, reviewSave: reviewSave, reviewRows: reviewRows, unplacedRows: unplacedRows, bankName: bankName, merchantKey: merchantKey, shopKey: shopKey, shopName: shopName, classic: CLASSIC, LS: LS, bankCall: bankCall, sync: sync, recentCard: recentCard, paymentSheet: paymentSheet, outRow: function (r) { last.out[r.id] = r; ACT.outrow(r.id); }, tour: function (cards) { tourCards = cards; }});
  window.BudgieApp = {S: S, db: db, render: render, go: go, sync: sync, setDemo: setDemo, put: put};   // (put: for checking and correcting data by hand, from the browser's console)
  start();
})();
