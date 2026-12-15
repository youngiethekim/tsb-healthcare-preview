/* Slot IQ set-up simulator: a lab's (or clinic's) day, minute by minute.
 *
 * A discrete-event simulation in 15-second steps, the same method as the
 * "Slot IQ queue design" review. It generates a day of patients (booked
 * appointments with lateness and no-shows, walk-ins by hour, emergencies,
 * drop-offs), then runs that same day under different set-ups so the
 * difference in results comes from the set-up, not from luck.
 *
 * Used three ways:
 *   SlotIQLabSim.runDays(site, setup, dayType, n)  many days -> averaged measures
 *   SlotIQLabSim.day(site, setup, dayType, seed)    one live day you can step and play
 *   tests/labsim.js                                 checks the model against the review's findings
 *
 * Everything is an assumption unless a site config says otherwise. No real
 * patient or health-authority data is used here.
 */
(function (root) {
  "use strict";

  /* ---------- random numbers: seeded, so every set-up sees the same day ---------- */
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function normal(r) { var u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function lognormal(r, mean, cv) { var s2 = Math.log(1 + cv * cv); return Math.exp(Math.log(mean) - s2 / 2 + Math.sqrt(s2) * normal(r)); }

  /* ---------- day types ---------- */
  var DAYS = {
    normal: { label: "Normal day", walkins: 1, emergency: null, breaks: false, outages: 0, down: false }, // as in the review: breaks come with busy days
    busy:   { label: "Busy day",   walkins: 1.3, emergency: null, breaks: true, outages: 0, down: false },
    worst:  { label: "Worst day",  walkins: 1.3, emergency: 0.30, breaks: true, outages: 3, down: true }
  };

  /* ---------- the day's patients (depends only on the site, day type and seed) ---------- */
  function dayDef(site, dayType) { return (site.days && site.days[dayType]) || DAYS[dayType] || DAYS.normal; }
  function makeDay(site, setup, dayType, seed) {
    var D = dayDef(site, dayType), r = rng(seed * 7919 + 17), P = [], id = 0;
    var types = site.types;
    // Booked: one slot template per station main type. Each slot carries its own random draws.
    var diary = site.diary || site.stations, here = {}, sameMain = {};
    site.stations.forEach(function (st) { here[st.id] = 1; if (!st.float) (sameMain[st.book || st.main] = sameMain[st.book || st.main] || []).push(st.id); });
    diary.forEach(function (st, si) {
      var plan = site.booking && site.booking[st.book || st.main]; if (!plan) return;
      for (var t = site.open; t + (plan.slot || 12) <= site.close; t += plan.slot) {
        var rs = rng(seed * 104729 + si * 7907 + t * 31), type = pick(rs, plan.mix);
        var p = {
          id: "b" + (id++), kind: "booked", appt: t, station: here[st.id] ? st.id : roomFor(sameMain[st.book || st.main], t), steps: stepsFor(site, type, rs),
          noShow: rs() < site.noShow, lateDraw: normal(rs) * site.late.sd + site.late.mean,
          durs: null, rs: rs()
        };
        p.durs = p.steps.map(function (s) { return lognormal(rng(Math.floor(p.rs * 1e9) + s.length * 13), types[s].dur, types[s].cv == null ? 0.35 : types[s].cv); });
        P.push(p);
      }
    });
    // Clinics book patients in blocks (e.g. 5 every 15 minutes) or spread evenly (setup.stagger).
    var CB = site.clinicBooking;
    if (CB) {
      var n = 0;
      CB.sessions.forEach(function (ses) {
        var size = Math.round(CB.size * (D.size || 1)), slots = Math.floor((ses[1] - ses[0]) / CB.every), total = slots * size;
        for (var j = 0; j < total; j++) {
          var rs = rng(seed * 104729 + (n++) * 7907), type = pick(rs, CB.mix);
          var appt = setup.stagger ? ses[0] + j * (CB.every / size) : ses[0] + Math.floor(j / size) * CB.every;
          var p = { id: "b" + (id++), kind: "booked", appt: appt, station: null, steps: stepsFor(site, type, rs), noShow: rs() < site.noShow,
            lateDraw: normal(rs) * site.late.sd + site.late.mean, clinician: site.clinicians ? site.clinicians[j % site.clinicians.length] : null, rs: rs() };
          p.durs = p.steps.map(function (s, k) { return (D.dur || 1) * lognormal(rng(Math.floor(p.rs * 1e9) + k * 13), types[s].dur, types[s].cv == null ? 0.35 : types[s].cv); });
          P.push(p);
        }
      });
    }
    // Walk-ins: thinned from the busiest possible day, so a busy day contains the normal day's walk-ins.
    var W = site.walkins || [], maxF = 1.6;
    for (var h = 0; h < W.length; h++) {
      var rate = W[h] * maxF / 60, t0 = site.open + h * 60, t = t0;
      var rw = rng(seed * 15485863 + h * 977);
      while (true) {
        t += -Math.log(1 - rw()) / rate;
        if (t >= t0 + 60 || t >= site.close) break;
        var keep = rw(), wtype = pick(rw, site.walkinMix), em = rw(), rd = rw(), rr = rw();
        if (keep > (D.walkins / maxF)) continue;
        var steps = stepsFor(site, wtype, rng(Math.floor(rr * 1e9)));
        P.push({ id: "w" + (id++), kind: em < (D.emergency != null ? D.emergency : site.emergencyShare) ? "emergency" : "walkin", arrive: t, steps: steps,
          durs: steps.map(function (s, k) { return lognormal(rng(Math.floor(rd * 1e9) + k * 31), types[s].dur, types[s].cv == null ? 0.35 : types[s].cv); }) });
      }
    }
    // Breaks: one per station, staggered over the middle of the day.
    var breaks = {}, ro = rng(seed * 3 + 5);
    if (D.breaks && site.breakMinutes) site.stations.forEach(function (st, i) { var b = site.breakStart + (i % site.breakStagger) * site.breakMinutes; breaks[st.id] = [b, b + site.breakMinutes]; });
    // Outages and a station down for the rest of the day.
    var outages = [];
    for (var k = 0; k < D.outages; k++) { var s = site.stations[Math.floor(ro() * site.stations.length)].id, st0 = site.open + 60 + ro() * (site.close - site.open - 150); outages.push([s, st0, st0 + 15 + ro() * 30]); }
    if (D.down) outages.push([typeof D.down === "string" ? D.down : site.stations[0].id, D.downAt || site.open + 240, D.downFor ? (D.downAt || site.open + 240) + D.downFor : 1e9]);
    (D.lateStart || []).forEach(function (id) { outages.push([id, site.open - 60, site.open + (D.lateBy || 30)]); });
    return { P: P, breaks: breaks, outages: outages, D: D };
  }
  // a booked room that was removed: hand its slots to the other rooms of the same kind, in turn
  function roomFor(list, t) { return list && list.length ? list[Math.floor(t / 12) % list.length] : null; }
  function pick(r, mix) { var x = r(), a = 0, k; for (k in mix) { a += mix[k]; if (x < a) return k; } return k; }
  function stepsFor(site, type, r) { // a visit can be several steps (clinics); a lab visit is one
    var v = site.visits && site.visits[type];
    if (!v) return [type];
    var out = []; v.forEach(function (s) { if (s[1] >= 1 || r() < s[1]) out.push(s[0]); });
    return out.length ? out : [v[0][0]];
  }

  /* ---------- one day under one set-up ---------- */
  function day(site, setup, dayType, seed) {
    var G = makeDay(site, setup, dayType, seed), D = G.D, step = 0.25;
    var caps = layoutOf(site, setup.layout);
    var blocked = setup.breaksBlocked ? G.breaks : {};
    // Patients for this run (fresh copies)
    var pts = G.P.filter(function (p) { if (p.kind !== "booked" || !p.station) return true; var b = blocked[p.station]; return !(b && p.appt + ((site.booking || {})[stMain(site, p.station)] || {}).slot > b[0] && p.appt < b[1]); })
      .map(function (p) {
        var q = { id: p.id, kind: p.kind, appt: p.appt, station: p.station, clinician: p.clinician, steps: p.steps.slice(), durs: p.durs.slice(), noShow: p.noShow,
          arrive: p.kind === "booked" ? p.appt - setup.buffer + p.lateDraw : p.arrive, tier: 0, ref: 0, k: 0, state: "coming", waitFrom: 0, waits: [], log: [] };
        return q;
      }).filter(function (p) { return !(p.kind === "booked" && p.noShow); }).sort(function (a, b) { return a.arrive - b.arrive; });
    var stations = site.stations.map(function (s) { return { id: s.id, name: s.name, main: s.main, clinic: !!s.clinic, caps: caps[s.id], float: false, state: "free", pid: null, until: 0, deck: null, busy: 0, line: [], hold: false }; });
    if (setup.float) stations.push({ id: "float", name: site.floatName || "Float station", main: "float", caps: allTypes(site), float: true, open: false, state: "closed", pid: null, until: 0, deck: null, busy: 0, line: [] });
    var has = {}; stations.forEach(function (s) { has[s.id] = 1; });
    var S = {
      has: has, noRoom: 0, site: site, setup: setup, dayType: dayType, seed: seed, now: Math.min(site.open - 30, pts.length ? pts[0].arrive : site.open), pts: pts, stations: stations, next: 0,
      desk: { queue: [], busyUntil: 0 }, queue: [], done: [], rebooked: 0, events: [], floatAt: null, walkSeen: 0, G: G, step: step, manual: !!setup.manual
    };
    return S;
  }
  function stMain(site, id) { for (var i = 0; i < site.stations.length; i++) if (site.stations[i].id === id) return site.stations[i].book || site.stations[i].main; return null; }
  function allTypes(site) { var o = {}; Object.keys(site.types).forEach(function (k) { o[k] = 1; }); return o; }
  function layoutOf(site, name) {
    var L = (site.layouts && site.layouts[name]) || {}, out = {};
    site.stations.forEach(function (s) { var c = {}; (s.caps || L[s.id] || (s.like && L[s.like]) || [s.main]).forEach(function (t) { c[t] = 1; }); out[s.id] = c; });
    return out;
  }

  /* priority: lower is better. 0 emergency, 1 drop-off (if they skip the line), 2 booked, 3 walk-in */
  function prio(S, p) {
    var su = S.setup, t = p.tier;
    if (p.kind === "walkin" || p.lateWalkin) {
      var waited = S.now - p.waitFrom;
      if (su.algo === "alg3") t = Math.max(1, 3 - Math.floor(waited / 20));
      else if (su.algo === "cap30" && waited >= 30) t = 1.5;
    }
    return t * 100000 + p.ref;
  }
  function typeNow(p) { return p.steps[p.k]; }
  function canServe(S, st, p) {
    if (!st.caps[typeNow(p)]) return false;
    // "Named consultant": the review step can only happen in that clinician's room.
    if (S.setup.named && p.clinician && st.clinic && S.has[p.clinician]) return st.id === p.clinician;
    return true;
  }
  function due(S, p) { // may this patient be called now?
    if (p.kind !== "booked" || p.lateWalkin || p.k > 0) return true;
    return S.setup.pull ? true : S.now >= p.appt;
  }
  function stationOpen(S, st) {
    if (st.float) return st.open;
    var b = S.G.breaks[st.id]; if (b && S.now >= b[0] && S.now < b[1]) return false;
    for (var i = 0; i < S.G.outages.length; i++) { var o = S.G.outages[i]; if (o[0] === st.id && S.now >= o[1] && S.now < o[2]) return false; }
    return true;
  }
  /* Keep the ECG room free when a booked ECG is due within the next visit (visit-length-aware). */
  function protects(S, st, p) {
    if (!S.setup.lengthAware || st.main === typeNow(p)) return false;
    var mainT = st.main, d = p.durs[p.k];
    for (var i = 0; i < S.pts.length; i++) { var q = S.pts[i]; if (q.kind === "booked" && q.station === st.id && q.state !== "done" && q.state !== "in" && q.k === 0 && typeNow(q) === mainT && q.appt >= S.now - 5 && q.appt < S.now + d) return true; }
    return false;
  }
  function best(S, st, filter) {
    var b = null, bp = 1e18, list = S.setup.queue === "separate" && !st.float ? st.line : S.queue;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p.state !== "waiting" || !canServe(S, st, p) || !due(S, p) || (filter && !filter(p))) continue;
      var v = prio(S, p); if (v < bp) { bp = v; b = p; }
    }
    if (b && protects(S, st, b)) return null;
    return b;
  }
  function join(S, p) { // the patient joins the queue for their next step
    if (!S.stations.some(function (st) { return !st.float && st.caps[typeNow(p)]; })) { p.state = "noroom"; p.doneAt = S.now; S.noRoom++; S.events.push([S.now, "noroom", p.id]); return; }
    p.state = "waiting"; p.waitFrom = S.now;
    if (p.k === 0) {
      if (p.kind === "emergency") { p.tier = 0; p.ref = p.arrive; }
      else if (S.setup.dropSkip && S.site.types[typeNow(p)].dropoff) { p.tier = 1; p.ref = p.arrive; }
      else if (p.kind === "booked" && !p.lateWalkin) { p.tier = 2; p.ref = p.appt; }
      else { p.tier = 3; p.ref = p.arrive; }
    }
    if (S.setup.queue === "separate") { // shortest line among the stations that can do this test
      var c = null, cl = 1e9;
      S.stations.forEach(function (st) { if (st.float || !st.caps[typeNow(p)]) return; var l = st.line.filter(function (q) { return q.state === "waiting"; }).length + (st.state !== "free" ? 1 : 0); if (l < cl) { cl = l; c = st; } });
      (c || S.stations[0]).line.push(p);
    }
    S.queue.push(p);
  }
  function start(S, st, p, delay) {
    var qi = S.queue.indexOf(p); if (qi >= 0) S.queue.splice(qi, 1);
    S.stations.forEach(function (o) { var li = o.line.indexOf(p); if (li >= 0) o.line.splice(li, 1); });
    p.state = "called"; p.calledAt = S.now; p.waits.push(S.now - p.waitFrom); if (p.k === 0) p.firstCalled = S.now;
    p.station = st.id; p.startAt = S.now + delay; p.endAt = p.startAt + p.durs[p.k];
    st.state = "in"; st.pid = p.id; st.until = p.endAt; st.from = S.now;
    if (st.deck === p) st.deck = null;
    S.stations.forEach(function (o) { if (o.deck === p) o.deck = null; });
    p.deckAt = null;
    S.events.push([S.now, "call", p.id, st.id]);
  }
  function finish(S, st) {
    var p = byId(S, st.pid); st.state = "free"; st.pid = null;
    p.k++;
    if (p.k < p.steps.length) { join(S, p); p.walking = S.site.walk || 0; }
    else { p.state = "done"; p.doneAt = S.now; S.done.push(p); }
  }
  function byId(S, id) { for (var i = 0; i < S.pts.length; i++) if (S.pts[i].id === id) return S.pts[i]; return null; }

  /* ---------- one 15-second step ---------- */
  function tick(S) {
    var su = S.setup, site = S.site, t = S.now;
    // arrivals
    while (S.next < S.pts.length && S.pts[S.next].arrive <= t) {
      var p = S.pts[S.next++];
      if (p.kind === "booked" && su.grace != null && p.arrive > p.appt + su.grace) {
        if (su.rebook && p.arrive > p.appt + su.rebook) { p.state = "rebooked"; S.rebooked++; continue; }
        p.lateWalkin = true;
      }
      if (p.kind !== "booked") S.walkSeen++;
      if (su.checkin === "desk") { S.desk.queue.push(p); p.state = "desk"; }
      else join(S, p);
    }
    // front-desk check-in (one coordinator)
    if (su.checkin === "desk" && S.desk.busyUntil <= t && S.desk.queue.length) {
      var q = S.desk.queue.shift(); q.deskWait = t - q.arrive; S.desk.busyUntil = t + (site.deskMinutes || 2); q.joinAt = S.desk.busyUntil; q.state = "atdesk";
    }
    S.pts.forEach(function (x) { if (x.state === "atdesk" && x.joinAt <= t) join(S, x); });
    // visits ending
    S.stations.forEach(function (st) {
      if (st.state === "in" && st.until <= t) {
        if (S.manual) { st.state = "done"; } else finish(S, st);
      }
      if (st.state === "in") st.busy += S.step;
    });
    // float station: opens when walk-ins run 30% above forecast, or a station goes down
    if (su.float && !S.floatAt) {
      var fc = forecastTo(site, t), down = S.G.outages.some(function (o) { return t >= o[1] && t < o[2]; });
      if ((fc > 8 && S.walkSeen > 1.3 * fc) || down) { S.floatAt = t; S.stations.forEach(function (st) { if (st.float) { st.open = true; st.state = "free"; } }); S.events.push([t, "float"]); }
    }
    if (!S.manual) dispatch(S);
    S.now += S.step;
  }
  function forecastTo(site, t) { var W = site.walkins || [], s = 0; for (var h = 0; h < W.length; h++) { var a = site.open + h * 60; if (t >= a + 60) s += W[h]; else if (t > a) s += W[h] * (t - a) / 60; } return s; }

  /* Who goes where: on-deck patients go straight in; free stations call the best patient. */
  function dispatch(S) {
    var su = S.setup;
    S.stations.forEach(function (st) {
      if (st.state !== "free" || !stationOpen(S, st)) return;
      var p = st.deck && st.deck.state === "waiting" && due(S, st.deck) ? st.deck : null;
      if (p) { start(S, st, p, S.site.deckDelay != null ? S.site.deckDelay : 0.2); return; }
      p = best(S, st, function (q) { return !q.deckAt; }) || (su.onDeck ? best(S, st) : null);
      if (p) start(S, st, p, su.onDeck ? callDelay(S) : callDelay(S));
    });
    if (!su.onDeck) return;
    S.stations.filter(function (st) { return st.state === "in" && stationOpen(S, st); })
      .sort(function (a, b) { return a.until - b.until; })
      .forEach(function (st) {
        var p = best(S, st, function (q) { return !q.deckAt; });
        if (!p) return;
        if (!st.deck) { st.deck = p; p.deckAt = S.now; return; }
        // Re-stage: a higher-priority patient (e.g. a booked patient who just checked in)
        // takes the deck; the patient who was on deck goes back to the front of the queue.
        if (prio(S, p) < prio(S, st.deck)) { st.deck.deckAt = null; st.deck = p; p.deckAt = S.now; }
      });
  }
  function callDelay(S) { return S.setup.callDelay != null ? S.setup.callDelay : (S.site.callDelay != null ? S.site.callDelay : 1); }

  /* ---------- manual play (the live floor in Manual mode) ---------- */
  /* Moves, most urgent first: check out a finished room, send the on-deck patient in, call the next patient. */
  function moves(S) {
    var m = [];
    S.stations.forEach(function (st) {
      if (st.state === "done") m.push({ kind: "checkout", st: st, at: st.until });
    });
    S.stations.forEach(function (st) {
      if (st.state !== "free" || !stationOpen(S, st)) return;
      if (st.deck && st.deck.state === "waiting" && due(S, st.deck)) m.push({ kind: "start", st: st, p: st.deck });
      else { var p = best(S, st, function (q) { return !q.deckAt; }) || best(S, st); if (p) m.push({ kind: "call", st: st, p: p }); }
    });
    if (S.setup.onDeck) S.stations.forEach(function (st) {
      if (st.state !== "in" || st.deck || !stationOpen(S, st)) return;
      var p = best(S, st, function (q) { return !q.deckAt; }); if (p) m.push({ kind: "deck", st: st, p: p });
    });
    return m;
  }
  function doMove(S, mv) {
    if (!mv) return false;
    if (mv.kind === "checkout") { finish(S, mv.st); return true; }
    if (mv.kind === "start") { start(S, mv.st, mv.p, S.site.deckDelay != null ? S.site.deckDelay : 0.2); return true; }
    if (mv.kind === "call") { start(S, mv.st, mv.p, callDelay(S)); return true; }
    if (mv.kind === "deck") { mv.st.deck = mv.p; mv.p.deckAt = S.now; return true; }
    return false;
  }

  /* What the player can do for one waiting patient: call them to a free room, or put them on deck. */
  function movesFor(S, p) {
    var m = [];
    if (!p || p.state !== "waiting") return m;
    S.stations.forEach(function (st) {
      if (!stationOpen(S, st) || !canServe(S, st, p) || !due(S, p)) return;
      if (st.state === "free" && (!st.deck || st.deck === p)) m.push({ kind: st.deck === p ? "start" : "call", st: st, p: p });
      else if (S.setup.onDeck && st.state === "in" && !st.deck && !p.deckAt) m.push({ kind: "deck", st: st, p: p });
    });
    return m;
  }
  /* Tests that no room can do (used by the room editor). */
  function gaps(site, layout) {
    var caps = layoutOf(site, layout), out = [];
    Object.keys(site.types).forEach(function (t) { if (!site.stations.some(function (s) { return caps[s.id][t]; })) out.push(t); });
    return out;
  }
  /* The same site with a different set of rooms. Bookings stay with the original diary. */
  function withRooms(site, rooms) {
    var o = {}; Object.keys(site).forEach(function (k) { o[k] = site[k]; });
    o.diary = site.diary || site.stations; o.stations = rooms; return o;
  }

  function over(S) { // the day is over when everyone who came has been seen, after closing
    return S.now >= S.site.close && S.next >= S.pts.length && S.pts.every(function (p) { return p.state === "done" || p.state === "rebooked" || p.state === "noroom"; }) && S.stations.every(function (s) { return s.state !== "in" && s.state !== "done"; });
  }
  function run(S) { var guard = 0; while (!over(S) && guard++ < 6000) tick(S); return S; }

  /* ---------- the review's measures ---------- */
  function measure(S) {
    var site = S.site, b = [], w = [], e = [], d = [], all = [];
    S.pts.forEach(function (p) {
      if (p.state !== "done") return;
      var first = p.waits[0];
      all.push(p);
      var isDrop = site.types[p.steps[0]].dropoff;
      if (p.kind === "booked" && !p.lateWalkin) b.push(p);
      else if (p.kind === "emergency") e.push(first);
      else if (isDrop) d.push(first);
      else w.push(first);
      if (isDrop && p.kind === "booked") d.push(first);
    });
    var bAll = S.pts.filter(function (p) { return p.kind === "booked"; }), bShow = bAll.filter(function (p) { return p.state === "done" || p.state === "rebooked"; });
    var onTime = bShow.filter(function (p) { return p.state === "done" && p.firstCalled <= p.appt + 5; }).length;
    var lastEnd = Math.max.apply(null, all.map(function (p) { return p.doneAt; }).concat([site.close]));
    var open = site.close - site.open, staffed = S.stations.filter(function (s) { return !s.float; }).length;
    var busy = S.stations.reduce(function (a, s) { return a + (s.float ? 0 : s.busy); }, 0);
    var inBuilding = b.map(function (p) { return p.doneAt - p.arrive; });
    var reviewLate = null;
    return {
      patients: all.length, booked: bShow.length, onTime: onTime, rebooked: S.rebooked, noRoom: S.noRoom,
      walk: w, emerg: e, drop: d, inBuilding: inBuilding,
      timeInDept: all.map(function (p) { return p.doneAt - p.arrive; }), waitsAll: [].concat.apply([], all.map(function (p) { return p.waits; })),
      overtime: Math.max(0, lastEnd - site.close), busyShare: busy / (open * staffed), floatAt: S.floatAt,
      deskWait: all.map(function (p) { return p.deskWait || 0; })
    };
  }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
  function pct(a, q) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }

  /* Many days, same seeds for every set-up. Returns averaged measures. */
  function summarize(list) {
    var cat = function (k) { return [].concat.apply([], list.map(function (m) { return m[k]; })); };
    var booked = list.reduce(function (a, m) { return a + m.booked; }, 0), onTime = list.reduce(function (a, m) { return a + m.onTime; }, 0);
    var walk = cat("walk"), em = cat("emerg"), dr = cat("drop"), tid = cat("timeInDept");
    return {
      days: list.length,
      onTime: booked ? onTime / booked : 0,
      walkAvg: mean(walk), walkP90: pct(walk, 0.9), emergAvg: mean(em), dropAvg: mean(dr),
      inBuilding: mean(cat("inBuilding")), timeInDept: mean(tid), timeInDeptP90: pct(tid, 0.9), waitAvg: mean(cat("waitsAll")),
      deskWait: mean(cat("deskWait")),
      overtime: mean(list.map(function (m) { return m.overtime; })), busy: mean(list.map(function (m) { return m.busyShare; })),
      patients: mean(list.map(function (m) { return m.patients; })), noRoom: mean(list.map(function (m) { return m.noRoom || 0; })), rebooked: mean(list.map(function (m) { return m.rebooked; })),
      floatDays: list.filter(function (m) { return m.floatAt != null; }).length
    };
  }
  function runDays(site, setup, dayType, n, from) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(measure(run(day(site, setup, dayType, (from || 1) + i))));
    return summarize(out);
  }

  var api = { DAYS: DAYS, day: day, tick: tick, run: run, over: over, measure: measure, summarize: summarize, runDays: runDays, moves: moves, movesFor: movesFor, doMove: doMove, gaps: gaps, withRooms: withRooms, canServe: canServe, finish: finish, stationOpen: stationOpen, byId: byId, prio: prio, typeNow: typeNow, mean: mean, pct: pct };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SlotIQLabSim = api;
})(this);
