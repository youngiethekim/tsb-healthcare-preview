/* Slot IQ Visit Pass: operational event core (simulator preview).
 *
 * One append-only log of operational events. Everything on every screen
 * (queues, the patient's itinerary, exceptions, leadership metrics) is derived
 * from this log, so the views cannot disagree with each other.
 *
 *   ingest(log, event)        append one event: duplicate ids/idempotency keys are dropped
 *   derive(facility, log)     the current state, rebuilt from the log (corrections applied)
 *   can(state, action, ctx)   may this role do this now? { ok, why }
 *   actions(state, action...) the events an action produces (one action may emit two events)
 *   metrics(state)            counts and timings, with sample sizes, from the same events
 *
 * Arrival, registration, clinical readiness and service are separate states:
 * a scan never verifies registration, and nothing here makes a clinical decision.
 * Synthetic data only. No DOM; runs in Node (tests/sim-events.js).
 */
(function (root) {
  "use strict";
  var SCHEMA = 1;

  /* ---------- the lifecycle of one appointment in its department ---------- */
  var PHASES = ["expected", "at_facility", "arrived", "registered", "waiting", "called", "ready", "in_service", "completed"];
  var PHASE_LABEL = {
    expected: "Expected", at_facility: "In the building", arrived: "Arrived · registration pending", registered: "Registered",
    waiting: "Waiting", called: "Called", ready: "Ready", in_service: "In service", completed: "Completed"
  };
  var ROLE_LABEL = {
    patient: "Patient (pass)", kiosk: "Kiosk", reception: "Reception", technician: "Technician", coordinator: "Coordinator",
    manager: "Manager", leadership: "Leadership", system: "Slot IQ (simulated rules)", scheduler: "Scheduling system (simulated)",
    clinical: "Authorized clinician (scripted)", sim: "Simulator"
  };

  /* ---------- small helpers ---------- */
  function byTime(a, b) { return a.t - b.t || a.seq - b.seq; }
  function median(a) { return pct(a, 0.5); }
  function pct(a, q) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); var i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); }
  function hhmm(t) { var h = Math.floor(t / 60), m = Math.floor(t % 60); return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m; }

  /* ---------- the log ---------- */
  function newLog() { return { events: [], ids: {}, keys: {}, seq: 0, dropped: 0 }; }
  /* Append one event. Returns the stored event, or null if it was a duplicate. */
  function ingest(log, ev) {
    if (ev.id && log.ids[ev.id]) { log.dropped++; return null; }
    if (ev.key && log.keys[ev.key]) { log.dropped++; return null; }
    var e = {};
    Object.keys(ev).forEach(function (k) { e[k] = ev[k]; });
    e.seq = ++log.seq;
    e.id = e.id || "ev-" + ("00000" + e.seq).slice(-5);
    e.schema = SCHEMA;
    if (e.ingestedAt == null) e.ingestedAt = e.t;
    e.verification = e.verification || "verified";
    log.ids[e.id] = 1; if (e.key) log.keys[e.key] = 1;
    log.events.push(e);
    return e;
  }

  /* ---------- state, rebuilt from the log ---------- */
  function derive(F, log, now) {
    var voided = {};
    log.events.forEach(function (e) { if (e.type === "event.corrected") voided[e.data.target] = e.id; });
    var S = {
      facility: F, now: now == null ? (log.events.length ? log.events[log.events.length - 1].t : 0) : now,
      patients: {}, visits: {}, appts: {}, stations: {}, depts: {}, exceptions: {}, notes: [], waitlist: {}, offers: {},
      notifications: [], interface: { up: true, since: 0, lastSync: 0, pending: 0 }, voided: voided, events: []
    };
    F.departments.forEach(function (d) {
      S.depts[d.id] = { id: d.id, delayUntil: 0, delayReason: "" };
      d.stations.forEach(function (st) { S.stations[st.id] = { id: st.id, dept: d.id, name: st.name, open: !!st.open, staff: st.open ? st.staff || null : null, appt: null, away: false }; });
    });
    var list = log.events.filter(function (e) { return !voided[e.id]; }).sort(byTime);
    list.forEach(function (e) { apply(S, e); S.events.push(e); });
    risk(S);
    return S;
  }

  function newAppt(S, d) {
    var a = {
      id: d.id, visit: d.visit, patient: d.patient, dept: d.dept, service: d.service, time: d.time, original: d.time, sourceId: d.sourceId || null,
      status: "scheduled", phase: "expected", walkin: !!d.walkin, needs: d.needs || null, risk: null, proposal: null,
      ts: {}, station: null, by: {}, priority: false
    };
    S.appts[a.id] = a;
    var v = S.visits[d.visit]; if (v && v.appts.indexOf(a.id) < 0) { v.appts.push(a.id); v.appts.sort(function (x, y) { return S.appts[x].time - S.appts[y].time; }); }
    return a;
  }
  function stamp(a, phase, e) { a.phase = phase; a.ts[phase] = e.t; a.by[phase] = e.actor; }

  function apply(S, e) {
    var d = e.data || {}, a = e.appt ? S.appts[e.appt] : null;
    switch (e.type) {
      case "patient.registered_synthetic": S.patients[d.id] = { id: d.id, alias: d.alias, ref: d.ref, phone: d.phone !== false, needs: d.needs || "", lang: d.lang || "English" }; break;
      case "visit.created": S.visits[d.id] = { id: d.id, patient: d.patient, appts: [], pass: null, printed: false, completed: null, correlation: d.correlation }; break;
      case "appointment.confirmed": newAppt(S, d); break;
      case "pass.issued": if (S.visits[e.visit]) S.visits[e.visit].pass = { token: d.token, at: e.t }; break;
      case "pass.printed": if (S.visits[e.visit]) S.visits[e.visit].printed = true; break;
      case "facility.arrived":
        visitAppts(S, e.visit).forEach(function (x) { if (x.phase === "expected" && x.status === "scheduled") stamp(x, "at_facility", e); x.ts.facility = x.ts.facility || e.t; });
        closeEx(S, function (x) { return x.kind === "late" && x.visit === e.visit; }, e);
        break;
      case "department.arrived": if (a) { if (!a.ts.facility) a.ts.facility = e.t; stamp(a, "arrived", e); a.arrivalVerification = e.verification; } break;
      case "registration.verified": if (a) stamp(a, "registered", e); break;
      case "queue.joined": if (a) stamp(a, "waiting", e); break;
      case "queue.called": if (a) { stamp(a, "called", e); a.station = d.station; var st = S.stations[d.station]; if (st) st.appt = a.id; } break;
      case "readiness.confirmed": if (a) stamp(a, "ready", e); break;
      case "readiness.pending": if (a) { a.readinessPending = d.reason; openEx(S, e, "readiness", a, d.reason || "Readiness pending"); } break;
      case "service.started": if (a) stamp(a, "in_service", e); break;
      case "service.completed":
        if (a) { stamp(a, "completed", e); a.status = "completed"; var s2 = S.stations[a.station]; if (s2 && s2.appt === a.id) s2.appt = null; }
        break;
      case "queue.returned": if (a) { var s3 = S.stations[a.station]; if (s3 && s3.appt === a.id) s3.appt = null; a.station = null; a.phase = "waiting"; } break;
      case "visit.completed": if (S.visits[e.visit]) S.visits[e.visit].completed = e.t; break;
      case "appointment.at_risk": if (a && !a.risk) { a.risk = { at: e.t, reason: d.reason, predicted: d.predicted }; openEx(S, e, "at_risk", a, d.reason); } break;
      case "appointment.proposed": if (a) a.proposal = { time: d.time, at: e.t, by: e.actor, reason: d.reason || "" }; break;
      case "appointment.updated":
        if (a) { a.time = d.time; a.proposal = null; if (a.risk) { a.risk.resolved = e.t; closeEx(S, function (x) { return x.kind === "at_risk" && x.appt === a.id; }, e); } var v = S.visits[a.visit]; if (v) v.appts.sort(function (x, y) { return S.appts[x].time - S.appts[y].time; }); }
        break;
      case "appointment.cancelled": if (a) { a.status = "cancelled"; a.cancelReason = d.reason; a.slotFreed = e.t; closeEx(S, function (x) { return x.appt === a.id; }, e); } break;
      case "appointment.no_show_verified": if (a) { a.status = "no_show"; closeEx(S, function (x) { return x.appt === a.id; }, e); } break;
      case "exception.raised": openEx(S, e, d.kind, a, d.reason, d); break;
      case "exception.resolved": if (S.exceptions[d.exception]) { S.exceptions[d.exception].resolved = e.t; S.exceptions[d.exception].resolution = d.resolution || ""; } break;
      case "notification.sent": if (a && d.kind === "reminder") a.reminded = e.t; S.notifications.push({ t: e.t, visit: e.visit, appt: e.appt, kind: d.kind, text: d.text, channel: d.channel || "sms (simulated)" }); break;
      case "patient.responded": if (a) a.response = { answer: d.answer, at: e.t }; S.notes.push({ t: e.t, appt: e.appt, text: d.answer }); break;
      case "waitlist.added": S.waitlist[d.id] = { id: d.id, patient: d.patient, dept: d.dept, service: d.service, eligible: d.eligible, why: d.why || "", status: "waiting" }; break;
      case "waitlist.offered": S.offers[d.offer] = { id: d.offer, entry: d.entry, slotOf: e.appt, time: d.time, status: "offered", at: e.t }; if (S.waitlist[d.entry]) S.waitlist[d.entry].status = "offered"; break;
      case "waitlist.accepted": if (S.offers[d.offer]) { S.offers[d.offer].status = "accepted"; S.offers[d.offer].acceptedAt = e.t; } break;
      case "waitlist.booked": if (S.offers[d.offer]) S.offers[d.offer].status = "booked"; if (S.waitlist[d.entry]) S.waitlist[d.entry].status = "booked"; break;
      case "station.opened": var o = S.stations[d.station]; if (o) { o.open = true; o.staff = d.staff || o.staff || "Synthetic staff"; } break;
      case "station.closed": var c = S.stations[d.station]; if (c) { c.open = false; c.staff = null; } break;
      case "station.away": var w = S.stations[d.station]; if (w) w.away = !!d.away; break;
      case "department.delay": var dd = S.depts[e.dept]; if (dd) { dd.delayUntil = e.t + d.minutes; dd.delayReason = d.reason; } break;
      case "interface.down": S.interface.up = false; S.interface.since = e.t; break;
      case "interface.up": S.interface.up = true; S.interface.since = e.t; S.interface.lastSync = e.t; break;
      case "assistance.requested": openEx(S, e, "assist", a, d.reason || "Patient asked for help"); break;
      case "priority.set": if (a) a.priority = !!d.on; break;
    }
  }
  function visitAppts(S, v) { return (S.visits[v] ? S.visits[v].appts : []).map(function (id) { return S.appts[id]; }); }
  function openEx(S, e, kind, a, reason, d) {
    var id = "ex-" + e.id;
    S.exceptions[id] = { id: id, kind: kind, appt: a ? a.id : (d && d.appt) || null, visit: a ? a.visit : e.visit, dept: a ? a.dept : e.dept, reason: reason, at: e.t, by: e.actor, resolved: null };
  }
  function closeEx(S, f, e) { Object.keys(S.exceptions).forEach(function (k) { var x = S.exceptions[k]; if (!x.resolved && f(x)) { x.resolved = e.t; x.resolution = e.type; } }); }

  /* Downstream risk shown live (the alert itself is an event raised by the simulator's rules). */
  function risk(S) {
    Object.keys(S.visits).forEach(function (vid) {
      var A = visitAppts(S, vid).filter(function (a) { return a.status === "scheduled"; });
      for (var i = 0; i + 1 < A.length; i++) A[i + 1].predictedReady = predictEnd(S, A[i]) + (S.facility.travelMinutes || 5);
    });
  }
  /* When will this appointment's service likely end? Illustrative: queue ahead x typical length / open stations. */
  function predictEnd(S, a) {
    var F = S.facility, dept = deptOf(F, a.dept), dur = (dept.services[a.service] || {}).dur || 10, now = S.now;
    if (a.phase === "completed") return a.ts.completed;
    if (a.phase === "in_service") return Math.max(now, a.ts.in_service + dur);
    var open = stationsOf(S, a.dept).filter(function (s) { return s.open; }).length || 1;
    var ahead = queueOf(S, a.dept).filter(function (x) { return x !== a && x.phase !== "expected" && x.phase !== "at_facility" && rank(S, x) < rank(S, a); }).length;
    var start = Math.max(now, a.time, S.depts[a.dept].delayUntil || 0);
    return start + Math.ceil(ahead / open) * dur + dur;
  }

  /* ---------- queue policy: staff priority first, then booked by appointment time, then walk-ins by arrival ---------- */
  function rank(S, a) { return (a.priority ? 0 : 1) * 1e7 + (a.walkin ? 1 : 0) * 1e6 + (a.walkin ? (a.ts.waiting || a.ts.arrived || 0) : a.time) * 10; }
  function queueOf(S, dept) { return Object.keys(S.appts).map(function (k) { return S.appts[k]; }).filter(function (a) { return a.dept === dept && (a.status === "scheduled" || a.status === "completed"); }); }
  function stationsOf(S, dept) { return Object.keys(S.stations).map(function (k) { return S.stations[k]; }).filter(function (s) { return s.dept === dept; }); }
  function deptOf(F, id) { for (var i = 0; i < F.departments.length; i++) if (F.departments[i].id === id) return F.departments[i]; return null; }
  function nextEligible(S, dept) {
    var w = queueOf(S, dept).filter(function (a) { return a.phase === "waiting" && !a.readinessBlocked; }).sort(function (x, y) { return rank(S, x) - rank(S, y); });
    return w[0] || null;
  }
  function freeStation(S, dept) { return stationsOf(S, dept).filter(function (s) { return s.open && !s.appt && !s.away; })[0] || null; }

  /* ---------- permissions and transitions ---------- */
  /* Who may do what. A demo role switch is not authentication: production needs server-side authorization. */
  var ACTIONS = {
    arrive_facility:  { roles: ["patient", "kiosk", "reception"], label: "Confirm arrival in the building" },
    arrive_dept:      { roles: ["patient", "kiosk", "reception"], label: "Arrive at the department" },
    assisted_arrival: { roles: ["reception"], label: "Record assisted arrival" },
    verify:           { roles: ["reception"], label: "Verify registration and add to queue" },
    call_next:        { roles: ["technician"], label: "Call next eligible patient" },
    call:             { roles: ["technician"], label: "Call this patient" },
    ready:            { roles: ["technician"], label: "Confirm readiness" },
    start:            { roles: ["technician"], label: "Start service" },
    complete:         { roles: ["technician"], label: "Complete service" },
    return_queue:     { roles: ["technician"], label: "Return to queue (not here)" },
    priority:         { roles: ["technician", "reception"], label: "Staff priority", confirm: true },
    print:            { roles: ["reception"], label: "Print pass and directions" },
    assist:           { roles: ["patient", "kiosk"], label: "Ask for help" },
    resolve:          { roles: ["reception", "coordinator", "manager"], label: "Resolve" },
    remind:           { roles: ["reception", "coordinator"], label: "Send reminder" },
    propose:          { roles: ["coordinator"], label: "Propose new time" },
    confirm_change:   { roles: ["scheduler"], label: "Authorized scheduling confirmation (simulated)" },
    release:          { roles: ["coordinator"], label: "Release slot (patient cannot attend)", confirm: true },
    no_show:          { roles: ["reception", "coordinator"], label: "Verify no-show", confirm: true },
    offer:            { roles: ["coordinator"], label: "Offer slot to waitlist" },
    book_offer:       { roles: ["scheduler"], label: "Confirm booking in scheduling system (simulated)" },
    open_station:     { roles: ["manager"], label: "Open station" },
    close_station:    { roles: ["manager"], label: "Close station" },
    correct:          { roles: ["reception", "technician", "coordinator", "manager"], label: "Correct an event", confirm: true }
  };

  function can(S, action, c) {
    c = c || {};
    var A = ACTIONS[action]; if (!A) return no("Unknown action");
    if (A.roles.indexOf(c.role) < 0) return no(ROLE_LABEL[c.role] + " can't do this. " + A.label + " is for " + A.roles.map(function (r) { return ROLE_LABEL[r]; }).join(" or ") + ".");
    var a = c.appt ? S.appts[c.appt] : null, dept = a ? deptOf(S.facility, a.dept) : c.dept ? deptOf(S.facility, c.dept) : null;
    if (a && (a.status === "cancelled" || a.status === "no_show") && ["resolve", "correct", "offer"].indexOf(action) < 0) return no("This appointment is " + a.status.replace("_", "-") + ".");
    var P = a ? PHASES.indexOf(a.phase) : -1;
    switch (action) {
      case "arrive_facility": var v = S.visits[c.visit]; if (!v) return no("No visit"); if (visitAppts(S, c.visit).every(function (x) { return x.phase !== "expected"; })) return no("Already arrived."); return yes();
      case "arrive_dept": if (!a) return no("Pick an appointment"); if (P >= 2) return no("Already arrived at " + dept.name + "."); if (c.role === "patient" && !(S.patients[a.patient] || {}).phone) return no("This patient has no smartphone: reception records the arrival."); return yes();
      case "assisted_arrival": if (!a) return no("Pick an appointment"); if (P >= 2) return no("Already arrived."); return yes();
      case "verify": if (!a) return no("Pick an appointment"); if (P < 2) return no("Registration comes after the patient arrives at the department. A pass tap alone doesn't verify registration."); if (P >= 3) return no("Already registered."); return yes();
      case "call_next": if (!dept) return no("Pick a department"); if (S.depts[dept.id].delayUntil > S.now) return no(dept.name + " is paused: " + S.depts[dept.id].delayReason + " until " + hhmm(S.depts[dept.id].delayUntil) + "."); var st = c.station ? S.stations[c.station] : freeStation(S, dept.id); if (!st || !st.open) return no("No open station free in " + dept.name + "."); if (st.appt) return no(st.name + " already has a patient."); if (!nextEligible(S, dept.id)) return no("Nobody is waiting and registered."); return yes();
      case "call": if (!a) return no("Pick an appointment"); if (a.phase !== "waiting") return no("Only waiting, registered patients can be called (now: " + PHASE_LABEL[a.phase] + ")."); if (S.depts[a.dept].delayUntil > S.now) return no("Department paused until " + hhmm(S.depts[a.dept].delayUntil) + "."); var fs = c.station ? S.stations[c.station] : freeStation(S, a.dept); if (!fs || fs.appt || !fs.open) return no("No free open station."); return yes();
      case "ready": if (!a) return no("Pick an appointment"); if (a.phase !== "called") return no("Readiness is confirmed after the patient is called."); if (a.readinessPending) return no("Readiness is pending: " + a.readinessPending + ". Only the authorized role can clear it."); return yes();
      case "start": if (!a) return no("Pick an appointment"); if (dept.gates.readiness ? a.phase !== "ready" : a.phase !== "called" && a.phase !== "ready") return no(dept.gates.readiness ? "Confirm readiness first." : "Call the patient first."); if (S.depts[a.dept].delayUntil > S.now) return no("Department paused until " + hhmm(S.depts[a.dept].delayUntil) + "."); return yes();
      case "complete": if (!a) return no("Pick an appointment"); if (a.phase !== "in_service") return no("Start the service first."); return yes();
      case "return_queue": if (!a || (a.phase !== "called" && a.phase !== "ready")) return no("Only a called patient can go back to the queue."); return yes();
      case "priority": if (!a || P >= 5) return no("Priority applies to patients still waiting."); return yes();
      case "print": if (!S.visits[c.visit]) return no("No visit"); return yes();
      case "assist": return yes();
      case "resolve": var x = S.exceptions[c.exception]; if (!x || x.resolved) return no("Nothing to resolve."); if (x.kind === "at_risk") return no("Resolve a risk by an approved schedule change, not by dismissing it."); if (x.kind === "late") return no("A late arrival is resolved by the patient arriving, a released slot or a verified no-show."); if (x.kind === "readiness") return no("Readiness is cleared only by the authorized role."); return yes();
      case "remind": if (!a) return no("Pick an appointment"); if (P > 0) return no("The patient has already arrived."); return yes();
      case "propose": if (!a) return no("Pick an appointment"); if (a.status !== "scheduled" || P >= 5) return no("Only an upcoming appointment can be moved."); if (!c.time) return no("Choose a time"); if (c.time <= S.now) return no("Choose a time in the future."); return yes();
      case "confirm_change": if (!a || !a.proposal) return no("Nothing has been proposed."); return yes();
      case "release": if (!a) return no("Pick an appointment"); if (P > 0) return no("The patient is here."); if (!a.response || a.response.answer !== "cannot attend") return no("Release needs the patient's answer or a staff decision after review. A missing scan alone is not enough."); return yes();
      case "no_show": if (!a) return no("Pick an appointment"); if (P > 0) return no("The patient is here."); if (S.now < a.time + (S.facility.noShowAfter || 30)) return no("Too early: review starts " + (S.facility.noShowAfter || 30) + " min after the appointment."); if (!a.reminded) return no("Send a reminder and wait for a reply before verifying a no-show."); return yes();
      case "offer": if (!a || a.status !== "cancelled") return no("Only a released slot can be offered."); var en = S.waitlist[c.entry]; if (!en) return no("Pick a waitlist entry."); if (!en.eligible) return no("Not eligible: " + en.why + ". Eligibility is set by authorized staff."); if (en.status !== "waiting") return no("Already offered."); if (Object.keys(S.offers).some(function (k) { var o = S.offers[k]; return o.slotOf === a.id && (o.status === "offered" || o.status === "accepted" || o.status === "booked"); })) return no("This slot is already offered. One offer at a time prevents double booking."); return yes();
      case "book_offer": var of = S.offers[c.offer]; if (!of || of.status !== "accepted") return no("The patient hasn't accepted yet."); return yes();
      case "open_station": var so = S.stations[c.station]; if (!so || so.open) return no("Already open."); return yes();
      case "close_station": var sc = S.stations[c.station]; if (!sc || !sc.open) return no("Already closed."); if (sc.appt) return no("Finish or return the current patient first."); return yes();
      case "correct": if (!c.target) return no("Pick the event to correct"); if (!c.reason) return no("A reason is required."); return yes();
    }
    return yes();
    function yes() { return { ok: true }; }
    function no(why) { return { ok: false, why: why }; }
  }

  /* The events an action produces. Each carries who did it, from where, and how verified. */
  function eventsFor(S, action, c) {
    var a = c.appt ? S.appts[c.appt] : null, t = S.now, F = S.facility;
    var actor = { role: c.role, id: c.actorId || ROLE_LABEL[c.role] }, src = c.source || ({ patient: "patient pass", kiosk: "kiosk", scheduler: "scheduling system (mock adapter)", system: "Slot IQ rules (simulated)", clinical: "clinical system (scripted)" }[c.role] || "staff console");
    function ev(type, extra) {
      var visit = extra && extra.visit || (a ? a.visit : c.visit), v = S.visits[visit];
      var out = { type: type, t: t, tenant: F.tenant, facility: F.id, dept: a ? a.dept : c.dept || null, visit: visit || null, appt: a ? a.id : null,
        patientRef: v ? (S.patients[v.patient] || {}).ref : null, actor: actor, source: src, correlation: v ? v.correlation : null, verification: "verified", data: {} };
      if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
      return out;
    }
    switch (action) {
      case "arrive_facility": return [ev("facility.arrived", { visit: c.visit, verification: c.role === "patient" ? "unverified" : "verified", data: { method: c.role === "patient" ? "pass: I'm here (self-reported)" : c.role === "kiosk" ? "kiosk scan" : "front desk" } })];
      case "arrive_dept": return [ev("department.arrived", { verification: c.role === "patient" ? "unverified" : "verified", data: { method: c.role === "kiosk" ? "department kiosk scan" : c.role === "patient" ? "pass: scanned department QR" : "reception" } })];
      case "assisted_arrival": var out = []; if (a.phase === "expected") out.push(ev("facility.arrived", { data: { method: "assisted at reception" } })); out.push(ev("department.arrived", { data: { method: "assisted at reception" } })); return out;
      case "verify": return [ev("registration.verified", { data: { method: "clerk verified identity and requisition (simulated)" } }), ev("queue.joined", { data: { policy: deptOf(F, a.dept).queuePolicy } })];
      case "call_next": var st = c.station ? S.stations[c.station] : freeStation(S, c.dept), n = nextEligible(S, c.dept); a = n; return [ev("queue.called", { data: { station: st.id, stationName: st.name } })];
      case "call": var fs = c.station ? S.stations[c.station] : freeStation(S, a.dept); return [ev("queue.called", { data: { station: fs.id, stationName: fs.name } })];
      case "ready": return [ev("readiness.confirmed", { data: { check: deptOf(F, a.dept).readinessLabel } })];
      case "start": return [ev("service.started", { data: { station: a.station } })];
      case "complete":
        var list = [ev("service.completed", { data: { station: a.station } })];
        var rest = visitAppts(S, a.visit).filter(function (x) { return x.id !== a.id && x.status === "scheduled"; });
        if (!rest.length) list.push(ev("visit.completed", { appt: null }));
        return list;
      case "return_queue": return [ev("queue.returned", { data: { reason: c.reason || "Patient not at station" } })];
      case "priority": return [ev("priority.set", { data: { on: !a.priority, reason: c.reason || "Staff decision" } })];
      case "print": return [ev("pass.printed", { visit: c.visit, data: { contents: "itinerary, directions, ticket number; no clinical details" } })];
      case "assist": return [ev("assistance.requested", { visit: c.visit, data: { reason: c.reason || "Patient asked for help" } })];
      case "resolve": return [ev("exception.resolved", { data: { exception: c.exception, resolution: c.resolution || "Resolved by staff" } })];
      case "remind": return [ev("notification.sent", { data: { kind: "reminder", text: "Reminder: your appointment was at " + hhmm(a.time) + ". Reply: on my way / cannot attend.", channel: "sms (simulated, generic wording)" } })];
      case "propose": return [ev("appointment.proposed", { data: { time: c.time, reason: c.reason || "Upstream delay" } })];
      case "confirm_change": return [ev("appointment.updated", { data: { time: a.proposal.time, from: a.time } }), ev("notification.sent", { data: { kind: "itinerary", text: "Your " + deptOf(F, a.dept).short + " appointment is now " + hhmm(a.proposal.time) + ".", channel: "pass + sms (simulated)" } })];
      case "release": return [ev("appointment.cancelled", { data: { reason: c.reason || "Patient replied: cannot attend" } })];
      case "no_show": return [ev("appointment.no_show_verified", { data: { reason: c.reason || "No arrival, reminder unanswered, staff review" } })];
      case "offer": var en = S.waitlist[c.entry]; var ot = c.time || Math.ceil((S.now + 30) / 5) * 5; // freed capacity offered for later today, allowing travel time
        return [ev("waitlist.offered", { data: { offer: "of-" + a.id + "-" + c.entry, entry: c.entry, time: ot, patient: en.patient } })];
      case "book_offer": var of = S.offers[c.offer], en2 = S.waitlist[of.entry], slot = S.appts[of.slotOf];
        return [ev("waitlist.booked", { data: { offer: of.id, entry: of.entry } }),
          ev("appointment.confirmed", { appt: null, visit: "v-" + en2.patient, data: { id: "ap-" + of.id, visit: "v-" + en2.patient, patient: en2.patient, dept: slot.dept, service: en2.service || slot.service, time: of.time, sourceId: "SIM-SCHED-" + of.id.toUpperCase() } })];
      case "open_station": return [ev("station.opened", { dept: S.stations[c.station].dept, data: { station: c.station, staff: c.staff || "Synthetic staff" } })];
      case "close_station": return [ev("station.closed", { dept: S.stations[c.station].dept, data: { station: c.station } })];
      case "correct": return [ev("event.corrected", { data: { target: c.target, reason: c.reason } })];
    }
    return [];
  }
  /* Validate, then return the events to ingest (or the reason it isn't allowed). */
  function act(S, action, c) {
    var r = can(S, action, c);
    if (!r.ok) return { ok: false, why: r.why, events: [] };
    return { ok: true, events: eventsFor(S, action, c) };
  }

  /* ---------- metrics, all derived from events ---------- */
  function metrics(S, dept) {
    var A = Object.keys(S.appts).map(function (k) { return S.appts[k]; }).filter(function (a) { return !dept || a.dept === dept; });
    var arrived = A.filter(function (a) { return a.ts.arrived != null; }), waits = [], serv = [], regs = [];
    A.forEach(function (a) {
      if (a.ts.waiting != null && a.ts.called != null) waits.push(a.ts.called - a.ts.waiting);
      if (a.ts.in_service != null && a.ts.completed != null) serv.push(a.ts.completed - a.ts.in_service);
      if (a.ts.arrived != null && a.ts.registered != null) regs.push(a.ts.registered - a.ts.arrived);
    });
    var waiting = A.filter(function (a) { return a.phase === "waiting" && a.status === "scheduled"; });
    var oldest = waiting.reduce(function (m, a) { return Math.max(m, S.now - a.ts.waiting); }, 0);
    var completed = A.filter(function (a) { return a.phase === "completed"; });
    // data completeness: completed appointments with every expected timestamp present
    var complete = completed.filter(function (a) { return a.ts.arrived != null && a.ts.called != null && a.ts.in_service != null; }).length;
    var visits = Object.keys(S.visits).map(function (k) { return S.visits[k]; });
    var vd = visits.filter(function (v) { return v.completed != null; }).map(function (v) { var f = visitAppts(S, v.id).map(function (a) { return a.ts.facility; }).filter(function (x) { return x != null; }); return f.length ? v.completed - Math.min.apply(null, f) : null; }).filter(function (x) { return x != null; });
    var exc = Object.keys(S.exceptions).map(function (k) { return S.exceptions[k]; }).filter(function (x) { return !dept || x.dept === dept; });
    var digital = arrived.filter(function (a) { var m = (a.by.arrived || {}).role; return m === "patient" || m === "kiosk"; }).length;
    return {
      scheduled: A.filter(function (a) { return a.status !== "cancelled"; }).length,
      arrived: arrived.length, waiting: waiting.length,
      inService: A.filter(function (a) { return a.phase === "in_service"; }).length,
      called: A.filter(function (a) { return a.phase === "called" || a.phase === "ready"; }).length,
      pendingReg: A.filter(function (a) { return a.phase === "arrived" && a.status === "scheduled"; }).length,
      completed: completed.length,
      cancelled: A.filter(function (a) { return a.status === "cancelled"; }).length,
      noShows: A.filter(function (a) { return a.status === "no_show"; }).length,
      atRisk: A.filter(function (a) { return a.risk && !a.risk.resolved; }).length,
      medianWait: median(waits), p90Wait: pct(waits, 0.9), waitN: waits.length,
      medianService: median(serv), serviceN: serv.length, medianReg: median(regs), regN: regs.length,
      oldestWait: oldest,
      visitsCompleted: vd.length, medianVisit: median(vd),
      openExceptions: exc.filter(function (x) { return !x.resolved; }).length,
      completeness: completed.length ? complete / completed.length : null,
      digitalShare: arrived.length ? digital / arrived.length : null,
      recovered: Object.keys(S.offers).filter(function (k) { return S.offers[k].status === "booked"; }).length,
      duplicatesDropped: 0
    };
  }

  /* Illustrative wait estimate for the next walk-in: people ahead / open stations x typical length. Not a validated staffing model. */
  function estimateWait(S, dept, extraStations) {
    var d = deptOf(S.facility, dept), dur = Object.keys(d.services).map(function (k) { return d.services[k].dur; })[0] || 8;
    var open = stationsOf(S, dept).filter(function (s) { return s.open; }).length + (extraStations || 0);
    var ahead = queueOf(S, dept).filter(function (a) { return a.status === "scheduled" && ["arrived", "registered", "waiting", "called", "ready"].indexOf(a.phase) >= 0; }).length;
    if (!open) return null;
    return Math.round(ahead / open * dur + Math.max(0, (S.depts[dept].delayUntil || 0) - S.now));
  }

  var api = {
    SCHEMA: SCHEMA, PHASES: PHASES, PHASE_LABEL: PHASE_LABEL, ROLE_LABEL: ROLE_LABEL, ACTIONS: ACTIONS,
    newLog: newLog, ingest: ingest, derive: derive, can: can, act: act, eventsFor: eventsFor, metrics: metrics,
    nextEligible: nextEligible, freeStation: freeStation, stationsOf: stationsOf, queueOf: queueOf, deptOf: deptOf, rank: rank,
    predictEnd: predictEnd, estimateWait: estimateWait, visitAppts: visitAppts, hhmm: hhmm, median: median, pct: pct
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SlotIQEvents = api;
})(this);
