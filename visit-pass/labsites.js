/* Sites and set-ups for the Slot IQ set-up simulator (labsim.js).
 *
 * Every value below is an ASSUMPTION, written down so it can be checked and
 * changed. The lab uses the generic-lab assumptions of the "Slot IQ queue
 * design" review (no health-authority figures). Cardiff uses what
 * Cardiothoracic Outpatients described (rooms, sessions, steps) plus estimated
 * durations. Replace them with logged data when a pilot provides it.
 */
(function (root) {
  "use strict";

  var LAB = {
    id: "lab", name: "Model lab", note: "4 blood-draw rooms + 1 ECG room, 7:00 to 15:00",
    open: 420, close: 900,
    types: {
      lab:  { name: "Lab test", short: "Lab", dur: 7, color: "#e0605e" },
      paed: { name: "Paediatric draw", short: "Paed", dur: 12, color: "#d98a14" },
      drop: { name: "Drop-off / kit pick-up", short: "Drop", dur: 2, dropoff: true, color: "#9a63d8" },
      ecg:  { name: "ECG", short: "ECG", dur: 20, color: "#12a89d" }
    },
    stations: [
      { id: "r1", name: "Room 1", main: "lab" }, { id: "r2", name: "Room 2", main: "lab" },
      { id: "r3", name: "Room 3", main: "lab" }, { id: "r4", name: "Room 4", main: "lab" },
      { id: "r5", name: "ECG room", main: "ecg" }
    ],
    // Booking grid: 12-minute lab slots in rooms 1-4, 30-minute ECG slots in the ECG room.
    booking: { lab: { slot: 12, mix: { lab: 0.85, paed: 0.05, drop: 0.10 } }, ecg: { slot: 30, mix: { ecg: 1 } } },
    // Which tests each room can do, by layout.
    layouts: {
      specialized: { r1: ["lab"], r2: ["lab"], r3: ["paed", "lab"], r4: ["drop"], r5: ["ecg"] },
      bytype:      { r1: ["lab", "paed", "drop"], r2: ["lab", "paed", "drop"], r3: ["lab", "paed", "drop"], r4: ["lab", "paed", "drop"], r5: ["ecg"] },
      overlapping: { r1: ["lab", "paed"], r2: ["lab", "paed"], r3: ["lab", "drop"], r4: ["lab", "drop"], r5: ["ecg", "lab"] },
      flexible:    { r1: ["lab", "paed", "drop", "ecg"], r2: ["lab", "paed", "drop", "ecg"], r3: ["lab", "paed", "drop", "ecg"], r4: ["lab", "paed", "drop", "ecg"], r5: ["ecg", "lab", "paed", "drop"] }
    },
    walkins: [19, 17, 15, 13, 11, 9, 7, 6],           // per hour from 7:00: busiest first thing (about 97 a day; ~256 patients in all)
    walkinMix: { lab: 0.80, drop: 0.12, paed: 0.05, ecg: 0.03 },
    emergencyShare: 0.15,                              // of walk-ins
    noShow: 0.10,
    late: { mean: 3, sd: 8 },                          // minutes after the time they were told
    breakMinutes: 30, breakStart: 600, breakStagger: 4, // one 30-min break per room from 10:00
    callDelay: 1, deckDelay: 0.2,                      // minutes lost calling someone in
    floatName: "Float station",
    roomNames: { lab: "Room", ecg: "ECG room" },             // what a new room is called
    roomKinds: { lab: "Blood-draw room", ecg: "ECG room" },  // what the "add" buttons say
    maxRooms: 10,
    layoutNames: { specialized: "Specialized (one test per room)", bytype: "By test type (ECG room does ECG only)", overlapping: "Overlapping (main test + backups)", flexible: "Fully flexible" },
    measures: ["onTime", "walkAvg", "walkP90", "emergAvg", "dropAvg", "inBuilding", "overtime", "busy", "patients"]
  };

  var BASE = { queue: "shared", algo: "alg1", onDeck: true, buffer: 15, pull: true, grace: null, rebook: null, dropSkip: false, layout: "bytype", breaksBlocked: false, lengthAware: false, float: false, checkin: "kiosk" };
  function extend(a, b) { var o = {}; Object.keys(a).forEach(function (k) { o[k] = a[k]; }); Object.keys(b).forEach(function (k) { o[k] = b[k]; }); return o; }

  LAB.presets = [
    { id: "lines", short: "Line per room", name: "Separate line per room", what: "No Slot IQ: a line at each room, strict appointment times, nobody on deck.",
      setup: extend(BASE, { queue: "separate", onDeck: false, buffer: 10, pull: false }) },
    { id: "slotiq", short: "Slot IQ", name: "Slot IQ (our engine)", what: "Our queuing method, decided by the Slot IQ engine itself: one pooled queue in check-in order. Every busy room holds one patient on deck, who goes straight in when the room frees; the deck goes to the room expected to free up first; a free room can take the patient on deck at another room of the same kind.",
      setup: extend(BASE, { algo: "engine" }) },
    { id: "alg1", short: "Algorithm 1", name: "Shared queue (Algorithm 1)", what: "Slot IQ as often first set up: one shared queue, Algorithm 1 (strict tiers), one on deck per room, rooms by test type, breaks not blocked.",
      setup: extend(BASE, {}) },
    { id: "alg3", short: "Algorithm 3", name: "Shared queue + Algorithm 3", what: "As Algorithm 1, but walk-ins move up one level per 20 minutes waited.",
      setup: extend(BASE, { algo: "alg3" }) },
    { id: "rec", short: "Recommended", name: "Recommended", what: "Shared queue, on deck, 15-min check-in buffer + pull forward, overlapping rooms, drop-offs skip the line, 10-min late grace, Algorithm 3, breaks blocked, ECG room kept for due ECGs.",
      setup: extend(BASE, { algo: "alg3", grace: 10, rebook: 30, dropSkip: true, layout: "overlapping", breaksBlocked: true, lengthAware: true }) },
    { id: "recf", short: "Rec. + float", name: "Recommended + float station", what: "As recommended, plus a float station called in when walk-ins run 30% above forecast or a room goes down.",
      setup: extend(BASE, { algo: "alg3", grace: 10, rebook: 30, dropSkip: true, layout: "overlapping", breaksBlocked: true, lengthAware: true, float: true }) }
  ];

  /* Cardiothoracic Outpatients: multi-step visits, booked in blocks, no walk-ins. */
  var stations = [
    { id: "o1", name: "Observations 1", main: "obs" }, { id: "o2", name: "Observations 2", main: "obs" },
    { id: "g1", name: "ECG room 1", main: "ecg" }, { id: "g2", name: "ECG room 2", main: "ecg" },
    { id: "h1", name: "Echo room 1", main: "echo" }, { id: "h2", name: "Echo room 2", main: "echo" },
    { id: "i1", name: "Cardiac Imaging Suite", main: "imaging" }
  ];
  var clin = [];
  for (var n = 1; n <= 10; n++) { stations.push({ id: "c" + n, name: "Consulting room " + n, main: "review", clinic: true }); clin.push("c" + n); }
  var COP = {
    id: "cop", name: "Cardiothoracic Outpatients", note: "17 rooms, two sessions of about 60 patients",
    open: 510, close: 1020,
    types: {
      obs: { name: "Observations", short: "Obs", dur: 5, color: "#12a89d" },
      ecg: { name: "ECG", short: "ECG", dur: 8, color: "#e0605e" },
      echo: { name: "Echocardiogram", short: "Echo", dur: 30, color: "#9a63d8" },
      imaging: { name: "Cardiac imaging", short: "Imaging", dur: 40, color: "#4f86e8" },
      review: { name: "Clinician review", short: "Review", dur: 20, color: "#d98a14" }
    },
    stations: stations, clinicians: clin,
    layouts: {},
    // Each patient's steps, in order, with the chance a patient needs that step. Imaging share is an
    // assumption: it may be booked separately (open question for the department).
    visits: { cop: [["obs", 1], ["ecg", 0.6], ["echo", 0.15], ["imaging", 0.05], ["review", 0.95]] },
    clinicBooking: { sessions: [[510, 690], [780, 960]], every: 15, size: 5, mix: { cop: 1 } },
    walkins: [], walkinMix: {}, emergencyShare: 0, noShow: 0.08,
    late: { mean: 3, sd: 8 },
    breakMinutes: 0, deskMinutes: 2,
    roomNames: { obs: "Observations", ecg: "ECG room", echo: "Echo room", imaging: "Imaging suite", review: "Consulting room" },
    roomKinds: { obs: "Observations room", ecg: "ECG room", echo: "Echo room", imaging: "Imaging suite", review: "Consulting room" },
    maxRooms: 22,
    callDelay: 1, deckDelay: 0.2,
    measures: ["timeInDept", "timeInDeptP90", "waitAvg", "deskWait", "overtime", "busy", "patients"],
    // Clinic day types (there are no walk-ins to surge).
    days: {
      normal: { label: "Normal day", breaks: false, outages: 0, down: false },
      busy:   { label: "Busy day", what: "Over-booked: 6 patients per slot instead of 5, visits 15% longer", size: 1.2, dur: 1.15, breaks: false, outages: 0, down: false },
      worst:  { label: "Worst day", what: "Busy day, plus an ECG room out of action from 11:00 to 13:00 and two clinicians starting 30 minutes late", size: 1.2, dur: 1.15, breaks: false, outages: 0, down: "g2", downAt: 660, downFor: 120, lateStart: ["c1", "c2"], lateBy: 30 }
    }
  };
  var CBASE = { queue: "shared", algo: "engine", onDeck: true, buffer: 10, pull: true, grace: null, dropSkip: false, layout: "default", breaksBlocked: false, lengthAware: false, float: false, checkin: "kiosk", named: true, stagger: false };
  COP.presets = [
    { id: "today", short: "Today", name: "Today (as described)", what: "Front-desk check-in by a coordinator, patients called by name to each room, booked to a named clinician, blocks of 5 every 15 minutes.",
      setup: extend(CBASE, { algo: "alg1", checkin: "desk", onDeck: false, callDelay: 1.5 }) },
    { id: "slotiq", short: "Slot IQ", name: "Slot IQ (our engine)", what: "Kiosk check-in, then the Slot IQ engine decides: one queue per step in check-in order, one patient on deck at each busy room who goes straight in when it frees, called by number. Still a named clinician.",
      setup: extend(CBASE, {}) },
    { id: "pooled", short: "Next free clinician", name: "Slot IQ + next free clinician", what: "As Slot IQ, but the review is with the next free clinician in the session (if clinically acceptable).",
      setup: extend(CBASE, { named: false }) },
    { id: "stagger", short: "Staggered", name: "Slot IQ + staggered booking", what: "As Slot IQ, with appointments spread every 3 minutes instead of 5 at once.",
      setup: extend(CBASE, { stagger: true }) }
  ];

  var api = { lab: LAB, cop: COP };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SlotIQLabSites = api;
})(this);
