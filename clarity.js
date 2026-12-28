/* Everyday budgeting: categories first; activity and account balances have separate views. */
(function () {
  "use strict";
  window.BudgieClarity = {
    install: function (A, originals) {
      var B = A.B,
        S = A.S,
        V = A.SCREENS,
        ACT = A.ACT,
        E = A.esc,
        M = A.M,
        card = A.card;
      var db = A.db,
        me = A.me,
        now = A.today,
        go = A.go,
        render = A.render;
      function button(label, action, value, cls) {
        return (
          '<button type="button" class="btn ' +
          (cls || "") +
          '" data-a="' +
          action +
          '"' +
          (value !== undefined ? ' data-v="' + E(value) + '"' : "") +
          ">" +
          E(label) +
          "</button>"
        );
      }
      var style = document.createElement("style");
      style.textContent =
        ".c-tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,5.4em),1fr));gap:6px;margin-bottom:18px}.c-tabs button{padding:11px 3px;min-width:0;font-size:14px;white-space:nowrap}.c-tabs [aria-pressed=true]{background:var(--accent);color:var(--accent-ink)}.c-period{display:grid;grid-template-columns:44px 1fr 44px;gap:6px;align-items:center;margin:8px 0 18px;text-align:center}.c-period strong,.c-period small{display:block}.c-period small{font-size:12px;color:var(--muted);margin-top:3px;line-height:1.5}.c-budget-head,.c-budget-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:center;text-align:right}.c-budget-head{font-size:12px;color:var(--muted);padding:8px 0}.c-budget-head>:first-child,.c-budget-row>:first-child{text-align:left}.c-budget-row{width:100%;background:none;color:inherit;border:0;border-top:1px solid var(--line2);padding:15px 0;font:inherit}.c-budget-row strong{font-size:15px;line-height:1.35;display:block;overflow-wrap:anywhere}.c-budget-row small{display:block;font-size:11px;color:var(--muted);margin-top:4px}.c-budget-row .c-amount{font-size:15px;font-weight:750;font-variant-numeric:tabular-nums;white-space:nowrap}.c-over{color:var(--warn)}.c-guide{display:block;width:100%;border:0;text-align:left;color:var(--accent-ink);padding:20px}.c-guide .big{font-size:38px;line-height:1.2;margin:5px 0 15px}.c-guide-parts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;border-top:1px solid rgba(255,255,255,.25);padding-top:13px}.c-guide-parts span,.c-guide-parts b{display:block;font-size:12px;line-height:1.5}.c-guide-parts span{opacity:.85;overflow-wrap:anywhere}.c-guide-parts b{font-size:15px}.c-action{border-bottom:1px solid var(--line2);padding:14px 0}.c-action:last-child{border:0}.c-action strong{display:block;font-size:15px;line-height:1.45}.c-action .btn{margin-top:9px}.c-section{margin:20px 2px 10px;font-size:15px;color:var(--muted)}.c-date{margin:18px 0 4px;font-size:13px;font-weight:700;color:var(--muted)}.c-activity .li{align-items:center}.c-activity .what{line-height:1.4}.c-activity .rt{flex-shrink:0;margin-left:6px}.c-guide-sheet .li{align-items:center}.c-actions-empty{margin:0;color:var(--muted);font-size:13px}.c-quick{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}.c-quick button{padding-left:5px;padding-right:5px;font-size:13px;white-space:nowrap}.c-activity-switch{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,6em),1fr));gap:8px;margin-bottom:12px}.c-activity-switch button{font-size:13px;padding:9px 4px;white-space:nowrap}";
      document.head.appendChild(style);
      style.textContent += ".c-activity .li,.c-guide-sheet .li{align-items:flex-start}.c-budget-row{align-items:start}.c-budget-row strong,.c-budget-row .c-amount{font-size:1em;line-height:1.4}.c-budget-row .c-amount{display:block;font-size:clamp(13px,4.4vw,1em);letter-spacing:-.2px}.c-budget-row small{line-height:1.4;min-height:1.4em}.c-guide{color:var(--hero-ink);background:var(--hero);position:relative}.c-guide-top{display:flex;justify-content:space-between;align-items:center;gap:12px}.c-guide-top>span{font-size:13px;font-weight:700}.c-guide-link{border:1px solid color-mix(in srgb,var(--hero-ink) 35%,transparent);border-radius:20px;padding:6px 10px;font-size:11px!important}.c-guide-total{display:flex;align-items:baseline;gap:9px;margin:10px 0 16px}.c-guide-total .big{margin:0;font-size:40px}.c-guide-total .small{font-size:13px;opacity:.9}.c-guide-parts{border-color:color-mix(in srgb,var(--hero-ink) 25%,transparent);align-items:stretch}.c-guide-parts>div{display:flex;flex-direction:column;justify-content:space-between;gap:7px}.c-guide-parts span{opacity:1;min-height:3em}.c-guide-parts b{line-height:1.4}.c-guide-until{font-size:12px;margin-top:10px;opacity:.9}.c-choice-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:18px 0}.c-choice-grid .btn{min-width:0;font-size:13px;padding:12px 8px;white-space:normal}.c-choice-list{display:grid;gap:10px}.c-partner-overview{display:grid;gap:0}.c-partner-overview .li{align-items:start}.c-partner-overview .num{line-height:1.4}.c-budget-caption{font-size:12px;color:var(--muted);margin:10px 0 0;line-height:1.5}";
      style.textContent += ".c-guide{padding:18px}.c-guide-top{margin-bottom:14px}.c-guide-link{border:0;padding:0;font-size:12px!important}.c-guide-main{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:18px}.c-guide-total{display:block;margin:0}.c-guide-total .big{font-size:42px;line-height:1.15;letter-spacing:-1.2px}.c-guide-total .small{display:block;margin-top:4px;font-size:13px;opacity:1}.c-guide-payday{display:grid;grid-template-columns:24px auto;align-items:center;column-gap:8px;text-align:left}.c-guide-payday svg{grid-row:1/4}.c-guide-payday span{display:block;font-size:11px;line-height:1.5}.c-guide-payday strong{display:block;font-size:14px;line-height:1.5}.c-guide-parts{border:0;padding:0;gap:8px}.c-guide-parts>div{display:grid;grid-template-rows:minmax(34px,auto) auto minmax(28px,auto) 4px;align-content:start;justify-content:normal;gap:7px;background:color-mix(in srgb,var(--hero-ink) 4%,var(--hero));border:1px solid color-mix(in srgb,var(--hero-ink) 18%,transparent);border-radius:12px;padding:11px 9px}.c-guide-parts>div.is-active{border-color:color-mix(in srgb,var(--hero-ink) 65%,transparent)}.c-guide-parts>div.is-over{border-style:dashed}.c-guide-parts .c-guide-icon{height:24px;min-height:0;display:flex;align-items:center}.c-guide-parts .c-guide-name{font-size:12px;font-weight:650;line-height:1.4;min-height:0}.c-guide-parts b{font-size:clamp(14px,4.6vw,18px);line-height:1.3;white-space:nowrap;align-self:start}.c-guide-parts .c-guide-state{font-size:max(11.5px,calc(var(--fs,15px)*.76));line-height:1.4;min-height:0;align-self:start}.c-guide-parts .c-guide-meter{height:4px;min-height:0;border-radius:3px;background:color-mix(in srgb,var(--hero-ink) 14%,transparent);overflow:hidden;align-self:end}.c-guide-meter i{display:block;height:100%;background:currentColor;border-radius:3px}.c-guide-context{display:flex;align-items:center;gap:6px;margin-top:13px;font-size:12px;line-height:1.5}.c-guide-context svg{flex:none}.c-guide-context span{min-width:0}@media(max-width:340px){.c-guide{padding:15px}.c-guide-main{gap:8px}.c-guide-total .big{font-size:36px}.c-guide-payday{column-gap:5px;grid-template-columns:19px auto}.c-guide-payday strong{font-size:12px}.c-guide-parts{gap:6px}.c-guide-parts>div{padding:10px 7px}.c-guide-parts .c-guide-name{font-size:max(11px,calc(var(--fs,15px)*.74))}}";
      style.textContent += ".c-guide-rate{display:block;font-size:12px;line-height:1.5;margin-top:7px}.c-allowance-detail{padding:9px 0 13px;border-bottom:1px solid var(--line2)}.c-allowance-detail:last-child{border:0}.c-allowance-detail .li{padding-bottom:5px}.c-allowance-detail p{margin:4px 0}.c-guide-parts .c-guide-category{display:flex;align-items:center;gap:5px;min-height:34px}.c-guide-parts .c-guide-icon{flex:none;width:21px}.c-guide-parts .c-guide-state{min-height:28px}.c-guide-parts .c-guide-name{min-width:0}@supports(grid-template-rows:subgrid){.c-guide-parts>div{grid-row:span 4;grid-template-rows:subgrid}}";
      A.TITLES.money = function () {
        return ["Money", ""];
      };
      A.TITLES.plan = function () {
        return ["Budget", ""];
      };
      A.TITLES.spare = function () {
        return ["Saving rules", ""];
      };
      function selectedPeriod() {
        var d = db(),
          per = B.periodAt(d, me(), now()),
          off = +S.ui.monthOff || 0;
        for (var i = 0; i < Math.abs(off); i++)
          per =
            off > 0 ? B.nextPeriod(d, me(), per) : B.prevPeriod(d, me(), per);
        return per;
      }
      function periodHeading(per) {
        return (
          '<div class="c-period">' +
          // (the arrows say what they do to a screen reader, not "single left-pointing angle quotation mark")
          button("‹", "month", "-1", "ghost sm").replace("<button ", '<button aria-label="The pay month before" ') +
          "<div><strong>" +
          // (Easy read: the pay month is its dates, under a plain name, so December's is never called January)
          E(document.body.classList.contains("easy") ? "Pay month" : per.name) +
          "</strong><small>" +
          E(B.nice(per.start)) +
          "<br>to " +
          E(B.nice(B.addDays(per.next, -1))) +
          "</small></div>" +
          button("›", "month", "1", "ghost sm").replace("<button ", '<button aria-label="The pay month after" ') +
          "</div>"
        );
      }
      function categories(per) {
        var states = B.budgetState(db(), me(), per), td = B.today(db(), me(), now()), cut = {};
        // (this pay period's budgets never show more left than is really there: the same figures as Today)
        // (and like Home, money the moves bring over from savings counts: only when even the moves can't cover payday is
        // what's left cut to the money that's really there)
        var pc = null; try { pc = B.potCheck ? B.potCheck(db(), me(), now()) : null; } catch (e) { pc = null; }
        var covered = pc && !pc.waiting && !(pc.short > 0.004);
        if (td.period.start === per.start && !covered) td.tiles.forEach(function (x) { if (x.notThere > 0.004) cut[x.id] = x; });
        return Object.keys(states)
          .map(function (id) {
            var s = states[id], c = cut[id];
            return {
              id: id,
              name: s.budget.name,
              amount: c && s.budget.mode === "remainder" ? c.amount : s.avail,
              spent: s.spent,
              left: c ? c.left : s.left,
              notThere: c ? c.notThere : 0,
              carry: s.budget.mode === "remainder" ? 0 : Math.max(0, +s.carryIn || 0),
              future: per.start > now(),
              mode: s.budget.mode,
              current: s.current,
            };
          })
          .filter(function (t) {
            return t.current && t.mode !== "saving";
          });
      }
      function budgetTable(rows, per, partner) {
        return (
          '<div class="c-budget-head"><span>Budget</span><span>Spent</span><span>Left</span></div>' +
          rows
            .map(function (t) {
              var tag = partner ? "div" : "button",
                left = isFinite(t.left) ? +t.left : B.round((+t.amount || 0) - (+t.spent || 0)),
                over = left < -0.004;
              return (
                "<" +
                tag +
                (partner
                  ? ""
                  : ' type="button" data-a="payments" data-v="' +
                    E(per.start + "|" + t.id) +
                    '"') +
                ' class="c-budget-row"><span><strong>' +
                E(t.name.replace(/ \(what\x27s left\)/, "")) +
                "</strong><small>" +
                (t.notThere > 0.004 ? M(t.notThere) + " not in the bank" : t.carry > 0.004 ? M(t.amount - t.carry) + " + " + M(t.carry) + (t.future ? " if unspent" : " carried") : M(t.amount) + " budget") +
                '</small></span><span class="c-amount">' +
                M(t.spent) +
                '</span><span class="c-amount ' +
                (over ? "c-over" : "") +
                '">' +
                M(Math.abs(left)) +
                (over ? '<small class="c-over">over</small>' : '<small aria-hidden="true">&nbsp;</small>') +
                "</span></" +
                tag +
                ">"
              );
            })
            .join("")
        );
      }
      function guideParts(t) { return B.dailyAllowances(db(),me(),now(),t).parts; }
      ACT.herosheet = function () {
        var t=B.today(db(),me(),now()),bank=B.dailyAllowances(db(),me(),now(),t);
        A.openSheet('<h2>Daily guide</h2><p class="small muted">Day '+bank.elapsed+' of '+bank.days+' · '+M(bank.daily)+' daily allowance</p><div class="c-guide-sheet list">'+bank.parts.map(function(x){
          return '<div class="c-allowance-detail">'+A.li(E(x.name),M(x.daily)+' per day',A.num(M(x.available)))+'<p class="small muted">'+(x.carry?M(x.carry)+' carried + ':'')+M(x.earned)+' built up − '+M(x.spent)+' spent</p>'+(x.early>.004?'<p class="small warn">'+M(x.early)+' used from future days.'+(x.left>.004&&x.days<x.limitDays?' This category builds back up before more becomes available.':'')+'</p>':'')+'<p class="small muted">'+(x.left<-.004?M(-x.left)+' over budget':x.notThere>.004?M(Math.max(0,x.usable))+' left · '+M(x.notThere)+" isn't there":M(x.left)+' left in the full pay-period budget')+'</p></div>';
        }).join('')+'</div>'+(bank.cashLimited?'<p class="small warn">'+M(bank.builtUp)+' has built up in your allowances; available cash limits spending to '+M(bank.available)+'.</p>':'')+'<p class="small muted">Unused allowance builds up each day. Spending reduces only its own category. These are budget allowances, separate from your bank-pot balances. Your existing payday rollover settings still apply.</p>'+button('Got it','sheetclose',undefined,'wide'));
      };
      function feasibleActions(t) {
        var balance = B.balances(db(), now()),
          available = {},
          rows = [];
        t.todo
          .filter(function (x) {
            return !x.payday;
          })
          .concat(B.spareMoney(db(), me(), now()).moves)
          .forEach(function (item) {
            var it = Object.assign({}, item, { full: item.amount, fullKeys: item.keys });
            if (it.type === "move") {
              if (it.waiting) return;
              if (available[it.from] === undefined)
                available[it.from] = Math.max(0, balance[it.from] || 0);
              var amount = B.round(
                Math.min(
                  it.amount,
                  available[it.from],
                  Math.max(0, it.amount - (+it.short || 0)),
                ),
              );
              if (amount < 0.005) return;
              // Partial reimbursement is useful; never mark its unfunded remainder done.
              var remaining = amount;
              // (all of it: each part as it is, the two ways round of a netted pair too)
              if (amount < it.amount - 0.004) it.keys = (it.keys || [{ key: it.key, amount: it.amount }])
                .map(function (k) {
                  var a = B.round(Math.min(remaining, k.amount));
                  remaining = B.round(remaining - a);
                  return { key: k.key, amount: a, from: k.from, to: k.to };
                })
                .filter(function (k) {
                  return k.amount > 0.004;
                });
              it.amount = amount;
              it.short = false;
              available[it.from] = B.round(available[it.from] - amount);
            }
            rows.push(it);
          });
        S.ui.cActions = rows;
        return rows;
      }
      function actionsCard(t) {
        var rows = feasibleActions(t),
          review = (A.unplacedRows ? A.unplacedRows() : []).length,
          html = "";
        if (review)
          html += A.li(review + (review === 1 ? " payment" : " payments") + " to place", "", "", "go", "review");
        if (
          t.todo.some(function (it) {
            return it.payday && !it.waiting;
          })
        )
          html += A.li("Sort payday", "", "", "go", "payday");
        var visible = rows.filter(function (it) {
          return A.getSetting("nudge.defer." + it.key, "") !== now();
        });
        html += visible
          .slice(0, S.ui.cAll ? visible.length : 3)
          .map(function (it) {
            var index = rows.indexOf(it),
              move = it.type === "move";
            return (
              '<div class="c-action"><strong>' +
              E(
                A.MT(
                  move
                    ? "Move " +
                        B.money(it.amount) +
                        " from " +
                        B.accName(db(), it.from) +
                        " to " +
                        B.accName(db(), it.to)
                    : it.what,
                ),
              ) +
              "</strong>" +
              button(
                it.type === "warn" ? "Review budget" : move
                  ? "View move"
                  : (it.type === "loan" && it.borrower !== me()) || (it.type === "settle" && it.to === me())
                    ? "It arrived"
                    : "I’ve paid",
                "cAction",
                String(index),
                "ghost sm",
              ) +
              "</div>"
            );
          })
          .join("");
        if (visible.length > 3)
          html += button(
            S.ui.cAll ? "Show fewer" : "Show all (" + visible.length + ")",
            "cAll",
            undefined,
            "ghost wide",
          );
        return html
          ? '<section id="c-actions">' + card('<h2>To do</h2><div class="list">' + html + "</div>") + '</section>'
          : "";
      }
      ACT.cAll = function () {
        S.ui.cAll = !S.ui.cAll;
        render();
      };
      // the working behind a move, folded away until it's wanted: what it's made of, adding up to the amount
      function workingHtml(it) {
        var w;
        try { w = B.working(db(), me(), now(), { key: it.key, keys: it.fullKeys, amount: it.full || it.amount, from: it.from, to: it.to, what: it.what }); } catch (e) { return ""; }
        if (!w || !w.rows.length) return "";
        var signed = function (a) { return (a < 0 ? "−" : "") + M(Math.abs(a)); };
        var html = w.rows.map(function (r) { return A.li(E(A.MT(r.label)), E(A.MT(r.sub || "")), signed(r.amount)); }).join("") +
          A.li("Move", "", "<b>" + M(w.total) + "</b>");
        if (it.full && it.amount < it.full - 0.004) html += A.li("Only " + M(it.amount) + " can move now", E(A.MT("That's what's in " + B.accName(db(), it.from) + " at the moment")), "");
        S.ui.cWorking = { it: it, w: w };
        var ch = challengeOf(it.key), open = ch && ch.status !== "done";
        return '<details class="c-working"><summary>How it’s worked out</summary><div class="list">' + html + "</div>" +
          (w.notes.length ? '<p class="small muted">' + E(A.MT(w.notes.join(" "))) + "</p>" : "") +
          (ch ? '<p class="small c-flag">' + (open ? "You flagged this: “" + E(ch.note) + "”. It’s waiting for a look." : "Looked at: " + E(ch.reply || "this has been checked.")) + "</p>" : "") +
          (open ? "" : button("This doesn’t look right", "cChallenge", undefined, "ghost wide")) + "</details>";
      }

      // ----- Challenging a breakdown: a flag on a To do move's working, kept (with a copy of the working as it was
      // and what you think is wrong) in the challenges table for the next review session; status and reply are
      // filled in when it's been looked at.
      function challenges() { return (db().challenges || []).filter(function (c) { return c.person === me(); }); }
      function challengeOf(key) { return challenges().filter(function (c) { return c.key === key; }).sort(function (a, b) { return String(b.date) < String(a.date) ? -1 : 1; })[0]; }
      function moveWords(c) { return "Move " + M(+c.amount || 0) + " from " + B.accName(db(), c.from) + " to " + B.accName(db(), c.to); }
      ACT.cChallenge = function () {
        var cw = S.ui.cWorking; if (!cw) return;
        A.openSheet('<h2>What looks wrong?</h2><p class="small muted">' + E(moveWords({ amount: cw.it.full || cw.it.amount, from: cw.it.from, to: cw.it.to })) +
          '. Say what you expected or which line you disagree with. It’s kept with a copy of this working so we can go through it together.</p>' +
          '<label class="f">What you think<textarea id="chNote" rows="4"></textarea></label>' +
          '<div class="two fit">' + button("Cancel", "sheetclose", undefined, "ghost") + button("Flag it", "cChallengeSave") + "</div>");
        var t = document.getElementById("chNote"); if (t) t.focus();
      };
      ACT.cChallengeSave = function () {
        var cw = S.ui.cWorking, t = document.getElementById("chNote"), note = t ? t.value.trim() : "";
        if (!cw) return;
        if (!note) { A.toast("Say what looks wrong first"); if (t) t.focus(); return; }
        A.put("challenges", { id: A.newId("chl"), person: me(), date: now(), key: cw.it.key, amount: B.round(cw.it.full || cw.it.amount), from: cw.it.from, to: cw.it.to,
          working: JSON.stringify({ rows: cw.w.rows, notes: cw.w.notes, total: cw.w.total }), note: note, status: "open", reply: "" }, true);
        A.closeSheet(); A.toast("Flagged for your next review"); render();
      };
      A.TITLES.challenges = function () { return ["Questions about moves", "Settings"]; };
      V.challenges = function () {
        var list = challenges().slice().sort(function (a, b) { return (a.status === "done") - (b.status === "done") || (String(b.date) < String(a.date) ? -1 : 1); });
        if (!list.length) return card('<p>Nothing flagged.</p><p class="small muted">Open a move in To do, tap How it’s worked out, then This doesn’t look right.</p>');
        return card('<div class="list">' + list.map(function (c) {
          return A.li(E(moveWords(c)), E(B.nice(c.date) + " · " + (c.status === "done" ? "Looked at" : "Waiting for a look")), "", "cChallengeOpen", c.id);
        }).join("") + "</div>", "flush");
      };
      ACT.cChallengeOpen = function (id) {
        var c = challenges().filter(function (x) { return x.id === id; })[0]; if (!c) return;
        var w = {}; try { w = JSON.parse(c.working || "{}"); } catch (e) { w = {}; }
        var signed = function (a) { return (a < 0 ? "−" : "") + M(Math.abs(a)); };
        A.openSheet("<h2>" + E(moveWords(c)) + '</h2><p class="small muted">Flagged ' + E(B.nice(c.date)) + "</p>" +
          '<div class="list">' + (w.rows || []).map(function (r) { return A.li(E(A.MT(r.label)), E(A.MT(r.sub || "")), signed(+r.amount || 0)); }).join("") + "</div>" +
          '<p><b>What you said</b><br>' + E(c.note) + "</p>" +
          (c.status === "done" ? "<p><b>What we found</b><br>" + E(c.reply || "Checked.") + "</p>" : '<p class="small muted">Waiting for a look.</p>') +
          '<div class="two fit">' + button("Remove", "cChallengeDel", c.id, "ghost") + button("Close", "sheetclose") + "</div>");
      };
      ACT.cChallengeDel = function (id) { A.closeSheet(); A.del("challenges", id, true); A.toast("Removed"); render(); };
      ACT.cAction = function (v) {
        var it = (S.ui.cActions || [])[+v];
        if (!it) return;
        if (it.type === "warn") { go("plan"); return; }
        if (it.type !== "move") {
          A.tick(it);
          return;
        }
        S.ui.cConfirm = it;
        A.openSheet(
          "<h2>Move " +
            M(it.amount) +
            '</h2><div class="list">' +
            A.li("From", "", E(B.accName(db(), it.from))) +
            A.li("To", "", E(B.accName(db(), it.to))) +
            '</div><p class="small">' +
            E(A.MT(it.why || "This keeps your " + (A.potWord ? A.potWord(true) : "pots") + " in line with the budget.")) +
            "</p>" + workingHtml(it) + '<p class="small muted">Make this move in ' +
            E(A.bankName()) +
            ", then confirm here.</p>" +
            button("I’ve moved it", "cMoved", undefined, "wide") +
            button("Later", "sheetclose", undefined, "ghost wide"),
        );
      };
      ACT.cMoved = function () {
        var it = S.ui.cConfirm;
        if (!it) return;
        var current = feasibleActions(B.today(db(), me(), now())).find(
          function (x) {
            return (
              x.key === it.key &&
              x.from === it.from &&
              x.to === it.to &&
              x.amount >= it.amount - 0.004
            );
          },
        );
        if (!current) {
          A.closeSheet();
          A.toast("This move has changed. Check the latest To do.");
          render();
          return;
        }
        A.closeSheet();
        A.tick(it);
        S.ui.cConfirm = null;
      };
      var oldToday = V.today;
      V.today = function () {
        var d = db(),
          p = me();
        if (
          !d.income.some(function (x) {
            return x.person === p && x.isPay;
          })
        )
          return oldToday();
        var t = B.today(d, p, now()),
          parts = guideParts(t),
          bank = B.dailyAllowances(d,p,now(),t),
          html = "";
        if (S.storageError || S.lastError)
          html += A.li(
            "Sync needs attention",
            E(S.storageError || S.lastError),
            "",
            "go",
            "sync",
          );
        var days = Math.max(0, B.diff(now(), t.nextPay)),
          paydayWord = t.period.noPayday ? "Not set" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : days + " days",
          shortName = function (name) { return name.replace(/^Fun and spending$/i, "Fun").replace(/^Entertainment$/i,"Ents"); },
          active = parts.filter(function (x) { return x.available > 0.004; }),
          early = parts.filter(function(x){return x.early>.004;}),
          bkS = S.bank || {}, bkH = bkS.provider && bkS.lastSync ? (Date.now() - (+bkS.lastSync || 0)) / 36e5 : 0,
          context = bkS.provider && bkS.needsReconnect ? "Bank needs reconnecting, so these figures may be out of date"
            : bkH > 24 ? "Bank last read " + (bkH < 48 ? "over a day" : Math.floor(bkH / 24) + " days") + " ago, so these figures may be out of date"
            : t.status === "Pay on its way" ? "Pay is on its way: the guide catches up once your bank shows it"
            : t.short > .004 ? M(t.short)+" short for what's due before payday"
            : bank.cashLimited ? "Available cash is limiting what you can spend"
            : t.fundingInMain > .004 ? "Includes budget money still in Main. Sort payday to fill your " + (A.potWord ? A.potWord(true) : "pots") + "."
            : early.length ? shortName(early[0].name)+" has used some future days’ allowance"
            : active.length===1 ? "Built up in "+shortName(active[0].name)
            : "Unused allowances build up each day";
        html += '<button type="button" id="c-guide" class="hero card c-guide" data-a="herosheet"><div class="c-guide-top"><span>Daily guide</span><span class="c-guide-link">View breakdown ↗</span></div><div class="c-guide-main"><div class="c-guide-total"><div class="big">'+M(bank.available)+'</div><span class="small">built up to spend</span><span class="c-guide-rate">'+M(bank.daily)+' daily allowance</span></div><div class="c-guide-payday">'+A.icon("cal",22)+'<span>Payday</span><strong>'+E(paydayWord)+'</strong><span>'+E(B.nice(t.nextPay))+'</span></div></div><div class="c-guide-parts">'+parts.map(function(x){
          var over=x.left<-.004,cap=bank.cashLimited&&x.available-x.cash>.004,fill=x.limit>0?Math.min(100,Math.round(x.cash/x.limit*100)):0,
              state=over?M(-x.left)+" over budget":cap?M(x.available)+" built up":x.limit<.005&&x.spent<.005?"Nothing this period":x.left<.005?"Budget used":x.early>.004?M(x.early)+" used early":M(x.daily)+" per day",
              symbol=/food|grocer/i.test(x.name)?"basket":/fuel|travel|petrol/i.test(x.name)?"fuel":"spark";
          return '<div class="'+(over||x.early>.004?"is-over":x.cash>.004?"is-active":"")+'"><span class="c-guide-category"><span class="c-guide-icon">'+A.icon(symbol,21)+'</span><span class="c-guide-name">'+E(shortName(x.name))+'</span></span><b>'+M(x.cash)+'</b><span class="c-guide-state">'+state+'</span><span class="c-guide-meter" aria-hidden="true"><i style="width:'+fill+'%"></i></span></div>';
        }).join('')+'</div><div class="c-guide-context">'+A.icon("info",14)+'<span>'+E(context)+'</span></div></button>';
        // (one shortfall figure at a time: when the hero already says how short you are, the plan's own gap is on Payday)
        if (t.plan.shortfall > 0.004)
          html += card('<div class="list">' + A.li(
            "Budget needs attention",
            t.short > 0.004 ? "Open Payday to see where the plan falls short" : M(t.plan.shortfall) + " more planned than available",
            "",
            "go",
            "payday",
          ) + "</div>");
        html += actionsCard(t);
        html += '<section id="c-budget">' + card(
          '<div class="row"><h2>Your budget</h2><span class="tiny muted">to ' +
            E(B.nice(B.addDays(t.period.next, -1))) +
            "</span></div>" +
            budgetTable(categories(t.period), t.period, false),
        ) + '</section>';
        html += originals.sorted();
        return (
          html +
          card(
            '<div class="c-quick">' +
              button("Activity", "cTab", "activity", "ghost") +
              button((A.potWord ? A.potWord(true).charAt(0).toUpperCase() + A.potWord(true).slice(1) : "Pots"), "cTab", "pots", "ghost") +
              "</div>",
          )
        );
      };
      function moneyTabs(active) {
        return (
          '<div class="c-tabs">' +
          [
            ["budget", "Budget"],
            ["activity", "Activity"],
            // (the person's own word: Spaces, at Starling)
            ["pots", (A.potWord ? A.potWord(true).charAt(0).toUpperCase() + A.potWord(true).slice(1) : "Pots")],
          ]
            .map(function (t) {
              return (
                '<button type="button" class="btn ghost" data-a="cTab" data-v="' +
                t[0] +
                '" aria-pressed="' +
                (active === t[0]) +
                '">' +
                t[1] +
                "</button>"
              );
            })
            .join("") +
          "</div>"
        );
      }
      ACT.cTab = function (v) {
        S.ui.cMoney = v;
        S.ui.money = "month";
        go("money");
      };
      function budgetView(per) {
        var d = db(),
          p = me(),
          rows = categories(per),
          all = B.outgoings(d, p, per, now()).filter(function (r) {
            return ["bill", "transfer", "loan"].indexOf(r.kind) >= 0 && r.status !== "skipped";
          }),
          fed = B.bankFed ? B.bankFed(d, p) : true,
          due = all
            .filter(function (r) {
              // (without a bank feed, a payment whose day has passed has gone out, as the balances already have it)
              return r.status !== "paid" && (fed || r.kind === "loan" || !r.date || r.date >= now());
            })
            .reduce(function (n, r) {
              return n + Math.max(0, r.kind === "loan" ? r.left : r.pool ? r.amount - r.pool.actual : r.amount);
            }, 0);
        return (
          card("<h2>Spending</h2>" + budgetTable(rows, per, false)) +
          card(
            '<div class="list">' +
              A.li(
                "Payments still due",
                M(due) + " left in this pay month",
                "",
                "cDue",
                "bills",
              ) +
              A.li("Savings and goals", "", "", "go", "goals") +
              "</div>",
          ) +
          '<div class="c-quick">' +
          button("Sort payday", "go", "payday") +
          button("Edit budgets", "go", "list:budgets", "ghost") +
          "</div>"
        );
      }
      ACT.cDue = function () {
        S.ui.cMoney = "activity";
        S.ui.cWhen = "due";
        go("money");
      };
      function activityRows(per) {
        var d = db(),
          p = me(),
          date = now(),
          // A scheduled date is not a bank receipt. Keep calendar-only behaviour
          // for unconnected budgets, but require evidence once a feed is present.
          bankFed = d.valuations.some(function (v) {
            return /^bk-/.test(String(v.id)) && (d.byId[v.account] || {}).owner === p;
          }) || d.transactions.some(function (x) {
            return x.person === p && (!!x.bankId || /^bk-/.test(String(x.id)));
          }),
          rows = B.outgoings(d, p, per, date).map(function (r) {
            return Object.assign({}, r, {
              incoming: false,
              amount: r.status !== "paid"
                ? Math.max(0, r.kind === "loan" ? r.left : r.pool ? r.amount - r.pool.actual : r.amount)
                : r.amount,
            });
          });
        d.transactions
          .filter(function (x) {
            return (
              x.person === p &&
              x.amount < 0 &&
              x.date >= per.start &&
              x.date < per.next
            );
          })
          .forEach(function (x) {
            rows.push({
              id: x.id,
              kind: "payment",
              name: x.note || "Money in",
              date: x.date,
              amount: -x.amount,
              account: x.account,
              status: "paid",
              incoming: true,
            });
          });
        // (bank payments filed as money moved between your own accounts: listed as that, so they can be changed back)
        (d.movedTx || []).forEach(function (x) {
          if (x.person !== p || x.date < per.start || x.date >= per.next) return;
          rows.push({id: x.id, kind: "payment", name: x.note || "Payment", date: x.date, amount: Math.abs(x.amount), account: x.account,
            status: "paid", incoming: x.amount < 0, moved: (x.amount < 0 ? "Moved from my " : "Moved to my ") + B.accName(d, x.moveAcc)});
        });
        d.income
          .filter(function (x) {
            return x.person === p;
          })
          .forEach(function (x) {
            B.occurrencesAll(d, x, per.start, per.next).forEach(function (o) {
              var duplicate = d.transactions.some(function (t) {
                return (
                  t.person === p &&
                  t.amount < 0 &&
                  Math.abs(t.amount + o.amount) < 0.005 &&
                  Math.abs(B.diff(t.date, o.date)) <= 3 &&
                  String(t.note || "").toLowerCase() ===
                    String(x.name || "").toLowerCase()
                );
              });
              if (!duplicate)
                rows.push({
                  id: o.key,
                  item: x.id,
                  table: "income",
                  kind: "income",
                  name: x.name,
                  date: o.date,
                  amount: o.amount,
                  account: x.account || B.mainOf(d, p),
                  via: o.via || "",
                  status: o.skipped
                    ? "skipped"
                    : o.paid ||
                        (!bankFed && o.date <= date &&
                          (!x.isPay ||
                            !B.payPending(
                              d,
                              p,
                              B.periodAt(d, p, o.date),
                              date,
                            )))
                      ? "paid"
                      : "due",
                  incoming: true,
                });
            });
          });
        // settling up between you, from either side (a loan repayment you made is already a Payments out row)
        d.settlements
          .filter(function (x) {
            return (x.to === p || (x.from === p && !x.loan)) && x.date >= per.start && x.date < per.next;
          })
          .forEach(function (x) {
            var inn = x.to === p;
            rows.push({
              id: x.id,
              item: x.loan,
              kind: "receipt",
              name: inn ? A.person(x.from).name + " paid you" : "Paid " + A.person(x.to).name,
              date: x.date,
              amount: x.amount,
              account: inn ? x.toAccount || B.mainOf(d, p) : x.fromAccount || B.mainOf(d, p),
              status: "paid",
              via: x.bankId ? "bank" : "",
              incoming: inn,
            });
          });
        d.transfers
          .filter(function (x) {
            return x.to === p;
          })
          .forEach(function (x) {
            B.occurrencesAll(d, x, per.start, per.next).forEach(function (o) {
              rows.push({
                id: o.key,
                item: x.id,
                table: "transfers",
                kind: "incoming",
                name: x.name || "Payment from " + A.person(x.from).name,
                date: o.date,
                amount: o.amount,
                account: x.toAccount || B.mainOf(d, p),
                status: o.paid ? "paid" : o.date < date ? "late" : "due",
                incoming: true,
              });
            });
          });
        return rows;
      }
      function activityView(per) {
        var due = S.ui.cWhen === "due",
          filter = S.ui.cFlow || "all",
          rows = activityRows(per).filter(function (r) {
            return due
              ? r.status !== "paid" && r.status !== "skipped"
              : r.status === "paid" && r.date <= now();
          });
        if (!due)
          rows = rows.filter(function (r) {
            return filter === "in"
              ? r.incoming
              : filter === "out"
                ? !r.incoming
                : true;
          });
        rows.sort(function (a, b) {
          return due
            ? a.date.localeCompare(b.date)
            : b.date.localeCompare(a.date) ||
                String(b.id).localeCompare(String(a.id));
        });
        S.ui.cActivity = {};
        var html =
          '<div class="c-activity-switch">' +
          // (which one is chosen is said to a screen reader too, not only by the button's fill)
          button("Recent", "cWhen", "recent", due ? "ghost" : "").replace("<button ", '<button aria-pressed="' + !due + '" ') +
          button("Due next", "cWhen", "due", due ? "" : "ghost").replace("<button ", '<button aria-pressed="' + !!due + '" ') +
          "</div>";
        if (!due)
          html +=
            '<div class="c-tabs">' +
            [
              ["all", "All"],
              ["out", "Money out"],
              ["in", "Money in"],
            ]
              .map(function (x) {
                return (
                  '<button type="button" class="chip" data-a="cFlow" data-v="' +
                  x[0] +
                  '" aria-pressed="' +
                  (filter === x[0]) +
                  '">' +
                  x[1] +
                  "</button>"
                );
              })
              .join("") +
            "</div>";
        var last = "";
        html +=
          '<div class="c-activity">' +
          rows
            .map(function (r) {
              S.ui.cActivity[r.id] = r;
              var date =
                r.date !== last
                  ? '<div class="c-date">' + E(B.nice(r.date)) + "</div>"
                  : "";
              last = r.date;
              return (
                date +
                card(
                  '<button type="button" class="li" data-a="cActivity" data-v="' +
                    E(r.id) +
                    '"><span class="grow"><span class="what">' +
                    E(r.name) +
                    '</span><span class="why">' +
                    E(r.moved || B.accName(db(), r.account)) +
                    (due && r.date < now() ? " · Check payment" : "") +
                    '</span></span><span class="rt">' +
                    A.num((r.incoming ? "+" : "") + M(r.amount)) +
                    "</span></button>",
                  "flush",
                )
              );
            })
            .join("") +
          "</div>";
        return (
          html +
          (rows.length
            ? ""
            : card(
                '<p class="c-actions-empty">' +
                  (due
                    ? "Nothing else due in this period."
                    : "No payments in this view.") +
                  "</p>",
              ))
        );
      }
      ACT.cWhen = function (v) {
        S.ui.cWhen = v;
        render();
      };
      ACT.cFlow = function (v) {
        S.ui.cFlow = v;
        render();
      };
      ACT.cActivity = function (id) {
        var r = (S.ui.cActivity || {})[id];
        if (!r) return;
        if (r.kind === "payment") {
          ACT.exclassify(id);
          return;
        }
        A.openSheet(
          "<h2>" +
            E(r.name) +
            '</h2><div class="big">' +
            (r.incoming ? "+" : "") +
            M(r.amount) +
            '</div><p class="small">' +
            E(B.nice(r.date)) +
            " · " +
            E(B.accName(db(), r.account)) +
            "</p>" +
            (r.status === "paid"
              ? '<p class="small muted">' + (r.via === "bank" ? "Matched to a bank receipt." : r.via === "ticked" ? "Marked as received or paid in Budgie." : "Recorded in your activity.") + '</p>'
              : '<p class="small muted">' +
                (r.date < now()
                  ? "Budgie has not found the bank receipt. Check Activity before recording or matching it."
                  : "Scheduled payment.") +
                "</p>") +
            (r.table
              ? button(
                  r.table === "bills"
                    ? "View bill"
                    : r.table === "income"
                      ? "View income rule"
                      : "View payment rule",
                  "cRule",
                  id,
                  "ghost wide",
                )
              : "") +
            button("Close", "sheetclose", undefined, "wide"),
        );
      };
      ACT.cRule = function (id) {
        var r = S.ui.cActivity[id];
        A.closeSheet();
        if (r) ACT.edit(r.table + ":" + r.item);
      };
      V.pots = function () {
        var d = db(),
          balances = B.balances(d, now()),
          info = {};
        B.pots(d, me(), now()).forEach(function (x) { info[x.id] = x; });
        return card(
          '<div class="list">' +
            B.accountsOf(d, me())
              .filter(function (a) {
                return /^(main|pot|saving)$/.test(a.kind);
              })
              .map(function (a) {
                // (what it should be once To do is done, and a figure below nothing said as Budgie's count, not the bank's)
                var x = info[a.id] || {}, bal = balances[a.id] || 0,
                  sub = (bal < -0.004 ? "Below £0 by Budgie's count" : "") + (Math.abs(x.pending || 0) > 0.004 ? (bal < -0.004 ? " · " : "Should be ") + M(x.should) + " after To do" : "");
                return A.li(
                  E(a.name),
                  E(sub),
                  A.num(M(bal)),
                  "cPot",
                  a.id,
                );
              })
              .join("") +
            "</div>",
        );
      };
      ACT.cPot = function (id) {
        var d = db(),
          a = d.byId[id];
        if (!a || a.owner !== me()) return;
        var moves = d.moves
          .filter(function (m) {
            return !m.dup && m.date <= now() && (m.from === id || m.to === id);
          })
          .sort(function (x, y) {
            return (
              y.date.localeCompare(x.date) ||
              (+y.updated || 0) - (+x.updated || 0)
            );
          })
          .slice(0, 6);
        A.openSheet(
          "<h2>" +
            E(a.name) +
            '</h2><div class="big">' +
            M(B.balances(d, now())[id] || 0) +
            "</div>" +
            (moves.length
              ? '<h3>Recent moves</h3><div class="list">' +
                moves
                  .map(function (m) {
                    var incoming = m.to === id;
                    return A.li(
                      E(
                        (incoming ? "From " : "To ") +
                          B.accName(d, incoming ? m.from : m.to),
                      ),
                      E(B.nice(m.date)),
                      A.num((incoming ? "+" : "−") + M(m.amount)),
                    );
                  })
                  .join("") +
                "</div>"
              : "") +
            button("Close", "sheetclose", undefined, "wide"),
        );
      };
      var oldPots = V.pots;
      V.money = function () {
        if (S.ui.money === "year") {
          S.ui.money = "month";
        }
        var tab = S.ui.cMoney || "budget";
        if (tab === "pots") return moneyTabs(tab) + oldPots();
        var per = selectedPeriod();
        return (
          moneyTabs(tab) +
          periodHeading(per) +
          (tab === "activity" ? activityView(per) : budgetView(per))
        );
      };
      V.plan = function () {
        var per = B.periodAt(db(), me(), now());
        return periodHeading(per) + budgetView(per);
      };
      V.payments = function (params) {
        var d = db(),
          p = me(),
          per = B.periodAt(d, p, params.start || now()),
          budget = d.byId[params.budget];
        if (!budget)
          return moneyTabs("activity") + periodHeading(per) + activityView(per);
        var state = B.budgetState(d, p, per)[budget.id];
        if (!state)
          return card(
            '<p class="small muted">This budget is not active in this period.</p>',
          );
        var from = state.period.start,
          to = state.period.next,
          rows = d.transactions
            .filter(function (x) {
              var same =
                  x.person === p
                    ? x.budget === budget.id
                    : !!x.split && B.sameBudget(d, budget, x),
                date = x.refundDate || x.date;
              return (
                same &&
                !x.isBillPayment &&
                date >= from &&
                date < to &&
                date >= B.startOf(d, p) &&
                x.date <= now()
              );
            })
            .sort(function (a, b) {
              return (
                b.date.localeCompare(a.date) ||
                (+b.updated || 0) - (+a.updated || 0)
              );
            });
        return (
          card(
            "<h2>" +
              E(budget.name) +
              "</h2>" +
              budgetTable(
                [
                  {
                    id: budget.id,
                    name: budget.name,
                    amount: state.avail,
                    spent: state.spent,
                    left: state.left,
                  },
                ],
                per,
                true,
              ),
          ) +
          '<h2 class="c-section">Expenses</h2>' +
          card(
            '<div class="list">' +
              (rows.length
                ? rows
                    .map(function (x) {
                      var share = B.myShare(d, p, x),
                        why =
                          B.nice(x.date) +
                          " · " +
                          B.accName(d, x.account) +
                          (Math.abs(share - x.amount) > 0.005
                            ? " · Your share"
                            : ""),
                        tag = x.person === p ? "button" : "div";
                      return (
                        "<" +
                        tag +
                        (tag === "button"
                          ? ' type="button" data-a="exclassify" data-v="' +
                            E(x.id) +
                            '"'
                          : "") +
                        ' class="li"><span class="grow"><span class="what">' +
                        E(x.note || "Payment") +
                        '</span><span class="why">' +
                        E(why) +
                        "</span></span>" +
                        A.num((share < 0 ? "+" : "") + M(Math.abs(share))) +
                        "</" +
                        tag +
                        ">"
                      );
                    })
                    .join("")
                : '<p class="c-actions-empty">No expenses in this period.</p>') +
              "</div>",
          ) +
          button("Change budget", "edit", "budgets:" + budget.id, "ghost wide")
        );
      };
      V.spare = function () {
        // (Easy read: the same choices in plainer words)
        var ez = document.body.classList.contains("easy");
        var d = db(),
          p = me(),
          cfg = B.spareRules(d, p, now()) || {
            buffer: 0,
            target: 0,
            emergency: B.fallbackOf(d, p),
            savings: "",
            when: "soon",
            unspent: true,
            oneoff: true,
            repayments: true,
            ended: true,
          },
          accounts = B.accountsOf(d, p).filter(function (a) {
            return /^(pot|saving|isa)$/.test(a.kind);
          }),
          options = function (selected, blank) {
            return (
              '<option value="">' +
              E(blank) +
              "</option>" +
              accounts
                .map(function (a) {
                  return (
                    '<option value="' +
                    E(a.id) +
                    '"' +
                    (selected === a.id ? " selected" : "") +
                    ">" +
                    E(a.name) +
                    "</option>"
                  );
                })
                .join("")
            );
          },
          daily = d.bills.filter(function (b) {
            return (
              b.person === p &&
              b.toAccount &&
              /^(day|days)$/.test(b.unit) &&
              (!b.end || b.end >= now())
            );
          });
        return (
          card(
            '<label class="f">' + (ez ? "How much to keep in Main (£)" : "Keep in Main (£)") + '<input id="exBuffer" inputmode="decimal" value="' +
              E(cfg.buffer) +
              '"></label><label class="f">Save spare money in<select id="exSavings">' +
              options(cfg.savings, "Choose a " + (A.potWord ? A.potWord() : "pot")) +
              "</select></label>",
          ) +
          (daily.length
            ? card(
                '<h2>Daily saving</h2><div class="list">' +
                  daily
                    .map(function (b) {
                      return A.li(
                        E(b.name),
                        M(B.amountAt(d, b, now())) +
                          " today · " +
                          B.money(+b.dailyIncrease || 0) +
                          " increase each day",
                        "",
                        "edit",
                        "bills:" + b.id,
                      );
                    })
                    .join("") +
                  "</div>",
              )
            : "") +
          card(
            '<details' + (ez ? ' class="ez-fold"' : "") + '><summary>' + (ez ? "More options" : "Advanced") + '</summary><label class="f">' + (ez ? "Start these rules from" : "Use these saving rules from") + '<input type="date" id="exReplaceFrom" value="' + E(cfg.replaceFrom || B.periodAt(d,p,now()).next) + '"></label><label class="f">When to suggest a move<select id="exWhen"><option value="soon"' +
              (cfg.when === "soon" ? " selected" : "") +
              '>As soon as it is spare</option><option value="payday"' +
              (cfg.when === "payday" ? " selected" : "") +
              '>Payday only</option></select></label><label class="f">Emergency ' + (A.potWord ? A.potWord() : 'pot') + ' (optional)<select id="exEmergency">' +
              options(cfg.emergency, "No emergency target") +
              '</select></label><label class="f">' + (ez ? "How much to keep for emergencies (£)" : "Emergency target (£)") + '<input id="exTarget" inputmode="decimal" value="' +
              E(cfg.target || 0) +
              '"></label><p class="small" style="margin:14px 0 0;font-weight:600">Count as spare money:</p>' +
              [
                ["unspent", ez ? "Budget money not spent by payday" : "Unspent budgets on payday"],
                ["oneoff", "One-off money in"],
                ["repayments", "Money paid back to you"],
                ["ended", ez ? "Money from bills that have ended" : "Bills that have ended"],
              ]
                .map(function (x) {
                  return (
                    '<label class="li check"><span class="grow">' +
                    x[1] +
                    '</span><input type="checkbox" id="ex-' +
                    x[0] +
                    '"' +
                    (cfg[x[0]] ? " checked" : "") +
                    "></label>"
                  );
                })
                .join("") +
              "</details>",
          ) +
          button("Save rules", "exsaveSpare", undefined, "wide")
        );
      };
      var oldDebts = V.debts;
      V.debts = function () {
        var d = db(),
          credits = B.accountsOf(d, me()).filter(function (a) {
            return a.kind === "credit";
          }),
          box = document.createElement("div");
        box.innerHTML = oldDebts();
        Array.from(box.querySelectorAll(".card")).forEach(function (el) {
          if (
            credits.some(function (a) {
              return (
                el.querySelector(".row>span") &&
                el.querySelector(".row>span").textContent === a.name
              );
            })
          )
            el.remove();
        });
        return (
          box.innerHTML +
          credits
            .map(function (a) {
              var known = d.valuations.some(function (v) {
                  return v.account === a.id;
                }),
                balance = B.balances(d, now())[a.id] || 0;
              return card(
                '<div class="row"><h2>' +
                  E(a.name) +
                  "</h2>" +
                  A.num(known ? M(Math.max(0, -balance)) : "Balance needed") +
                  "</div>" +
                  button(
                    known ? "Update balance" : "Add balance",
                    "cCredit",
                    a.id,
                    "ghost wide",
                  ),
              );
            })
            .join("")
        );
      };
      ACT.cCredit = function (id) {
        var a = db().byId[id];
        if (!a || a.owner !== me() || a.kind !== "credit") return;
        S.ui.cCredit = id;
        var known = db().valuations.some(function (v) {
          return v.account === id;
        });
        A.openSheet(
          "<h2>" +
            E(a.name) +
            '</h2><label class="f">Amount currently owed (£)<input id="cCreditOwed" inputmode="decimal" value="' +
            (known
              ? E(B.round(Math.max(0, -(B.balances(db(), now())[id] || 0))))
              : "") +
            '"></label>' +
            button("Save balance", "cCreditSave", undefined, "wide"),
        );
      };
      ACT.cCreditSave = function () {
        var a = db().byId[S.ui.cCredit],
          input = document.querySelector("#cCreditOwed"),
          value = input && input.value.trim(),
          amount = +String(value).replace(/[£,\s]/g, "");
        if (
          !a ||
          a.owner !== me() ||
          a.kind !== "credit" ||
          !value ||
          !isFinite(amount) ||
          amount < 0
        ) {
          A.toast("Enter zero or the amount owed");
          return;
        }
        A.put(
          "valuations",
          {
            id: A.newId("val"),
            account: a.id,
            date: now(),
            amount: -B.round(amount),
          },
          true,
        );
        A.closeSheet();
        render();
      };
      V.more = originals.more;
      A.tour(function () {
        var t = B.today(db(), me(), now()), q = A.person(A.partner()).name || "Your partner";
        var example = '<div class="c-budget-head"><span>Budget</span><span>Spent</span><span>Left</span></div><div class="c-budget-row"><span><strong>Food</strong><small>£200 budget</small></span><span>£45</span><span>£155</span></div>';
        return [
          {t:"Your daily guide",s:"Each category builds up its own allowance every day. A week without spending leaves seven days of allowance available. Buying something reduces only that category; using future days is shown as used early. Tap for the daily rates and calculation. Cash and your existing payday rollover rules still apply.",m:'<div class="hero card"><div class="big">'+M(B.dailyAllowances(db(),me(),now(),t).available)+'</div><span>built up to spend</span></div>',show:"guide"},
          {t:"What needs doing",s:"To do comes before the budget. It shows bank moves you can actually fund and payments to check. Budgie reads your bank; it never moves money for you. A budget going over does not, by itself, mean Main needs emergency money.",m:'<p>Check → move in your bank → confirm</p>',show:"actions"},
          {t:"Budget, Spent and Left",s:"Budget is the allowance for this pay period. Spent is your share of recorded expenses, less linked refunds. Left is the difference; an overspend stays visible. Tap a category to see the expenses behind it.",m:example,show:"budget"},
          {t:"Your payments",s:"Activity starts with the most recent receipts. Money in and Money out are filters; Due next contains scheduled payments. Opening a receipt lets you check its budget, link a refund or match a bill.",m:'<p>Recent · Due next<br>All · Money out · Money in</p>',show:"activity"},
          {t:"Where the money is",s:"Pots show account balances separately from category allowances. A purchase from Main can still reduce Food. Moving money between your own pots does not count as another expense.",m:'<p>Balances and recent pot moves</p>',show:"pots"},
          {t:"Payday",s:"Once your pay is seen, sort it into the pots listed here. Existing money in each pot counts towards what it needs, including bills and yearly costs. Combined Payday accounts for purchases already paid from Main and keeps the final saving step on the same screen. Only confirm a move after you have made it.",m:'<p>Pay → commitments → budgets → saving</p>',show:"payday"},
          {t:"Daily saving and spare money",s:"Daily saving is a scheduled transfer, including its 1p daily increase. It is protected alongside bills. Saving rules keep your Main buffer before suggesting spare money. Enable lower-pay handling there to reduce new saving contributions before emergency cover; earlier pay periods stay unchanged.",m:'<p>Daily saving · Main buffer · Savings</p>',show:"spare"},
          {t:q+"’s overview",s:"Category amounts are budget allowances, not bank balances. Each person can choose to share just their balance or a bill breakdown in Partner and sharing, independently of payment details. Shared bills show each person's share; itemised IOUs keep purchases and repayments together.",m:'<p>Budget · shared bills · IOUs · shared goals</p>',show:"partner"},
          {t:"Goals and the forecast",s:"A target is an intention. The forecast only counts the accounts and saving routes attached to it. Sales, gifts and extra income are not cash until recorded. Open Goals for dated forecasts, preferred and fallback dates, and separate car scenarios. Check a purchase from Your budget before spending. Monthly check in More reconciles balances and records a review that reopens when data changes. Insights remembers bills you choose to keep; Budget health in Settings flags receipts, missing balances and funding gaps.",m:'<p>Saved so far → saving planned → target date</p>',show:"goals"}
        ];
      });
      ACT.extourShow = function (target) {
        var routes = {guide:["today","#c-guide"],actions:["today","#c-actions"],budget:["today","#c-budget"],activity:["money",".c-tabs"],pots:["money",".c-tabs"]};
        var r = routes[target] || [target,"main"], selector = r[1];
        if (target === "activity" || target === "pots") S.ui.cMoney = target;
        // go closes the sheet and reuses its history entry. Closing it separately races the scroll with Back.
        go(r[0]);
        setTimeout(function () {
          var el = document.querySelector(selector) || document.querySelector("#c-budget") || document.querySelector("main");
          if (el) { el.classList.add("c-tour-focus"); el.scrollIntoView({block:"center",behavior:"instant"}); setTimeout(function () { el.classList.remove("c-tour-focus"); },2200); }
        },180);
      };
      var oldPartner = V.partner;
      V.partner = function () {
        var q = A.partner();
        if (!q) return oldPartner();
        var sm = S.prefs.demo
            ? B.summary(db(), q, now())
            : S.data.summary || {},
          box = document.createElement("div");
        box.innerHTML = oldPartner();
        if (box.firstElementChild) box.firstElementChild.remove();
        // (figures worked out on another day, the last time this phone synced, say so)
        var next = (sm.nextPay ? "Next payday: " + B.nice(sm.nextPay) + "." : "") + (sm.asOf && sm.asOf !== now() ? (sm.nextPay ? " " : "") + "Figures from " + B.nice(sm.asOf) + "." : "");
        var overview = '<section id="c-partner"><div class="card"><div class="row"><h2>' + E(A.person(q).name) + '</h2></div><p class="small muted">' + E(next) + '</p><div class="list c-partner-overview">';
        overview += sm.mainBalance ? A.li("Current account", "Last balance · " + E(B.nice(sm.mainBalance.date)), A.num(M(sm.mainBalance.amount))) : A.li("Current account", "Bank balance isn’t shared", "");
        // (headed as their own Home is: what's left to spend until payday, with Unplanned beside it; worked out by the
        // engine with Home's rule, or from the shared areas by the same rule if an older phone sent the summary)
        var spendTiles = (sm.tiles || []).filter(function (x) { return /^(daily|weekly|oneoff|remainder)$/.test(x.mode || "daily") && !/unplanned/i.test(String(x.name)); });
        if (sm.leftToSpend !== undefined) overview += A.li("Left to spend", "Until payday" + (sm.unplannedLeft > 0.004 ? ", plus " + M(sm.unplannedLeft) + " Unplanned" : ""), A.num(M(sm.leftToSpend)));
        else if (!A.classic && spendTiles.length) overview += A.li("Left to spend", "Until payday", A.num(M(B.round(spendTiles.reduce(function (t, x) { return t + Math.max(0, +x.left || 0); }, 0)))));
        else if(sm.accumulated) overview+=A.li("Built up to spend","Grows by "+M(sm.accumulated.daily)+" a day"+(sm.accumulated.cashLimited?", up to what's in the bank":""),A.num(M(sm.accumulated.available)));
        else if (sm.safe !== undefined) overview += A.li("Daily guide", "What can be spent each day", A.num(M(sm.safe)));
        if (sm.billDetails && sm.billDetails.length) overview += '<details class="trust-details"><summary>Bill breakdown · ' + M(sm.billDetails.reduce(function(n,l){return n+l.amount;},0)) + '</summary><div class="list">' + sm.billDetails.map(function(l){return A.li(E(l.name), E(l.date ? B.nice(l.date) : "Set aside this payday") + (l.estimate ? " · estimate" : ""), A.num(M(l.amount)));}).join("") + '</div></details>';
        if (sm.saved > 0.004) overview += A.li("Saving this pay month", "What's planned to be saved", A.num(M(sm.saved)));
        overview += '</div></div></section>';
        var shared = Array.from(box.children).filter(function(el){return Array.from(el.querySelectorAll("h2")).some(function(h){return h.textContent === "Shared bills";});})[0];
        if (shared) { shared.remove(); overview += shared.outerHTML; }
        return overview + (
          card(
            "<h2>" +
              E(A.person(q).name) +
              "’s budget</h2>" +
              (sm.tiles
                ? budgetTable(sm.tiles, null, true) + '<p class="c-budget-caption">Left is what each budget has left, not the bank balance.</p>'
                : '<p class="small muted">Budget details aren’t shared.</p>'),
          ) + box.innerHTML
        );
      };
    },
  };
})();
