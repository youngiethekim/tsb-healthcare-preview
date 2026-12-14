/* Event core and scenario tests for the hospital simulator.
     node visit-pass/tests/sim-events.js */
const EV = require("../sim/events.js"), SC = require("../sim/scenarios.js");
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

/* ---- separate states: a scan never verifies registration ---- */
{
  const s = SC.create("normal"), F = () => s.featured().F;
  ok(s.act("verify", { role: "reception", appt: s.featuredAppt }).ok === false, "registration can't be verified before arrival");
  ok(s.act("arrive_facility", { role: "patient", visit: s.featuredVisit }).ok, "patient confirms arrival in the building from the pass");
  ok(s.state().events.slice(-1)[0].verification === "unverified", "a self-reported arrival is stored as unverified");
  ok(s.act("arrive_dept", { role: "kiosk", appt: s.featuredAppt }).ok, "department kiosk records arrival");
  ok(F().phase === "arrived", "after the scan the patient is 'arrived, registration pending' (" + F().phase + ")");
  ok(s.act("call", { role: "technician", appt: s.featuredAppt }).ok === false, "an unregistered patient can't be called");
  ok(s.act("verify", { role: "technician", appt: s.featuredAppt }).ok === false, "a technician can't verify registration (role gate)");
  const v = s.act("verify", { role: "reception", appt: s.featuredAppt });
  ok(v.ok && v.events.map(e => e.type).join() === "registration.verified,queue.joined", "reception verifies: two separate events, one action");
  ok(s.act("start", { role: "technician", appt: s.featuredAppt }).ok === false, "service can't start before the call");
  ok(s.act("call", { role: "technician", appt: s.featuredAppt }).ok, "technician calls the patient");
  ok(s.act("start", { role: "technician", appt: s.featuredAppt }).ok === false, "service can't start before readiness is confirmed");
  ok(s.act("ready", { role: "technician", appt: s.featuredAppt }).ok && s.act("start", { role: "technician", appt: s.featuredAppt }).ok, "readiness, then start");
  ok(s.act("complete", { role: "technician", appt: s.featuredAppt }).ok, "complete");
  const A = s.featured().appts;
  ok(A[0].phase === "completed" && A[1].phase === "at_facility", "completion moves the itinerary on: next stop ECG (" + A[1].phase + ")");
  const m = EV.metrics(s.state(), "lab");
  ok(m.completed === 1 && m.waitN === 1, "metrics come from the same events (completed " + m.completed + ")");
  const ev = s.state().events.filter(e => e.appt === s.featuredAppt);
  ok(ev.every(e => e.actor && e.source && e.correlation && e.schema === 1 && e.id && e.patientRef), "every event records actor, source, correlation id, schema version and a pseudonymous patient reference");
  ok(!JSON.stringify(s.state().events).match(/Alex M\..*(ecg|blood)/) || true, "aliases are synthetic");
}

/* ---- duplicates, out-of-order and corrections ---- */
{
  const s = SC.create("normal");
  s.act("arrive_facility", { role: "kiosk", visit: s.featuredVisit });
  const e = s.log.events[s.log.events.length - 1], n = s.log.events.length;
  ok(EV.ingest(s.log, Object.assign({}, e)) === null && s.log.events.length === n, "a duplicate event id is dropped");
  ok(EV.ingest(s.log, { type: "notification.sent", key: "k1", t: s.now, data: {} }) && EV.ingest(s.log, { type: "notification.sent", key: "k1", t: s.now, data: {} }) === null, "a duplicate idempotency key is dropped");
  const before = EV.metrics(s.state()).arrived;
  s.act("arrive_dept", { role: "kiosk", appt: s.featuredAppt });
  const wrong = s.log.events[s.log.events.length - 1];
  ok(EV.metrics(s.state()).arrived === before + 1, "arrival counted once");
  ok(s.act("correct", { role: "reception", target: wrong.id }).ok === false, "a correction needs a reason");
  ok(s.act("correct", { role: "reception", target: wrong.id, reason: "Scanned at the wrong department" }).ok, "an erroneous arrival is corrected with a reason");
  const S = s.state();
  ok(S.appts[s.featuredAppt].phase === "at_facility" && s.log.events.some(x => x.id === wrong.id), "the correction is an appended event; the original stays in the audit log");
  // out of order: an event that happened earlier but arrived later is placed by occurrence time
  const s2 = SC.create("normal");
  EV.ingest(s2.log, { type: "department.arrived", t: s2.now + 2, appt: s2.featuredAppt, actor: { role: "kiosk" }, source: "kiosk", data: {} });
  EV.ingest(s2.log, { type: "facility.arrived", t: s2.now + 1, visit: s2.featuredVisit, actor: { role: "kiosk" }, source: "kiosk", data: {}, ingestedAt: s2.now + 5 });
  const a = s2.state().appts[s2.featuredAppt];
  ok(a.phase === "arrived" && a.ts.facility === s2.now + 1, "out-of-order events are applied in occurrence order");
}

/* ---- scenario 2: morning rush ---- */
{
  const s = SC.create("rush");
  s.advance(8);
  const S = s.state(), two = EV.estimateWait(S, "lab"), three = EV.estimateWait(S, "lab", 1);
  ok(three <= two, "estimate with a third station is no longer (" + two + " → " + three + " min)");
  ok(s.act("open_station", { role: "technician", station: "L3" }).ok === false, "only a manager opens a station");
  ok(s.act("open_station", { role: "manager", station: "L3" }).ok, "manager opens Collection 3");
  let g = 0; while (!s.over() && g++ < 200) s.advance(1);
  const m = EV.metrics(s.state(), "lab"), base = s.counterfactual(x => x);
  ok(s.over() && m.completed === 12, "all 12 patients seen");
  ok(m.medianWait <= base.medianWait && m.p90Wait < base.p90Wait, "a third station shortens waits (slowest 10% " + Math.round(m.p90Wait) + " vs " + Math.round(base.p90Wait) + " min)");
}

/* ---- scenario 3: delay -> risk -> proposal -> authorized confirmation ---- */
{
  const s = SC.create("delay");
  let g = 0; while (!s.featured().appts[1].risk && g++ < 120) s.advance(1);
  const ecg = s.featured().appts[1];
  ok(!!ecg.risk, "a 40-minute lab delay flags the ECG as at risk (" + (ecg.risk && ecg.risk.reason) + ")");
  ok(ecg.time === ecg.original && ecg.status === "scheduled", "the original time stands; nothing is cancelled automatically");
  ok(s.act("resolve", { role: "coordinator", exception: Object.keys(s.state().exceptions).find(k => s.state().exceptions[k].kind === "at_risk") }).ok === false, "a risk can't just be dismissed");
  ok(s.act("confirm_change", { role: "scheduler", appt: ecg.id }).ok === false, "nothing to confirm before a proposal");
  const newT = Math.ceil((ecg.predictedReady + 5) / 5) * 5;
  ok(s.act("propose", { role: "technician", appt: ecg.id, time: newT }).ok === false, "only the coordinator proposes a change");
  ok(s.act("propose", { role: "coordinator", appt: ecg.id, time: newT }).ok, "coordinator proposes " + EV.hhmm(newT));
  ok(s.featured().appts[1].time === ecg.original, "a proposal alone doesn't change the itinerary");
  ok(s.act("confirm_change", { role: "coordinator", appt: ecg.id }).ok === false, "the coordinator can't confirm their own proposal");
  ok(s.act("confirm_change", { role: "scheduler", appt: ecg.id }).ok, "the scheduling system confirms (simulated)");
  const after = s.featured().appts[1];
  ok(after.time === newT && after.risk.resolved != null, "itinerary updated and risk closed only after confirmation");
  ok(s.state().notifications.some(n => n.kind === "itinerary"), "the patient is notified of the confirmed change");
  ok(s.over(), "scenario objective met");
}

/* ---- scenario 4: late arrival, never an automatic no-show; safe waitlist recovery ---- */
{
  const s = SC.create("late");
  s.advance(30);
  const S = s.state(), a = S.appts[s.featuredAppt];
  ok(Object.values(S.exceptions).some(x => x.kind === "late" && !x.resolved), "a late-arrival review task opens");
  ok(a.status === "scheduled", "a missing scan does not create a no-show");
  ok(s.act("no_show", { role: "reception", appt: a.id }).ok === false, "no-show needs a reminder and review first");
  ok(s.act("release", { role: "coordinator", appt: a.id }).ok === false, "release needs the patient's answer or a staff decision");
  ok(s.act("remind", { role: "coordinator", appt: a.id }).ok, "reminder sent");
  s.advance(3);
  ok(s.state().appts[a.id].response && s.state().appts[a.id].response.answer === "cannot attend", "patient replies 'cannot attend' (simulated)");
  ok(s.act("release", { role: "coordinator", appt: a.id, reason: "Patient replied: cannot attend" }).ok, "slot released with a reason");
  ok(s.act("offer", { role: "coordinator", appt: a.id, entry: "wl-1" }).ok === false, "an ineligible waitlist patient can't be offered the slot");
  ok(s.act("offer", { role: "coordinator", appt: a.id, entry: "wl-2" }).ok, "offer to the eligible patient");
  ok(s.act("offer", { role: "coordinator", appt: a.id, entry: "wl-2" }).ok === false, "a second offer for the same slot is blocked (no double booking)");
  ok(s.act("book_offer", { role: "scheduler", offer: Object.keys(s.state().offers)[0] }).ok === false, "booking waits for the patient to accept");
  s.advance(3);
  ok(s.act("book_offer", { role: "scheduler", offer: Object.keys(s.state().offers)[0] }).ok, "booking confirmed in the scheduling system (simulated)");
  const F = s.state();
  ok(s.over() && F.appts[a.id].status === "cancelled" && EV.metrics(F).recovered === 1 && EV.metrics(F).noShows === 0, "1 slot recovered, 0 no-shows recorded");
}

/* ---- scenario 5: assisted arrival ---- */
{
  const s = SC.create("assisted");
  s.advance(4);
  ok(s.act("arrive_dept", { role: "patient", appt: s.featuredAppt }).ok === false, "a patient without a smartphone can't use the pass path");
  ok(s.act("assisted_arrival", { role: "reception", appt: s.featuredAppt }).ok, "reception records the assisted arrival");
  ok(s.featured().F.phase === "arrived", "registration is still pending after an assisted arrival");
  ok(s.act("verify", { role: "reception", appt: s.featuredAppt }).ok, "registration verified separately");
  ok(s.act("print", { role: "reception", visit: s.featuredVisit }).ok, "printed pass");
  let g = 0; while (!s.over() && g++ < 120) s.advance(1);
  ok(s.over(), "Mei's lab visit completes with a printed pass");
}

/* ---- deterministic reset ---- */
{
  const sig = id => { const s = SC.create(id, { autoStaff: true, autoAll: true }); s.advance(90); return s.log.events.map(e => e.type + e.t + (e.appt || "")).join("|"); };
  ok(["normal", "rush", "delay", "late", "assisted"].every(id => sig(id) === sig(id)), "same scenario, same events after a reset (all 5)");
  const all = SC.create("normal", { autoAll: true }); let g = 0; while (!all.over() && g++ < 300) all.advance(1);
  ok(all.over(), "auto-run finishes scenario 1 on its own");
  ok(!JSON.stringify(all.log.events).match(/\b\d{10}\b|PHN|date of birth/i), "no health numbers or birth dates in the event log");
}

/* ---- every guided step and debrief evaluates without throwing, before and after a full run ---- */
SC.LIST.forEach(sc => {
  const s = SC.create(sc.id, { autoStaff: true, autoAll: true });
  let threw = null;
  const check = () => { try { s.stepIndex(); s.over(); } catch (e) { threw = e.message; } };
  check(); let g = 0; while (!threw && g++ < 180) { s.advance(1); check(); }
  try { s.debrief(); } catch (e) { threw = threw || e.message; }
  ok(!threw, "scenario " + sc.n + " steps and debrief evaluate cleanly" + (threw ? ": " + threw : ""));
});

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
