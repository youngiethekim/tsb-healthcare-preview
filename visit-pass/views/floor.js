/* Live floor: the site drawn in 3-D (isometric), running on the set-up simulator.
 * Same simulation as the Set-up modeller (labsim.js), one day at a time, in real time.
 *
 * Play it like the Lab Day simulation:
 *   Auto    Slot IQ runs the floor; watch the set-up work.
 *   Manual  you run it: one green "next move" button (or Space), most urgent first:
 *           check out a finished room -> send the on-deck patient in -> call the next patient -> put someone on deck.
 *           Finished rooms glow yellow; check them out before they turn red.
 *           Wait badges go amber at 8 minutes and red at 15.
 * At the end of the day you see your results next to Slot IQ's on the very same day, with 1-3 stars.
 *
 * Like a sim: click anyone on the floor (a green diamond means they need you) for a small menu
 * of moves; click a room for its moves. "Edit rooms" adds or removes rooms on the plan
 * (views/rooms.js); the Set-up modeller then compares set-ups on the same rooms.
 */
(function (VP) {
var K = VP.kit, CFG = K.CFG, ic = K.ic, esc = K.esc, fmt = K.fmt;
var SIM = window.SlotIQLabSim, SITES = window.SlotIQLabSites;
if (!SIM || !SITES || !CFG.labsim) return;
var SITE = SITES[CFG.labsim];
var SPEEDS = [0.5, 1, 3, 8]; // simulated minutes per second
var AMBER = 8, RED = 15, LATE_OUT = 3;

var F = { preset: defaultPreset(), dayType: "normal", seed: 1, mode: "auto", speed: 2, running: false, S: null, codes: {}, disp: {}, chairs: {}, log: [], lastReal: 0, acc: 0, end: null, stars: 0, sel: null, edit: false, menu: null, phit: [], ghosts: [] };
function RS() { return VP.rooms ? VP.rooms.site() : SITE; }
function defaultPreset() { return slotiqP(); }
function slotiqP() { return SITE.presets.filter(function (p) { return p.id === "slotiq"; })[0] || SITE.presets[0]; } // our engine
function setupOf() { var s = JSON.parse(JSON.stringify(F.preset.setup)); s.manual = F.mode === "manual"; return s; }

/* ---------- a fresh day ---------- */
function load() {
  F.S = SIM.day(RS(), setupOf(), F.dayType, F.seed);
  F.codes = {}; F.disp = {}; F.chairs = {}; F.log = []; F.end = null; F.acc = 0; F.sel = null; F.menu = null;
  var n = {};
  F.S.pts.forEach(function (p) { // ticket numbers by test type: L-001, E-002 ...
    var t = SITE.types[p.steps[0]], pre = SITE.id === "cop" ? "C" : (p.kind === "emergency" ? "S" : t.short[0]);
    n[pre] = (n[pre] || 0) + 1; F.codes[p.id] = pre + "-" + ("00" + n[pre]).slice(-3);
  });
  F.S.pts.forEach(function (p) { p.code = F.codes[p.id]; });
  layout();
}
function code(p) { return p ? F.codes[p.id] : ""; }

/* ---------- floor plan (world units; 24 = one floor tile) ---------- */
var L = null, RW = 124, RD = 94, GAP = 8, ROWP = 156;
function layout() {
  var st = F.S.stations, rows = [[], []];
  st.forEach(function (s) { if (!s.float) (s.clinic ? rows[1] : rows[0]).push(s); });
  if (!rows[1].length) rows = [rows[0]];
  var fl = st.filter(function (s) { return s.float; })[0];
  if (fl) rows[0].push(fl);
  var pos = {}, maxN = 0, ghosts = [];
  rows.forEach(function (r, ri) { r.forEach(function (s, i) { pos[s.id] = { x: 150 + i * (RW + GAP), y: 20 + ri * ROWP, row: ri }; });
    var n = r.length; if (F.edit) { ghosts.push({ x: 150 + n * (RW + GAP), y: 20 + ri * ROWP, clinic: rows.length > 1 && ri === 1 }); n++; } maxN = Math.max(maxN, n); });
  F.ghosts = ghosts;
  var W = Math.max(150 + maxN * (RW + GAP) + 20, 760), top = 20 + rows.length * ROWP;
  var chairs = [], cols = Math.floor((W - 300) / 30), nRows = SITE.id === "cop" ? 4 : 3;
  for (var r = 0; r < nRows; r++) for (var c = 0; c < cols; c++) chairs.push({ x: 290 + c * 30, y: top + 46 + r * 34 });
  L = { pos: pos, W: W, H: top + 46 + nRows * 34 + 70, top: top, chairs: chairs, kiosk: { x: 40, y: top + 40 }, desk: { x: 30, y: top + 90 }, door: { x: 8, y: top + 130 }, exit: { x: W - 30, y: top + 40 }, standY: top + 20 };
}

/* ---------- running ---------- */
function stepTo(dtReal) {
  var S = F.S; if (!S || !F.running || F.end) return;
  F.acc += dtReal * SPEEDS[F.speed] / S.step;
  var n = Math.min(Math.floor(F.acc), 200); F.acc -= n;
  for (var i = 0; i < n; i++) {
    var before = S.events.length;
    SIM.tick(S);
    for (var k = before; k < S.events.length; k++) note(S.events[k]);
    if (SIM.over(S)) { finishDay(); break; }
  }
}
function note(e) {
  if (e[1] === "call") { var p = SIM.byId(F.S, e[2]), st = stOf(e[3]); F.log.unshift({ t: e[0], code: code(p), room: st.name, kind: p.kind, type: SIM.typeNow(p) }); F.log.length = Math.min(F.log.length, 6); }
  if (e[1] === "float") toastF("Walk-ins are running high: float station opened");
  if (e[1] === "noroom") { var q = SIM.byId(F.S, e[2]); toastF(code(q) + ": no room here can do " + SITE.types[SIM.typeNow(q)].name + ", sent elsewhere"); }
}
function stOf(id) { for (var i = 0; i < F.S.stations.length; i++) if (F.S.stations[i].id === id) return F.S.stations[i]; return null; }
function toastF(t) { if (K.toast) K.toast("<span>" + esc(t) + "</span>"); }

function finishDay() {
  var S = F.S; F.running = false;
  var mine = SIM.summarize([SIM.measure(S)]);
  var ref = null;
  if (F.mode === "manual") { var s2 = JSON.parse(JSON.stringify(slotiqP().setup)); s2.manual = false; ref = SIM.summarize([SIM.measure(SIM.run(SIM.day(RS(), s2, F.dayType, F.seed)))]); }
  F.end = { mine: mine, ref: ref, stars: ref ? stars(mine, ref) : 0 };
  F.menu = null;
  VP.render();
}

/* Manual play: the most urgent move, and moves for one room. */
function topMove() {
  var m = SIM.moves(F.S); if (!m.length) return null;
  var co = m.filter(function (x) { return x.kind === "checkout"; }).sort(function (a, b) { return a.at - b.at; });
  return co[0] || m.filter(function (x) { return x.kind === "start"; })[0] || m.filter(function (x) { return x.kind === "call"; })[0] || m[0];
}
function moveFor(stId) { var m = SIM.moves(F.S).filter(function (x) { return x.st.id === stId; }); return m[0] || null; }
function moveText(mv) {
  if (!mv) return "Nothing to do right now";
  if (mv.kind === "checkout") return "Check out " + code(SIM.byId(F.S, mv.st.pid)) + " from " + mv.st.name;
  if (mv.kind === "start") return "Send " + code(mv.p) + " into " + mv.st.name;
  if (mv.kind === "call") return "Call " + code(mv.p) + " to " + mv.st.name;
  return "Put " + code(mv.p) + " on deck for " + mv.st.name;
}
function play(mv) {
  if (!mv || !F.S) return false;
  var before = F.S.events.length;
  SIM.doMove(F.S, mv);
  for (var k = before; k < F.S.events.length; k++) note(F.S.events[k]);
  if (!F.running && !F.end) F.running = true;
  return true;
}
function setMode(m) {
  F.mode = m; if (!F.S) return;
  F.S.manual = m === "manual"; F.S.setup.manual = F.S.manual;
  if (!F.S.manual) F.S.stations.forEach(function (st) { if (st.state === "done") SIM.finish(F.S, st); });
}

/* You against Slot IQ on the same day: 3 stars for matching it, 1 for well behind. */
function stars(m, r) {
  if (SITE.id === "cop") return m.timeInDept <= r.timeInDept * 1.05 + 1 ? 3 : m.timeInDept <= r.timeInDept * 1.2 + 3 ? 2 : 1;
  var w = m.walkAvg <= r.walkAvg * 1.15 + 1.5 && m.onTime >= r.onTime - 0.05, ok = m.walkAvg <= r.walkAvg * 1.6 + 4 && m.onTime >= r.onTime - 0.15;
  return w ? 3 : ok ? 2 : 1;
}

/* ---------- click menus (people, rooms, the "add a room" tile) ---------- */
function moodOf(w) { return w >= RED ? "😠" : w >= AMBER ? "😐" : "🙂"; }
function needIds() { // who is waiting for a move from you right now
  var n = {}; if (F.mode !== "manual" || !F.S) return n;
  SIM.moves(F.S).forEach(function (m) { if (m.p) n[m.p.id] = 1; });
  return n;
}
function typeName(t) { return (SITE.types[t] || {}).name || t; }
function menuData() {
  var M = F.menu, S = F.S; if (!M || !S) return null;
  var o = [], head = "", sub = "", face = "";
  if (M.kind === "person") {
    var p = SIM.byId(S, M.id); if (!p || p.state === "done" || p.state === "rebooked" || p.state === "noroom") return null;
    var w = p.state === "waiting" ? Math.max(0, S.now - Math.max(p.waitFrom, SITE.open)) : 0;
    head = code(p) + " · " + typeName(SIM.typeNow(p));
    sub = (p.kind === "emergency" ? "Emergency walk-in" : p.kind === "walkin" || p.lateWalkin ? "Walk-in" + (p.lateWalkin ? " (came late)" : "") : "Booked " + fmt(p.appt)) + " · " +
      (p.state === "waiting" ? (isDeck(p) ? "on deck, " : "waiting ") + Math.round(w) + " min" : p.state === "called" ? (S.now < p.startAt ? "walking to " : "in ") + stOf(p.station).name : "checking in");
    face = p.state === "waiting" ? moodOf(w) : "🙂";
    if (F.mode !== "manual") o.push({ label: "Run it yourself", sub: "Switch to Manual to call patients", a: "flmode", v: "manual" });
    else {
      SIM.movesFor(S, p).slice(0, 4).forEach(function (mv) { o.push({ label: mv.kind === "deck" ? "Put on deck for " + mv.st.name : mv.kind === "start" ? "Send into " + mv.st.name : "Call to " + mv.st.name, sub: mv.kind === "deck" ? "Goes in as soon as the room is free" : "", mv: mv }); });
      if (!o.length && p.state === "waiting") o.push({ label: "No room for them yet", sub: p.kind === "booked" && !p.lateWalkin && !S.setup.pull && S.now < p.appt ? "Booked for " + fmt(p.appt) + ": strict times, not due yet" : "Every room that does " + typeName(SIM.typeNow(p)) + " is busy", off: true });
    }
  } else if (M.kind === "room") {
    var st = stOf(M.id); if (!st) return null;
    var caps = Object.keys(st.caps || {}).map(typeName);
    head = st.name; sub = caps.join(", ") + (SIM.stationOpen(S, st) ? "" : " · closed now");
    if (F.mode === "manual") SIM.moves(S).filter(function (m) { return m.st.id === st.id; }).forEach(function (mv) { o.push({ label: moveText(mv).replace(" from " + st.name, "").replace(" to " + st.name, "").replace(" into " + st.name, " in").replace(" for " + st.name, ""), mv: mv }); });
    if (F.mode === "manual" && !o.length) o.push({ label: "Nothing to do here right now", off: true });
    if (!st.float && VP.rooms) o.push({ label: "Remove this room", sub: "The day starts again without it", a: "rmdel", v: st.id, warn: true });
  } else if (M.kind === "ghost") {
    head = "Add a room"; sub = "The day starts again with it";
    VP.rooms.kinds().forEach(function (k, i) { if (k.clinic === M.clinic) o.push({ label: "+ " + k.label, a: "rmadd", v: String(i) }); });
  }
  return { head: head, sub: sub, face: face, opts: o };
}
function menuHtml() {
  var d = menuData(); if (!d) { F.menu = null; return ""; }
  F.mopts = d.opts;
  return '<div class="flmh">' + (d.face ? '<span class="flface" aria-hidden="true">' + d.face + "</span>" : "") + "<div><b>" + esc(d.head) + "</b><small>" + esc(d.sub) + '</small></div><button class="x" data-a="flmenu" data-v="" aria-label="Close">✕</button></div>' +
    d.opts.map(function (x, i) { return '<button class="flopt' + (x.warn ? " warn" : "") + '" data-a="flopt" data-v="' + i + '"' + (x.off ? " disabled" : "") + "><b>" + esc(x.label) + "</b>" + (x.sub ? "<small>" + esc(x.sub) + "</small>" : "") + "</button>"; }).join("");
}
function placeMenu(el) {
  if (!el) return; var M = F.menu, k = F.k || 1;
  if (!M) { el.hidden = true; el.innerHTML = ""; return; }
  var h = menuHtml(); if (!F.menu) { el.hidden = true; el.innerHTML = ""; return; }
  if (el.innerHTML !== h) el.innerHTML = h;
  el.hidden = false;
  if (window.matchMedia && matchMedia("(max-width:760px)").matches) return; // docked at the bottom on phones
  var cv = F.cv, W = cv ? cv.clientWidth : 800, H = cv ? cv.clientHeight : 500, mh = el.offsetHeight, x = Math.max(140, Math.min(W - 140, M.x * k)), y = M.y * k;
  var top = y - mh - 14; if (top < 8) top = y + 26; top = Math.max(8, Math.min(H - mh - 8, top));
  el.style.left = x + "px"; el.style.top = top + "px";
}

/* ---------- live numbers ---------- */
function live() {
  var S = F.S, now = S.now, waiting = [], seen = 0, bk = 0, bkOn = 0, wsum = 0, wn = 0, tid = 0, tn = 0;
  S.pts.forEach(function (p) {
    if (p.state === "waiting" || p.state === "desk" || p.state === "atdesk") waiting.push(p);
    if (p.state === "done") { seen++; tid += p.doneAt - p.arrive; tn++; }
    if (p.kind === "booked" && p.firstCalled != null && !p.lateWalkin) { bk++; if (p.firstCalled <= p.appt + 5) bkOn++; }
    if ((p.kind === "walkin" || p.lateWalkin) && p.waits.length) { wsum += p.waits[0]; wn++; }
  });
  var longest = waiting.reduce(function (a, p) { return Math.max(a, now - (p.state === "waiting" ? p.waitFrom : p.arrive)); }, 0);
  var stale = S.stations.filter(function (st) { return st.state === "done" && now - st.until > LATE_OUT; }).length;
  return { waiting: waiting.length, seen: seen, onTime: bk ? bkOn / bk : null, walk: wn ? wsum / wn : null, tid: tn ? tid / tn : null, longest: longest, stale: stale };
}

/* ---------- drawing ---------- */
var TW = 36, TH = 18, ZH = 20, U = 24, OX = 0, OY = 0, ctx = null, clock = 0;
function iso(x, y, z) { return [OX + (x - y) / U * TW / 2, OY + (x + y) / U * TH / 2 - (z || 0) * ZH]; }
function shade(hex, f) { var n = parseInt(hex.slice(1), 16), c = function (v) { return Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))); }; return "rgb(" + c(n >> 16) + "," + c(n >> 8 & 255) + "," + c(n & 255) + ")"; }
function poly(pts, fill, stroke, lw) { ctx.beginPath(); pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); } }
function flat(x, y, w, d, z, fill, stroke, lw) { poly([iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z)], fill, stroke, lw); }
function box(x, y, w, d, hh, col, z0) { z0 = z0 || 0;
  poly([iso(x, y + d, z0), iso(x + w, y + d, z0), iso(x + w, y + d, z0 + hh), iso(x, y + d, z0 + hh)], shade(col, -0.14));
  poly([iso(x + w, y, z0), iso(x + w, y + d, z0), iso(x + w, y + d, z0 + hh), iso(x + w, y, z0 + hh)], shade(col, -0.28));
  flat(x, y, w, d, z0 + hh, col); }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
var FONT = '"Hanken Grotesk","Segoe UI",system-ui,sans-serif';
function text(t, x, y, size, col, align, weight) { ctx.font = (weight || 700) + " " + size + "px " + FONT; ctx.fillStyle = col; ctx.textAlign = align || "center"; ctx.textBaseline = "middle"; ctx.fillText(t, x, y); }
function pill(X, Y, t, fill, col, size, stroke) { size = size || 11; ctx.font = "800 " + size + "px " + FONT; var w = ctx.measureText(t).width + 14, h = size + 9;
  ctx.fillStyle = fill; rr(X - w / 2, Y - h / 2, w, h, h / 2); ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); } text(t, X, Y + 0.5, size, col, "center", 800); return { x: X - w / 2, y: Y - h / 2, w: w, h: h }; }
var TONES = ["#f1c7a5", "#d9a47c", "#a86f4c", "#7b4b2e", "#f6d3b8", "#c68a62"];
function person(x, y, o) {
  var s = iso(x, y, o.z || 0), X = s[0], Y = s[1] - (o.work ? Math.abs(Math.sin(clock * 5)) * 1.4 : 0), mv = o.walk, bob = mv ? Math.abs(Math.sin(clock * 11 + o.ph)) * 1.8 : 0;
  if (!o.sit) { ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.beginPath(); ctx.ellipse(X, Y, 8, 3.6, 0, 0, 6.3); ctx.fill(); }
  if (o.ring) { var g = iso(x, y, 0); ctx.strokeStyle = o.ring; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(g[0], g[1], 13 + Math.sin(clock * 6), 6, 0, 0, 6.3); ctx.stroke(); }
  var staff = o.staff, ol = staff ? "#6f8796" : null; Y -= bob;
  ctx.fillStyle = staff ? "#ffffff" : o.shirt; ctx.strokeStyle = ol; ctx.lineWidth = 1.3;
  if (!o.sit) { var sw = mv ? Math.sin(clock * 11 + o.ph) * 2.4 : 0; ctx.fillRect(X - 4, Y - 10, 3, 10 + sw * 0.3); ctx.fillRect(X + 1, Y - 10, 3, 10 - sw * 0.3); if (ol) { ctx.strokeRect(X - 4, Y - 10, 3, 10 + sw * 0.3); ctx.strokeRect(X + 1, Y - 10, 3, 10 - sw * 0.3); } }
  else { ctx.beginPath(); ctx.moveTo(X - 5, Y - 6); ctx.lineTo(X + 5, Y - 6); ctx.lineTo(X - 3, Y + 2); ctx.lineTo(X - 13, Y + 2); ctx.closePath(); ctx.fill(); ctx.fillRect(X - 13, Y + 1, 3.6, 8.5); ctx.fillRect(X - 7, Y + 1, 3.6, 8.5); }
  var by = o.sit ? Y - 17 : Y - 23;
  rr(X - 6.5, by, 13, o.sit ? 12.5 : 14, 4); ctx.fill(); if (ol) ctx.stroke();
  ctx.fillStyle = o.skin || "#f1c7a5"; ctx.beginPath(); ctx.arc(X, by - 5, 5.6, 0, 6.3); ctx.fill(); if (ol) { ctx.strokeStyle = ol; ctx.stroke(); }
  var top = by - 15;
  if (o.label) { ctx.font = "800 9.5px " + FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,.92)"; ctx.strokeText(o.label, X, top - 2); ctx.fillStyle = "#112a3a"; ctx.fillText(o.label, X, top - 2); }
  if (o.badge != null) { var c = o.badge >= RED ? ["#b42318", "#fff"] : o.badge >= AMBER ? ["#ffc83d", "#3a2a00"] : null; if (c) pill(X + 15, by - 2, Math.round(o.badge) + "m", c[0], c[1], 8); }
  if (o.need) { var dy = top - 16 - Math.abs(Math.sin(clock * 3 + o.ph)) * 3; ctx.beginPath(); ctx.moveTo(X, dy - 8); ctx.lineTo(X + 5, dy); ctx.lineTo(X, dy + 8); ctx.lineTo(X - 5, dy); ctx.closePath(); ctx.fillStyle = "#3fd07a"; ctx.fill(); ctx.strokeStyle = "#1d7a45"; ctx.lineWidth = 1.2; ctx.stroke(); }
  if (o.mood) { ctx.font = "12px " + FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(o.mood, X - 14, by - 4); }
  if (o.pid) F.phit.push({ id: o.pid, x: X, y: by - 4 });
  if (o.flag) { ctx.fillStyle = "#b42318"; ctx.beginPath(); ctx.arc(X - 12, by - 3, 5.5, 0, 6.3); ctx.fill(); text("!", X - 12, by - 2.5, 9, "#fff", "center", 800); }
}

/* Where each patient should be right now. */
function targets() {
  var S = F.S, T = {}, used = {}, stand = 0, deskN = 0;
  S.pts.forEach(function (p) { if (F.chairs[p.id] != null && (p.state === "waiting" && !isDeck(p))) used[F.chairs[p.id]] = 1; else delete F.chairs[p.id]; });
  S.pts.forEach(function (p) {
    if (p.state === "coming" || p.state === "rebooked" || p.arrive > S.now) return;
    if (p.state === "done") { if (S.now - p.doneAt < 1.5) T[p.id] = { x: L.exit.x, y: L.exit.y, walk: true, out: true }; return; }
    if (p.state === "desk" || p.state === "atdesk") { T[p.id] = { x: L.desk.x + 50 + (deskN++) * 14, y: L.desk.y + 34 }; return; }
    var st = p.station && (p.state === "called") ? stOf(p.station) : null;
    if (st && st.pid === p.id) {
      var q = L.pos[st.id];
      if (S.now < p.startAt) { T[p.id] = { x: q.x + 41, y: q.y + 70, walk: true }; return; }
      T[p.id] = { x: q.x + 41, y: q.y + 64, sit: st.state !== "done", z: st.state !== "done" ? 0.42 : 0, inRoom: true, st: st };
      return;
    }
    var dk = deckOf(p);
    if (dk) { var d = L.pos[dk.id]; T[p.id] = { x: d.x + 62, y: d.y + RD + 22, sit: true, z: 0.42, deck: dk }; return; }
    if (p.state === "waiting") {
      var ci = F.chairs[p.id];
      if (ci == null) { for (var i = 0; i < L.chairs.length; i++) if (!used[i]) { ci = i; used[i] = 1; F.chairs[p.id] = i; break; } }
      if (ci != null) T[p.id] = { x: L.chairs[ci].x, y: L.chairs[ci].y, sit: true, z: 0.42, wait: true };
      else T[p.id] = { x: 200 + (stand % 6) * 16, y: L.standY + 110 + Math.floor((stand++) / 6) * 14, wait: true };
    }
  });
  return T;
}
function deckOf(p) { for (var i = 0; i < F.S.stations.length; i++) if (F.S.stations[i].deck === p) return F.S.stations[i]; return null; }
function isDeck(p) { return !!deckOf(p); }
function hashOf(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

function draw(cv, dt) {
  var S = F.S, wpx = cv.clientWidth || 900, dpr = window.devicePixelRatio || 1;
  // fit the whole floor into the canvas width
  OX = 0; OY = 0;
  var minX = iso(0, L.H)[0], maxX = iso(L.W, 0)[0], h0 = iso(0, 0, 3)[1], h1 = iso(L.W, L.H)[1];
  var k = wpx / (maxX - minX + 40), hpx = Math.round((h1 - h0 + 40) * k);
  if (cv.width !== Math.round(wpx * dpr) || cv.height !== Math.round(hpx * dpr)) { cv.width = Math.round(wpx * dpr); cv.height = Math.round(hpx * dpr); cv.style.height = hpx + "px"; }
  ctx = cv.getContext("2d"); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
  OX = 20 - minX; OY = 20 - (h0 - 0);
  clock += dt;
  var now = S.now, T = targets(), lv = live(), need = needIds();
  F.phit = [];
  // floor and checker
  flat(0, 0, L.W, L.H, 0, "#f7fafb");
  for (var i = 0; i * 48 < L.W; i++) for (var j = 0; j * 48 < L.H; j++) if ((i + j) % 2) flat(i * 48, j * 48, Math.min(48, L.W - i * 48), Math.min(48, L.H - j * 48), 0, "#edf3f6");
  flat(130, L.top - 10, L.W - 140, 150, 0, "#e6f4f8"); // waiting area
  flat(0, L.top - 10, 128, 150, 0, "#eefaf3", "#2fbf71", 1.5); // arrivals
  // walls along the back and left
  box(130, -8, L.W - 130, 8, 3.2, "#c7d6de"); box(-8, -8, 8, L.H, 3.2, "#c7d6de");
  // rooms
  var hit = [], deckTags = [];
  S.stations.forEach(function (st) {
    var q = L.pos[st.id]; if (!q) return;
    var open = SIM.stationOpen(S, st), closed = !open && st.state !== "in" && st.state !== "done";
    var col = st.float ? "#4f86e8" : (SITE.types[st.main] || {}).color || "#178099";
    if (st.float && !st.open) { ctx.setLineDash([5, 5]); flat(q.x, q.y, RW, RD, 0, "#e9eff3", "#9fb6c2", 1.5); ctx.setLineDash([]); return; }
    var stroke = "#2fbf71", lw = 2, fill = "#ffffff";
    if (closed) { stroke = "#d92d20"; lw = 2.5; fill = "#fbd3cf"; }
    else if (st.state === "done") { var late = now - st.until > LATE_OUT; stroke = late ? "#d92d20" : "#ffc83d"; lw = 2.5 + Math.abs(Math.sin(clock * 4)) * 2; fill = late ? "#fde8e6" : "#fff4d1"; }
    else if (F.mode === "manual" && st.state === "free" && moveFor(st.id)) { stroke = "#0f5f74"; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -clock * 14; }
    if (F.sel === st.id || (F.menu && F.menu.kind === "room" && F.menu.id === st.id)) { stroke = "#0a2740"; lw = 3.5; }
    flat(q.x, q.y, RW, RD, 0, fill, stroke, lw); ctx.setLineDash([]);
    flat(q.x, q.y + RD - 7, RW, 7, 0, col);
    // back-wall board
    var o = iso(q.x + 6, q.y, 2.15);
    poly([iso(q.x + 6, q.y, 2.15), iso(q.x + 118, q.y, 2.15), iso(q.x + 118, q.y, 1.45), iso(q.x + 6, q.y, 1.45)], col, shade(col, -0.3), 1.5);
    poly([iso(q.x + 6, q.y, 1.45), iso(q.x + 118, q.y, 1.45), iso(q.x + 118, q.y, 0.05), iso(q.x + 6, q.y, 0.05)], closed ? "#e9eff3" : st.state === "done" ? "#fff4d1" : "#ffffff", "#b9c9d3", 1.5);
    ctx.save(); ctx.transform(1, 0.5, 0, 1, o[0], o[1]); ctx.scale(0.836, 0.836);
    text(st.name.toUpperCase().slice(0, 18), 50, 9, 10.5, "#ffffff", "center", 800);
    var p = st.pid ? SIM.byId(S, st.pid) : null, l1 = "Free", c1 = "#112a3a";
    var brk = S.G.breaks[st.id];
    if (closed) l1 = brk && now >= brk[0] && now < brk[1] ? "On break" : "Closed";
    else if (st.state === "done") { l1 = code(p) + " · check out"; c1 = "#8a5206"; }
    else if (st.state === "in") l1 = code(p) + (now < p.startAt ? " coming" : " · " + Math.max(0, Math.ceil(st.until - now)) + " min left");
    else if (now < S.site.open) l1 = "Opens " + fmt(S.site.open);
    text(l1, 8, 25, 9.5, c1, "left", 800);
    ctx.fillStyle = "#d4e2e8"; rr(6, 31, 88, 4.5, 2.2); ctx.fill();
    if (st.state === "in" && p && now >= p.startAt) { var f = Math.min(1, (now - p.startAt) / Math.max(0.1, st.until - p.startAt)); ctx.fillStyle = "#178099"; rr(6, 31, Math.max(5, 88 * f), 4.5, 2.2); ctx.fill(); }
    if (S.setup.onDeck && !closed) text(st.deck ? "On deck: " + code(st.deck) : "On deck: nobody", 6, 44, 8.5, st.deck ? "#0f5f74" : "#4b6373", "left", 800);
    ctx.restore();
    hit.push({ st: st.id, poly: [iso(q.x, q.y, 0), iso(q.x + RW, q.y, 0), iso(q.x + RW, q.y + RD, 0), iso(q.x, q.y + RD, 0)] });
    // the on-deck spot just outside the door: filled when someone is waiting there to go in next
    if (S.setup.onDeck && !closed) { var dp = !!st.deck; if (!dp) ctx.setLineDash([4, 3]);
      flat(q.x + 46, q.y + RD + 4, 34, 34, 0, dp ? "rgba(15,95,116,.22)" : "rgba(15,95,116,.06)", "#0f5f74", dp ? 2.2 : 1.3); ctx.setLineDash([]);
      deckTags.push({ x: q.x + 66, y: q.y + RD + 52, on: dp }); }
  });
  // ghost tiles: "+ Add room" while editing
  F.ghosts.forEach(function (g) {
    ctx.setLineDash([7, 5]); flat(g.x, g.y, RW, RD, 0, "rgba(63,208,122,.10)", "#2fbf71", 2); ctx.setLineDash([]);
    var c = iso(g.x + RW / 2, g.y + RD / 2, 0); pill(c[0], c[1], "+ Add room", "#2fbf71", "#ffffff", 12);
    hit.push({ ghost: g, poly: [iso(g.x, g.y, 0), iso(g.x + RW, g.y, 0), iso(g.x + RW, g.y + RD, 0), iso(g.x, g.y + RD, 0)] });
  });
  F.hit = hit; F.k = k;
  // furniture and people, depth-sorted
  var items = [], add = function (key, fn) { items.push([key, fn]); };
  S.stations.forEach(function (st, si) {
    var q = L.pos[st.id]; if (!q || (st.float && !st.open)) return;
    var col = st.float ? "#4f86e8" : (SITE.types[st.main] || {}).color || "#178099";
    add(q.x + q.y + 130, function () { box(q.x + RW, q.y, 6, RD, 1, "#c7d6de"); });
    add(q.x + 36 + q.y + 70, function () { box(q.x + 32, q.y + 55, 18, 4, 1, shade(col, -0.25)); box(q.x + 32, q.y + 59, 18, 18, 0.42, col); });
    if (S.setup.onDeck) add(q.x + 62 + q.y + RD + 20, function () { box(q.x + 53, q.y + RD + 9, 18, 4, 1, shade(col, -0.25)); box(q.x + 53, q.y + RD + 13, 18, 18, 0.42, shade(col, 0.35)); });
    var open = SIM.stationOpen(S, st);
    if (open || st.state === "in") add(q.x + 92 + q.y + 40, function () { var pp = st.pid && SIM.byId(S, st.pid); person(q.x + 92, q.y + 40, { staff: true, skin: TONES[si % TONES.length], ph: si, work: st.state === "in" && pp && now >= pp.startAt }); });
  });
  L.chairs.forEach(function (c) { add(c.x + c.y - 3, function () { box(c.x - 9, c.y - 13, 18, 4, 1, "#8fa5b3"); box(c.x - 9, c.y - 9, 18, 18, 0.42, "#a9bcc8"); }); });
  // kiosk / desk
  if (S.setup.checkin === "desk") add(L.desk.x + L.desk.y + 30, function () { box(L.desk.x, L.desk.y, 90, 18, 0.9, "#ffffff"); person(L.desk.x + 40, L.desk.y - 8, { staff: true, ph: 2 }); var o = iso(L.desk.x, L.desk.y + 18, 0.9); ctx.save(); ctx.transform(1, 0.5, 0, 1, o[0], o[1]); text("RECEPTION", 37, 9, 10, "#0a2740", "center", 800); ctx.restore(); });
  else add(L.kiosk.x + L.kiosk.y + 10, function () { box(L.kiosk.x, L.kiosk.y, 12, 12, 0.06, "#b8c4cd"); box(L.kiosk.x + 4, L.kiosk.y + 4, 3, 3, 1.5, "#e9eef2", 0.06); box(L.kiosk.x - 2, L.kiosk.y + 1, 16, 4, 1.1, "#ffffff", 1.5); });
  // patients
  var seen = {};
  Object.keys(T).forEach(function (id) {
    var t = T[id], p = SIM.byId(S, id), d = F.disp[id]; seen[id] = 1;
    if (!d) { d = F.disp[id] = { x: L.door.x, y: L.door.y }; }
    var dx = t.x - d.x, dy = t.y - d.y, dist = Math.sqrt(dx * dx + dy * dy), sp = Math.min(1, dt * 5);
    d.x += dx * sp; d.y += dy * sp;
    var moving = dist > 3, wait = t.wait || t.deck ? Math.max(0, now - Math.max(p.waitFrom || now, SITE.open)) : null;
    var tcol = (SITE.types[SIM.typeNow(p)] || SITE.types[p.steps[p.steps.length - 1]] || {}).color || "#178099";
    var ring = t.inRoom && t.st && t.st.state === "done" ? (now - t.st.until > LATE_OUT ? "#d92d20" : "#ffc83d") : t.deck ? "#0f5f74" : null;
    var sel = F.menu && F.menu.kind === "person" && F.menu.id === id;
    add(d.x + d.y + 0.5, function () { person(d.x, d.y, { pid: t.out ? null : id, shirt: p.kind === "emergency" ? "#b42318" : tcol, skin: TONES[hashOf(id) % TONES.length], ph: hashOf(id) % 7, walk: moving, sit: t.sit && !moving, z: t.sit && !moving ? t.z : 0, label: code(p), badge: !moving && wait != null ? wait : null, mood: !moving && wait != null && wait >= AMBER ? moodOf(wait) : null, need: need[id] && !moving, ring: sel ? "#0a2740" : ring, flag: p.kind === "emergency" && (t.wait || t.deck) }); });
  });
  Object.keys(F.disp).forEach(function (id) { if (!seen[id]) delete F.disp[id]; });
  deckTags.forEach(function (g) { add(g.x + g.y + 20, function () { var c = iso(g.x, g.y, 0); pill(c[0], c[1], "ON DECK", g.on ? "#0f5f74" : "rgba(255,255,255,.85)", g.on ? "#ffffff" : "#0f5f74", 7.5, g.on ? null : "#0f5f74"); }); });
  items.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (e) { e[1](); });
  // waiting room display on the left wall
  poly([iso(0, L.top - 6, 2.6), iso(0, L.top + 110, 2.6), iso(0, L.top + 110, 1.1), iso(0, L.top - 6, 1.1)], "#0a2740", "#06192b", 2);
  var o2 = iso(0, L.top + 110, 2.6); ctx.save(); ctx.transform(1, -0.5, 0, 1, o2[0], o2[1]);
  text("NOW CALLING", 43, 8, 6.5, "#bccbe6", "center", 800);
  if (F.log[0]) { text(F.log[0].code, 43, 18, 9, "#ffc83d", "center", 800); text("→ " + F.log[0].room.slice(0, 16), 43, 26, 6, "#e6eef6", "center", 700); }
  else text("Welcome", 43, 20, 9, "#ffffff", "center", 800);
  ctx.restore();
  // labels
  var s = iso(L.kiosk.x + 6, L.kiosk.y + 6, 0); pill(s[0] - 10, s[1] + 18, S.setup.checkin === "desk" ? "Front desk check-in" : "Check-in kiosk", "#ffffff", "#112a3a", 10);
  s = iso(L.W / 2 + 60, L.top + 120, 0); pill(s[0], s[1] + 10, lv.waiting + " waiting", "#ffffff", "#112a3a", 11);
  s = iso(L.exit.x, L.exit.y, 0); pill(s[0], s[1] + 14, "Exit", "#12805c", "#ffffff", 10);
  if (now < SITE.open) pill(iso(L.W / 2, 0, 3)[0], 24, "Doors open at " + fmt(SITE.open), "#ffc83d", "#3a2a00", 12);
  if (!F.running && !F.end && F.S) { var cw = cv.width / (dpr * k), chh = cv.height / (dpr * k); ctx.fillStyle = "rgba(10,39,64,.35)"; ctx.fillRect(0, 0, cw, chh); text(now <= SITE.open - 10 ? "Press Start" : "Paused", cw / 2, chh / 2, 28, "#fff", "center", 800); }
}

/* ---------- side panel, refreshed a few times a second without re-rendering the page ---------- */
function panel() {
  var S = F.S, lv = live(), mv = F.mode === "manual" ? topMove() : null, h = "";
  h += '<div class="flclock"><b>' + fmt(Math.max(S.now, 0)) + "</b><span>" + esc(((SITE.days && SITE.days[F.dayType]) || SIM.DAYS[F.dayType]).label) + " · " + esc(F.preset.name) + " · " + S.stations.filter(function (x) { return !x.float; }).length + " rooms</span></div>";
  if (S.noRoom) h += '<p class="flwarn">' + S.noRoom + " sent elsewhere: no room here can do their test.</p>";
  if (F.mode === "manual") {
    h += '<button class="btn flnext" data-a="flmove" ' + (mv ? "" : "disabled") + ">" + ic("check") + "<span>" + esc(moveText(mv)) + "</span><kbd>Space</kbd></button>";
    if (lv.stale) h += '<p class="flwarn">' + lv.stale + " finished room" + (lv.stale > 1 ? "s are" : " is") + " waiting to be checked out.</p>";
  }
  var kp = SITE.id === "cop"
    ? [["Seen", lv.seen], ["Waiting now", lv.waiting], ["Time in department", lv.tid != null ? Math.round(lv.tid) + " min" : "–"], ["Longest wait now", Math.round(lv.longest) + " min", lv.longest >= RED ? "bad" : lv.longest >= AMBER ? "warn" : ""]]
    : [["Seen", lv.seen], ["Waiting now", lv.waiting], ["Booked on time", lv.onTime != null ? Math.round(lv.onTime * 100) + "%" : "–", lv.onTime != null && lv.onTime < 0.9 ? "warn" : ""], ["Walk-in wait", lv.walk != null ? Math.round(lv.walk) + " min" : "–", lv.walk >= 15 ? "warn" : ""], ["Longest wait now", Math.round(lv.longest) + " min", lv.longest >= RED ? "bad" : lv.longest >= AMBER ? "warn" : ""]];
  h += '<div class="flkpis">' + kp.map(function (x) { return '<div class="' + (x[2] || "") + '"><small>' + x[0] + "</small><b>" + x[1] + "</b></div>"; }).join("") + "</div>";
  h += '<div class="fllog"><small>Called</small>' + (F.log.length ? F.log.map(function (l) { return "<div><b>" + esc(l.code) + "</b><span>" + esc(l.room) + "</span><i>" + fmt(l.t) + "</i></div>"; }).join("") : '<p class="sub">Nobody yet.</p>') + "</div>";
  return h;
}

function endCard() {
  var E = F.end; if (!E) return "";
  var M = VP.modeller ? VP.modeller.measures : null, ms = SITE.measures.filter(function (m) { return m !== "busy"; }).slice(0, 5);
  function f(m, v) { if (!M) return Math.round(v); var d = M[m]; if (d.pct) return Math.round(v * 100) + "%"; if (d.num) return Math.round(v); return Math.round(v) + " min"; }
  var sv = E.stars ? '<div class="flstars" aria-label="' + E.stars + ' of 3 stars">' + "★★★".slice(0, E.stars) + "<i>" + "★★★".slice(E.stars) + "</i></div><p class=\"sub\">" + (E.stars === 3 ? "You ran it as well as Slot IQ." : E.stars === 2 ? "Close. Slot IQ kept waits a little shorter." : "Slot IQ kept waits much shorter on this day.") + "</p>" : "";
  if (E.mine.noRoom) sv += '<p class="flwarn">' + Math.round(E.mine.noRoom) + " patients were sent elsewhere: no room could do their test.</p>";
  return '<div class="flend card"><h3>' + (F.mode === "manual" ? "Day over: you against Slot IQ" : "Day over") + "</h3>" + sv + "<table><thead><tr><th></th><th>" + (F.mode === "manual" ? "You" : esc(F.preset.name)) + "</th>" + (E.ref ? "<th>Slot IQ, same day</th>" : "") + "</tr></thead><tbody>" +
    ms.map(function (m) { return "<tr><th>" + (M ? esc(M[m].name) : m) + "</th><td>" + f(m, E.mine[m]) + "</td>" + (E.ref ? "<td>" + f(m, E.ref[m]) + "</td>" : "") + "</tr>"; }).join("") +
    '</tbody></table><div class="flacts">' + K.btn("flnew", "Play another day", "primary") + K.btn("flsame", "Replay this day") + K.btn("fledit", "Edit rooms") + (VP.enabled("modeller") ? K.btn("go", "Compare set-ups over 40 days", "", "modeller") : "") + "</div></div>";
}

function render() {
  if (!F.S) load();
  var D = function (d) { return ((SITE.days && SITE.days[d]) || SIM.DAYS[d]).label; };
  var h = '<div class="flbar">' +
    '<div class="mseg" role="group" aria-label="Set-up">' + SITE.presets.concat(F.preset.id === "custom" ? [F.preset] : []).map(function (p) { return '<button aria-pressed="' + (p.id === F.preset.id) + '" data-a="flpreset" data-v="' + p.id + '" title="' + esc(p.name) + '">' + esc(p.short || p.name) + "</button>"; }).join("") + "</div>" +
    '<div class="mseg" role="group" aria-label="Day">' + ["normal", "busy", "worst"].map(function (d) { return '<button aria-pressed="' + (F.dayType === d) + '" data-a="flday" data-v="' + d + '">' + esc(D(d)) + "</button>"; }).join("") + "</div>" +
    '<div class="mseg" role="group" aria-label="Who runs the floor"><button aria-pressed="' + (F.mode === "auto") + '" data-a="flmode" data-v="auto">Auto</button><button aria-pressed="' + (F.mode === "manual") + '" data-a="flmode" data-v="manual">Manual</button></div>' +
    '<div class="mseg" role="group" aria-label="Speed">' + SPEEDS.map(function (s, i) { return '<button aria-pressed="' + (F.speed === i) + '" data-a="flspeed" data-v="' + i + '">' + (s < 1 ? "½" : s) + "×</button>"; }).join("") + "</div>" +
    K.btn("fledit", (F.edit ? "Done editing rooms" : "Edit rooms"), F.edit ? "on" : "") + '<span class="flgap"></span>' + K.btn("flrun", F.running ? ic("pause") + "Pause" : ic("play") + (F.end ? "New day" : F.S.now > SITE.open - 10 ? "Resume" : "Start"), F.running ? "" : "primary") + K.btn("flsame", "Restart") + "</div>";
  h += '<p class="sub flwhat">' + esc(F.preset.what) + "</p>";
  if (F.edit) h += '<p class="fledithint">Editing rooms: click <b>+ Add room</b> on the floor, or click a room to remove it. The day starts again on the new plan, and the Set-up modeller uses it too.</p>';
  h += '<div class="flgrid"><div class="flcanvas"><canvas id="flcv" aria-label="Live floor of ' + esc(SITE.name) + '"></canvas><div class="flmenu" id="flmenu" role="dialog" aria-label="Moves" hidden></div>' + endCard() + '</div><aside class="flside"><div id="flpanel"></div>' +
    (F.edit && VP.rooms ? VP.rooms.card({ layout: F.preset.setup.layout, floor: true }) : "") +
    (F.mode === "manual" ? '<details class="card flhow" open><summary>How to play</summary><ol><li>Click anyone with a <b>green diamond</b>: they need you. Pick a move from their menu.</li><li>Click a room for its moves: check out a finished visit, send the on-deck patient in, call the next patient.</li><li>A yellow ring means a visit is done: check them out before it turns red.</li><li>Faces show how people feel: 😐 at ' + AMBER + " minutes, 😠 at " + RED + ".</li><li>In a hurry? The green button (or Space) makes the most urgent move.</li></ol></details>"
      : '<div class="card flhow"><p class="sub">Slot IQ is running the floor with this set-up. Click anyone to see where they are. Switch to <b>Manual</b> to run it yourself, then compare with Slot IQ on the same day.</p></div>') +
    '<div class="fllegend"><span><i style="background:#ffc83d"></i>Visit done</span><span><i style="background:#d92d20"></i>Late check-out / closed</span><span><i style="background:#0f5f74"></i>On deck</span></div></aside></div>';
  return h;
}

/* ---------- animation loop ---------- */
var lastPanel = "", lastT = 0, raf = 0;
function loop(t) {
  raf = requestAnimationFrame(loop);
  var cv = document.getElementById("flcv"); if (!cv || !F.S) { lastT = t; return; }
  var dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0; lastT = t;
  stepTo(dt);
  draw(cv, dt);
  if (!loop.n || t - loop.n > 250) { loop.n = t; var p = document.getElementById("flpanel"); if (p) { var h = panel(); if (h !== lastPanel || !p.innerHTML) { p.innerHTML = h; lastPanel = h; } } placeMenu(document.getElementById("flmenu")); }
  if (F.end && !document.querySelector(".flend")) VP.render();
}
function after(el) {
  if (!raf) raf = requestAnimationFrame(loop);
  // Keep the same canvas and panel across page re-renders, so the floor never flickers.
  var pn = el.querySelector("#flpanel");
  if (pn && F.pn && F.pn !== pn) pn.replaceWith(F.pn); else if (pn) F.pn = pn;
  var cv = el.querySelector("#flcv"); if (!cv) return;
  if (F.cv && F.cv !== cv) { cv.replaceWith(F.cv); return; }
  F.cv = cv;
  cv.addEventListener("click", function (e) {
    var r = cv.getBoundingClientRect(), k = F.k || 1, x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k;
    clickAt(x, y);
    placeMenu(document.getElementById("flmenu"));
  });
}
/* x, y in floor units. People first (they stand in front of rooms), then rooms, then "+ Add room". */
function clickAt(x, y) {
  var best = null, bd = 16;
  F.phit.forEach(function (h) { var d = Math.sqrt((h.x - x) * (h.x - x) + (h.y - y) * (h.y - y)); if (d < bd) { bd = d; best = h; } });
  if (best) { F.menu = { kind: "person", id: best.id, x: best.x, y: best.y - 12 }; return true; }
  var hh = (F.hit || []).filter(function (h) { return inPoly(x, y, h.poly); })[0];
  if (hh && hh.ghost) { F.menu = { kind: "ghost", clinic: hh.ghost.clinic, x: x, y: y }; return true; }
  if (hh) { F.sel = hh.st; F.menu = { kind: "room", id: hh.st, x: x, y: y }; return true; }
  F.menu = null; return false;
}
function inPoly(x, y, P) { var c = false; for (var i = 0, j = P.length - 1; i < P.length; j = i++) { if (((P[i][1] > y) !== (P[j][1] > y)) && (x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0])) c = !c; } return c; }

VP.component({
  id: "floor", order: 11, staff: true, name: "Play a day", product: "Slot IQ Simulation", icon: "play", title: "Play a day on the floor",
  blurb: "Watch a whole day run on " + SITE.name + ", or run it yourself. Same simulation as the Set-up modeller, one day at a time.",
  render: render, after: after,
  onKey: function (e) { if (e.key === "Escape" && F.menu) { F.menu = null; return true; } if (e.code === "Space" && F.mode === "manual" && !/INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || "")) { e.preventDefault(); play(topMove()); return true; } return false; },
  actions: {
    flrun: function () { if (F.end) { F.seed++; load(); } F.running = !F.running; },
    flsame: function () { F.running = false; load(); },
    flnew: function () { F.seed++; F.running = true; load(); },
    flday: function (v) { F.dayType = v; F.running = false; load(); },
    flmode: function (v) { setMode(v); },
    flspeed: function (v) { F.speed = +v; },
    flmove: function () { play(topMove()); },
    flmenu: function () { F.menu = null; },
    flopt: function (v) {
      var o = (F.mopts || [])[+v]; if (!o || o.off) return;
      if (o.mv) { play(o.mv); var d = menuData(); if (!d || !d.opts.some(function (x) { return !x.off && x.mv; })) F.menu = null; return; }
      F.menu = null; if (o.a && VP.act[o.a]) VP.act[o.a](o.v);
    },
    fledit: function () { F.edit = !F.edit; F.menu = null; if (F.edit) F.running = false; layout(); },
    flpreset: function (v) { var p = SITE.presets.filter(function (x) { return x.id === v; })[0]; if (p) { F.preset = p; F.running = false; load(); } }
  }
});
if (VP.rooms) VP.rooms.onChange(function () { F.running = false; F.end = null; load(); });
VP.floor = {
  load: function (preset, dayType) { if (preset) F.preset = preset.setup ? preset : F.preset; if (dayType) F.dayType = dayType; F.running = false; load(); },
  sub: function () { return F.S ? (F.running ? (F.mode === "manual" ? "Manual" : "Auto") + " · running" : F.mode === "manual" ? "Manual" : "Auto") : ""; },
  state: function () { return F; }, play: play, topMove: topMove, live: live, clickAt: clickAt, menuData: menuData
};
})(window.VP);
