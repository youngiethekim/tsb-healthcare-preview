/* Slot IQ "Lab day": play the lab like a sim.
 * One room, one team (you). Patients walk in; click one to see what they need:
 * check in, call to a chair, draw blood. The draw finishes by itself.
 * Runs on the same event core as the simulator (events.js + scenarios.js), so
 * arrival, registration, readiness and service stay separate events. Synthetic data only.
 */
(function () {
"use strict";
var EV = window.SlotIQEvents, SC = window.SlotIQScenarios, hhmm = EV.hhmm;
var SPEEDS = [{ label: "Slow", v: 0.5 }, { label: "Normal", v: 1 }, { label: "Fast", v: 3 }];
var U = { speed: 1, playing: false, menu: null, intro: true, end: false, log: [] };
var sim, S, svg, people = {}, acc = 0;
var W = 960, H = 600;
var ROOM = { x: 20, y: 20, w: 920, h: 540 };
var DOOR = { x: 120, y: 590 };
var BAYS = { L1: { x: 720, y: 40 }, L2: { x: 720, y: 215 }, L3: { x: 720, y: 390 } };
var NS = "http://www.w3.org/2000/svg";
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
function el(tag, at, parent) { var n = document.createElementNS(NS, tag); for (var k in at) n.setAttribute(k, at[k]); if (parent) parent.appendChild(n); return n; }
function alias(a) { return S.patients[a.patient].alias; }
function appts() { return Object.keys(S.appts).map(function (k) { return S.appts[k]; }); }
function chairs() { return EV.stationsOf(S, "lab"); }
function chairName(st) { return "Chair " + st.id.slice(1); }

/* ---------- game rules on top of the event core ---------- */
function start() {
  sim = SC.create("labday"); S = sim.state(); U.menu = null; U.end = false; U.log = []; acc = 0;
  Object.keys(people).forEach(function (k) { people[k].remove(); }); people = {};
  say("The lab opens. Two chairs are staffed; chair 3 is closed.");
  draw();
}
function act(action, ctx, msg) {
  ctx.actorId = ctx.actorId || (ctx.role === "reception" ? "Front desk (you)" : "Phlebotomist (you)");
  var r = sim.act(action, ctx); S = sim.state();
  if (!r.ok) { say(r.why, true); return false; }
  if (msg) say(msg);
  return true;
}
// what the player can do for this patient right now
function options(a) {
  var o = [], p = S.patients[a.patient];
  if (a.status !== "scheduled") return o;
  if (a.phase === "expected" && !p.phone) o.push({ label: "Check in at the desk", sub: "No smartphone: you record the arrival", go: function () { act("assisted_arrival", { role: "reception", appt: a.id }, alias(a) + " checked in at the front desk."); } });
  if (a.phase === "arrived") o.push({ label: "Check registration", sub: "Confirm their details. The kiosk scan didn't do this.", go: function () { act("verify", { role: "reception", appt: a.id }, alias(a) + "'s registration checked. Off to the waiting area."); } });
  if (a.phase === "waiting") {
    var free = chairs().filter(function (s) { return s.open && !s.appt; });
    if (!free.length) o.push({ label: "Call to a chair", sub: "Every open chair is busy. Open chair 3 or wait.", disabled: true });
    free.forEach(function (st) { o.push({ label: "Call to " + chairName(st), sub: "", go: function () { act("call", { role: "technician", appt: a.id, station: st.id }, alias(a) + " called to " + chairName(st) + "."); } }); });
  }
  if (a.phase === "called") o.push({ label: "Start blood draw", sub: "Check ID and the requisition at the chair, then draw", go: function () { if (act("ready", { role: "technician", appt: a.id })) act("start", { role: "technician", appt: a.id }, "Drawing blood for " + alias(a) + "."); } });
  return o;
}
function needs(a) { var o = options(a); return o.some(function (x) { return !x.disabled; }); }
function waited(a) { var from = a.ts.arrived; if (from == null) return 0; var to = a.ts.called != null ? a.ts.called : S.now; return Math.max(0, to - from); }
function mood(a) { return Math.max(0, Math.min(100, 100 - Math.max(0, waited(a) - 5) * 5)); }
function face(m) { return m >= 70 ? "🙂" : m >= 40 ? "😐" : "😠"; }
function moodWord(m) { return m >= 70 ? "happy" : m >= 40 ? "getting impatient" : "upset"; }

// draws finish on their own after the service time
function autoComplete() {
  appts().forEach(function (a) {
    if (a.phase === "in_service" && S.now >= a.ts.in_service + sim.plan[a.id].dur) act("complete", { role: "technician", appt: a.id }, alias(a) + " is done and heading home.");
  });
}
function tick(min) {
  var steps = Math.round(min / 0.25);
  for (var i = 0; i < steps; i++) {
    var before = sim.log.events.length;
    sim.advance(0.25); S = sim.state(); autoComplete();
    sim.log.events.slice(before).forEach(function (e) { if (e.type === "department.arrived" && e.actor.role === "kiosk") say(S.patients[S.appts[e.appt].patient].alias + " scanned in at the kiosk."); });
    if (sim.over()) { U.playing = false; U.end = true; break; }
  }
}

/* ---------- where everyone stands ---------- */
function placeAll() {
  var out = [], n = { desk: 0, wait: 0, exit: 0 };
  appts().sort(function (x, y) { return (x.ts.arrived || x.time) - (y.ts.arrived || y.time); }).forEach(function (a) {
    var p = S.patients[a.patient], pl = sim.plan[a.id], pos = null, where = "";
    if (a.status === "completed" || a.phase === "completed") { if (S.now - a.ts.completed < 3) { pos = [DOOR.x + 110 + (n.exit++ % 4) * 40, 520]; where = "leaving"; } }
    else if (a.phase === "expected") { if (!p.phone && pl.arrive != null && S.now >= pl.arrive) { var i = n.desk++; pos = [85 + (i % 4) * 70, 395 + Math.floor(i / 4) * 92]; where = "at the front desk without a phone"; } }
    else if (a.phase === "at_facility" || a.phase === "arrived") { var j = n.desk++; pos = [85 + (j % 4) * 70, 395 + Math.floor(j / 4) * 92]; where = "at the front desk"; }
    else if (a.phase === "registered" || a.phase === "waiting") { var k = n.wait++; pos = [410 + (k % 5) * 58, 120 + Math.floor(k / 5) * 80]; where = "in the waiting area"; }
    else if (a.station && BAYS[a.station]) { var b = BAYS[a.station]; pos = [b.x + 62, b.y + 96]; where = a.phase === "called" ? "at " + chairName(S.stations[a.station]) : "having blood drawn"; }
    if (pos) out.push({ a: a, pos: pos, where: where });
  });
  return out;
}

/* ---------- drawing ---------- */
function roomMarkup() {
  var h = '<defs><pattern id="tiles" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#f4f9fb"/><path d="M40 0H0V40" fill="none" stroke="#e3eef2" stroke-width="2"/></pattern></defs>';
  h += '<rect class="outside" x="0" y="0" width="' + W + '" height="' + H + '"/>';
  h += '<rect class="floor" x="' + ROOM.x + '" y="' + ROOM.y + '" width="' + ROOM.w + '" height="' + ROOM.h + '" rx="28" fill="url(#tiles)"/>';
  h += '<rect class="door" x="' + (DOOR.x - 50) + '" y="' + (ROOM.y + ROOM.h - 8) + '" width="100" height="16" rx="6"/><text class="lbl" x="' + DOOR.x + '" y="' + (ROOM.y + ROOM.h - 16) + '" text-anchor="middle">Entrance</text>';
  // front desk + kiosk
  h += '<rect class="desk" x="60" y="300" width="250" height="40" rx="12"/><text class="lbl" x="185" y="325" text-anchor="middle">Front desk</text>';
  h += '<g class="staff-g"><circle cx="110" cy="282" r="14"/><text x="110" y="287" text-anchor="middle">🧑‍⚕️</text></g>';
  h += '<g class="kiosk"><rect x="330" y="292" width="34" height="56" rx="8"/><rect x="336" y="300" width="22" height="18" rx="3" class="screen"/><text class="lbl" x="347" y="284" text-anchor="middle">Kiosk</text></g>';
  // waiting area
  h += '<text class="area" x="390" y="80">Waiting area</text>';
  for (var i = 0; i < 15; i++) h += '<rect class="chair" x="' + (392 + (i % 5) * 58) + '" y="' + (112 + Math.floor(i / 5) * 80) + '" width="36" height="34" rx="9"/>';
  h += '<g class="plant"><circle cx="680" cy="510" r="22"/><circle cx="664" cy="498" r="14"/><circle cx="698" cy="496" r="13"/></g>';
  h += '<g class="plant"><circle cx="360" cy="520" r="18"/><circle cx="374" cy="508" r="12"/></g>';
  // chairs (collection bays)
  chairs().forEach(function (st) {
    var b = BAYS[st.id], busy = st.appt && S.appts[st.appt], prog = "";
    if (busy && busy.phase === "in_service") { var f = Math.min(1, (S.now - busy.ts.in_service) / sim.plan[busy.id].dur); prog = '<circle class="ring-bg" cx="' + (b.x + 62) + '" cy="' + (b.y + 96) + '" r="30"/><circle class="ring" cx="' + (b.x + 62) + '" cy="' + (b.y + 96) + '" r="30" stroke-dasharray="' + (188.5 * f).toFixed(1) + ' 188.5" transform="rotate(-90 ' + (b.x + 62) + " " + (b.y + 96) + ')"/>'; }
    h += '<g class="bay ' + (st.open ? "open" : "closed") + '" data-bay="' + st.id + '" role="button" tabindex="0" aria-label="' + chairName(st) + (st.open ? (busy ? ", busy with " + esc(alias(busy)) : ", free") : ", closed. Press to open") + '">' +
      '<rect x="' + b.x + '" y="' + b.y + '" width="200" height="160" rx="20"/><text class="area" x="' + (b.x + 16) + '" y="' + (b.y + 30) + '">' + chairName(st) + "</text>" +
      '<text class="sub" x="' + (b.x + 16) + '" y="' + (b.y + 50) + '">' + (st.open ? (busy ? (busy.phase === "in_service" ? "Drawing blood" : "Patient seated") : "Free") : "Closed · click to open") + "</text>" +
      '<rect class="seat" x="' + (b.x + 38) + '" y="' + (b.y + 76) + '" width="48" height="48" rx="12"/>' + prog +
      (st.open ? '<g class="staff-g"><circle cx="' + (b.x + 150) + '" cy="' + (b.y + 100) + '" r="16"/><text x="' + (b.x + 150) + '" y="' + (b.y + 106) + '" text-anchor="middle">🧑‍⚕️</text></g>' : "") + "</g>";
  });
  return h;
}
function draw() {
  if (!svg) { svg = el("svg", { viewBox: "0 0 " + W + " " + H, class: "lg-svg", role: "group", "aria-label": "The lab" }); $("stage").insertBefore(svg, $("stage").firstChild); el("g", { class: "room" }, svg); el("g", { class: "ppl" }, svg); }
  svg.querySelector(".room").innerHTML = roomMarkup();
  var ppl = svg.querySelector(".ppl"), seen = {};
  placeAll().forEach(function (x) {
    var a = x.a, id = a.patient, g = people[id], m = mood(a), need = needs(a);
    if (!g) {
      g = people[id] = el("g", { class: "pp", tabindex: "0", role: "button" }, ppl);
      g.style.transform = "translate(" + DOOR.x + "px," + DOOR.y + "px)";
      el("ellipse", { class: "shadow", cx: 0, cy: 20, rx: 16, ry: 5 }, g);
      el("circle", { class: "body", r: 18 }, g);
      el("text", { class: "ini", y: 6, "text-anchor": "middle" }, g);
      el("text", { class: "name", y: 38, "text-anchor": "middle" }, g);
      var bub = el("g", { class: "bub" }, g); el("path", { d: "M20 -46 h18 a7 7 0 0 1 7 7 v12 a7 7 0 0 1 -7 7 h-14 l-7 6 v-6 a7 7 0 0 1 -4 -7 v-12 a7 7 0 0 1 7 -7z" }, bub); el("text", { x: 29, y: -27, "text-anchor": "middle" }, bub);
      var pl = el("g", { class: "plumbob" }, g); el("path", { d: "M0 -50 l9 14 l-9 14 l-9 -14z" }, pl);
      el("title", {}, g);
      void g.getBoundingClientRect();
    }
    seen[id] = 1;
    g.dataset.appt = a.id;
    g.setAttribute("class", "pp" + (need ? " need" : "") + (U.menu === a.id ? " sel" : "") + (x.where === "leaving" ? " leaving" : "") + (m < 40 ? " upset" : m < 70 ? " meh" : ""));
    var label = alias(a) + ", " + x.where + (a.phase === "arrived" || a.phase === "waiting" ? ", waited " + Math.round(waited(a)) + " min, " + moodWord(m) : "") + (need ? ". Needs you." : "");
    g.setAttribute("aria-label", label); g.querySelector("title").textContent = label;
    g.querySelector(".ini").textContent = alias(a).charAt(0);
    g.querySelector(".name").textContent = alias(a);
    g.querySelector(".bub text").textContent = x.where === "leaving" ? "🙂" : face(m);
    g.style.transform = "translate(" + x.pos[0] + "px," + x.pos[1] + "px)";
  });
  Object.keys(people).forEach(function (id) { if (!seen[id]) { people[id].remove(); delete people[id]; } });
  if (U.menu && (!S.appts[U.menu] || !people[S.appts[U.menu].patient])) U.menu = null;
  hud(); menu(); overlays();
}
function stats() {
  var A = appts(), done = A.filter(function (a) { return a.ts.called != null; }), waits = done.map(function (a) { return a.ts.called - a.ts.arrived; }).filter(function (x) { return x >= 0; });
  var waiting = A.filter(function (a) { return a.phase === "arrived" || a.phase === "waiting" || a.phase === "registered"; }).length;
  return { served: A.filter(function (a) { return a.ts.completed != null; }).length, total: A.length, waiting: waiting,
    median: EV.median(waits), longest: waits.length ? Math.max.apply(null, waits) : null,
    happy: waits.length ? Math.round(100 * waits.filter(function (w) { return w <= 15; }).length / waits.length) : null };
}
function hud() {
  var st = stats(), next = appts().filter(function (a) { return a.phase === "expected" && a.status === "scheduled" && S.patients[a.patient].phone; }).sort(function (x, y) { return sim.plan[x.id].arrive - sim.plan[y.id].arrive; })[0];
  $("clock").textContent = hhmm(S.now);
  $("play").innerHTML = U.playing ? "❚❚ Pause" : "▶ Play";
  $("play").setAttribute("aria-pressed", U.playing);
  document.querySelectorAll("[data-speed]").forEach(function (b) { b.setAttribute("aria-pressed", +b.dataset.speed === U.speed); });
  $("stats").innerHTML = '<div><small>Served</small><b>' + st.served + "/" + st.total + '</b></div><div><small>Waiting</small><b>' + st.waiting + '</b></div><div><small>Typical wait</small><b>' + (st.median == null ? "–" : Math.round(st.median) + " min") + '</b></div><div><small>Happy</small><b>' + (st.happy == null ? "–" : st.happy + "%") + "</b></div>";
  var todo = appts().filter(needs).length;
  $("todo").innerHTML = todo ? "<b>" + todo + "</b> " + (todo === 1 ? "person needs" : "people need") + " you. Click anyone with a green diamond." : next ? "Next arrival around " + hhmm(Math.max(S.now, sim.plan[next.id].arrive)) + "." + (U.playing ? "" : " Press Play.") : "Keep going: finish the people in the room.";
  $("feed").innerHTML = U.log.slice(-3).reverse().map(function (l, i) { return '<li class="' + (l.warn ? "warn" : "") + (i ? "" : " new") + '"><small>' + l.t + "</small> " + esc(l.m) + "</li>"; }).join("");
}
function menu() {
  var box = $("menu"), a = U.menu && S.appts[U.menu];
  if (!a) { box.hidden = true; return; }
  var g = people[a.patient], pos = placeAll().filter(function (x) { return x.a.id === a.id; })[0];
  if (!g || !pos) { box.hidden = true; return; }
  var o = options(a), m = mood(a), p = S.patients[a.patient];
  var stateTxt = { expected: "Waiting at the front desk. No phone, so the kiosk can't check them in.", at_facility: "Just arrived.", arrived: "Scanned in at the kiosk. Registration not checked yet.", registered: "Registered.", waiting: "Registered and waiting for a chair.", called: "Sitting in " + (a.station ? chairName(S.stations[a.station]) : "a chair") + ".", ready: "Ready.", in_service: "Blood draw in progress: about " + Math.max(1, Math.ceil(a.ts.in_service + sim.plan[a.id].dur - S.now)) + " min left.", completed: "All done." }[a.phase] || "";
  box.innerHTML = '<div class="mh"><span class="mface" aria-hidden="true">' + face(m) + "</span><div><b>" + esc(p.alias) + "</b><small>Booked " + hhmm(a.time) + (a.walkin ? " · walk-in" : "") + (p.needs ? " · " + esc(p.needs) : "") + "</small></div><button class=\"mx\" data-close aria-label=\"Close\">✕</button></div>" +
    '<p class="ms">' + esc(stateTxt) + (a.ts.arrived != null && a.ts.called == null ? " Waited " + Math.round(waited(a)) + " min." : "") + "</p>" +
    (o.length ? o.map(function (x, i) { return '<button class="opt" data-opt="' + i + '"' + (x.disabled ? " disabled" : "") + "><b>" + esc(x.label) + "</b>" + (x.sub ? "<small>" + esc(x.sub) + "</small>" : "") + "</button>"; }).join("") : '<p class="ms none">Nothing to do right now.</p>');
  box._opts = o;
  var left = pos.pos[0] / W * 100, top = pos.pos[1] / H * 100;
  box.style.left = Math.min(Math.max(left, 18), 82) + "%"; box.style.top = top + "%";
  box.classList.toggle("below", top < 45);
  box.hidden = false;
}
function overlays() {
  var st = stats();
  if (U.intro) {
    $("ov").innerHTML = '<div class="card"><span class="kicker">Slot IQ · Lab day</span><h1>Run the lab for a morning.</h1><p>Patients arrive between 8:00 and 9:10. You’re the lab team. Keep waits short and people happy.</p>' +
      '<ol class="how"><li><span>1</span><div><b>Click someone with a green diamond</b><small>It means they need you.</small></div></li><li><span>2</span><div><b>Pick what to do</b><small>Check registration, call them to a chair, draw blood.</small></div></li><li><span>3</span><div><b>Watch the faces</b><small>Long waits make people unhappy. Open chair 3 when it gets busy.</small></div></li></ol>' +
      '<button class="go" data-start>Start the day</button><p class="fine">Fictional hospital and patients. Nothing is sent or saved.</p></div>';
    $("ov").hidden = false; return;
  }
  if (U.end) {
    var stars = st.longest != null && st.longest <= 15 && st.happy >= 80 ? 3 : st.longest != null && st.longest <= 25 ? 2 : 1;
    $("ov").innerHTML = '<div class="card"><span class="kicker">Day complete · ' + hhmm(S.now) + '</span><h1><span class="stars" aria-label="' + stars + ' of 3 stars">' + "★★★".slice(0, stars) + '<i>' + "★★★".slice(stars) + "</i></span></h1>" +
      '<div class="score"><div><b>' + st.served + '</b><small>patients served</small></div><div><b>' + (st.median == null ? "–" : Math.round(st.median)) + ' min</b><small>typical wait</small></div><div><b>' + (st.longest == null ? "–" : Math.round(st.longest)) + ' min</b><small>longest wait</small></div><div><b>' + st.happy + '%</b><small>waited 15 min or less</small></div></div>' +
      "<p>" + (stars === 3 ? "Smooth morning. Nobody waited long." : chairs()[2].open ? "Busy morning. Try calling people faster, or open chair 3 earlier." : "Tip: open chair 3 when the waiting area fills up.") + '</p><button class="go" data-start>Play again</button><p class="fine">Scores are illustrative. Every step was recorded as a separate event, the same way the full simulator does.</p></div>';
    $("ov").hidden = false; return;
  }
  $("ov").hidden = true;
}
function say(m, warn) { m = String(m).replace(/\.\.(?=\s|$)/g, "."); U.log.push({ t: sim ? hhmm(sim.now) : "", m: m, warn: !!warn }); var l = $("live"); if (l) { l.textContent = ""; setTimeout(function () { l.textContent = m; }, 20); } }

/* ---------- input ---------- */
document.addEventListener("click", function (e) {
  var t = e.target;
  if (t.closest("[data-start]")) { if (U.end) start(); U.intro = false; U.end = false; U.playing = true; draw(); return; }
  if (t.closest("[data-close]")) { U.menu = null; draw(); return; }
  var opt = t.closest("[data-opt]");
  if (opt && !opt.disabled) { var o = $("menu")._opts[+opt.dataset.opt]; if (o && o.go) { o.go(); var a = S.appts[U.menu]; if (!a || !options(a).some(function (x) { return !x.disabled; })) U.menu = null; } draw(); return; }
  var pp = t.closest(".pp");
  if (pp) { U.menu = U.menu === pp.dataset.appt ? null : pp.dataset.appt; draw(); return; }
  var bay = t.closest("[data-bay]");
  if (bay) { var st = S.stations[bay.dataset.bay];
    if (!st.open) act("open_station", { role: "manager", station: st.id, actorId: "Lab lead (you)" }, chairName(st) + " is open. A colleague came in to help.");
    else if (st.appt) { U.menu = st.appt; }
    else if (st.id === "L3") act("close_station", { role: "manager", station: st.id, actorId: "Lab lead (you)" }, chairName(st) + " closed.");
    draw(); return; }
  if (t.closest("#play")) { U.playing = !U.playing; draw(); return; }
  var sp = t.closest("[data-speed]"); if (sp) { U.speed = +sp.dataset.speed; draw(); return; }
  if (t.closest("#restart")) { if (confirm("Restart the day?")) { start(); U.playing = true; draw(); } return; }
  if (!t.closest("#menu") && U.menu) { U.menu = null; draw(); }
});
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && U.menu) { U.menu = null; draw(); return; }
  var g = e.target.closest && e.target.closest(".pp,[data-bay]");
  if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); g.dispatchEvent(new MouseEvent("click", { bubbles: true })); var f = $("menu").querySelector("button.opt:not([disabled])"); if (f) f.focus(); return; }
  if (e.code === "Space" && !/BUTTON|INPUT|SELECT/.test(e.target.tagName) && !U.intro && !U.end) { e.preventDefault(); U.playing = !U.playing; draw(); }
});
setInterval(function () {
  if (!U.playing || U.intro || U.end) return;
  acc += SPEEDS[U.speed].v * 0.1;
  var n = Math.floor(acc / 0.25) * 0.25; if (n <= 0) return; acc -= n;
  tick(n); draw();
}, 100);

start();
window.SlotIQLab = { get sim() { return sim; }, get state() { return S; }, U: U, draw: draw, tick: tick, options: options };
})();
