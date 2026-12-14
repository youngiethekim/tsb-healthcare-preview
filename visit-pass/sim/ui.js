/* Slot IQ Visit Pass: hospital operations simulator (browser UI).
 * Every view reads one shared state, derived from one event log (events.js),
 * driven by one seeded scenario (scenarios.js). Role switching here is a demo
 * convenience, not authentication.
 */
(function () {
"use strict";
var EV = window.SlotIQEvents, SC = window.SlotIQScenarios, F = SC.FACILITY, hhmm = EV.hhmm;
var PL = EV.PHASE_LABEL, RL = EV.ROLE_LABEL;
var SPEEDS = [1, 5, 15];
var U = { scenario: "normal", view: "patient", dept: "lab", role: { dept: "reception", coord: "coordinator", floor: "reception" }, tab: "act", board: false, sel: null, right: "journey",
  q: "", status: "", speed: 0, playing: false, guided: true, kioskDept: "lab", kioskDone: null, patient: null, confirm: null, help: false, debriefShown: false, said: "" };
var sim = null, S = null, last = {};
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function mins(x) { return x == null ? "–" : Math.round(x) + " min"; }
function dept(id) { return EV.deptOf(F, id); }
function alias(pid) { var p = S.patients[pid]; return p ? p.alias : "–"; }
function sc() { return sim.sc; }

/* ---------- start / reset ---------- */
function load(id) {
  U.scenario = id; var s = SC.LIST.filter(function (x) { return x.id === id; })[0];
  sim = SC.create(id); U.playing = false; U.sel = sim.featuredAppt; U.patient = sim.featuredVisit; U.debriefShown = false; U.kioskDone = null; U.confirm = null;
  U.guided = true; U.lastStep = null;
  var st = s.steps[0]; go(st);
  refresh(); announce("Scenario " + s.n + ": " + s.title + ". " + s.objective);
}
function go(st) {
  if (!st) return;
  if (st.view) U.view = st.view; if (st.dept) U.dept = st.dept;
  if (st.role) { if (st.view === "dept") U.role.dept = st.role; else if (st.view === "coord") U.role.coord = st.role; }
}
function refresh() { S = sim.state(); render(); }

/* ---------- acting ---------- */
function act(action, ctx) {
  var r = sim.act(action, ctx);
  if (!r.ok) { announce("Not allowed: " + r.why, true); render(); return r; }
  S = sim.state();
  announce(r.stored.map(function (e) { return say(e); }).join(" "));
  render();
  return r;
}
function roleNow() { return U.view === "floor" ? U.role.floor : U.view === "dept" ? U.role.dept : U.view === "coord" ? U.role.coord : U.view === "patient" ? "patient" : U.view === "kiosk" ? "kiosk" : "leadership"; }

/* ---------- words for events (activity feed and screen-reader announcements) ---------- */
function apptName(a) { return a ? dept(a.dept).short + " " + hhmm(a.time) : ""; }
function say(e) { try { return say1(e); } catch (x) { return e.type + "."; } }
function say1(e) {
  e = Object.assign({ data: {} }, e);
  var a = e.appt ? S.appts[e.appt] : null, v = e.visit ? S.visits[e.visit] : null, who = a ? alias(a.patient) : v ? alias(v.patient) : "", d = e.dept ? dept(e.dept) : a ? dept(a.dept) : null, by = (e.actor && e.actor.id) || "";
  var t = {
    "facility.arrived": who + " arrived in the building (" + (e.data.method || "") + ")",
    "department.arrived": who + " arrived at " + (d ? d.name : "") + " (" + (e.data.method || "") + "); registration pending",
    "registration.verified": by + " verified " + who + "'s registration",
    "queue.joined": who + " joined the " + (d ? d.short : "") + " queue",
    "queue.called": who + " called to " + (e.data.stationName || e.data.station),
    "readiness.confirmed": by + " confirmed " + who + " is ready",
    "service.started": who + "'s " + (a ? dept(a.dept).services[a.service].name.toLowerCase() : "service") + " started",
    "service.completed": who + "'s " + (a ? dept(a.dept).services[a.service].name.toLowerCase() : "service") + " completed",
    "visit.completed": who + "'s visit is complete",
    "appointment.at_risk": "At risk: " + who + " " + apptName(a) + ". " + (e.data.reason || ""),
    "appointment.proposed": by + " proposed moving " + who + "'s " + apptName(a) + " to " + hhmm(e.data.time) + " (not yet confirmed)",
    "appointment.updated": "Scheduling system confirmed " + who + "'s " + (a ? dept(a.dept).short : "") + " at " + hhmm(e.data.time) + " (was " + hhmm(e.data.from) + ")",
    "appointment.cancelled": who + "'s " + apptName(a) + " released: " + (e.data.reason || ""),
    "appointment.no_show_verified": who + "'s no-show verified by " + by,
    "appointment.confirmed": e.data.walkin ? "Walk-in added" : "Appointment confirmed: " + alias(e.data.patient) + (e.data.dept && dept(e.data.dept) ? " " + dept(e.data.dept).short : "") + " " + hhmm(e.data.time),
    "exception.raised": (e.data.kind === "late" ? "Late-arrival review: " : e.data.kind === "assist" ? "Assistance: " : "Exception: ") + who + ". " + (e.data.reason || ""),
    "exception.resolved": "Exception resolved by " + by,
    "notification.sent": "Message to " + who + ": " + (e.data.text || ""),
    "patient.responded": who + " replied “" + e.data.answer + "”",
    "waitlist.offered": "Slot offered to " + alias(e.data.patient) + " for " + hhmm(e.data.time),
    "waitlist.accepted": "Waitlist patient accepted the offer",
    "waitlist.booked": "Booking confirmed in the scheduling system",
    "station.opened": by + " opened " + (S.stations[e.data.station] || {}).name,
    "station.closed": by + " closed " + (S.stations[e.data.station] || {}).name,
    "department.delay": (d ? d.name : "") + " paused " + e.data.minutes + " min: " + e.data.reason,
    "pass.printed": "Printed pass for " + who,
    "pass.issued": "Pass issued to " + who,
    "assistance.requested": who + " asked for help",
    "priority.set": by + (e.data.on ? " gave " : " removed ") + "staff priority for " + who,
    "queue.returned": who + " returned to the queue",
    "event.corrected": by + " corrected an event: " + e.data.reason
  }[e.type];
  return (t || e.type) + ".";
}
var feedTypes = /^(facility|department|registration|queue|readiness|service|visit\.completed|appointment\.(at_risk|proposed|updated|cancelled|no_show)|exception|notification|patient|waitlist\.(offered|accepted|booked)|station|pass\.printed|assistance|priority|event)/;

/* ---------- ticket numbers (anonymous, for displays) ---------- */
function tickets() {
  var out = {};
  F.departments.forEach(function (d) { var A = Object.keys(S.appts).map(function (k) { return S.appts[k]; }).filter(function (a) { return a.dept === d.id; }).sort(function (x, y) { return x.original - y.original || (x.id < y.id ? -1 : 1); }); A.forEach(function (a, i) { out[a.id] = d.short.charAt(0).toUpperCase() + "-" + ("00" + (i + 1)).slice(-3); }); });
  return out;
}

/* ---------- icons ---------- */
var IC = {
  play: '<path d="M8 5v14l11-7z"/>', pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>', next: '<path d="M6 5v14l9-7zM16 5h2v14h-2z"/>', reset: '<path d="M4 4v6h6M5 15a7 7 0 1 0 2-8L4 10" fill="none" stroke="currentColor" stroke-width="2"/>',
  help: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7M12 17h.01" fill="none" stroke="currentColor" stroke-width="2"/>',
  home: '<path d="M3 11l9-7 9 7v9H3z" fill="none" stroke="currentColor" stroke-width="2"/>', lab: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" fill="none" stroke="currentColor" stroke-width="2"/>',
  heart: '<path d="M3 12h4l2-4 3 8 2-4h7" fill="none" stroke="currentColor" stroke-width="2"/>', scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16" fill="none" stroke="currentColor" stroke-width="2"/>',
  coord: '<path d="M4 6h10M4 12h16M4 18h10M17 4l3 2-3 2M17 16l3 2-3 2" fill="none" stroke="currentColor" stroke-width="2"/>', chart: '<path d="M5 20V11M12 20V5M19 20v-8" fill="none" stroke="currentColor" stroke-width="3"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 18h2" stroke="currentColor" stroke-width="2"/>', kiosk: '<rect x="6" y="2" width="12" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 15v6M8 21h8" stroke="currentColor" stroke-width="2"/>',
  tv: '<rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 20h8" stroke="currentColor" stroke-width="2"/>', gear: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" stroke="currentColor" stroke-width="2"/>',
  log: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" fill="none" stroke="currentColor" stroke-width="2"/>', warn: '<path d="M12 3l10 18H2z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 10v5M12 18h.01" stroke="currentColor" stroke-width="2"/>',
  ok: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12l3 3 5-6" fill="none" stroke="currentColor" stroke-width="2"/>', clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2"/>',
  wait: '<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9" fill="none" stroke="currentColor" stroke-width="2"/>', person: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6" fill="none" stroke="currentColor" stroke-width="2"/>',
  print: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="2"/>', x: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2"/>', map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14M15 6v14" fill="none" stroke="currentColor" stroke-width="2"/>'
};
function ic(n) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' + (IC[n] || "") + "</svg>"; }
function b(a, label, o) { o = o || {}; return '<button type="button" class="b ' + (o.cls || "") + '" data-a="' + a + '"' + (o.v != null ? ' data-v="' + esc(o.v) + '"' : "") + (o.dis ? " disabled" : "") + (o.title ? ' title="' + esc(o.title) + '"' : "") + (o.tour ? ' data-tour="' + o.tour + '"' : "") + (o.pressed != null ? ' aria-pressed="' + o.pressed + '"' : "") + ">" + label + "</button>"; }

/* Status shown as text + icon, never colour alone. */
function status(a) {
  if (a.status === "cancelled") return '<span class="st st-x">' + ic("x") + "Released</span>";
  if (a.status === "no_show") return '<span class="st st-x">' + ic("x") + "No-show (verified)</span>";
  var k = { expected: "clock", at_facility: "person", arrived: "warn", registered: "ok", waiting: "wait", called: "person", ready: "ok", in_service: "heart", completed: "ok" }[a.phase];
  return '<span class="st st-' + a.phase + '">' + ic(k) + esc(PL[a.phase]) + "</span>";
}
function flags(a) {
  var f = [];
  if (a.risk && !a.risk.resolved) f.push('<span class="fl fl-amber">' + ic("warn") + "At risk</span>");
  if (a.proposal) f.push('<span class="fl fl-blue">' + ic("clock") + "Proposed " + hhmm(a.proposal.time) + "</span>");
  if (a.time !== a.original) f.push('<span class="fl fl-blue">' + ic("ok") + "Moved from " + hhmm(a.original) + "</span>");
  Object.keys(S.exceptions).forEach(function (k) { var x = S.exceptions[k]; if (!x.resolved && x.appt === a.id && x.kind !== "at_risk") f.push('<span class="fl fl-amber">' + ic("warn") + esc({ late: "Late: review", assist: "Needs assistance", readiness: "Readiness pending" }[x.kind] || x.kind) + "</span>"); });
  if (a.priority) f.push('<span class="fl fl-red">' + ic("warn") + "Staff priority</span>");
  if (!(S.patients[a.patient] || {}).phone) f.push('<span class="fl">' + ic("print") + "No smartphone</span>");
  return f.join("");
}

/* ---------- top bar ---------- */
function top() {
  var s = sc(), k = SC.LIST;
  return '<div class="tb-brand"><span class="logo" aria-hidden="true"><i></i><i></i></span><b>Slot IQ</b><small>by TSB Healthcare</small></div>' +
    '<label class="tb-f"><span class="sr">Facility</span><select id="facsel" aria-label="Facility"><option>' + esc(F.name) + "</option></select></label>" +
    '<div class="tb-clock" aria-label="Simulated time"><small>Simulated time</small><b>' + hhmm(sim.now) + "</b></div>" +
    '<div class="tb-ctl">' + b("play", ic(U.playing ? "pause" : "play") + (U.playing ? "Pause" : "Play"), { cls: "pri", tour: "play" }) + b("next", ic("next") + "Next event", { title: "Jump to the next thing that happens" }) +
    '<div class="seg" role="group" aria-label="Speed">' + SPEEDS.map(function (x, i) { return b("speed", x + "×", { v: i, pressed: U.speed === i }); }).join("") + "</div></div>" +
    '<label class="tb-sc"><span class="sr">Scenario</span><select id="scsel" aria-label="Scenario">' + k.map(function (x) { return '<option value="' + x.id + '"' + (x.id === s.id ? " selected" : "") + ">" + x.n + ". " + esc(x.title) + "</option>"; }).join("") + "</select></label>" +
    '<div class="seg" role="group" aria-label="Mode">' + b("mode", "Guided tour", { v: "g", pressed: U.guided }) + b("mode", "Free play", { v: "f", pressed: !U.guided }) + "</div>" +
    '<label class="tb-auto"><input type="checkbox" id="autoall"' + (sim.autoAll ? " checked" : "") + "> Auto-run everyone</label>" +
    b("reset", ic("reset") + "Reset") + b("help", ic("help") + "Help", { pressed: U.help }) + '<a class="tb-game" href="../lab/">Play a lab day</a>';
}

/* ---------- left sidebar ---------- */
function side() {
  var items = [["overview", "Overview", "home"]], h = "";
  h += nav("floor", "Hospital floor", "map", "Play as " + RL[U.role.floor]);
  h += nav("overview", "Overview", "home", null);
  h += '<div class="sd-h">Departments</div>';
  F.departments.forEach(function (d) {
    var m = EV.metrics(S, d.id), ex = m.openExceptions + m.pendingReg;
    h += '<button type="button" class="sd' + (U.view === "dept" && U.dept === d.id ? " on" : "") + '" data-a="dept" data-v="' + d.id + '"' + (U.view === "dept" && U.dept === d.id ? ' aria-current="page"' : "") + ">" + ic(d.icon) + "<span><b>" + esc(d.name) + "</b><small>" + m.waiting + " waiting" + (m.openExceptions ? " · " + m.openExceptions + " exception" + (m.openExceptions > 1 ? "s" : "") : "") + "</small></span>" + (m.openExceptions ? '<i class="dotw" aria-hidden="true"></i>' : "") + "</button>";
  });
  h += '<div class="sd-h">Roles</div>';
  var open = Object.keys(S.exceptions).filter(function (k) { return !S.exceptions[k].resolved; }).length;
  h += nav("coord", "Coordinator", "coord", open ? open + " to review" : "Nothing open");
  h += nav("leadership", "Leadership", "chart", "From " + S.events.length + " events");
  h += '<div class="sd-h">Patient side</div>';
  h += nav("patient", "Patient pass", "phone", alias(S.visits[U.patient] ? S.visits[U.patient].patient : ""));
  h += nav("kiosk", "Kiosk", "kiosk", "Scan or assisted");
  h += nav("display", "Waiting display", "tv", "Tickets only");
  h += '<div class="sd-h">System</div>';
  h += nav("config", "Configuration", "gear", "Preview");
  h += nav("events", "Event log", "log", S.events.length + " events");
  return h;
  function nav(v, label, icon, sub) { var on = U.view === v; return '<button type="button" class="sd' + (on ? " on" : "") + '" data-a="view" data-v="' + v + '" data-tour="view-' + v + '"' + (on ? ' aria-current="page"' : "") + ">" + ic(icon) + "<span><b>" + label + "</b>" + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</span></button>"; }
}

/* ---------- views ---------- */
function vOverview() {
  var m = EV.metrics(S), h = '<h1>Overview <small>' + esc(F.name) + "</small></h1>";
  h += '<div class="cards">' + [["Scheduled", m.scheduled], ["Arrived", m.arrived], ["Waiting", m.waiting], ["In service", m.inService], ["Completed", m.completed], ["Median wait", mins(m.medianWait), "n = " + m.waitN], ["Downstream risks", m.atRisk, null, m.atRisk ? "amber" : ""]].map(card).join("") + "</div>";
  h += '<div class="tiles">' + F.departments.map(function (d) {
    var dm = EV.metrics(S, d.id), st = EV.stationsOf(S, d.id), open = st.filter(function (s) { return s.open; }).length;
    var next = EV.queueOf(S, d.id).filter(function (a) { return a.phase === "expected" && a.status === "scheduled" && a.time >= S.now; }).sort(function (x, y) { return x.time - y.time; })[0];
    return '<button type="button" class="tile" data-a="dept" data-v="' + d.id + '">' + ic(d.icon) + "<b>" + esc(d.name) + "</b><dl><div><dt>Waiting</dt><dd>" + dm.waiting + "</dd></div><div><dt>Stations open</dt><dd>" + open + " of " + st.length + "</dd></div><div><dt>Oldest wait</dt><dd>" + mins(dm.oldestWait) + "</dd></div><div><dt>Next appointment</dt><dd>" + (next ? hhmm(next.time) : "–") + "</dd></div></dl>" +
      (S.depts[d.id].delayUntil > S.now ? '<span class="fl fl-amber">' + ic("warn") + "Paused until " + hhmm(S.depts[d.id].delayUntil) + "</span>" : "") + (dm.openExceptions ? '<span class="fl fl-amber">' + ic("warn") + dm.openExceptions + " exception(s)</span>" : "") + "</button>";
  }).join("") + "</div>";
  return h;
}
var qrCache = {};
function qrSvg(token) { if (!token || !window.qrcode) return ""; if (!qrCache[token]) { var q = window.qrcode(0, "M"); q.addData(token); q.make(); qrCache[token] = q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); } return qrCache[token]; }
function card(c) { return '<div class="card ' + (c[3] || "") + '"><small>' + c[0] + "</small><b>" + c[1] + "</b>" + (c[2] ? "<i>" + c[2] + "</i>" : "") + "</div>"; }

function vDept() {
  var d = dept(U.dept), role = U.role.dept, st = EV.stationsOf(S, d.id), m = EV.metrics(S, d.id), dl = S.depts[d.id];
  var h = '<div class="dh"><h1>' + ic(d.icon) + esc(d.name) + ' <small>' + esc(d.where) + "</small></h1>" +
    '<div class="seg" role="group" aria-label="Acting as">' + ["reception", "technician", "manager"].map(function (r) { return b("drole", RL[r], { v: r, pressed: role === r, tour: "role-" + r }); }).join("") + "</div></div>";
  if (dl.delayUntil > S.now) h += '<div class="banner amber" role="status">' + ic("warn") + "<b>" + esc(d.name) + " paused until " + hhmm(dl.delayUntil) + ".</b> " + esc(dl.delayReason) + "</div>";
  h += '<div class="stations">' + st.map(function (s) {
    var a = s.appt ? S.appts[s.appt] : null;
    return '<div class="stn ' + (s.open ? "open" : "closed") + '"><b>' + esc(s.name) + "</b><small>" + (s.open ? esc(s.staff || "Staffed") : "Closed") + "</small><span>" + (a ? esc(alias(a.patient)) + " · " + PL[a.phase] : s.open ? "Free" : "—") + "</span>" +
      (role === "manager" ? (s.open ? b("close_station", "Close", { v: s.id, cls: "sm", tour: "close_station" }) : b("open_station", "Open station", { v: s.id, cls: "sm pri", tour: "open_station" })) : "") + "</div>";
  }).join("") + "</div>";
  // sticky primary action per role
  var bar = "";
  if (role === "technician") { var cn = EV.can(S, "call_next", { role: role, dept: d.id }); var nx = EV.nextEligible(S, d.id); bar = b("call_next", ic("person") + "Call next eligible patient" + (nx && cn.ok ? " · " + esc(alias(nx.patient)) : ""), { cls: "pri big", dis: !cn.ok, tour: "call_next" }) + (!cn.ok ? '<span class="why">' + esc(cn.why) + "</span>" : '<span class="why">Policy: ' + esc(d.queuePolicy) + "</span>"); }
  else if (role === "reception") { bar = '<span class="why"><b>' + m.pendingReg + "</b> arrived and waiting for registration. A scan records arrival only; registration is verified here.</span>"; }
  else { var w2 = EV.estimateWait(S, d.id), w3 = EV.estimateWait(S, d.id, 1); bar = '<span class="why">Estimated wait for the next patient: <b>' + (w2 == null ? "–" : w2 + " min") + "</b> now, <b>" + (w3 == null ? "–" : w3 + " min") + "</b> with one more station. Illustrative: people ahead ÷ open stations × typical length.</span>"; }
  h += '<div class="abar">' + bar + "</div>";
  // filters
  var rows = EV.queueOf(S, d.id).concat(Object.keys(S.appts).map(function (k) { return S.appts[k]; }).filter(function (a) { return a.dept === d.id && (a.status === "cancelled" || a.status === "no_show"); }));
  var tabs = { act: rows.filter(function (a) { return a.status === "scheduled" && ["at_facility", "arrived", "registered", "waiting", "called", "ready", "in_service"].indexOf(a.phase) >= 0; }),
    up: rows.filter(function (a) { return a.status === "scheduled" && a.phase === "expected"; }), done: rows.filter(function (a) { return a.status !== "scheduled"; }) };
  h += '<div class="fbar"><div class="seg" role="tablist">' + [["act", "Actionable"], ["up", "Upcoming"], ["done", "Completed and closed"]].map(function (t) { return '<button type="button" role="tab" aria-selected="' + (U.tab === t[0]) + '" class="b" data-a="tab" data-v="' + t[0] + '">' + t[1] + " (" + tabs[t[0]].length + ")</button>"; }).join("") + "</div>" +
    '<input id="q" type="search" placeholder="Search alias or synthetic ID" aria-label="Search patients" value="' + esc(U.q) + '">' + b("board", U.board ? "Table view" : "Board view", { pressed: U.board }) + "</div>";
  var list = tabs[U.tab].filter(function (a) { if (!U.q) return true; var p = S.patients[a.patient]; return (p.alias + " " + p.id).toLowerCase().indexOf(U.q.toLowerCase()) >= 0; })
    .sort(function (x, y) { return EV.rank(S, x) - EV.rank(S, y); });
  if (U.board) {
    var cols = [["Expected", ["expected", "at_facility"]], ["Arrived · registration pending", ["arrived"]], ["Waiting", ["registered", "waiting"]], ["Called", ["called", "ready"]], ["In service", ["in_service"]], ["Completed", ["completed"]]];
    h += '<div class="board">' + cols.map(function (c) { var L = rows.filter(function (a) { return a.status === "scheduled" || a.status === "completed"; }).filter(function (a) { return c[1].indexOf(a.phase) >= 0; }); return '<section><h3>' + c[0] + " <small>" + L.length + "</small></h3>" + L.map(function (a) { return '<button type="button" class="bc' + (U.sel === a.id ? " on" : "") + '" data-a="sel" data-v="' + a.id + '"><b>' + esc(alias(a.patient)) + "</b><small>" + hhmm(a.time) + " · " + esc(S.patients[a.patient].id) + "</small>" + flags(a) + "</button>"; }).join("") + "</section>"; }).join("") + "</div>";
  } else {
    h += '<div class="tw"><table><thead><tr><th>Patient</th><th>Appt</th><th>Service</th><th>Arrived</th><th>Wait</th><th>Status</th><th>Station</th><th>Next appt</th><th>Exception</th><th><span class="sr">Action</span></th></tr></thead><tbody>' +
      (list.length ? list.map(function (a) { return row(a, role); }).join("") : '<tr><td colspan="10" class="empty">Nobody here right now.</td></tr>') + "</tbody></table></div>";
  }
  return h;
}
function row(a, role) {
  var p = S.patients[a.patient], nx = EV.visitAppts(S, a.visit).filter(function (x) { return x.time > a.time && x.status === "scheduled"; })[0], st = a.station ? S.stations[a.station] : null;
  var wait = a.phase === "waiting" ? S.now - a.ts.waiting : a.ts.called != null && a.ts.waiting != null ? a.ts.called - a.ts.waiting : null;
  return '<tr class="' + (U.sel === a.id ? "on" : "") + '"><td><button type="button" class="lnk" data-a="sel" data-v="' + a.id + '"><b>' + esc(p.alias) + "</b><small>" + esc(p.id) + (a.walkin ? " · walk-in" : "") + "</small></button></td><td>" + hhmm(a.time) + "</td><td>" + esc(dept(a.dept).services[a.service].name) + "</td><td>" + (a.ts.arrived != null ? hhmm(a.ts.arrived) : "–") + "</td><td class=\"nw\">" + (wait != null ? '<span class="' + (wait >= 15 ? "w-r" : wait >= 8 ? "w-a" : "") + '">' + mins(wait) + "</span>" : "–") + "</td><td>" + status(a) + "</td><td>" + (st ? esc(st.name) : "–") + "</td><td>" + (nx ? dept(nx.dept).short + " " + hhmm(nx.time) : "–") + "</td><td>" + flags(a) + "</td><td>" + rowAction(a, role) + "</td></tr>";
}
function primaryFor(a, role) {
  if (role === "reception") { if (a.phase === "arrived") return "verify"; if (a.phase === "expected" || a.phase === "at_facility") return "assisted_arrival"; }
  if (role === "technician") return { waiting: "call", called: "ready", ready: "start", in_service: "complete" }[a.phase] || null;
  return null;
}
function rowAction(a, role) {
  var k = primaryFor(a, role); if (!k) return "";
  var r = EV.can(S, k, { role: role, appt: a.id });
  if (!r.ok) return k === "assisted_arrival" ? "" : '<span class="why sm rowwhy"><b>' + esc(short(EV.ACTIONS[k].label)) + ":</b> " + esc(r.why) + "</span>";
  return b("do", esc(short(EV.ACTIONS[k].label)), { v: k + "|" + a.id, cls: k === "assisted_arrival" ? "sm" : "sm pri", tour: k });
}
function short(l) { return { "Verify registration and add to queue": "Verify registration", "Record assisted arrival": "Assisted arrival", "Call this patient": "Call", "Confirm readiness": "Confirm ready", "Start service": "Start", "Complete service": "Complete" }[l] || l; }

function vCoord() {
  var role = U.role.coord, h = '<div class="dh"><h1>' + ic("coord") + "Coordinator</h1>" +
    '<div class="seg" role="group" aria-label="Acting as">' + b("crole", "Coordinator", { v: "coordinator", pressed: role === "coordinator" }) + b("crole", "Scheduling system (simulated)", { v: "scheduler", pressed: role === "scheduler", tour: "role-scheduler" }) + "</div></div>";
  if (role === "scheduler") h += '<div class="banner blue">' + ic("warn") + "You're acting as the <b>scheduling system that owns appointments</b> (mock adapter). In production this confirmation comes through an approved interface, not a button.</div>";
  var A = Object.keys(S.appts).map(function (k) { return S.appts[k]; });
  // at risk
  var risk = A.filter(function (a) { return a.risk && !a.risk.resolved && a.status === "scheduled"; });
  h += '<section class="panel"><h2>' + ic("warn") + "Appointments at risk <small>" + risk.length + "</small></h2>" + (risk.length ? risk.map(function (a) {
    var sug = Math.ceil(((a.predictedReady || a.time) + 5) / 5) * 5;
    return '<div class="item"><div><b>' + esc(alias(a.patient)) + "</b> · " + esc(dept(a.dept).name) + " at <b>" + hhmm(a.time) + "</b><p>" + esc(a.risk.reason) + "</p>" + (a.proposal ? '<p class="fl fl-blue">' + ic("clock") + "Proposed " + hhmm(a.proposal.time) + ", waiting for confirmation. The original time stands until then.</p>" : "") + "</div><div class=\"acts\">" +
      (a.proposal ? gate("confirm_change", { role: role, appt: a.id }, "Confirm " + hhmm(a.proposal.time), a.id)
        : '<label class="tin">New time <input type="time" id="pt-' + a.id + '" value="' + hhmm(sug) + '" step="300"></label>' + gate("propose", { role: role, appt: a.id, time: sug }, "Propose", a.id)) + "</div></div>";
  }).join("") : '<p class="empty">No downstream risks.</p>') + "</section>";
  // late reviews
  var late = Object.keys(S.exceptions).map(function (k) { return S.exceptions[k]; }).filter(function (x) { return x.kind === "late" && !x.resolved; });
  h += '<section class="panel"><h2>' + ic("clock") + "Late-arrival reviews <small>" + late.length + "</small></h2><p class=\"note\">A missing scan opens a review. It never creates a no-show on its own.</p>" + (late.length ? late.map(function (x) {
    var a = S.appts[x.appt];
    return '<div class="item"><div><b>' + esc(alias(a.patient)) + "</b> · " + esc(dept(a.dept).name) + " " + hhmm(a.time) + "<p>" + esc(x.reason) + "</p>" + (a.reminded != null ? "<p>Reminder sent " + hhmm(a.reminded) + ". " + (a.response ? "Reply: <b>“" + esc(a.response.answer) + "”</b> at " + hhmm(a.response.at) + " (unverified, by SMS)" : "No reply yet.") + "</p>" : "") + '</div><div class="acts">' +
      gate("remind", { role: role, appt: a.id }, "Send reminder", a.id) + gate("release", { role: role, appt: a.id, reason: "Patient replied: cannot attend" }, "Release slot", a.id) + gate("no_show", { role: role, appt: a.id }, "Verify no-show", a.id) + "</div></div>";
  }).join("") : '<p class="empty">No late arrivals to review.</p>') + "</section>";
  // released slots + waitlist
  var freed = A.filter(function (a) { return a.status === "cancelled"; });
  h += '<section class="panel"><h2>' + ic("person") + "Released capacity and waitlist</h2>" + (freed.length ? freed.map(function (a) {
    var offers = Object.keys(S.offers).map(function (k) { return S.offers[k]; }).filter(function (o) { return o.slotOf === a.id; });
    return '<div class="item col"><div><b>' + esc(dept(a.dept).name) + "</b> capacity freed from " + hhmm(a.time) + " (" + esc(a.cancelReason || "") + ")</div>" +
      '<table class="mini"><thead><tr><th>Waitlist</th><th>Eligibility (set by authorized staff)</th><th></th></tr></thead><tbody>' + Object.keys(S.waitlist).map(function (k) { var w = S.waitlist[k]; return "<tr><td>" + esc(alias(w.patient)) + "<small> " + esc(w.patient) + "</small></td><td>" + (w.eligible ? '<span class="st st-ready">' + ic("ok") + "Eligible</span>" : '<span class="st st-x">' + ic("x") + "Not eligible: " + esc(w.why) + "</span>") + "</td><td>" + (w.status === "waiting" ? gate("offer", { role: role, appt: a.id, entry: w.id }, "Offer", w.id) : esc(w.status)) + "</td></tr>"; }).join("") + "</tbody></table>" +
      offers.map(function (o) { return '<div class="item"><div>Offer to <b>' + esc(alias(S.waitlist[o.entry].patient)) + "</b> for " + hhmm(o.time) + ": <b>" + o.status + "</b>" + (o.status === "offered" ? " (waiting for the patient's reply)" : "") + '</div><div class="acts">' + (o.status === "accepted" ? gate("book_offer", { role: role, offer: o.id }, "Confirm booking", o.id) : "") + "</div></div>"; }).join("") + "</div>";
  }).join("") : '<p class="empty">No released capacity.</p>') + "</section>";
  // other exceptions
  var other = Object.keys(S.exceptions).map(function (k) { return S.exceptions[k]; }).filter(function (x) { return !x.resolved && (x.kind === "assist"); });
  h += '<section class="panel"><h2>' + ic("help") + "Assistance requests <small>" + other.length + "</small></h2>" + (other.length ? other.map(function (x) { var a = x.appt && S.appts[x.appt]; return '<div class="item"><div><b>' + esc(a ? alias(a.patient) : "") + "</b> · " + esc(x.reason) + " (" + hhmm(x.at) + ")</div><div class=\"acts\">" + gate("resolve", { role: role, exception: x.id }, "Mark handled", x.id) + "</div></div>"; }).join("") : '<p class="empty">None.</p>') + "</section>";
  return h;
}
/* A button that is either enabled, or disabled with the reason written next to it. */
var pending = {};
function gate(action, ctx, label, key) {
  var r = EV.can(S, action, ctx), id = action + "|" + key; pending[id] = ctx;
  var conf = EV.ACTIONS[action].confirm;
  return '<span class="g">' + b(conf ? "ask" : "gate", label, { v: id, cls: "sm" + (r.ok ? " pri" : ""), dis: !r.ok, tour: action }) + (r.ok ? "" : '<small class="why">' + esc(r.why) + "</small>") + "</span>";
}

function vLeader() {
  var m = EV.metrics(S), h = '<div class="dh"><h1>' + ic("chart") + 'Leadership</h1><span class="note">Illustrative. Derived from ' + S.events.length + " synthetic events; nothing here is hardcoded.</span></div>";
  h += '<div class="cards">' + [
    ["Appointments scheduled", m.scheduled, "excludes released"], ["Arrived", m.arrived], ["Completed services", m.completed], ["Visits completed", m.visitsCompleted],
    ["Median wait", mins(m.medianWait), "queue joined → called, n = " + m.waitN], ["Slowest 10% wait", mins(m.p90Wait), "P90, n = " + m.waitN],
    ["Median registration", mins(m.medianReg), "arrived → verified, n = " + m.regN], ["Median visit", mins(m.medianVisit), "first arrival → last completion, n = " + m.visitsCompleted],
    ["At risk now", m.atRisk, "downstream appointments", m.atRisk ? "amber" : ""], ["Open exceptions", m.openExceptions, null, m.openExceptions ? "amber" : ""],
    ["Verified no-shows", m.noShows, "staff-verified only"], ["Recovered appointments", m.recovered, "waitlist bookings confirmed"],
    ["Digital arrivals", m.digitalShare == null ? "–" : Math.round(m.digitalShare * 100) + "%", "pass or kiosk; the rest assisted"], ["Event completeness", m.completeness == null ? "–" : Math.round(m.completeness * 100) + "%", "completed with arrival, call and start recorded"],
    ["Duplicates dropped", sim.log.dropped, "idempotent ingestion"], ["Interface", S.interface.up ? "Up" : "Down", "mock adapter; live data freshness"]
  ].map(card).join("") + "</div>";
  h += '<div class="tw"><table><caption>By department</caption><thead><tr><th>Department</th><th>Scheduled</th><th>Arrived</th><th>Waiting</th><th>In service</th><th>Completed</th><th>Median wait</th><th>P90 wait</th><th>n</th><th>Oldest wait now</th></tr></thead><tbody>' +
    F.departments.map(function (d) { var x = EV.metrics(S, d.id); return "<tr><th>" + esc(d.name) + "</th><td>" + x.scheduled + "</td><td>" + x.arrived + "</td><td>" + x.waiting + "</td><td>" + x.inService + "</td><td>" + x.completed + "</td><td>" + mins(x.medianWait) + "</td><td>" + mins(x.p90Wait) + "</td><td>" + x.waitN + "</td><td>" + mins(x.oldestWait) + "</td></tr>"; }).join("") + "</tbody></table></div>";
  h += '<p class="note">Definitions: wait is from joining the queue to being called; an appointment counts as completed when staff complete the service (a patient tap is never needed). Observed values only; no predictions are shown as facts. Small groups would be suppressed in production.</p>';
  return h;
}

function vPatient() {
  var vids = Object.keys(S.visits).filter(function (k) { return S.visits[k].appts.length; });
  var v = S.visits[U.patient] || S.visits[vids[0]], p = S.patients[v.patient], A = EV.visitAppts(S, v.id), nx = A.filter(function (a) { return a.status === "scheduled" && a.phase !== "completed"; })[0];
  var h = '<div class="dh"><h1>' + ic("phone") + 'Patient pass</h1><label>Show pass for <select id="psel">' + vids.map(function (k) { var pp = S.patients[S.visits[k].patient]; return '<option value="' + k + '"' + (k === v.id ? " selected" : "") + ">" + esc(pp.alias + " · " + pp.id) + "</option>"; }).join("") + "</select></label></div>";
  h += '<div class="phone-wrap"><div class="phone" role="region" aria-label="Patient pass for ' + esc(p.alias) + '">';
  if (!p.phone) {
    h += '<div class="nophone">' + ic("print") + "<b>" + esc(p.alias) + " doesn't use a smartphone.</b><p>Reception checks them in and prints the pass. " + (v.printed ? "A printed pass has been given." : "No printed pass yet.") + "</p>" + (v.printed ? b("printview", ic("print") + "See printed pass", { v: v.id }) : "") + "</div>";
  } else {
    var tk = tickets();
    h += '<div class="ph-top"><small>This is your Visit Pass · ' + esc(F.name) + '</small><div class="ph-qr" aria-label="Pass QR code (demo token)">' + qrSvg(v.pass && v.pass.token) + '</div><div class="ph-id"><span>Your number</span><span class="tk">' + (nx ? tk[nx.id] : "Done") + "</span><b>" + esc(p.alias) + "</b></div></div>";
    if (!nx) h += '<div class="ph-now ok">' + ic("ok") + "<b>All done for today.</b><p>Your pass expires at the end of the visit.</p></div>";
    else {
      var d = dept(nx.dept), here = A.some(function (a) { return a.ts.facility != null; });
      var line = nx.phase === "expected" ? (here ? "Go to " + d.name : "When you get to the hospital, tap below") : nx.phase === "at_facility" ? "Go to " + d.name + " and scan the QR at the door" : nx.phase === "arrived" ? "Please see " + d.short + " reception to verify registration" : nx.phase === "registered" || nx.phase === "waiting" ? "You're in the " + d.short + " queue. We'll call your number." : nx.phase === "called" ? "Please go to " + (S.stations[nx.station] || {}).name : nx.phase === "ready" || nx.phase === "in_service" ? "You're with " + d.short + " now" : "";
      h += '<div class="ph-now"><small>Your next step</small><b>' + esc(line) + "</b>" + (nx.phase === "expected" && !here ? b("pact", "I'm in the building", { v: "arrive_facility", cls: "pri big", tour: "arrive_facility" }) : "") +
        (nx.phase === "at_facility" ? '<p class="note">At the door, the department kiosk scans your pass. (Open the Kiosk view to play this step.)</p>' : "") +
        (nx.phase === "called" ? '<p class="called">' + ic("person") + "Your number " + tk[nx.id] + " is called</p>" : "") + "</div>";
      h += '<div class="ph-dir">' + ic("map") + "<div><b>" + esc(d.name) + "</b><p>" + esc(d.where) + ". " + esc(d.directions) + "</p></div></div>";
    }
    var notes = S.notifications.filter(function (n) { return n.visit === v.id; }).slice(-2).reverse();
    if (notes.length) h += '<div class="ph-msg">' + notes.map(function (n) { return "<p><small>" + hhmm(n.t) + " · " + esc(n.channel) + "</small>" + esc(n.text) + "</p>"; }).join("") + '<p class="note">Lock-screen notifications say only “You have an update from ' + esc(F.name.replace(" (fictional)", "")) + "”.</p></div>";
    h += '<ol class="ph-it">' + A.map(function (a) { var dd = dept(a.dept); return '<li class="' + a.phase + " " + a.status + '"><span class="t">' + hhmm(a.time) + (a.time !== a.original ? "<s>" + hhmm(a.original) + "</s>" : "") + "</span><span><b>" + esc(dd.services[a.service].name) + "</b><small>" + esc(dd.name) + " · " + (a.status === "scheduled" ? esc(PL[a.phase]) : esc(a.status)) + (a.risk && !a.risk.resolved ? " · we're checking your timing" : "") + "</small></span></li>"; }).join("") + "</ol>";
    h += '<div class="ph-help">' + b("pact", ic("help") + "I need help", { v: "assist" }) + b("printview", ic("print") + "Printable pass", { v: v.id }) + "</div>";
    h += '<p class="note">Approved preparation: bring your requisition and a list of your medications. Instructions come from the department, never from Slot IQ.</p>';
  }
  h += "</div></div>";
  return h;
}

function vKiosk() {
  var d = dept(U.kioskDept), h = '<div class="dh"><h1>' + ic("kiosk") + 'Kiosk</h1><div class="seg" role="group" aria-label="Kiosk location">' + F.departments.map(function (x) { return b("kdept", esc(x.short) + " door", { v: x.id, pressed: U.kioskDept === x.id }); }).join("") + "</div></div>";
  h += '<div class="kiosk"><div class="ks">';
  if (U.kioskDone) {
    h += '<div class="kdone" role="status">' + ic("ok") + "<b>Thanks, " + esc(U.kioskDone.alias) + ".</b><p>" + esc(U.kioskDone.msg) + "</p><small>This screen clears itself.</small></div>";
  } else {
    var here = Object.keys(S.appts).map(function (k) { return S.appts[k]; }).filter(function (a) { return a.dept === d.id && a.status === "scheduled" && (a.phase === "expected" || a.phase === "at_facility") && S.patients[a.patient].phone && S.visits[a.visit].pass; }).sort(function (x, y) { return x.time - y.time; });
    h += "<h2>" + esc(d.name) + "</h2><p>Scan your Visit Pass</p>" +
      '<div class="scanbox" aria-hidden="true">' + ic("scan") + "</div>" +
      '<p class="note">Simulate a scan (each pass holds a random demo token, not personal information):</p><div class="kl">' +
      (here.length ? here.map(function (a) { return b("kscan", "Scan " + esc(alias(a.patient)) + "'s pass (" + hhmm(a.time) + ")", { v: a.id, tour: a.id === sim.featuredAppt ? "arrive_dept" : null }); }).join("") : '<p class="empty">No passes expected here now.</p>') + "</div>" +
      '<div class="kalt">' + b("kassist", ic("help") + "No pass or phone? Get help", {}) + "</div>";
  }
  h += "</div></div>";
  return h;
}

function vDisplay() {
  var tk = tickets(), A = Object.keys(S.appts).map(function (k) { return S.appts[k]; });
  var calls = A.filter(function (a) { return a.phase === "called" || a.phase === "ready"; }).sort(function (x, y) { return y.ts.called - x.ts.called; });
  var h = '<div class="dh"><h1>' + ic("tv") + "Waiting room display</h1><span class=\"note\">Ticket numbers and stations only. No names.</span></div>";
  h += '<div class="tvb"><div class="tvc"><small>Now calling</small>' + (calls.length ? calls.slice(0, 4).map(function (a) { return "<div><b>" + tk[a.id] + "</b><span>" + esc((S.stations[a.station] || {}).name) + "</span></div>"; }).join("") : "<p>Please wait to be called.</p>") + "</div>" +
    '<div class="tvw">' + F.departments.map(function (d) { var w = EV.queueOf(S, d.id).filter(function (a) { return a.phase === "waiting"; }).sort(function (x, y) { return EV.rank(S, x) - EV.rank(S, y); }); return "<section><h3>" + esc(d.name) + "</h3><p>" + (w.length ? w.slice(0, 6).map(function (a) { return "<span>" + tk[a.id] + "</span>"; }).join("") : "No queue") + "</p>" + (S.depts[d.id].delayUntil > S.now ? '<p class="tvdelay">Short delay. Thank you for your patience.</p>' : "") + "</section>"; }).join("") + "</div></div>";
  return h;
}

function vConfig() {
  var h = '<div class="dh"><h1>' + ic("gear") + 'Configuration <small>preview</small></h1></div><div class="banner blue">' + ic("warn") + "Admin configuration preview. Not editable in this demo. Departments, gates and labels come from each site's configuration, validated with frontline staff. Clinical rules are never inferred.</div>";
  h += '<div class="cfg">' + F.departments.map(function (d) {
    return '<section class="panel"><h2>' + ic(d.icon) + esc(d.name) + "</h2><dl><dt>Where</dt><dd>" + esc(d.where) + "</dd><dt>Stations</dt><dd>" + d.stations.map(function (s) { return esc(s.name) + (s.open ? "" : " (closed at start)"); }).join(", ") + "</dd><dt>Services</dt><dd>" + Object.keys(d.services).map(function (k) { return esc(d.services[k].name) + " (typical " + d.services[k].dur + " min)"; }).join(", ") +
      "</dd><dt>Status gates</dt><dd>Registration " + (d.gates.registration ? "required" : "not used") + "; readiness " + (d.gates.readiness ? "required: " + esc(d.readinessLabel) : "not used") + "</dd><dt>Queue policy</dt><dd>" + esc(d.queuePolicy) + "</dd><dt>Walk-ins</dt><dd>" + (d.walkins ? "Accepted" : "Not accepted") + "</dd></dl></section>";
  }).join("") + "</div>";
  h += '<section class="panel"><h2>' + ic("person") + "Roles and permissions (demo)</h2><table class=\"mini\"><thead><tr><th>Action</th><th>Allowed roles</th></tr></thead><tbody>" + Object.keys(EV.ACTIONS).map(function (k) { var A = EV.ACTIONS[k]; return "<tr><td>" + esc(A.label) + (A.confirm ? " <small>(asks to confirm)</small>" : "") + "</td><td>" + A.roles.map(function (r) { return esc(RL[r]); }).join(", ") + "</td></tr>"; }).join("") + "</tbody></table><p class=\"note\">Role switching in this demo is not authentication. Production enforces these on the server with staff sign-in.</p></section>";
  return h;
}

function vEvents() {
  var E = S.events.slice().reverse();
  var h = '<div class="dh"><h1>' + ic("log") + 'Event log <small>' + S.events.length + " events · " + sim.log.dropped + " duplicates dropped</small></h1></div>";
  h += '<div class="tw"><table class="ev"><thead><tr><th>Time</th><th>Event</th><th>Actor</th><th>Source</th><th>Verification</th><th>Patient ref</th><th>Correlation</th><th>Id</th></tr></thead><tbody>' +
    E.map(function (e) { return '<tr class="' + (S.voided[e.id] ? "void" : "") + '"><td>' + hhmm(e.t) + "</td><td><code>" + esc(e.type) + "</code>" + (S.voided[e.id] ? " <small>(corrected by " + S.voided[e.id] + ")</small>" : "") + "</td><td>" + esc((e.actor || {}).id || "") + "</td><td>" + esc(e.source || "") + "</td><td>" + esc(e.verification) + "</td><td><code>" + esc(e.patientRef || "–") + "</code></td><td><code>" + esc(e.correlation || "–") + "</code></td><td><code>" + esc(e.id) + "</code></td></tr>"; }).join("") + "</tbody></table></div>";
  return h;
}

/* ---------- right panel: patient journey, exceptions, activity ---------- */
function right() {
  var tabs = '<div class="seg rt" role="tablist">' + [["journey", "Journey"], ["activity", "Activity"]].map(function (t) { return '<button type="button" class="b" role="tab" aria-selected="' + (U.right === t[0]) + '" data-a="rtab" data-v="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>";
  if (U.right === "activity") {
    var E = S.events.filter(function (e) { return feedTypes.test(e.type); }).slice(-14).reverse();
    return tabs + '<ol class="feed">' + E.map(function (e) { return "<li><small>" + hhmm(e.t) + " · " + esc((e.actor || {}).id || "") + "</small>" + esc(say(e)) + "</li>"; }).join("") + "</ol>";
  }
  var a = S.appts[U.sel]; if (!a) return tabs + '<p class="empty">Select a patient to see their journey.</p>';
  var p = S.patients[a.patient], v = S.visits[a.visit], role = roleNow();
  var h = tabs + '<div class="jr"><h2>' + esc(p.alias) + " <small>" + esc(p.id) + "</small></h2><p class=\"note\">" + (p.phone ? "Uses the mobile pass" : "No smartphone: assisted and printed") + (p.needs ? " · " + esc(p.needs) : "") + "</p>";
  h += '<ol class="it">' + EV.visitAppts(S, a.visit).map(function (x) { var dd = dept(x.dept); return '<li class="' + (x.id === a.id ? "cur " : "") + x.phase + '"><button type="button" class="lnk" data-a="sel" data-v="' + x.id + '"><b>' + hhmm(x.time) + " " + esc(dd.short) + "</b> " + (x.time !== x.original ? "<s>" + hhmm(x.original) + "</s> " : "") + status(x) + "</button>" + flags(x) + "</li>"; }).join("") + "</ol>";
  var d = dept(a.dept);
  h += '<h3>' + esc(d.name) + " " + hhmm(a.time) + '</h3><ul class="gates"><li>' + chk(a.ts.arrived != null) + "Arrived at department" + (a.ts.arrived != null ? " " + hhmm(a.ts.arrived) + " · " + esc((a.by.arrived || {}).id || "") + (a.arrivalVerification === "unverified" ? " (self-reported)" : "") : "") + "</li><li>" + chk(a.ts.registered != null) + "Registration verified" + (a.ts.registered != null ? " " + hhmm(a.ts.registered) + " · " + esc((a.by.registered || {}).id || "") : "") + "</li><li>" + chk(a.ts.ready != null) + "Ready: " + esc(d.readinessLabel) + (a.ts.ready != null ? " " + hhmm(a.ts.ready) : "") + "</li><li>" + chk(a.ts.completed != null) + "Service completed" + (a.ts.completed != null ? " " + hhmm(a.ts.completed) : "") + "</li></ul>";
  // actions available to the current role, with reasons for the ones that aren't
  var mine = Object.keys(EV.ACTIONS).filter(function (k) { return EV.ACTIONS[k].roles.indexOf(role) >= 0 && ["call_next", "open_station", "close_station", "resolve", "book_offer", "offer", "correct", "confirm_change", "propose"].indexOf(k) < 0; });
  var canNow = mine.filter(function (k) { return EV.can(S, k, { role: role, appt: a.id, visit: a.visit }).ok; }), later = mine.filter(function (k) { return canNow.indexOf(k) < 0; });
  if (mine.length) h += '<h3>What you can do as ' + esc(RL[role]) + "</h3>" + (canNow.length ? '<div class="acts col">' + canNow.map(function (k) { return gate(k, { role: role, appt: a.id, visit: a.visit }, EV.ACTIONS[k].label, a.id); }).join("") + "</div>" : '<p class="note">Nothing for you to do for ' + esc(p.alias) + " right now.</p>") +
    (later.length ? '<details class="acts-more"><summary>Not available yet (' + later.length + ')</summary><div class="acts col">' + later.map(function (k) { return gate(k, { role: role, appt: a.id, visit: a.visit }, EV.ACTIONS[k].label, a.id); }).join("") + "</div></details>" : "");
  else h += '<p class="note">' + esc(RL[role]) + " has no patient actions here.</p>";
  if (v.printed || !p.phone) h += b("printview", ic("print") + "Printed pass", { v: v.id });
  // event inspector for this visit
  var E = S.events.filter(function (e) { return e.visit === a.visit; }).slice(-10).reverse();
  h += "<h3>Event inspector</h3><ol class=\"insp\">" + E.map(function (e) { return "<li><code>" + esc(e.type) + "</code><small>" + hhmm(e.t) + " · " + esc((e.actor || {}).id || "") + " · " + esc(e.source) + " · " + esc(e.verification) + "</small>" + (["department.arrived", "facility.arrived", "registration.verified"].indexOf(e.type) >= 0 && ["reception", "technician", "manager", "coordinator"].indexOf(role) >= 0 && !S.voided[e.id] ? b("correct", "Correct…", { v: e.id, cls: "sm" }) : "") + "</li>"; }).join("") + "</ol></div>";
  return h;
}
function chk(on) { return on ? '<span class="ck on">' + ic("ok") + '<span class="sr">done</span></span>' : '<span class="ck">' + ic("clock") + '<span class="sr">not yet</span></span>'; }

/* ---------- guided tour, help, debrief, confirmations ---------- */
function tour() {
  var s = sc(), i = sim.stepIndex(), done = sim.over(), st = s.steps[i];
  var h = '<div class="tour' + (U.guided ? "" : " min") + '" role="region" aria-label="Scenario"><div class="tt"><small>Scenario ' + s.n + " · " + (U.guided ? "Guided tour" : "Free play") + "</small><b>" + esc(s.title) + "</b></div>";
  if (U.guided) {
    h += "<p>" + esc(s.objective) + "</p>";
    if (!st && !done) h += '<div class="step"><small>Tour complete</small><p>Keep going in free play: act for ' + esc(alias(S.visits[sim.featuredVisit] ? S.visits[sim.featuredVisit].patient : "")) + ' yourself, or tick <b>Auto-run everyone</b> and press Play to finish the day. The debrief opens when the objective is met.</p></div>';
    if (st && !done) h += '<div class="step"><small>Step ' + (i + 1) + " of " + s.steps.length + "</small><p>" + esc(st.text) + "</p>" + b("goto", "Take me there", { cls: "sm pri" }) + "</div>";
    h += '<div class="prog" aria-hidden="true"><i style="width:' + Math.round(100 * Math.min(i, s.steps.length) / s.steps.length) + '%"></i></div>';
    h += b("mode", "Skip tour", { v: "f", cls: "sm ghost" });
  } else h += "<p>" + esc(s.objective) + "</p>" + b("mode", "Show tour", { v: "g", cls: "sm ghost" });
  if (done) h += b("debrief", ic("ok") + "Objective met: see debrief", { cls: "sm pri" });
  return h + "</div>";
}
function modal() {
  if (U.confirm) {
    var c = U.confirm, A = EV.ACTIONS[c.action];
    return '<div class="ov" role="dialog" aria-modal="true" aria-labelledby="mh"><div class="md"><h2 id="mh">' + esc(A.label) + "?</h2><p>" + esc(c.text || "This is a consequential action. It is recorded with your role and the reason, and can only be reversed by a correction event.") + '</p><label>Reason (required)<input id="reason" type="text" value="' + esc(c.reason || "") + '"></label><div class="acts">' + b("cancelask", "Cancel") + b("doask", "Confirm", { cls: "pri" }) + "</div></div></div>";
  }
  if (U.debriefShown) {
    var s = sc();
    return '<div class="ov" role="dialog" aria-modal="true" aria-labelledby="dh"><div class="md"><h2 id="dh">' + ic("ok") + "Debrief: " + esc(s.title) + "</h2><p><b>Expected:</b> " + esc(s.expected) + "</p><ul>" + sim.debrief().map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul><p class="note">All values are illustrative and come from synthetic events in this run.</p><div class="acts">' + b("closedebrief", "Keep exploring") + b("reset", "Replay scenario") + b("nextsc", "Next scenario", { cls: "pri" }) + "</div></div></div>";
  }
  if (U.help) {
    return '<div class="ov" role="dialog" aria-modal="true" aria-labelledby="hh"><div class="md"><h2 id="hh">' + ic("help") + 'How this simulator works</h2><ul><li><b>One event log drives everything.</b> Patient pass, kiosk, department queues, coordinator and leadership all read the same events. The Event log view shows each one with actor, source and verification.</li><li><b>Separate states:</b> arrival is not registration; registration is not clinical readiness. Only staff completion ends a service.</li><li><b>Simulated time:</b> 1× is one simulated minute per second. Play, pause, speed and “Next event” never touch real time or real systems.</li><li><b>Roles</b> are switched for the demo only. Production uses staff sign-in and server-side permissions.</li><li><b>Synthetic data only.</b> Names and IDs are invented. Pass QR tokens are random demo strings. Scheduling confirmations are a mock adapter.</li><li>Keyboard: every control is a button; Space toggles Play when focus isn\'t in a field.</li></ul><div class="acts">' + b("help", "Close", { cls: "pri" }) + "</div></div></div>";
  }
  return "";
}
function printView(vid) {
  var v = S.visits[vid], p = S.patients[v.patient], A = EV.visitAppts(S, vid), tk = tickets(), w = window.open("", "_blank");
  if (!w) { announce("Pop-up blocked: allow pop-ups to see the printable pass.", true); return; }
  var qr = window.qrcode ? (function () { var q = window.qrcode(0, "M"); q.addData((v.pass && v.pass.token) || "DEMO-PRINTED-NOT-A-CREDENTIAL"); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2 }); })() : "";
  w.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Printed Visit Pass (demo)</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;color:#111}h1{font-size:26px;margin:0}table{width:100%;border-collapse:collapse;font-size:18px}td,th{border-bottom:1px solid #999;padding:8px;text-align:left}.d{border:2px dashed #b45309;padding:8px;margin:12px 0;font-weight:700}.lg{font-size:20px}</style></head><body>' +
    '<p class="d">DEMO: synthetic patient, fictional hospital. Not a real appointment. The QR code holds a random demo token, not a credential.</p><h1>Visit Pass</h1><p class="lg"><b>' + esc(p.alias) + "</b> · " + esc(F.name) + "</p>" + qr +
    "<table><thead><tr><th>Time</th><th>Where</th><th>Ticket</th></tr></thead><tbody>" + A.map(function (a) { var d = dept(a.dept); return "<tr><td>" + hhmm(a.time) + "</td><td><b>" + esc(d.services[a.service].name) + "</b><br>" + esc(d.name) + ", " + esc(d.where) + "<br><small>" + esc(d.directions) + "</small></td><td>" + tk[a.id] + "</td></tr>"; }).join("") +
    "</tbody></table><p>Watch the screens for your ticket number. Need help? Ask at any reception desk.</p><p><small>No clinical details are printed on this pass.</small></p><script>setTimeout(function(){window.print()},300)<\/script></body></html>");
  w.document.close();
}


/* ---------- hospital floor: play it like a sim ----------
   A top-down plan of the fictional hospital. Patients walk between the entrance, department desks,
   waiting chairs and stations according to their derived phase. A yellow "!" marks anyone who needs
   the role you're playing; click them (or Tab + Enter) to see their journey and act. */
var PLAN = {
  W: 1000, H: 650,
  lobby: { x: 20, y: 320, w: 610, h: 250, name: "Main lobby" },
  office: { x: 20, y: 30, w: 260, h: 270, name: "Coordinator office" },
  depts: { lab: { x: 300, y: 30, w: 330, h: 270 }, ecg: { x: 650, y: 30, w: 330, h: 270 }, img: { x: 650, y: 320, w: 330, h: 250 } },
  door: { x: 90, y: 570 }
};
var floorSvg = null, floorNodes = {};
function needsYou(a, role) {
  if (!a || a.status !== "scheduled") return null;
  if (role === "reception") { if (a.phase === "arrived" && EV.can(S, "verify", { role: role, appt: a.id }).ok) return "Verify registration";
    if ((a.phase === "expected") && Object.keys(S.exceptions).some(function (k) { var x = S.exceptions[k]; return !x.resolved && x.kind === "assist" && x.appt === a.id; })) return "Needs help at the desk"; }
  if (role === "technician") { var k = primaryFor(a, role); if (k && EV.can(S, k, { role: role, appt: a.id }).ok) return short(EV.ACTIONS[k].label); }
  if (role === "coordinator") { if (a.risk && !a.risk.resolved && !a.proposal) return "At risk: propose a time";
    if (Object.keys(S.exceptions).some(function (k) { var x = S.exceptions[k]; return !x.resolved && x.kind === "late" && x.appt === a.id; })) return "Late: review"; }
  if (role === "scheduler" && a.proposal) return "Confirm new time";
  return null;
}
function vFloor() {
  var role = U.role.floor, todo = floorPeople().filter(function (x) { return x.need; });
  var h = '<div class="dh"><h1>' + ic("map") + 'Hospital floor <small>' + esc(F.name) + '</small></h1>' +
    '<div class="seg" role="group" aria-label="You are playing">' + ["reception", "technician", "coordinator", "manager", "scheduler"].map(function (r) { return b("frole", r === "scheduler" ? "Scheduler (sim.)" : RL[r], { v: r, pressed: role === r, tour: "frole-" + r }); }).join("") + "</div></div>";
  h += '<div class="fl-todo" role="status">' + (todo.length ? '<b>' + todo.length + ' need' + (todo.length === 1 ? "s" : "") + ' you</b>' + todo.slice(0, 6).map(function (x) { return '<button type="button" class="chip" data-a="sel" data-v="' + x.a.id + '"><i aria-hidden="true">!</i>' + esc(alias(x.a.patient)) + " · " + esc(x.need) + "</button>"; }).join("")
    : role === "manager" ? "<b>You're the manager.</b> Click a station to open or close it. Watch the waiting chairs fill up."
    : "<b>Nobody needs a " + esc(RL[role]).toLowerCase() + " right now.</b> Press Play and watch the floor.") + "</div>";
  h += '<div class="fl-host" id="flhost"></div>';
  h += '<p class="note">Fictional floor plan. Patients are synthetic. Colours are backed by text: hover or focus a person to read their status.</p>';
  return h;
}
function floorPeople() {
  var out = [], role = U.role.floor;
  Object.keys(S.visits).forEach(function (vid) {
    var A = EV.visitAppts(S, vid); if (!A.length) return;
    var cur = A.filter(function (a) { return a.status === "scheduled" && a.phase !== "completed"; })[0];
    var lastDone = A.filter(function (a) { return a.ts.completed != null; }).sort(function (x, y) { return y.ts.completed - x.ts.completed; })[0];
    if (!cur) { if (lastDone && S.now - lastDone.ts.completed < 4) out.push({ a: lastDone, where: "exit" }); return; }
    var late = Object.keys(S.exceptions).some(function (k) { var x = S.exceptions[k]; return !x.resolved && x.kind === "late" && x.appt === cur.id; });
    var where = cur.phase === "expected" ? (late ? "missing" : cur.time - S.now <= 20 ? "outside" : null) : cur.phase === "at_facility" ? "lobby" : cur.phase;
    if (!where) return;
    out.push({ a: cur, where: where, need: needsYou(cur, role) });
  });
  return out;
}
function layout(people) {
  var pos = {}, cnt = {};
  function n(k) { cnt[k] = (cnt[k] || 0) + 1; return cnt[k] - 1; }
  people.forEach(function (x) {
    var a = x.a, d = PLAN.depts[a.dept], i, P;
    if (x.where === "outside" || x.where === "missing") { i = n("out"); P = [40 + (i % 20) * 40, 616]; }
    else if (x.where === "exit") { i = n("exit"); P = [40 + (i % 6) * 26, 540]; }
    else if (x.where === "lobby") { i = n("lobby"); P = [250 + (i % 10) * 34, 470 - Math.floor(i / 10) * 34]; }
    else if (x.where === "arrived") { i = n("desk" + a.dept); P = [d.x + 40 + (i % 5) * 34, d.y + 104 + Math.floor(i / 6) * 26]; }
    else if (x.where === "registered" || x.where === "waiting") { i = n("wait" + a.dept); P = [d.x + 34 + (i % 6) * 32, d.y + 168 + Math.floor(i / 6) * 34]; }
    else { var st = S.stations[a.station], k = EV.stationsOf(S, a.dept).indexOf(st); P = [d.x + d.w - 112, d.y + 70 + Math.max(0, k) * 70]; }
    pos[a.patient] = P;
  });
  return pos;
}
var SVGNS = "http://www.w3.org/2000/svg";
function el(tag, attrs, parent) { var n = document.createElementNS(SVGNS, tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); if (parent) parent.appendChild(n); return n; }
function drawFloor() {
  var host = $("flhost"); if (!host) return;
  if (!floorSvg) { floorSvg = el("svg", { viewBox: "0 0 " + PLAN.W + " " + PLAN.H, class: "flsvg", role: "group", "aria-label": "Hospital floor plan" }); }
  if (floorSvg.parentNode !== host) host.appendChild(floorSvg);
  // static plan + stations (redrawn: cheap, no animation needed)
  var plan = floorSvg.querySelector(".plan") || el("g", { class: "plan" }, floorSvg);
  var ppl = floorSvg.querySelector(".ppl") || el("g", { class: "ppl" }, floorSvg);
  floorSvg.appendChild(ppl);
  plan.innerHTML = planMarkup();
  // people: keyed nodes so moves animate
  var people = floorPeople(), pos = layout(people), seen = {}, tk = tickets();
  people.forEach(function (x) {
    var a = x.a, id = a.patient, P = pos[id], g = floorNodes[id], pt = S.patients[id];
    if (!g) {
      g = floorNodes[id] = el("g", { class: "pp", tabindex: "0", role: "button", "data-a": "sel" }, ppl);
      g.style.transform = "translate(" + PLAN.door.x + "px," + (PLAN.H - 10) + "px)";
      el("circle", { class: "pp-ring", r: 18 }, g); el("circle", { class: "pp-body", r: 13 }, g);
      el("text", { class: "pp-ini", y: 4, "text-anchor": "middle" }, g); el("text", { class: "pp-tk", y: 27, "text-anchor": "middle" }, g);
      var bub = el("g", { class: "pp-need", transform: "translate(11,-17)" }, g); el("circle", { r: 9 }, bub); el("text", { y: 4, "text-anchor": "middle" }, bub).textContent = "!";
      el("title", {}, g);
      void g.getBoundingClientRect();
    }
    seen[id] = 1;
    g.setAttribute("data-v", a.id);
    g.setAttribute("class", "pp ph-" + (x.where === "missing" ? "missing" : x.where === "exit" ? "exit" : a.phase) + (x.need ? " need" : "") + (U.sel && S.appts[U.sel] && S.appts[U.sel].patient === id ? " sel" : "") + (!pt.phone ? " nophone" : "") + (a.priority ? " prio" : ""));
    var label = pt.alias + ", " + (x.where === "missing" ? "not arrived, late review" : x.where === "outside" ? "on the way, appointment " + hhmm(a.time) : x.where === "exit" ? "leaving, visit complete" : PL[a.phase] + " at " + dept(a.dept).name) + (x.need ? ". Needs you: " + x.need : "");
    g.setAttribute("aria-label", label); g.querySelector("title").textContent = label;
    g.querySelector(".pp-ini").textContent = pt.alias.charAt(0);
    g.querySelector(".pp-tk").textContent = tk[a.id] || "";
    g.style.transform = "translate(" + P[0] + "px," + P[1] + "px)";
  });
  Object.keys(floorNodes).forEach(function (id) { if (!seen[id]) { floorNodes[id].remove(); delete floorNodes[id]; } });
}
function planMarkup() {
  var h = "", role = U.role.floor;
  function room(r, title, sub, cls) { return '<g class="room ' + (cls || "") + '"><rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" rx="18"/><text class="rt" x="' + (r.x + 16) + '" y="' + (r.y + 26) + '">' + esc(title) + '</text>' + (sub ? '<text class="rs" x="' + (r.x + 16) + '" y="' + (r.y + 44) + '">' + esc(sub) + "</text>" : "") + "</g>"; }
  h += '<rect class="ground" x="0" y="0" width="' + PLAN.W + '" height="' + PLAN.H + '"/>';
  h += '<rect class="street" x="0" y="590" width="' + PLAN.W + '" height="60"/><text class="rs" x="660" y="630">Outside · patients on their way</text>';
  h += room(PLAN.lobby, "Main lobby", "Front desk · main entrance kiosk", "lobby");
  h += '<rect class="desk" x="40" y="380" width="120" height="26" rx="8"/><text class="dt" x="100" y="398" text-anchor="middle">Front desk</text>';
  h += '<g class="kiosk-ic"><rect x="190" y="520" width="26" height="40" rx="6"/><text class="dt" x="203" y="514" text-anchor="middle">Kiosk</text></g>';
  h += '<rect class="doorway" x="60" y="562" width="70" height="16" rx="4"/><text class="dt" x="95" y="555" text-anchor="middle">Entrance</text>';
  var open = Object.keys(S.exceptions).filter(function (k) { return !S.exceptions[k].resolved; }).length, risk = Object.keys(S.appts).filter(function (k) { var a = S.appts[k]; return a.risk && !a.risk.resolved && a.status === "scheduled"; }).length;
  h += '<g class="office" data-a="frole" data-v="coordinator" role="button" tabindex="0" aria-label="Coordinator office: ' + open + ' open exceptions. Play as coordinator">' + room(PLAN.office, "Coordinator office", open + " open · " + risk + " at risk", "office" + (open ? " alert" : "")) +
    '<circle class="staff" cx="150" cy="170" r="12"/><text class="dt" x="150" y="200" text-anchor="middle">Coordinator</text>' + (open ? '<g class="pp-need on" transform="translate(166,150)"><circle r="10"/><text y="4" text-anchor="middle">' + open + "</text></g>" : "") + "</g>";
  F.departments.forEach(function (d) {
    var r = PLAN.depts[d.id], st = EV.stationsOf(S, d.id), dl = S.depts[d.id], paused = dl.delayUntil > S.now;
    h += room(r, d.name, d.where, "dept d-" + d.id + (paused ? " paused" : ""));
    h += '<rect class="desk" x="' + (r.x + 16) + '" y="' + (r.y + 60) + '" width="110" height="22" rx="7"/><text class="dt" x="' + (r.x + 71) + '" y="' + (r.y + 75) + '" text-anchor="middle">Reception</text><circle class="staff" cx="' + (r.x + 140) + '" cy="' + (r.y + 71) + '" r="9"/>';
    for (var i = 0; i < 12; i++) h += '<rect class="chair" x="' + (r.x + 24 + (i % 6) * 32) + '" y="' + (r.y + 158 + Math.floor(i / 6) * 34) + '" width="20" height="20" rx="5"/>';
    h += '<text class="rs" x="' + (r.x + 24) + '" y="' + (r.y + 150) + '">Waiting</text>';
    st.forEach(function (s, k) {
      var x = r.x + r.w - 92, y = r.y + 44 + k * 70, mgr = role === "manager";
      h += '<g class="stn-f ' + (s.open ? "open" : "closed") + (mgr ? " clickable" : "") + '"' + (mgr ? ' data-a="' + (s.open ? "close_station" : "open_station") + '" data-v="' + s.id + '" role="button" tabindex="0" data-tour="' + (s.open ? "close_station" : "open_station") + '" aria-label="' + esc(s.name) + (s.open ? ", open. Click to close" : ", closed. Click to open") + '"' : "") + '><rect x="' + x + '" y="' + y + '" width="80" height="56" rx="10"/><text class="dt" x="' + (x + 40) + '" y="' + (y + 18) + '" text-anchor="middle">' + esc(s.name.replace("Collection", "Coll.")) + '</text><text class="ds" x="' + (x + 40) + '" y="' + (y + 46) + '" text-anchor="middle">' + (s.open ? (s.appt ? "Busy" : "Free") : mgr ? "Closed · open" : "Closed") + "</text>" + (s.open ? '<circle class="staff" cx="' + (x + 66) + '" cy="' + (y + 30) + '" r="8"/>' : "") + "</g>";
    });
    if (paused) h += '<g class="pause-tag"><rect x="' + (r.x + 150) + '" y="' + (r.y + 10) + '" width="' + (r.w - 166) + '" height="26" rx="13"/><text x="' + (r.x + 160) + '" y="' + (r.y + 28) + '">Paused until ' + hhmm(dl.delayUntil) + "</text></g>";
  });
  return h;
}

/* ---------- render ---------- */
function mstep() {
  if (!U.guided || sim.over()) return "";
  var st = sc().steps[sim.stepIndex()];
  return st ? '<div class="mstep" role="note"><small>Step ' + (sim.stepIndex() + 1) + " of " + sc().steps.length + "</small> " + esc(st.text) + "</div>" : "";
}
function main() {
  return mstep() + { floor: vFloor, overview: vOverview, dept: vDept, coord: vCoord, leadership: vLeader, patient: vPatient, kiosk: vKiosk, display: vDisplay, config: vConfig, events: vEvents }[U.view]();
}
function render() {
  if (!sim) return;
  S = sim.state();
  var si = sim.stepIndex();
  if (U.guided && U.lastStep != null && si > U.lastStep && !sim.over() && sc().steps[si] && !/^view-/.test(sc().steps[si].target)) { go(sc().steps[si]); U.lastStep = si; render(); return; }
  U.lastStep = si;
  if (U.view === "leadership") sim.seen.leadership = true;
  if (U.view === "patient") sim.seen.patient = true;
  pending = {};
  var parts = { top: top(), side: side(), main: main(), right: right(), tourbox: tour(), modal: modal() };
  var ae = document.activeElement, fid = ae && ae.id, fpos = ae && ae.selectionStart, fkey = ae && ae.dataset && ae.dataset.a ? [ae.dataset.a, ae.dataset.v] : null;
  Object.keys(parts).forEach(function (k) { if (last[k] !== parts[k]) { $(k).innerHTML = parts[k]; last[k] = parts[k]; } });
  if (fid && $(fid) && document.activeElement !== $(fid)) { $(fid).focus(); try { $(fid).setSelectionRange(fpos, fpos); } catch (e) {} }
  else if (fkey && !document.body.contains(ae)) { var n = document.querySelector('[data-a="' + fkey[0] + '"]' + (fkey[1] != null ? '[data-v="' + fkey[1] + '"]' : "")); if (n) n.focus({ preventScroll: true }); }
  if (U.view === "floor") drawFloor();
  // highlight the next step's control in guided mode
  document.querySelectorAll(".hint").forEach(function (n) { n.classList.remove("hint"); });
  if (U.guided && !sim.over()) { var st = sc().steps[sim.stepIndex()]; if (st) { var t = document.querySelector('[data-tour="' + st.target + '"]:not([disabled])'); if (t) t.classList.add("hint"); } }
  document.body.classList.toggle("modal-open", !!(U.confirm || U.debriefShown || U.help));
  if (sim.over() && !U.debriefShown && !U.debriefSeen) { U.debriefShown = true; U.debriefSeen = true; U.playing = false; render(); }
}
function announce(t, warn) { var l = $("live"); if (!l) return; l.textContent = ""; setTimeout(function () { l.textContent = t; }, 30); if (warn) { var w = $("warnbar"); w.textContent = t; w.hidden = false; clearTimeout(announce.tm); announce.tm = setTimeout(function () { w.hidden = true; }, 6000); } }

/* ---------- events ---------- */
var A = {
  play: function () { U.playing = !U.playing; },
  next: function () { var ev = sim.next(); S = sim.state(); if (ev.length) announce(ev.filter(function (e) { return feedTypes.test(e.type); }).map(say).join(" ")); },
  speed: function (v) { U.speed = +v; },
  mode: function (v) { U.guided = v === "g"; if (!U.guided && ["patient", "kiosk"].indexOf(U.view) >= 0) U.view = "floor"; },
  frole: function (v) { U.role.floor = v; if (v === "reception" || v === "technician" || v === "manager") U.role.dept = v; if (v === "coordinator" || v === "scheduler") U.role.coord = v; },
  reset: function () { if (U.debriefShown || confirm("Reset this scenario? The simulated day starts again from the same seed.")) { U.debriefSeen = false; load(U.scenario); } },
  nextsc: function () { var i = SC.LIST.findIndex(function (x) { return x.id === U.scenario; }); U.debriefSeen = false; load(SC.LIST[(i + 1) % SC.LIST.length].id); },
  help: function () { U.help = !U.help; },
  debrief: function () { U.debriefShown = true; },
  closedebrief: function () { U.debriefShown = false; },
  goto: function () { go(sc().steps[sim.stepIndex()]); },
  view: function (v) { U.view = v; },
  dept: function (v) { U.view = "dept"; U.dept = v; U.tab = "act"; },
  drole: function (v) { U.role.dept = v; },
  crole: function (v) { U.role.coord = v; },
  tab: function (v) { U.tab = v; },
  board: function () { U.board = !U.board; },
  rtab: function (v) { U.right = v; },
  sel: function (v) { U.sel = v; U.right = "journey"; var a = S.appts[v]; if (a) U.patient = a.visit; },
  do: function (v) { var p = v.split("|"); U.sel = p[1]; act(p[0], { role: U.role.dept, appt: p[1] }); },
  call_next: function () { var r = act("call_next", { role: "technician", dept: U.dept }); if (r.ok && r.stored[0]) U.sel = r.stored[0].appt; },
  open_station: function (v) { act("open_station", { role: "manager", station: v }); },
  close_station: function (v) { act("close_station", { role: "manager", station: v }); },
  gate: function (v) { var ctx = pending[v]; if (!ctx) return; var action = v.split("|")[0];
    if (action === "propose") { var inp = $("pt-" + ctx.appt); if (inp && inp.value) { var p = inp.value.split(":"); ctx.time = +p[0] * 60 + +p[1]; } }
    act(action, ctx); },
  ask: function (v) { var ctx = pending[v]; if (!ctx) return; var an = v.split("|")[0], ap = S.appts[ctx.appt];
    U.confirm = { action: an, ctx: ctx, reason: ctx.reason || (an === "release" && ap && ap.response ? "Patient replied “" + ap.response.answer + "” at " + hhmm(ap.response.at) : "") }; },
  cancelask: function () { U.confirm = null; },
  doask: function () { var r = ($("reason") || {}).value || ""; if (!r.trim()) { announce("A reason is required.", true); return; } var c = U.confirm; c.ctx.reason = r.trim(); U.confirm = null; act(c.action, c.ctx); },
  correct: function (v) { U.confirm = { action: "correct", ctx: { role: roleNow(), target: v }, text: "Corrections never delete. They append an event that cancels the wrong one, with your reason, and the original stays in the audit log." }; },
  pact: function (v) { var vis = S.visits[U.patient]; if (v === "arrive_facility") act("arrive_facility", { role: "patient", visit: vis.id }); else act(v, { role: "patient", visit: vis.id, appt: (EV.visitAppts(S, vis.id).filter(function (a) { return a.status === "scheduled" && a.phase !== "completed"; })[0] || {}).id }); },
  kdept: function (v) { U.kioskDept = v; U.kioskDone = null; },
  kscan: function (v) { var a = S.appts[v]; var out = []; if (a.phase === "expected") out.push(act("arrive_facility", { role: "kiosk", visit: a.visit, actorId: "Main entrance kiosk" })); var r = act("arrive_dept", { role: "kiosk", appt: v, actorId: dept(a.dept).short + " kiosk" }); if (r.ok) { U.sel = v; U.kioskDone = { alias: alias(a.patient), msg: "You've arrived at " + dept(a.dept).name + ". Reception will verify your registration, then you'll join the queue." }; setTimeout(function () { U.kioskDone = null; render(); }, 6000); } },
  kassist: function () { U.kioskDone = { alias: "", msg: "A staff member has been notified and will come to help you. You can also go to the reception desk." }; setTimeout(function () { U.kioskDone = null; render(); }, 6000);
    sim.ingestRaw({ type: "assistance.requested", dept: U.kioskDept, actor: { role: "kiosk", id: dept(U.kioskDept).short + " kiosk" }, source: "kiosk", data: { reason: "Help requested at the " + dept(U.kioskDept).short + " kiosk" } }); S = sim.state(); },
  printview: function (v) { printView(v); }
};
document.addEventListener("click", function (e) {
  var el = e.target.closest("[data-a]"); if (!el || el.disabled || !A[el.dataset.a]) return;
  A[el.dataset.a](el.dataset.v); S = sim.state(); render();
});
document.addEventListener("change", function (e) {
  var t = e.target;
  if (t.id === "scsel") { U.debriefSeen = false; load(t.value); }
  else if (t.id === "psel") { U.patient = t.value; render(); }
  else if (t.id === "autoall") { sim.autoAll = t.checked; if (t.checked) sim.autoStaff = true; render(); }
});
document.addEventListener("input", function (e) { if (e.target.id === "reason" && U.confirm) U.confirm.reason = e.target.value; if (e.target.id === "q") { U.q = e.target.value; render(); } });
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && (U.confirm || U.help || U.debriefShown)) { U.confirm = null; U.help = false; U.debriefShown = false; render(); return; }
  if ((e.key === "Enter" || e.key === " ") && e.target.getAttribute && e.target.getAttribute("role") === "button" && e.target.tagName.toLowerCase() === "g") { e.preventDefault(); e.target.dispatchEvent(new MouseEvent("click", { bubbles: true })); return; }
  if (e.code === "Space" && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName)) { e.preventDefault(); U.playing = !U.playing; render(); }
});
var acc = 0;
setInterval(function () {
  if (!U.playing || !sim || U.confirm || U.help || U.debriefShown) return;
  acc += SPEEDS[U.speed] * 0.25;
  var n = Math.floor(acc / 0.25) * 0.25; if (n <= 0) return; acc -= n;
  sim.advance(n); S = sim.state(); render();
}, 250);

var q = new URLSearchParams(location.search);
load(SC.LIST.some(function (x) { return x.id === q.get("scenario"); }) ? q.get("scenario") : "normal");
if (q.get("tour") === "off") { U.guided = false; U.view = "floor"; render(); }
window.SlotIQSim = { get sim() { return sim; }, get state() { return S; }, U: U, render: render };
})();
