/* Budgie opens with the Home it showed last time, straight away, while the rest of it starts (up to a second on a slow
   phone). It's only a picture of that Home: nothing on it can be tapped, and the real Home takes its place as soon as
   it's ready. If it's from an earlier day, it says so. It isn't shown with the fingerprint lock on, in Show and tell,
   on a phone that isn't connected, or while a connect link is opening. app.js saves the picture (saveSnap). */
(function () {
  "use strict";
  var get = function (k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  var main = document.getElementById("main"), top = document.getElementById("top"), nav = document.getElementById("nav"), looked = false;
  // The look first, picture or not (with the fingerprint lock on there's no picture, and the page would start in the
  // standard light colours, then turn dark): the colours, Easy read and text size, light or dark as the phone is now
  try {
    var look = get("budgie.look"), p0 = get("budgie.prefs") || {};
    if (look && look.v === 1 && get("budgie.cfg") && !p0.demo && !/#connect=/.test(location.hash) && !/^alertrobot\./i.test(location.hostname)) {
      var dk = !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches), st = dk ? look.dark : look.light;
      if (st) {
        document.documentElement.setAttribute("style", st); document.body.classList.toggle("easy", !!look.easy); looked = true;
        var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", dk ? look.bgDark : look.bgLight);
      }
    }
  } catch (e) {}
  try {
    var s = get("budgie.snap"), css = get("budgie.snapcss"), prefs = get("budgie.prefs") || {};
    if (!s || s.v !== 1 || !s.main || !css || !main || !get("budgie.cfg") || get("budgie.lock") || prefs.demo || (prefs.hide && !s.hidden) || /#connect=/.test(location.hash) || /^alertrobot\./i.test(location.hostname)) return;
    var d = new Date(), today = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    // the look it had (its colours, Easy read and text size), and the screens' own styles, until theirs load
    // (the look above is newer than the picture's, and knows if the phone has turned dark since)
    if (s.root && !looked) document.documentElement.setAttribute("style", s.root);
    if (s.body && !looked) document.body.className = s.body;
    (css.list || []).forEach(function (t) { var el = document.createElement("style"); el.setAttribute("data-snap", ""); el.textContent = t; document.head.appendChild(el); });
    var from = "";
    if (s.day !== today) {
      var at = new Date(s.day + "T12:00:00"), days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      from = '<div class="banner small" role="status" style="margin-top:8px">These figures are from ' + days[at.getDay()] + " " + at.getDate() + " " + months[at.getMonth()] + ". Budgie is updating them.</div>";
    }
    top.innerHTML = s.top || ""; nav.innerHTML = s.nav || ""; main.innerHTML = from + s.main;
    [top, nav, main].forEach(function (el) { el.setAttribute("inert", ""); el.setAttribute("data-snap", ""); });
    main.setAttribute("aria-busy", "true");
    // (if Budgie hasn't started after a while, a broken copy of it on the phone may be why: offer to load it again,
    // fresh, rather than leave a Home that can't be tapped)
    setTimeout(function () {
      if (!main.hasAttribute("data-snap")) return;
      main.removeAttribute("inert"); main.removeAttribute("aria-busy");
      main.innerHTML = '<section class="card"><h2>Budgie is taking a while to start</h2><p class="muted">Your money is safe in your Google Sheet.</p><button type="button" class="btn wide" id="bootReload">Load Budgie again</button></section>';
      document.getElementById("bootReload").addEventListener("click", function () {
        var go = function () { location.reload(); }, sw = navigator.serviceWorker;
        try { if (sw && sw.controller && window.MessageChannel) { var ch = new MessageChannel(); ch.port1.onmessage = go; sw.controller.postMessage({type: "budgie-check"}, [ch.port2]); setTimeout(go, 8000); } else go(); } catch (e) { go(); }
      });
    }, 12000);
  } catch (e) {}
})();
