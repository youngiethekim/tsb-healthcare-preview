/* Demo site: Cardiothoracic Outpatients (COP), University Hospital of Wales.
 *
 * Loaded after ../config.js and overrides it. Built from the patient journey
 * the department described to TSB (October 2026): 10 consulting rooms,
 * 2 echo rooms, a cardiac imaging suite, 2 ECG rooms, 2 observation rooms,
 * up to 60 patients a session, 2 sessions a day, several rooms per visit.
 * Booking stays in their PMS, so there is no online booking here: arrival,
 * check-in, one queue, calling by number, and the live floor.
 *
 * Patients and times are made up. Durations and the share of patients who need
 * each test are estimates to confirm with the department.
 */
(function (C) {
  "use strict";
  function set(k, v) { C[k] = v; }

  set("components", ["process", "pass", "flow", "floor", "modeller", "journeys", "itinerary", "kiosk", "display", "stations", "rules", "insight"]);
  set("labsim", "cop");                     // Play a day + Set-up modeller run the clinic model in labsites.js
  set("locale", "en-GB");
  set("timeFormat", "24h");
  set("languages", ["English", "Cymraeg", "Français", "中文", "ਪੰਜਾਬੀ", "Español"]);
  set("videoUrl", null);
  set("selfBooking", null);                 // no online or pick-your-time booking: booking stays in PMS
  set("demoTabs", [{ label: "All Slot IQ components", href: "../" }]);

  set("site", {
    name: "University Hospital of Wales",
    note: "· Cardiothoracic Outpatients (demo)",
    address: "Cardiothoracic Outpatients · University Hospital of Wales (example directions)",
    mapsUrl: "https://www.google.com/maps/dir/?api=1&destination=University+Hospital+of+Wales+Cardiff",
    assistantPhone: "",
    passBaseUrl: "https://slotiq.example/v/",
    qrPrefix: "SLOTIQ-VISIT-",
    refPrefix: "COP-"
  });

  // `where` is "<department>, <area>": directions use the area.
  set("types", [
    { id: "obs",     name: "Observations",     short: "Obs",     dur: 5,  where: "Cardiothoracic Outpatients, Observation rooms", color: "#12a89d", dark: "#0e877e", colorName: "teal" },
    { id: "ecg",     name: "ECG",              short: "ECG",     dur: 8,  where: "Cardiothoracic Outpatients, ECG rooms",         color: "#e0605e", dark: "#c94a48", colorName: "red" },
    { id: "echo",    name: "Echocardiogram",   short: "Echo",    dur: 30, where: "Cardiothoracic Outpatients, Echo rooms",        color: "#9a63d8", dark: "#8350c4", colorName: "purple" },
    { id: "imaging", name: "Cardiac imaging",  short: "Imaging", dur: 40, where: "Cardiothoracic Outpatients, Cardiac Imaging Suite", color: "#4f86e8", dark: "#3a6fd0", colorName: "blue" },
    { id: "review",  name: "Clinician review", short: "Review",  dur: 20, where: "Cardiothoracic Outpatients, Consulting rooms",  color: "#d98a14", dark: "#b56f08", colorName: "orange" }
  ]);

  var rooms = [
    { id: "o1", name: "Observations 1", type: "obs", level: 1 }, { id: "o2", name: "Observations 2", type: "obs", level: 1 },
    { id: "g1", name: "ECG room 1", type: "ecg", level: 1 }, { id: "g2", name: "ECG room 2", type: "ecg", level: 1 },
    { id: "h1", name: "Echo room 1", type: "echo", level: 1 }, { id: "h2", name: "Echo room 2", type: "echo", level: 1 },
    { id: "i1", name: "Cardiac Imaging Suite", type: "imaging", level: 1 }
  ];
  for (var n = 1; n <= 10; n++) rooms.push({ id: "c" + n, name: "Consulting room " + n, type: "review", level: 1 });
  set("rooms", rooms);

  set("rules", [
    { id: "obsFirst", kind: "first", type: "obs", on: true,
      label: "Observations first",
      desc: "The nursing team checks vital observations before any test or review." },
    { id: "ecgFirst", kind: "before", first: "ecg", then: "echo", on: true,
      label: "ECG before echocardiogram",
      desc: "Echo rooms are only offered once the ECG is done." },
    { id: "reviewLast", kind: "last", type: "review", on: true,
      label: "Clinician review comes last",
      desc: "The patient is called for review once every test on the visit is done." }
  ]);

  // One floor, drawn in three bands. Room ids match `rooms`.
  var places = [["kiosk", 34, 244, 66, 52, "Check-in", 1], ["w1", 108, 244, 210, 52, "Waiting area", 1],
    ["o1", 326, 244, 96, 52, "Obs 1", 1], ["o2", 428, 244, 96, 52, "Obs 2", 1], ["desk", 530, 244, 100, 52, "Coordinator", 1],
    ["g1", 34, 138, 92, 52, "ECG 1", 1], ["g2", 132, 138, 92, 52, "ECG 2", 1], ["h1", 230, 138, 92, 52, "Echo 1", 1], ["h2", 328, 138, 92, 52, "Echo 2", 1],
    ["i1", 426, 138, 204, 52, "Cardiac Imaging Suite", 1]];
  for (var c = 1; c <= 10; c++) places.push(["c" + c, 34 + (c - 1) * 60, 32, 56, 52, "Room " + c, 1]);
  set("map", {
    elevator: false,
    places: places,
    corridors: { 1: 217 },
    floors: [[1, 10, "CONSULTING ROOMS"], [1, 116, "TESTS · ECG · ECHO · IMAGING"], [1, 222, "ENTRANCE · WAITING · OBSERVATIONS"]],
    beacons: [[26, 217], [214, 217], [420, 217], [610, 217]]
  });

  set("kiosk", { confirmContact: true, phoneOnFile: "07••• •••142" });
  // Calling screen in NHS Wales-style colours and bilingual signage, Welsh first.
  // Palette only: no NHS or health board logo without their permission.
  // Welsh wording is a draft for a Welsh speaker to check.
  set("display", {
    title: "Cleifion Allanol Cardiothorasig · Cardiothoracic Outpatients",
    subtitle: "Ysbyty Athrofaol Cymru · University Hospital of Wales",
    greetings: ["Bore da · Good morning", "Prynhawn da · Good afternoon", "Noswaith dda · Good evening"],
    labels: {
      calling: "Galw nawr · Now calling", goTo: "Ewch i · Please go to", deck: "Nesaf wrth y drws · On deck",
      deckHint: "Byddwch yn barod · Get ready, you are next", nextFor: "Nesaf · Next for", then: "wedyn · then",
      next: "Nesaf · Up next", inOrder: "Yn eu trefn · In order", waiting: "yn aros · waiting", about: "tua · about",
      idle: "Eisteddwch, byddwn yn galw eich rhif · Please take a seat, we will call your number",
      none: "Neb arall yn aros · Nobody else is waiting", powered: "Slot IQ gan TSB Healthcare"
    },
    // NHS Wales-style blues and yellow on the simulation's board layout
    theme: { board: "#003087", board2: "#005eb8", panel: "rgba(255,255,255,.08)", line: "rgba(255,255,255,.2)", text: "#ffffff", muted: "#d0e3f5", tile: "#ffffff", tileText: "#212b32", accent: "#ffb81c", fresh: "#ffb81c", freshText: "#212b32", logo: "#41b6e6" }
  });
  set("flow", {
    clinics: ["Cardiothoracic Outpatients"],
    blurb: "Every patient from arrival to done: referred and booked in PMS, then one queue across all 17 rooms. Observations first, ECG before echo, clinician review last. Board shows each patient as a card; Clinics lists what needs attention.",
    sources: [["GP", "GP referral"], ["Specialist", "Internal specialist"], ["Centre", "Other centre"]]
  });

  set("content", {
    bring: ["This pass, on your phone or printed", "Your appointment letter", "A list of the medicines you take", "Something to read. Your visit may take about 2 hours."],
    prep: ["Arrive 10 minutes before your appointment time.", "Wear a top that is easy to open for the ECG and echo.", "Take your usual medicines unless your letter says otherwise."],
    staffMessages: ["The clinic is running about 15 minutes behind. Thank you for waiting.", "Please come to the coordinator desk when you can.", "Please return to the waiting area. You will be called soon."],
    screenNotes: ["We call numbers, never names. Your number is on your pass.", "Please hand your outcome form to the coordinator before you leave.", "Rydym yn galw rhifau, nid enwau · We call numbers, not names."],
    announcements: ["Consulting room 3 is running about 20 minutes behind.", "Echo is running on time this afternoon."],
    surveyFix: ["Signs were unclear", "Calls were easy to miss", "The phone was confusing", "Nothing, all good"]
  });

  set("demo", {
    seed: 20261201, open: 510, warmUp: 25, arriveBy: "09:00",
    sessions: [[510, 690], [780, 960]],      // morning and afternoon sessions: 12 slots each (last 11:15, 15:45)
    batch: { every: 15, size: 5, spread: 8 }, // booked in blocks: 5 patients per 15-minute slot = 60 a session
    bookedShare: 1,                          // everyone is booked in PMS; no walk-ins
    sources: ["GP referral", "Internal specialist", "Other centre"],
    patientName: "Sam Evans", patientCall: "B-052", clinicName: "Cardiothoracic Outpatients", patientDob: "1971-06-04",
    mix: { obs: 1, ecg: 0.6, echo: 0.15, imaging: 0.08, review: 0.95 },
    names: ["Rhys Jones", "Megan Davies", "Gareth Williams", "Siân Evans", "Owen Thomas", "Catherine Roberts", "Dylan Hughes", "Ffion Lewis", "Huw Morgan", "Bethan Griffiths",
      "Iwan Price", "Lowri Edwards", "Tomos Jenkins", "Carys Phillips", "Aled Parry", "Nia Rees", "Emyr Powell", "Elin James", "Dafydd Owen", "Mared Harris",
      "Priya Shah", "Tariq Hussain", "Joanna Kowalski", "Ahmed Ali", "Grace Okafor", "Liam Murphy", "Hannah Clarke", "Peter Walsh", "Amira Hassan", "Callum Reid"]
  });

  set("process", {
    heading: "Your patient journey, step by step",
    blurb: "Cardiothoracic Outpatients today, and what Slot IQ changes at each step. Booking stays in your PMS.",
    intro: "Slot IQ starts when the patient arrives. It replaces calling by name, manual check-in at the desk and guesswork about who is where. It holds no clinical data: a name, a number, a room and a time.",
    kicker: "Cardiothoracic Outpatients · patient journey",
    // [number, label, colour, icon]
    facts: [["17", "rooms: 10 consulting, 2 echo, 2 ECG, 2 observation, 1 imaging", "#4ccbe8", "door"], ["60", "patients per session", "#ffc83d", "people"], ["2", "sessions a day", "#7fe0bd", "clock"], ["0", "names called aloud", "#ff8f7a", "sound"]],
    stages: [
      { id: "before", label: "Before the visit", icon: "mail" },
      { id: "arrive", label: "Arriving", icon: "hello" },
      { id: "clinic", label: "In the clinic", icon: "heart" },
      { id: "leave", label: "Leaving", icon: "door" }
    ],
    steps: [
      { stage: "before", icon: "route", today: "Patients are referred electronically by GPs, internal specialists and other centres, then triaged by a cardiologist or cardiothoracic surgeon.", slotiq: "No change. Slot IQ starts after triage.", same: true },
      { stage: "before", icon: "mail", today: "Medical Records book the appointment in PMS and send a letter and text reminders.", slotiq: "Booking stays in PMS. Slot IQ reads the day's clinic list and adds a Digital Visit Pass link to the text reminder: one QR code and one number for every room.", see: "pass" },
      { stage: "before", icon: "form", today: "Not part of the process today (new with Slot IQ).", slotiq: "The coordinator plans each patient's itinerary: which steps, in what order, planned times and notes. It goes to their pass before they arrive.", see: "itinerary" },
      { stage: "arrive", icon: "voice", today: "The patient presents at the front desk. A coordinator checks them in on PMS and confirms demographics and contact details verbally.", slotiq: "The patient scans the pass at a check-in kiosk and confirms their mobile number on screen. If it has changed, the coordinator gets a flag. No queue at the desk.", see: "kiosk" },
      { stage: "arrive", icon: "chair", today: "Patients sit in the general waiting area.", slotiq: "Same waiting area. The screen shows numbers, never names, and who is next. The pass shows what is next and an estimated wait.", see: "display" },
      { stage: "clinic", icon: "voice", today: "Notes go to the nursing team, who call the patient by name for vital observations.", slotiq: "Slot IQ calls the next patient by number to whichever observation room is free. The nurse taps Arrived, then Done.", see: "stations" },
      { stage: "clinic", icon: "chair", today: "Patients go back to the waiting area between each room.", slotiq: "They still wait between rooms, but their phone and the screen tell them when and where to go next. Staff see every patient's stops live.", see: "journeys" },
      { stage: "clinic", icon: "voice", today: "ECG technicians call the patient by name to the ECG room.", slotiq: "Called by number to the first free ECG room, only after observations (a visit rule).", see: "rules" },
      { stage: "clinic", icon: "voice", today: "Physiologists may call the patient for an echocardiogram.", slotiq: "Only patients who need an echo are called, and only after their ECG. Both echo rooms share one queue.", see: "flow" },
      { stage: "clinic", icon: "voice", today: "The relevant clinician calls the patient by name for review.", slotiq: "Clinician review comes last, once every test is done. Called by number to the consulting room.", see: "flow" },
      { stage: "leave", icon: "form", today: "Patients hand an outcome form to the coordinator on departure.", slotiq: "Kept as it is at first. The final check-out is timed, so every visit shows in Analytics.", see: "insight" },
      { stage: "leave", icon: "form", today: "The coordinator updates PMS with the outcome: future appointments, imaging and tests, referrals, procedures and admissions.", slotiq: "No change. Outcomes stay in PMS.", same: true }
    ],
    questions: [
      "Is each patient booked to a named consultant, or can any free clinician in the session see them? The demo uses the next free consulting room.",
      "Does the Cardiac Imaging Suite run inside the same clinic visit, or as separate appointments?",
      "Which PMS do you use, and can it share the day's clinic list with Slot IQ (and receive arrival times back)?",
      "Should the outcome form go digital later, or stay on paper?",
      "Do kiosks and the display need Welsh as well as English? The pass has a draft Welsh option."
    ]
  });
})(window.VISIT_PASS_CONFIG);
