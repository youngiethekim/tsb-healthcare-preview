/* Slot IQ Visit Pass: fictional facility, seeded scenarios and the simulation driver.
 *
 *   SlotIQScenarios.FACILITY          a fictional hospital (lab, ECG, imaging)
 *   SlotIQScenarios.LIST              scenarios 1-5: objective, seed, patients, script, suggested steps, debrief
 *   SlotIQScenarios.create(id, opts)  a running simulation: clock, scripted events, simulated staff (auto-run)
 *
 * Everything is synthetic. Patient aliases and ids are invented; QR tokens are
 * random demo strings that encode nothing. Scripted "authorized" events (a
 * scheduling confirmation, a patient's reply) are labelled as simulated.
 * Same seed, same scenario: identical events after a reset.
 */
(function (root) {
  "use strict";
  var EV = typeof module !== "undefined" && module.exports ? require("./events.js") : root.SlotIQEvents;
  var hhmm = EV.hhmm;
  function T(s) { var p = s.split(":"); return +p[0] * 60 + +p[1]; }
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---------- a fictional facility ---------- */
  var FACILITY = {
    id: "hvg", tenant: "demo-tenant", name: "Harbourview General Hospital (fictional)", timezone: "America/Vancouver",
    travelMinutes: 5, lateAfter: 15, noShowAfter: 30,
    departments: [
      { id: "lab", name: "Laboratory", short: "Lab", icon: "lab", where: "Building A, Level 1, Room 120", directions: "From the main entrance, turn left past the pharmacy. Laboratory is the second door on the right. Step-free route.",
        stations: [{ id: "L1", name: "Collection 1", open: true, staff: "Tech A (synthetic)" }, { id: "L2", name: "Collection 2", open: true, staff: "Tech B (synthetic)" }, { id: "L3", name: "Collection 3", open: false }],
        services: { blood: { name: "Blood collection", dur: 6 } }, gates: { registration: true, readiness: true },
        readinessLabel: "Requisition matched and identity checked at the chair", queuePolicy: "Staff priority, then booked by appointment time, then walk-ins by arrival", walkins: true },
      { id: "ecg", name: "ECG / Cardiology", short: "ECG", icon: "heart", where: "Building A, Level 2, Room 214", directions: "Take the elevator by the main entrance to Level 2. Turn right; ECG is at the end of the corridor.",
        stations: [{ id: "E1", name: "ECG room 1", open: true, staff: "Tech C (synthetic)" }, { id: "E2", name: "ECG room 2", open: false }],
        services: { ecg: { name: "Resting ECG", dur: 12 } }, gates: { registration: true, readiness: true },
        readinessLabel: "Patient changed and ready for the test", queuePolicy: "Staff priority, then booked by appointment time", walkins: false },
      { id: "img", name: "Imaging", short: "Imaging", icon: "scan", where: "Building B, Level 1, Room 105", directions: "Follow the blue line from the main entrance to Building B. Imaging reception is on your left.",
        stations: [{ id: "X1", name: "X-ray 1", open: true, staff: "Tech D (synthetic)" }],
        services: { xray: { name: "Chest X-ray", dur: 10 } }, gates: { registration: true, readiness: true },
        readinessLabel: "Preparation confirmed by imaging staff", queuePolicy: "Staff priority, then booked by appointment time", walkins: false }
    ]
  };

  /* ---------- patients and visits used by the scenarios (all invented) ---------- */
  var ALIASES = ["Avery R.", "Blake S.", "Casey T.", "Devon U.", "Emery V.", "Finley W.", "Gray X.", "Harper Y.", "Indigo Z.", "Jules A.", "Kai B.", "Lane C.", "Morgan D.", "Noor E.", "Oakley F.", "Parker G.", "Quinn H.", "Rowan I.", "Sage J.", "Tatum K."];
  function bg(seed, list) { // background patients: [dept, service, "HH:MM", walkin?]
    return list.map(function (x, i) { return { alias: ALIASES[(i + seed) % ALIASES.length], appts: [[x[0], x[1], x[2]]], walkin: !!x[3], auto: true }; });
  }

  var FEATURED = { alias: "Alex M.", id: "SIM-1001", featured: true, appts: [["lab", "blood", "09:00"], ["ecg", "ecg", "09:45"], ["img", "xray", "10:30"]] };

  var LIST = [
    {
      id: "normal", n: 1, title: "Normal lab + ECG visit", start: "08:50", seed: 11, guided: true,
      objective: "Take Alex through lab, ECG and imaging, acting as the patient, the kiosk and each department's staff.",
      initial: "Alex has three fictional appointments: blood collection at 09:00, ECG at 09:45 and a chest X-ray at 10:30. Other patients are run by simulated staff.",
      expected: "Each step shows up at once in the patient's pass, the department queue and the leadership numbers, because they all read the same events.",
      patients: [FEATURED].concat(bg(0, [["lab", "blood", "08:45"], ["lab", "blood", "08:55"], ["lab", "blood", "09:10"], ["lab", "blood", "09:20"], ["lab", "blood", "09:02", true], ["ecg", "ecg", "09:15"], ["ecg", "ecg", "10:05"], ["img", "xray", "09:40"], ["img", "xray", "10:10"]])),
      steps: [
        { text: "You're Alex. On the pass, tap “I'm in the building”.", view: "patient", target: "arrive_facility", done: function (S, x) { return x.F.ts.facility != null; } },
        { text: "Now be the Laboratory kiosk: scan Alex's pass. Arrival is recorded, but registration is still pending.", view: "kiosk", target: "arrive_dept", done: function (S, x) { return x.F.ts.arrived != null; } },
        { text: "As Lab reception, verify Alex's registration. Only an authorized clerk can do this; the scan didn't.", view: "dept", dept: "lab", role: "reception", target: "verify", done: function (S, x) { return x.F.ts.registered != null; } },
        { text: "Switch to Technician and call Alex.", view: "dept", dept: "lab", role: "technician", target: "call", done: function (S, x) { return x.F.ts.called != null; } },
        { text: "Confirm readiness: requisition matched and identity checked at the chair.", view: "dept", dept: "lab", role: "technician", target: "ready", done: function (S, x) { return x.F.ts.ready != null; } },
        { text: "Start the service.", view: "dept", dept: "lab", role: "technician", target: "start", done: function (S, x) { return x.F.ts.in_service != null; } },
        { text: "Complete it. Watch the pass send Alex to ECG.", view: "dept", dept: "lab", role: "technician", target: "complete", done: function (S, x) { return x.F.ts.completed != null; } },
        { text: "Open Leadership: the same events give the counts and waits. Then let auto-run finish Alex's visit, or keep playing.", view: "leadership", target: "view-leadership", done: function (S, x, sim) { return sim.seen.leadership; } }
      ],
      done: function (S, sim) { var v = S.visits[sim.featuredVisit]; return !!(v && v.completed != null); },
      debrief: function (S, sim) {
        var v = S.visits[sim.featuredVisit], A = EV.visitAppts(S, sim.featuredVisit), m = EV.metrics(S);
        return ["Alex's visit took " + (v && v.completed != null ? Math.round(v.completed - A[0].ts.facility) + " simulated minutes, door to door" : "longer than this run") + ".",
          "Every number on Leadership (" + m.completed + " services completed, median wait " + fmtMin(m.medianWait) + " from " + m.waitN + " patients) came from the same " + S.events.length + " events.",
          "Arrival, registration, readiness and service were separate events by different roles. The kiosk scan never verified registration."];
      }
    },
    {
      id: "rush", n: 2, title: "Morning rush", start: "07:55", seed: 23, guided: false, autoStaff: true,
      objective: "Twelve patients arrive in 40 minutes with two collection stations open. As the Lab manager, decide when to open the third.",
      initial: "8 booked and 4 walk-in patients for Laboratory; Collection 1 and 2 open, Collection 3 closed. Simulated staff handle routine steps.",
      expected: "Opening Collection 3 shortens the queue. The estimate is illustrative (people ahead ÷ open stations × typical length), not a validated staffing model.",
      patients: bg(3, [["lab", "blood", "08:00"], ["lab", "blood", "08:00"], ["lab", "blood", "08:05"], ["lab", "blood", "08:05"], ["lab", "blood", "08:10"], ["lab", "blood", "08:10"], ["lab", "blood", "08:15"], ["lab", "blood", "08:20"], ["lab", "blood", "07:58", true], ["lab", "blood", "08:01", true], ["lab", "blood", "08:04", true], ["lab", "blood", "08:08", true]]),
      steps: [
        { text: "Press Play and watch the Laboratory queue build.", view: "dept", dept: "lab", target: "play", done: function (S) { return S.now >= T("08:02"); } },
        { text: "As Lab manager, compare the wait estimate with two and three stations, then open Collection 3.", view: "dept", dept: "lab", role: "manager", target: "open_station", done: function (S) { return S.stations.L3.open; } },
        { text: "Let the rush play out, then read the debrief.", view: "dept", dept: "lab", target: "play", done: function (S) { return EV.metrics(S, "lab").completed >= 12; } }
      ],
      done: function (S) { return EV.metrics(S, "lab").completed >= 12; },
      debrief: function (S, sim) {
        var m = EV.metrics(S, "lab"), base = sim.counterfactual(function (x) { return x; });
        var opened = S.events.filter(function (e) { return e.type === "station.opened"; })[0];
        return [opened ? "You opened Collection 3 at " + hhmm(opened.t) + "." : "You kept two stations open.",
          "Median wait " + fmtMin(m.medianWait) + ", slowest 10% " + fmtMin(m.p90Wait) + " (n = " + m.waitN + "). Same patients with two stations all morning: median " + fmtMin(base.medianWait) + ", slowest 10% " + fmtMin(base.p90Wait) + ".",
          "Illustrative only: real staffing decisions need local data, staff availability and policy."];
      }
    },
    {
      id: "delay", n: 3, title: "Department delay", start: "08:55", seed: 31, guided: false, autoStaff: true, autoAll: true,
      objective: "The lab is delayed 40 minutes. As coordinator, protect Alex's ECG without cancelling anything automatically.",
      initial: "Alex: blood 09:00, ECG 09:45, X-ray 11:00. At 09:02 the lab pauses for 40 minutes (simulated equipment fault).",
      expected: "Slot IQ flags the ECG as at risk. The original time stays until you propose a new one and the scheduling system confirms it. Only then does the pass change.",
      patients: [{ alias: "Alex M.", id: "SIM-1001", featured: true, appts: [["lab", "blood", "09:00"], ["ecg", "ecg", "09:45"], ["img", "xray", "11:00"]] }].concat(bg(5, [["lab", "blood", "08:50"], ["lab", "blood", "09:05"], ["lab", "blood", "09:15"], ["ecg", "ecg", "09:20"], ["ecg", "ecg", "10:30"], ["img", "xray", "10:00"]])),
      script: [{ at: "09:02", event: { type: "department.delay", dept: "lab", actor: { role: "manager", id: "Lab manager (synthetic)" }, source: "staff console", data: { minutes: 40, reason: "Analyser fault (simulated)" } } }],
      steps: [
        { text: "Press Play. At 09:02 the lab pauses; watch for an at-risk alert on Alex's ECG.", view: "coord", target: "play", done: function (S, x) { return !!(x.appts[1] && x.appts[1].risk); } },
        { text: "As coordinator, propose a new ECG time after the predicted lab finish.", view: "coord", role: "coordinator", target: "propose", done: function (S, x) { return !!(x.appts[1] && (x.appts[1].proposal || x.appts[1].time !== x.appts[1].original)); } },
        { text: "The receiving department confirms in the scheduling system (simulated authorized confirmation).", view: "coord", role: "scheduler", target: "confirm_change", done: function (S, x) { return !!(x.appts[1] && x.appts[1].time !== x.appts[1].original); } },
        { text: "Check Alex's pass: the itinerary changed only now, and nothing was cancelled.", view: "patient", target: "view-patient", done: function (S, x, sim) { return sim.seen.patient && x.appts[1] && x.appts[1].time !== x.appts[1].original; } }
      ],
      done: function (S, sim) { var A = EV.visitAppts(S, sim.featuredVisit); return A[1] && A[1].time !== A[1].original && A.every(function (a) { return a.status !== "cancelled"; }); },
      debrief: function (S, sim) {
        var A = EV.visitAppts(S, sim.featuredVisit), e = A[1], r = S.events.filter(function (x) { return x.type === "appointment.at_risk"; })[0], u = S.events.filter(function (x) { return x.type === "appointment.updated"; })[0];
        return ["Risk raised at " + (r ? hhmm(r.t) : "–") + " by Slot IQ's rule; ECG moved from " + hhmm(e.original) + " to " + hhmm(e.time) + " at " + (u ? hhmm(u.t) : "–") + " after a confirmation.",
          "The original appointment stood until the scheduling system confirmed. No appointment was cancelled automatically.",
          "In production the confirmation comes from the system that owns the schedule, through an approved interface."];
      }
    },
    {
      id: "late", n: 4, title: "Late arrival and waitlist", start: "09:20", seed: 41, guided: false, autoStaff: true,
      objective: "Jordan hasn't arrived for a 09:30 ECG. Follow the late-arrival workflow and, if the slot is released, fill it safely from the waitlist.",
      initial: "Jordan K. (ECG 09:30) does not arrive. Two people are on the ECG waitlist; one isn't eligible yet (referral not reviewed).",
      expected: "A missing scan opens a review task, not a no-show. Reminder, reply, release with a reason, one offer at a time, booking confirmed in the scheduling system.",
      patients: [{ alias: "Jordan K.", id: "SIM-2001", featured: true, absent: true, appts: [["ecg", "ecg", "09:30"]] }].concat(bg(7, [["ecg", "ecg", "09:15"], ["ecg", "ecg", "10:00"], ["lab", "blood", "09:25"], ["lab", "blood", "09:40"]])),
      waitlist: [{ id: "wl-1", alias: "Riley P.", sid: "SIM-3001", dept: "ecg", service: "ecg", eligible: false, why: "referral received, not yet reviewed by authorized staff" },
        { id: "wl-2", alias: "Sam Q.", sid: "SIM-3002", dept: "ecg", service: "ecg", eligible: true, why: "" }],
      triggers: [
        { id: "reply", when: function (S, sim) { var a = S.appts[sim.featuredAppt]; return a && a.reminded != null && S.now >= a.reminded + 2; },
          event: function (S, sim) { return { type: "patient.responded", appt: sim.featuredAppt, actor: { role: "patient", id: "Jordan K. (synthetic)" }, source: "sms reply (simulated)", verification: "unverified", data: { answer: "cannot attend" } }; } },
        { id: "accept", when: function (S) { return Object.keys(S.offers).some(function (k) { return S.offers[k].status === "offered" && S.now >= S.offers[k].at + 2; }); },
          event: function (S) { var o = Object.keys(S.offers).map(function (k) { return S.offers[k]; }).filter(function (x) { return x.status === "offered"; })[0]; return { type: "waitlist.accepted", actor: { role: "patient", id: "Waitlist patient (synthetic)" }, source: "sms reply (simulated)", verification: "unverified", data: { offer: o.id } }; } }
      ],
      steps: [
        { text: "Press Play. At 09:45 the coordinator gets a late-arrival review task. Not a no-show.", view: "coord", target: "play", done: function (S, x, sim) { return exOpen(S, "late") || S.appts[sim.featuredAppt].reminded != null; } },
        { text: "Send Jordan a reminder.", view: "coord", role: "coordinator", target: "remind", done: function (S, x, sim) { return S.appts[sim.featuredAppt].reminded != null; } },
        { text: "Jordan replies “cannot attend”. Release the slot, with a reason.", view: "coord", role: "coordinator", target: "release", done: function (S, x, sim) { return S.appts[sim.featuredAppt].status === "cancelled"; } },
        { text: "Offer the slot to an eligible waitlist patient. The ineligible one is blocked.", view: "coord", role: "coordinator", target: "offer", done: function (S) { return Object.keys(S.offers).length > 0; } },
        { text: "After they accept, confirm the booking in the scheduling system (simulated).", view: "coord", role: "scheduler", target: "book_offer", done: function (S) { return Object.keys(S.offers).some(function (k) { return S.offers[k].status === "booked"; }); } }
      ],
      done: function (S) { return Object.keys(S.offers).some(function (k) { return S.offers[k].status === "booked"; }); },
      debrief: function (S, sim) {
        var a = S.appts[sim.featuredAppt], ex = S.events.filter(function (e) { return e.type === "exception.raised" && e.data.kind === "late"; })[0];
        return ["Late review opened at " + (ex ? hhmm(ex.t) : "–") + ". Jordan's appointment ended as “" + a.status + "” (" + (a.cancelReason || "no reason") + "), not as a no-show.",
          "1 slot recovered from the waitlist. The ineligible patient couldn't be offered it, and a second offer for the same slot was blocked.",
          "No-shows need staff verification after a reminder and review; a missing scan never creates one."];
      }
    },
    {
      id: "assisted", n: 5, title: "Patient without a smartphone", start: "09:00", seed: 53, guided: false, autoStaff: true, featuredAutoFrom: "waiting",
      objective: "Mei comes to reception without a phone. Check her in, verify registration separately and give her a printed pass with directions.",
      initial: "Mei L. (blood 09:10, ECG 09:40) has no smartphone and asks for help at the front desk at 09:03.",
      expected: "Reception records an assisted arrival, registration is still a separate verified step, and a printed pass replaces the phone.",
      patients: [{ alias: "Mei L.", id: "SIM-4001", featured: true, phone: false, needs: "Prefers large print", appts: [["lab", "blood", "09:10"], ["ecg", "ecg", "09:40"]] }].concat(bg(9, [["lab", "blood", "09:05"], ["lab", "blood", "09:15"], ["lab", "blood", "09:30"], ["ecg", "ecg", "09:20"]])),
      script: [{ at: "09:03", event: function (S, sim) { return { type: "exception.raised", visit: sim.featuredVisit, appt: sim.featuredAppt, dept: "lab", actor: { role: "reception", id: "Front desk (synthetic)" }, source: "front desk", data: { kind: "assist", reason: "Patient at the front desk without a smartphone" } }; } }],
      steps: [
        { text: "Press Play. At 09:03 Mei asks for help at the front desk.", view: "dept", dept: "lab", role: "reception", target: "play", done: function (S) { return S.now >= T("09:03"); } },
        { text: "As Lab reception, record Mei's assisted arrival.", view: "dept", dept: "lab", role: "reception", target: "assisted_arrival", done: function (S, x) { return x.F.ts.arrived != null; } },
        { text: "Verify registration: a separate step, even for an assisted arrival.", view: "dept", dept: "lab", role: "reception", target: "verify", done: function (S, x) { return x.F.ts.registered != null; } },
        { text: "Print Mei's pass with directions (open her journey).", view: "dept", dept: "lab", role: "reception", target: "print", done: function (S, x, sim) { return S.visits[sim.featuredVisit].printed; } },
        { text: "Let the lab call Mei, or do it yourself as Technician.", view: "dept", dept: "lab", target: "play", done: function (S, x) { return x.F.ts.completed != null; } }
      ],
      done: function (S, sim) { var a = S.appts[sim.featuredAppt]; return a.ts.completed != null && S.visits[sim.featuredVisit].printed; },
      debrief: function (S, sim) {
        var a = S.appts[sim.featuredAppt];
        return ["Arrival recorded by " + ((a.by.arrived || {}).id || "–") + "; registration verified by " + ((a.by.registered || {}).id || "–") + " as a separate event.",
          "Mei's printed pass carries her itinerary, directions and ticket number, with no clinical details.",
          "Assisted arrivals count in the leadership numbers, so digital and assisted access can be compared fairly."];
      }
    }
  ];
  /* Games: single-department scenarios played by hand (not in the guided list). */
  var GAMES = {
    labday: {
      id: "labday", n: 0, title: "Lab day", start: "07:58", seed: 71, guided: false, autoStaff: false,
      objective: "Run the morning lab. Check people in, call them to a chair and draw blood. Keep waits short and patients happy.",
      initial: "17 booked patients and 4 walk-ins between 08:00 and 09:10. Two chairs open; a third can be opened.",
      expected: "Fewer, shorter waits when you keep chairs busy and open the third chair during the rush.",
      patients: bg(5, [["lab", "blood", "08:00"], ["lab", "blood", "08:00"], ["lab", "blood", "08:05"], ["lab", "blood", "08:10"], ["lab", "blood", "08:10"], ["lab", "blood", "08:15"], ["lab", "blood", "08:20"], ["lab", "blood", "08:25"], ["lab", "blood", "08:30"], ["lab", "blood", "08:30"], ["lab", "blood", "08:35"], ["lab", "blood", "08:40"], ["lab", "blood", "08:45"], ["lab", "blood", "08:50"], ["lab", "blood", "08:55"], ["lab", "blood", "09:00"],
        ["lab", "blood", "08:03", true], ["lab", "blood", "08:12", true], ["lab", "blood", "08:27", true], ["lab", "blood", "08:44", true]]).concat([{ alias: "Mei L.", id: "SIM-4002", phone: false, needs: "Prefers large print", appts: [["lab", "blood", "08:35"]], auto: true }]),
      steps: [],
      done: function (S) { var A = Object.keys(S.appts).map(function (k) { return S.appts[k]; }); return A.length > 0 && A.every(function (a) { return a.status !== "scheduled"; }); },
      debrief: function () { return []; }
    }
  };
  function fmtMin(x) { return x == null ? "–" : Math.round(x) + " min"; }
  function exOpen(S, kind) { return Object.keys(S.exceptions).some(function (k) { return S.exceptions[k].kind === kind && !S.exceptions[k].resolved; }); }

  /* ---------- the driver ---------- */
  function create(id, opts) {
    opts = opts || {};
    var sc = opts.scenario || GAMES[id] || LIST.filter(function (s) { return s.id === id; })[0] || LIST[0], F = opts.facility || FACILITY;
    var sim = { sc: sc, F: F, log: EV.newLog(), now: T(sc.start) - 1, autoStaff: opts.autoStaff != null ? opts.autoStaff : sc.autoStaff !== false, autoAll: opts.autoAll != null ? opts.autoAll : !!sc.autoAll,
      plan: {}, scriptDone: {}, triggersDone: {}, seen: {}, featuredVisit: null, featuredAppt: null, errors: [], hooks: opts.hooks || null };
    var r = rng(sc.seed), seedT = sim.now, pn = 0;
    function put(e) { e.t = e.t == null ? sim.now : e.t; return EV.ingest(sim.log, e); }
    var seedActor = { role: "scheduler", id: "Scheduling system (simulated)" }, seedSrc = "synthetic scenario seed";
    // stations as configured; patients, visits, appointments and passes as seeded events
    sc.patients.forEach(function (p, i) {
      var pid = p.id || "SIM-" + (1100 + i), vid = "v-" + pid, ref = "pt-" + ((sc.seed * 7919 + i * 104729) >>> 0).toString(16).slice(-6);
      put({ type: "patient.registered_synthetic", t: seedT, actor: seedActor, source: seedSrc, data: { id: pid, alias: p.alias, ref: ref, phone: p.phone !== false, needs: p.needs } });
      put({ type: "visit.created", t: seedT, visit: vid, actor: seedActor, source: seedSrc, correlation: "corr-" + vid, patientRef: ref, data: { id: vid, patient: pid, correlation: "corr-" + vid } });
      p.appts.forEach(function (x, k) {
        var aid = "ap-" + pid + "-" + k, time = T(x[2]);
        put({ type: "appointment.confirmed", t: seedT, visit: vid, appt: aid, dept: x[0], actor: seedActor, source: seedSrc, correlation: "corr-" + vid, patientRef: ref,
          data: { id: aid, visit: vid, patient: pid, dept: x[0], service: x[1], time: time, walkin: !!p.walkin, sourceId: "SIM-SCHED-" + (4000 + pn++) } });
        var d = EV.deptOf(F, x[0]), base = d.services[x[1]].dur;
        sim.plan[aid] = { dur: Math.max(2, Math.round(base * (0.75 + r() * 0.6) * 4) / 4), manual: !!p.featured, autoFrom: p.featured ? sc.featuredAutoFrom || null : null, absent: !!p.absent,
          arrive: p.absent ? null : p.walkin ? time : time - 12 + Math.round(r() * 14), react: 0.5 + r() * 1.5 };
      });
      if (p.phone !== false && !p.walkin) put({ type: "pass.issued", t: seedT, visit: vid, actor: { role: "system", id: "Slot IQ" }, source: "pass service (simulated)", correlation: "corr-" + vid, patientRef: ref, data: { token: "DEMO-" + ((sc.seed * 31 + i * 977) >>> 0).toString(36).toUpperCase() + "-NOT-A-CREDENTIAL" } });
      if (p.featured) { sim.featuredVisit = vid; sim.featuredAppt = "ap-" + pid + "-0"; }
    });
    (sc.waitlist || []).forEach(function (w) {
      put({ type: "patient.registered_synthetic", t: seedT, actor: seedActor, source: seedSrc, data: { id: w.sid, alias: w.alias, ref: "pt-wl" + w.id.slice(-1), phone: true } });
      put({ type: "visit.created", t: seedT, visit: "v-" + w.sid, actor: seedActor, source: seedSrc, data: { id: "v-" + w.sid, patient: w.sid, correlation: "corr-v-" + w.sid } });
      put({ type: "waitlist.added", t: seedT, dept: w.dept, actor: { role: "coordinator", id: "Referral team (synthetic)" }, source: seedSrc, data: { id: w.id, patient: w.sid, dept: w.dept, service: w.service, eligible: w.eligible, why: w.why } });
    });
    sim.now = T(sc.start);

    sim.state = function () { return EV.derive(F, sim.log, sim.now); };
    sim.featured = function (S) { S = S || sim.state(); var A = sim.featuredVisit ? EV.visitAppts(S, sim.featuredVisit) : []; return { S: S, appts: A, F: S.appts[sim.featuredAppt] || {} }; };
    /* A person (or the simulator acting as one) does something. */
    sim.act = function (action, ctx) {
      var S = sim.state(), res = EV.act(S, action, ctx);
      if (!res.ok) return res;
      res.stored = res.events.map(function (e) { e.t = sim.now; return EV.ingest(sim.log, e); }).filter(Boolean);
      return res;
    };
    sim.ingestRaw = function (e) { e.t = e.t == null ? sim.now : e.t; e.tenant = F.tenant; e.facility = F.id; e.source = e.source || "simulator"; return EV.ingest(sim.log, e); };

    /* One step of the clock: scripted events, patient movements, rules, and simulated staff. */
    function stepAt(t) {
      sim.now = t;
      (sc.script || []).forEach(function (s, i) { if (!sim.scriptDone[i] && sim.now >= T(s.at)) { sim.scriptDone[i] = 1; var e = typeof s.event === "function" ? s.event(sim.state(), sim) : JSON.parse(JSON.stringify(s.event)); e.key = "script-" + i; sim.ingestRaw(e); } });
      (sc.triggers || []).forEach(function (g) { if (!sim.triggersDone[g.id]) { var S0 = sim.state(); if (g.when(S0, sim)) { sim.triggersDone[g.id] = 1; var e = g.event(S0, sim); e.key = "trigger-" + g.id; sim.ingestRaw(e); } } });
      var S = sim.state();
      // patients arriving (patient behaviour is always simulated, except the featured patient)
      Object.keys(S.appts).forEach(function (k) {
        var a = S.appts[k], pl = sim.plan[k]; if (!pl || a.status !== "scheduled" || (pl.manual && !sim.autoAll)) return;
        var pt = S.patients[a.patient], first = EV.visitAppts(S, a.visit)[0] === a;
        if (a.phase === "expected" && pl.arrive != null && first && sim.now >= pl.arrive) {
          if (pt.phone) { sim.act("arrive_facility", { role: "kiosk", visit: a.visit, actorId: "Main entrance kiosk" }); sim.act("arrive_dept", { role: "kiosk", appt: a.id, actorId: EV.deptOf(F, a.dept).short + " kiosk" }); }
        } else if (!first && (a.phase === "at_facility" || a.phase === "expected") && pt.phone) {
          var prev = EV.visitAppts(S, a.visit).filter(function (x) { return x.time < a.time || (x.time === a.time && x.id < a.id); }).pop();
          if (prev && prev.ts.completed != null && sim.now >= prev.ts.completed + F.travelMinutes) sim.act("arrive_dept", { role: "kiosk", appt: a.id, actorId: EV.deptOf(F, a.dept).short + " kiosk" });
        }
      });
      S = sim.state(); rules(S);
      if (sim.autoStaff) staff(sim.state());
    }
    /* Slot IQ's operational rules (simulated): late review and downstream risk. Alerts only; nothing is cancelled. */
    function rules(S) {
      Object.keys(S.visits).forEach(function (vid) {
        var A = EV.visitAppts(S, vid).filter(function (a) { return a.status === "scheduled"; }); if (!A.length) return;
        var a0 = A[0];
        if (a0.phase === "expected" && S.now >= a0.time + F.lateAfter)
          sim.ingestRaw({ type: "exception.raised", key: "late-" + a0.id, visit: vid, appt: a0.id, dept: a0.dept, actor: { role: "system", id: "Slot IQ (simulated rules)" }, source: "Slot IQ rules (simulated)", data: { kind: "late", reason: "No arrival " + F.lateAfter + " min after " + hhmm(a0.time) + ". Review needed (not a no-show)." } });
        for (var i = 1; i < A.length; i++) {
          var x = A[i]; if (x.phase !== "expected" && x.phase !== "at_facility") continue;
          if (x.predictedReady != null && x.predictedReady > x.time && !x.risk && !x.proposal)
            sim.ingestRaw({ type: "appointment.at_risk", key: "risk-" + x.id + "-" + x.time, visit: vid, appt: x.id, dept: x.dept, actor: { role: "system", id: "Slot IQ (simulated rules)" }, source: "Slot IQ rules (simulated)", data: { predicted: Math.round(x.predictedReady), reason: EV.deptOf(F, A[i - 1].dept).short + " is predicted to finish around " + hhmm(x.predictedReady - F.travelMinutes) + "; " + EV.deptOf(F, x.dept).short + " is at " + hhmm(x.time) + "." } });
        }
      });
    }
    /* Simulated staff doing routine steps. Never clinical decisions, never schedule changes. */
    function staff(S) {
      var order = Object.keys(S.appts).map(function (k) { return S.appts[k]; }).filter(function (a) { var pl = sim.plan[a.id]; return pl && a.status === "scheduled" && (!pl.manual || sim.autoAll || (pl.autoFrom && EV.PHASES.indexOf(a.phase) >= EV.PHASES.indexOf(pl.autoFrom))); })
        .sort(function (x, y) { return EV.rank(S, x) - EV.rank(S, y); });
      order.forEach(function (a) {
        var cur = sim.state(); a = cur.appts[a.id];
        var pl = sim.plan[a.id], since = a.ts[a.phase], ready = since != null && sim.now >= since + pl.react, d = EV.deptOf(F, a.dept), who = function (r) { return { role: r, appt: a.id, actorId: (r === "reception" ? d.short + " reception" : d.short + " technician") + " (simulated)" }; };
        if (a.phase === "expected" && pl.arrive != null && !cur.patients[a.patient].phone && sim.now >= pl.arrive) sim.act("assisted_arrival", who("reception"));
        else if (a.phase === "arrived" && ready) sim.act("verify", who("reception"));
        else if (a.phase === "waiting" && EV.nextEligible(cur, a.dept) === a && EV.freeStation(cur, a.dept)) sim.act("call", who("technician"));
        else if (a.phase === "called" && ready) sim.act("ready", who("technician"));
        else if (a.phase === "ready" && sim.now >= since + 0.25) sim.act("start", who("technician"));
        else if (a.phase === "in_service" && sim.now >= since + pl.dur) sim.act("complete", who("technician"));
      });
    }
    sim.advance = function (minutes) {
      var end = sim.now + minutes;
      while (sim.now + 0.25 <= end + 1e-9) stepAt(Math.round((sim.now + 0.25) * 4) / 4);
      return sim;
    };
    /* Jump to the next thing that happens (an arrival, a scripted event, a step finishing, a rule). */
    sim.next = function () {
      var start = sim.log.events.length, guard = 0;
      while (sim.log.events.length === start && guard++ < 480) stepAt(Math.round((sim.now + 0.25) * 4) / 4);
      return sim.log.events.slice(start);
    };
    sim.over = function () { var S = sim.state(); return sc.done(S, sim); };
    sim.debrief = function () { return sc.debrief(sim.state(), sim); };
    sim.stepIndex = function () { var S = sim.state(), x = sim.featured(S); for (var i = 0; i < sc.steps.length; i++) if (!sc.steps[i].done(S, x, sim)) return i; return sc.steps.length; };
    /* The same scenario run headless with every routine step automatic and a change to the set-up (for debriefs). */
    sim.counterfactual = function (change) {
      var o = create(sc.id, { autoStaff: true, autoAll: true }); change(o);
      var guard = 0; while (!sc.done(o.state(), o) && guard++ < 1200) o.advance(1);
      return EV.metrics(o.state(), "lab");
    };
    return sim;
  }

  var api = { FACILITY: FACILITY, LIST: LIST, GAMES: GAMES, create: create, T: T };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SlotIQScenarios = api;
})(this);
