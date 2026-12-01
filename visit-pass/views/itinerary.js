/* Itinerary: the booking clerk (or coordinator) plans a patient's day before
 * they arrive: which steps, in what order, planned times, notes, and whether
 * the order is fixed. Sent to the patient's Digital Visit Pass.
 *
 * Orders that break a visit rule can't be chosen. With "Keep this order" the
 * engine calls the patient to each step only after the one before it; without
 * it, the plan is a guide and the queue sends them to whichever allowed room is
 * free first (usually shorter waits).
 */
(function (VP) {
var K = VP.kit, S = K.S, E = K.E, U = K.U, CFG = K.CFG, store = K.store, TYPES = K.TYPES, ORDER = K.ORDER, COL = K.COL;
var ic = K.ic, btn = K.btn, esc = K.esc, fmt = K.fmt, mins = K.mins, plural = K.plural, toast = K.toast, chip = K.chip;
var SC = window.SlotIQScheduler ? window.SlotIQScheduler.create(CFG, E) : null;
var WALK = (CFG.itinerary && CFG.itinerary.walk) || 5, EARLY = (CFG.itinerary && CFG.itinerary.arriveEarly) || 10;

var F = { pid: null, types: {}, order: [], arrive: null, strict: false, notes: {}, note: "", sent: "" };

function orders(types) { return SC ? SC.orders(types, S.rules) : [types]; }
function key(o) { return o.join(">"); }
function valid(o) { var k = key(o); return orders(o.slice()).some(function (x) { return key(x) === k; }); }

/* Planned times: first step EARLY minutes after arrival, then each step after
   the one before plus walking time, respecting gap rules (e.g. 20 min after blood). */
function times(order, arrive) {
  var t = arrive + EARLY, ends = {};
  return order.map(function (type) {
    var start = t;
    E.RULES.forEach(function (R) { if (R.kind === "gap" && S.rules[R.id] && R.before === type && ends[R.after] != null) start = Math.max(start, ends[R.after] + R.minutes); });
    var end = start + TYPES[type].dur; ends[type] = end; t = end + WALK;
    return { type: type, start: start, end: end, note: F.notes[type] || "" };
  });
}

function candidates() {
  return S.patients.filter(function (p) { return p.state === "expected" && (p.isMe || p.dueAt > S.now + 15); })
    .sort(function (a, b) { return (a.isMe ? -1 : a.dueAt) - (b.isMe ? -1 : b.dueAt); }).slice(0, 14);
}
function load(p) { // start from the patient's current visit
  F.pid = p.id; F.types = {}; F.notes = {}; F.note = ""; F.sent = "";
  p.steps.forEach(function (s) { F.types[s.type] = true; });
  var it = p.plan && p.plan.itinerary ? p.plan : null;
  F.order = it ? it.steps.map(function (x) { return x.type; }) : (orders(p.steps.map(function (s) { return s.type; }))[0] || []);
  if (it) it.steps.forEach(function (x) { if (x.note) F.notes[x.type] = x.note; });
  F.arrive = it ? it.arrive : Math.max(Math.ceil(Math.max(p.dueAt, S.now + 15) / 15) * 15, CFG.demo.open);
  F.strict = it ? !!it.strict : false; F.note = it ? it.note : "";
}
function fixOrder() { // keep the clerk's order where it is still allowed
  var want = ORDER.filter(function (k) { return F.types[k]; });
  var keep = F.order.filter(function (k) { return F.types[k]; });
  want.forEach(function (k) { if (keep.indexOf(k) < 0) keep.push(k); });
  F.order = valid(keep) ? keep : (orders(want)[0] || want);
}
function swapOk(i, j) { if (j < 0 || j >= F.order.length) return false; var o = F.order.slice(), x = o[i]; o[i] = o[j]; o[j] = x; return valid(o); }

function render() {
  var list = candidates();
  if (!F.pid || !list.some(function (p) { return p.id === F.pid; })) { if (!list.length) return '<div class="card"><p class="sub">Nobody left to plan today.</p></div>'; load(list[0]); }
  var p = K.patient(F.pid), plan = times(F.order, F.arrive), last = plan[plan.length - 1];
  var slots = []; for (var t = CFG.demo.open - 30; t <= CFG.demo.open + 8 * 60; t += 15) slots.push(t);

  var h = '<div class="itgrid"><div class="card itform"><h3>Plan the visit</h3>' +
    '<label class="itl" for="itp">Patient</label><select id="itp" class="itsel">' + list.map(function (q) { return '<option value="' + q.id + '"' + (q.id === F.pid ? " selected" : "") + ">" + q.call + " · " + esc(q.name) + (q.isMe ? " (demo patient)" : " · due " + fmt(q.dueAt)) + "</option>"; }).join("") + "</select>" +
    '<label class="itl">Steps today</label><div class="itchips">' + ORDER.map(function (k) { return '<button class="itchip' + (F.types[k] ? " on" : "") + '" style="--lab:' + COL[k] + '" data-a="ittype" data-v="' + k + '" aria-pressed="' + !!F.types[k] + '">' + (F.types[k] ? "✓ " : "+ ") + TYPES[k].name + "<small>" + TYPES[k].dur + " min</small></button>"; }).join("") + "</div>" +
    '<label class="itl" for="ita">Arrive at</label><select id="ita" class="itsel">' + slots.map(function (t) { return '<option value="' + t + '"' + (t === F.arrive ? " selected" : "") + ">" + fmt(t) + "</option>"; }).join("") + "</select>" +
    '<label class="itl">Order <small>Arrows that would break a visit rule are switched off.</small></label><ol class="itorder">' +
    plan.map(function (st, i) {
      var T = TYPES[st.type];
      return '<li style="--lab:' + COL[st.type] + '"><span class="ittm">' + fmt(st.start) + '</span><div class="itbody"><b>' + T.name + "</b><small>" + esc(T.where) + " · " + T.dur + ' min</small><input class="itnote" id="itn-' + st.type + '" data-t="' + st.type + '" placeholder="Note (optional), e.g. clinician or room" value="' + esc(F.notes[st.type] || "") + '"></div>' +
        '<span class="itarrows"><button class="itarr" data-a="itmove" data-v="' + i + '|-1" aria-label="Move ' + T.name + ' earlier"' + (swapOk(i, i - 1) ? "" : " disabled") + ">▲</button>" +
        '<button class="itarr" data-a="itmove" data-v="' + i + '|1" aria-label="Move ' + T.name + ' later"' + (swapOk(i, i + 1) ? "" : " disabled") + ">▼</button></span></li>";
    }).join("") + "</ol>" +
    '<button class="itstrict" role="switch" aria-checked="' + F.strict + '" data-a="itstrict" data-v=""><span class="switch" aria-hidden="true"></span><span><b>Keep this exact order</b><small>' + (F.strict ? "The patient is called to each step only after the one before." : "Off: a guide. The queue sends them to whichever allowed room is free first.") + "</small></span></button>" +
    '<label class="itl" for="itnote">Note to the patient <small>Shows on their pass</small></label><input id="itnote" class="itsel" placeholder="e.g. Please bring your inhaler" value="' + esc(F.note) + '">' +
    '<div class="itsend">' + (plan.length ? btn("itsend", ic("phone") + "Send itinerary to " + p.call + (p.token ? "’s phone" : ""), "primary big next", "") : '<p class="sub">Tick at least one step.</p>') + "</div>" +
    (F.sent ? '<p class="itok">' + ic("check") + esc(F.sent) + "</p>" : "") + "</div>";

  // what the patient will see
  h += '<div class="card itprev"><h3>What ' + esc(p.name.split(" ")[0]) + ' will see</h3>' +
    (plan.length ? '<div class="itcard"><div class="itch"><small>Your itinerary · ' + esc(CFG.site.name) + '</small><b>Arrive by ' + fmt(F.arrive) + "</b><span>" + plural(plan.length, "appointment") + ", done about " + fmt(last.end) + " (" + mins(last.end - F.arrive) + ")</span></div>" +
      '<ol class="itline">' + plan.map(function (st) { var T = TYPES[st.type]; return '<li style="--lab:' + COL[st.type] + '"><span class="ittm">' + fmt(st.start) + "</span><div><b>" + T.name + "</b><small>" + esc(T.where.split(", ").pop()) + "</small>" + (st.note ? '<em>' + esc(st.note) + "</em>" : "") + "</div></li>"; }).join("") + "</ol>" +
      (F.note ? '<p class="itpn">' + ic("form") + esc(F.note) + "</p>" : "") +
      '<p class="sub" style="margin:8px 0 0">' + (F.strict ? "In this order." : "Times are a guide: we may call you to another step if a room frees up sooner.") + " One number, " + p.call + ", for every room.</p></div>" : '<p class="sub">No steps yet.</p>') + "</div></div>";
  return h;
}

/* select and text fields */
document.addEventListener("change", function (e) {
  var id = e.target && e.target.id;
  if (id === "itp") { var p = K.patient(e.target.value); if (p) load(p); VP.render(); }
  if (id === "ita") { F.arrive = +e.target.value; VP.render(); }
});
document.addEventListener("input", function (e) {
  var t = e.target; if (!t) return;
  if (t.classList && t.classList.contains("itnote")) { F.notes[t.dataset.t] = t.value; VP.render(); }
  if (t.id === "itnote") { F.note = t.value; VP.render(); }
});

VP.component({
  id: "itinerary", order: 31, staff: true, name: "Itinerary", product: "Slot IQ Book", icon: "route", title: "Patient itinerary",
  blurb: "Plan a patient's day before they arrive: which steps, in what order, planned times and notes. It goes to their Digital Visit Pass.",
  render: render,
  reset: function () { F.pid = null; F.sent = ""; },
  actions: {
    ittype: function (v) { F.types[v] = !F.types[v]; fixOrder(); F.sent = ""; },
    itmove: function (v) { var a = v.split("|"), i = +a[0], j = i + (+a[1]); if (!swapOk(i, j)) return; var x = F.order[i]; F.order[i] = F.order[j]; F.order[j] = x; F.sent = ""; },
    itstrict: function () { F.strict = !F.strict; F.sent = ""; },
    itsend: function () {
      var p = K.patient(F.pid); if (!p || !F.order.length) return;
      var it = { arrive: F.arrive, strict: F.strict, note: F.note.trim(), steps: times(F.order, F.arrive) };
      VP.result(store.itinerary(p.id, it), function (ok) {
        if (ok === false) { toast("<span>" + p.call + " has already arrived. Change their visit from the visit card.</span>"); return; }
        if (it.note) store.message(p.id, it.note);
        F.sent = "Sent to " + p.call + " at " + fmt(S.now) + (p.token ? ". It is on their pass now." : " by text.");
        toast("<span>Itinerary sent to " + p.call + ".</span>");
      });
    }
  }
});
})(window.VP);
