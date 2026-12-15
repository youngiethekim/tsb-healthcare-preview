/* Set-up modeller: runs the site's day many times under each set-up and
 * compares the results, so a site can see which set-up works best before
 * changing anything. Same simulated days for every set-up (see labsim.js).
 * Site and set-ups come from labsites.js, chosen by config.labsim.
 */
(function (VP) {
var K = VP.kit, CFG = K.CFG, ic = K.ic, btn = K.btn, esc = K.esc;
var SIM = window.SlotIQLabSim, SITES = window.SlotIQLabSites;
if (!SIM || !SITES || !CFG.labsim) return;
var SITE = SITES[CFG.labsim];

/* What each measure means, how to show it, and the pilot target from the review. */
var M = {
  onTime:        { name: "Booked on time", hint: "called within 5 min of appointment", pct: true, better: "high", target: 0.9 },
  walkAvg:       { name: "Walk-in wait", hint: "average", min: true, better: "low", target: 15 },
  walkP90:       { name: "Slowest 10% of walk-ins", hint: "1 in 10 waited longer", min: true, better: "low", target: 45 },
  emergAvg:      { name: "Emergency wait", hint: "average", min: true, better: "low", target: 5 },
  dropAvg:       { name: "Drop-off wait", hint: "drop-offs and kit pick-ups", min: true, better: "low", target: 5 },
  inBuilding:    { name: "Booked time in building", hint: "arrival to finished", min: true, better: "low" },
  overtime:      { name: "Overtime", hint: "last patient after closing", min: true, better: "low" },
  busy:          { name: "Rooms busy", hint: "share of open hours with a patient", pct: true, better: "info" },
  patients:      { name: "Patients seen", hint: "per day", num: true, better: "high" },
  timeInDept:    { name: "Time in department", hint: "average, arrival to last step", min: true, better: "low" },
  timeInDeptP90: { name: "Slowest 10%", hint: "time in department", min: true, better: "low" },
  waitAvg:       { name: "Wait before each step", hint: "average", min: true, better: "low" },
  deskWait:      { name: "Front-desk queue", hint: "average wait to check in", min: true, better: "low" }
};
var LEVERS = SITE.id === "cop" ? [
  ["checkin", "Check-in", [["desk", "Front desk"], ["kiosk", "Kiosk"]]],
  ["onDeck", "On deck", [[false, "Off"], [true, "On"]]],
  ["named", "Clinician", [[true, "Named"], [false, "Next free"]]],
  ["stagger", "Booking", [[false, "5 every 15 min"], [true, "Every 3 min"]]],
  ["buffer", "Arrive early", [[0, "0"], [10, "10 min"], [15, "15 min"]]]
] : [
  ["queue", "Queue", [["separate", "Line per room"], ["shared", "One shared"]]],
  ["algo", "Priority", [["engine", "Slot IQ engine"], ["alg1", "Algorithm 1"], ["alg3", "Algorithm 3"], ["cap30", "30-min cap"]]],
  ["onDeck", "On deck", [[false, "Off"], [true, "On"]]],
  ["buffer", "Check in early", [[0, "0"], [10, "10 min"], [15, "15 min"]]],
  ["pull", "Early patients", [[false, "Strict times"], [true, "Pull forward"]]],
  ["grace", "Late rule", [[null, "None"], [10, "10-min grace"]]],
  ["dropSkip", "Drop-offs", [[false, "Normal queue"], [true, "Skip the line"]]],
  ["layout", "Rooms", [["specialized", "Specialized"], ["bytype", "By test type"], ["overlapping", "Overlapping"], ["flexible", "Flexible"]]],
  ["breaksBlocked", "Breaks", [[false, "Not blocked"], [true, "Blocked"]]],
  ["lengthAware", "Visit length", [[false, "Ignored"], [true, "Protect ECG"]]],
  ["float", "Float station", [[false, "No"], [true, "On alert"]]]
];

var st = { day: "busy", n: 40, include: {}, custom: null, results: {}, running: false, progress: 0, matrix: false };
SITE.presets.forEach(function (p) { st.include[p.id] = true; });

/* Every row runs on the room plan from views/rooms.js. When it differs from the original,
   a reference row runs the recommended set-up on the original rooms. */
function RS() { return VP.rooms ? VP.rooms.site() : SITE; }
function SIG() { return VP.rooms ? VP.rooms.sig() : "base"; }
function list() {
  var site = RS(), sig = SIG();
  var L = SITE.presets.filter(function (p) { return st.include[p.id]; }).map(function (p) { return { id: p.id, name: p.name, what: p.what, setup: p.setup, site: site, sig: sig }; });
  if (st.custom) L.push({ id: "custom", name: "Your set-up", what: "Built with the levers below.", setup: st.custom, site: site, sig: sig });
  if (sig !== "base") L.push({ id: "orig", ref: true, name: recP().name + " · original rooms", what: "For comparison: " + recP().name.toLowerCase() + " set-up on the " + SITE.stations.length + " rooms you started with.", setup: recP().setup, site: SITE, sig: "base" });
  return L;
}
function key(p, day, n) { return JSON.stringify(p.setup) + "|" + day + "|" + n + "|" + p.sig; }
function fmtv(m, v) { if (v == null || isNaN(v)) return "–"; if (M[m].pct) return (v * 100).toFixed(1) + "%"; if (M[m].num) return Math.round(v); return (v < 10 ? v.toFixed(1) : Math.round(v)) + " min"; }
function tgt(m) { var t = M[m].target; return M[m].pct ? Math.round(t * 100) + "%" : t + " min"; }
function meets(m, v) { var t = M[m].target; if (t == null) return null; return M[m].better === "high" ? v >= t : v <= t; }

/* Run every included set-up (and day type for the matrix) in small chunks so the page stays responsive. */
function runAll() {
  var jobs = [], days = st.matrix ? ["normal", "busy", "worst"] : [st.day];
  list().forEach(function (p) { days.forEach(function (d) { if (!st.results[key(p, d, st.n)]) jobs.push([p, d]); }); });
  if (!jobs.length) { VP.render(); return; }
  st.running = true; st.progress = 0; var total = jobs.length * st.n, doneN = 0;
  var acc = {};
  (function step() {
    var j = jobs[0]; if (!j) { st.running = false; VP.render(); return; }
    var k = key(j[0], j[1], st.n); acc[k] = acc[k] || [];
    var from = acc[k].length, until = Math.min(st.n, from + 4);
    for (var i = from; i < until; i++) acc[k].push(SIM.measure(SIM.run(SIM.day(j[0].site, j[0].setup, j[1], i + 1))));
    doneN += until - from; st.progress = doneN / total;
    if (acc[k].length >= st.n) { st.results[k] = SIM.summarize(acc[k]); jobs.shift(); }
    VP.render();
    setTimeout(step, 0);
  })();
}

function verdict(rows) {
  // Best = meets the most pilot targets; ties go to the shorter wait (lab) or time in department (clinic).
  var scored = rows.filter(function (r) { return r.res; }).map(function (r) {
    var met = 0, tot = 0; SITE.measures.forEach(function (m) { var x = meets(m, r.res[m]); if (x != null) { tot++; if (x) met++; } });
    return { r: r, met: met, tot: tot, tie: SITE.id === "cop" ? r.res.timeInDept : r.res.walkAvg - r.res.onTime * 100 };
  }).sort(function (a, b) { return b.met - a.met || a.tie - b.tie; });
  return scored[0];
}

function render() {
  var rows = list().map(function (p) { return { p: p, res: st.results[key(p, st.day, st.n)] }; });
  var need = rows.some(function (r) { return !r.res; }) || (st.matrix && list().some(function (p) { return ["normal", "busy", "worst"].some(function (d) { return !st.results[key(p, d, st.n)]; }); }));
  if (need && !st.running) setTimeout(runAll, 0);
  var D = (SITE.days && SITE.days[st.day]) || SIM.DAYS[st.day];
  var h = '<div class="mdhead"><div><small>Model</small><b>' + esc(SITE.name) + "</b><span>" + esc(SITE.note) + '</span></div><div class="mdctl">' +
    '<div class="mseg" role="group" aria-label="Day">' + ["normal", "busy", "worst"].map(function (d) { var dd = (SITE.days && SITE.days[d]) || SIM.DAYS[d]; return '<button aria-pressed="' + (st.day === d) + '" data-a="mdday" data-v="' + d + '">' + esc(dd.label) + "</button>"; }).join("") + "</div>" +
    '<div class="mseg" role="group" aria-label="Days to simulate">' + [20, 40, 100].map(function (n) { return '<button aria-pressed="' + (st.n === n) + '" data-a="mdn" data-v="' + n + '">' + n + " days</button>"; }).join("") + "</div></div></div>" +
    '<p class="sub mddesc">' + esc(D.what || (st.day === "normal" ? "Walk-ins at the usual rate, no breaks." : st.day === "busy" ? "Walk-ins 30% above normal, with staff breaks." : "Busy day, plus emergencies at 30% of walk-ins, three 15-45 minute room outages and one room down from 11:00.")) + "</p>";
  if (VP.rooms) h += '<div class="mdrooms">' + VP.rooms.card({ layout: recP().setup.layout }) + (VP.enabled("floor") ? '<p class="sub">Or edit rooms right on the floor: ' + K.btn("mdfloor", "Edit rooms on the floor", "sm", "") + "</p>" : "") + "</div>";
  if (st.running) h += '<div class="mdprog"><i style="width:' + Math.round(st.progress * 100) + '%"></i><span>Simulating ' + st.n + " days per set-up… " + Math.round(st.progress * 100) + "%</span></div>";

  var v = verdict(rows);
  if (v && !st.running) {
    var r = v.r, R = r.res;
    h += '<div class="mdverdict">' + ic("check") + "<div><small>Best on a " + esc(D.label.toLowerCase()) + "</small><b>" + esc(r.p.name) + "</b><span>" +
      (SITE.id === "cop" ? "Patients spend " + Math.round(R.timeInDept) + " min in the department on average (slowest 10%: " + Math.round(R.timeInDeptP90) + " min), waiting " + R.waitAvg.toFixed(1) + " min before each step."
        : Math.round(R.onTime * 100) + "% of booked patients on time, walk-ins wait " + Math.round(R.walkAvg) + " min on average (slowest 10%: " + Math.round(R.walkP90) + " min), emergencies " + R.emergAvg.toFixed(1) + " min.") +
      (v.tot ? " Meets " + v.met + " of " + v.tot + " pilot targets." : "") + "</span></div></div>";
  }

  // results table
  var ms = SITE.measures;
  var bestOf = {}; ms.forEach(function (m) { var vals = rows.filter(function (r) { return r.res; }).map(function (r) { return r.res[m]; }); if (!vals.length || M[m].better === "info") return; if (Math.max.apply(null, vals) - Math.min.apply(null, vals) < 1e-9) return; bestOf[m] = M[m].better === "high" ? Math.max.apply(null, vals) : Math.min.apply(null, vals); });
  h += '<div class="mdtable"><table><thead><tr><th>Set-up</th>' + ms.map(function (m) { return "<th>" + esc(M[m].name) + "<small>" + esc(M[m].hint) + (M[m].target != null ? " · target " + tgt(m) : "") + "</small></th>"; }).join("") + "<th></th></tr></thead><tbody>" +
    rows.map(function (r) {
      return '<tr class="' + (v && v.r === r ? "best" : "") + (r.p.ref ? " mdref" : "") + '"><th><b>' + esc(r.p.name) + "</b><small>" + esc(r.p.what) + "</small></th>" + ms.map(function (m) {
        if (!r.res) return '<td class="pend">…</td>';
        var x = r.res[m], ok = meets(m, x), top = bestOf[m] != null && Math.abs(x - bestOf[m]) < 1e-9;
        return '<td class="' + (ok === true ? "ok" : ok === false ? "no" : "") + (top ? " mbest" : "") + '">' + fmtv(m, x) + "</td>";
      }).join("") + (r.p.ref ? "<td></td></tr>" : '<td><button class="btn sm" data-a="mdplay" data-v="' + r.p.id + '">' + ic("play") + "Play</button></td></tr>");
    }).join("") + "</tbody></table></div>";
  h += '<p class="sub mdkey"><span class="k ok"></span>meets the pilot target <span class="k no"></span>misses it <b>Bold</b> best of these set-ups</p>';

  // bars for the two headline measures
  var bars = SITE.id === "cop" ? ["timeInDept", "waitAvg"] : ["onTime", "walkAvg"];
  h += '<div class="mdbars">' + bars.map(function (m) {
    var vals = rows.filter(function (r) { return r.res; }), max = Math.max.apply(null, vals.map(function (r) { return r.res[m]; }).concat([M[m].pct ? 1 : 1]));
    return '<div class="mdbar card"><h3>' + esc(M[m].name) + "</h3>" + vals.map(function (r) {
      var x = r.res[m], w = Math.max(2, Math.round(x / max * 100)), ok = meets(m, x);
      return '<div class="mdb"><span>' + esc(r.p.name) + '</span><i><u class="' + (ok === false ? "no" : ok ? "ok" : "") + '" style="width:' + w + '%"></u></i><b>' + fmtv(m, x) + "</b></div>";
    }).join("") + (M[m].target != null ? '<small class="sub">Target: ' + (M[m].better === "high" ? "at least " : "at most ") + tgt(m) + "</small>" : "") + "</div>";
  }).join("") + "</div>";

  // all three day types
  h += '<div class="card mdmx"><div class="mdmxh"><h3>Every day type</h3>' + btn("mdmatrix", st.matrix ? "Hide" : "Compare normal, busy and worst days", st.matrix ? "" : "primary", "") + "</div>";
  if (st.matrix) {
    var hm = SITE.id === "cop" ? "timeInDept" : "onTime", hm2 = SITE.id === "cop" ? "timeInDeptP90" : "walkAvg";
    h += '<div class="tblwrap"><table><thead><tr><th>Set-up</th>' + ["normal", "busy", "worst"].map(function (d) { var dd = (SITE.days && SITE.days[d]) || SIM.DAYS[d]; return "<th>" + esc(dd.label) + "<small>" + esc(M[hm].name) + " · " + esc(M[hm2].name) + "</small></th>"; }).join("") + "</tr></thead><tbody>" +
      list().map(function (p) { return "<tr><th>" + esc(p.name) + "</th>" + ["normal", "busy", "worst"].map(function (d) { var x = st.results[key(p, d, st.n)]; return "<td>" + (x ? fmtv(hm, x[hm]) + " · " + fmtv(hm2, x[hm2]) : "…") + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
  }
  h += "</div>";

  // set-ups to include + custom levers
  h += '<div class="card"><h3>Set-ups to compare</h3><div class="mdpicks">' + SITE.presets.map(function (p) { return '<button class="mdpick" aria-pressed="' + !!st.include[p.id] + '" data-a="mdinc" data-v="' + p.id + '"><b>' + esc(p.name) + "</b><small>" + esc(p.what) + "</small></button>"; }).join("") + "</div>" +
    '<div class="mdcustom"><div class="mdmxh"><h3>Build your own set-up</h3>' + (st.custom ? btn("mdcustom", "Remove", "", "off") : btn("mdcustom", "Start from " + recP().name, "primary", recP().id)) + "</div>" +
    (st.custom ? '<div class="mdlevers">' + LEVERS.map(function (L) {
      return '<div class="mdlever"><small>' + esc(L[1]) + '</small><div class="mseg">' + L[2].map(function (o) { return '<button aria-pressed="' + (st.custom[L[0]] === o[0]) + '" data-a="mdlever" data-v="' + L[0] + "|" + JSON.stringify(o[0]) + '">' + esc(o[1]) + "</button>"; }).join("") + "</div></div>";
    }).join("") + "</div>" : '<p class="sub">Change one lever at a time and watch the numbers move.</p>') + "</div></div>";

  // method and assumptions
  h += '<details class="card mdhow"><summary>How this works, and what is assumed</summary><p>Each set-up runs the same ' + st.n + " simulated days in 15-second steps: the same patients arrive at the same times, with the same lateness, no-shows and visit lengths. Only the set-up changes, so differences come from the set-up, not from luck. This follows the method of TSB's queue design review.</p>" +
    "<ul>" + assumptions().map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul><p><b>All inputs are assumptions</b> until real visit times and walk-in counts are logged. Comparisons between set-ups are the most reliable output; exact minutes will move.</p></details>";
  return h;
}
function assumptions() {
  var s = RS(), t = s.types, a = [];
  a.push("Open " + hm(s.open) + " to " + hm(s.close) + "; " + s.stations.length + " rooms (" + s.stations.map(function (x) { return x.name; }).join(", ") + ")" + (SIG() !== "base" ? ", changed from the original " + SITE.stations.length + "; bookings follow the original diary" : "") + ".");
  a.push("Visit length (average, varies patient to patient): " + Object.keys(t).map(function (k) { return t[k].name + " " + t[k].dur + " min"; }).join(", ") + ".");
  if (s.booking) a.push("Booking grid: " + s.booking.lab.slot + "-minute lab slots in rooms 1-4, " + s.booking.ecg.slot + "-minute ECG slots.");
  if (s.clinicBooking) a.push("Booked in blocks of " + s.clinicBooking.size + " every " + s.clinicBooking.every + " minutes, two sessions.");
  if (s.walkins && s.walkins.length) a.push("Walk-ins by hour from opening: " + s.walkins.join(", ") + " (about " + s.walkins.reduce(function (x, y) { return x + y; }, 0) + " a day); emergencies " + Math.round(s.emergencyShare * 100) + "% of walk-ins; never turned away.");
  a.push("No-shows " + Math.round(s.noShow * 100) + "%; patients arrive on average " + s.late.mean + " min after the time they were told, give or take " + s.late.sd + " min.");
  a.push("Calling someone in costs " + s.callDelay + " min, or " + s.deckDelay + " min if they are on deck.");
  if (s.breakMinutes) a.push("Busy and worst days: one " + s.breakMinutes + "-minute break per room from " + hm(s.breakStart) + ".");
  if (s.deskMinutes) a.push("Front-desk check-in takes " + s.deskMinutes + " min per patient with one coordinator; kiosk check-in has no queue.");
  return a;
}
function hm(t) { return K.fmt(t); }
function recP() { return SITE.presets.filter(function (p) { return p.id === "slotiq"; })[0] || SITE.presets[0]; } // our engine


VP.component({
  id: "modeller", order: 12, staff: true, name: "Set-up modeller", product: "Slot IQ Insight", icon: "stats", title: "Set-up modeller",
  blurb: "Which set-up works best here? Every option runs the same simulated days, so you can compare them fairly before changing anything on the floor.",
  render: render,
  actions: {
    mdday: function (v) { st.day = v; },
    mdn: function (v) { st.n = +v; },
    mdinc: function (v) { st.include[v] = !st.include[v]; },
    mdmatrix: function () { st.matrix = !st.matrix; },
    mdcustom: function (v) {
      if (v === "off") { st.custom = null; return; }
      var p = SITE.presets.filter(function (x) { return x.id === v; })[0] || SITE.presets[0];
      st.custom = JSON.parse(JSON.stringify(p.setup));
    },
    mdlever: function (v) { var i = v.indexOf("|"); st.custom = JSON.parse(JSON.stringify(st.custom)); st.custom[v.slice(0, i)] = JSON.parse(v.slice(i + 1)); },
    mdfloor: function () { if (VP.floor) { var F = VP.floor.state(); if (!F.edit) VP.act.fledit(); } VP.setView("floor", true); },
    mdplay: function (v) {
      var p = v === "custom" ? { id: "custom", setup: st.custom, name: "Your set-up" } : SITE.presets.filter(function (x) { return x.id === v; })[0];
      if (VP.floor) VP.floor.load(p, st.day);
      VP.setView("floor", true);
    }
  }
});
VP.modeller = { site: SITE, measures: M };
})(window.VP);
