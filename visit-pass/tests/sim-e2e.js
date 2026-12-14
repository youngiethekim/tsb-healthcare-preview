/* Browser tests for the Visit Pass simulator and overview page.
     npm i playwright && node visit-pass/tests/sim-e2e.js
   Opens pages from disk. The overview uses site-absolute paths, so those requests
   are served from the repository through Playwright routing (no server needed). */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const SIM = "file://" + path.resolve(__dirname, "..", "simulator", "index.html");
const OUT = (process.env.SHOTS_DIR || require("os").tmpdir() + "/visit-pass-shots") + "/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  async function open(q, w, h) {
    const p = await browser.newPage({ viewport: { width: w || 1440, height: h || 900 } });
    p.on("pageerror", e => errs.push(e.message));
    await p.goto(SIM + (q || ""));
    await p.waitForSelector("#main h1");
    return p;
  }
  const st = p => p.evaluate(() => { const S = SlotIQSim.state, a = S.appts[SlotIQSim.sim.featuredAppt]; return { phase: a && a.phase, view: SlotIQSim.U.view, step: SlotIQSim.sim.stepIndex(), over: SlotIQSim.sim.over() }; });
  const click = async (p, sel) => { const h = await p.$(sel); if (!h) return false; await h.evaluate(e => e.dispatchEvent(new MouseEvent("click", { bubbles: true }))); await p.waitForTimeout(60); return true; };
  // follow the guided tour: click the highlighted control, confirming any dialog with its prefilled reason
  async function tour(p, max) {
    for (let i = 0; i < max; i++) {
      if (!(await p.$(".hint"))) await click(p, '[data-a="goto"]');
      if (!(await click(p, ".hint"))) return;
      if (await p.$('[data-a="doask"]')) await click(p, '[data-a="doask"]');
    }
  }

  /* ---- scenario 1: one event log, every view ---- */
  let p = await open();
  ok((await st(p)).view === "patient", "guided tour opens on the patient pass");
  ok(/DEMO|synthetic|fictional/i.test(await p.locator(".demo-flag").textContent()), "simulation banner is visible");
  await click(p, '[data-a="pact"][data-v="arrive_facility"]');
  ok((await st(p)).phase === "at_facility", "patient 'I'm in the building' records facility arrival");
  ok((await st(p)).view === "kiosk", "tour moves on to the kiosk");
  await click(p, ".hint");
  let s = await st(p);
  ok(s.phase === "arrived", "kiosk scan records department arrival only (registration pending)");
  ok(s.view === "dept", "tour moves on to Lab reception");
  ok(await p.locator('[data-a="call_next"]').count() === 0, "reception has no call button");
  await p.evaluate(() => { SlotIQSim.U.role.dept = "technician"; SlotIQSim.render(); });
  ok(await p.locator('[data-a="do"][data-v^="call|ap-SIM-1001"]').count() === 0, "technician cannot call an unregistered patient");
  await p.evaluate(() => { SlotIQSim.U.role.dept = "reception"; SlotIQSim.render(); });
  await click(p, '[data-a="do"][data-v^="verify|ap-SIM-1001"]');
  ok((await st(p)).phase === "waiting", "reception verification puts Alex in the queue");
  for (const k of ["call", "ready", "start", "complete"]) await click(p, '[data-a="do"][data-v^="' + k + '|ap-SIM-1001"]');
  ok((await st(p)).phase === "completed", "technician calls, confirms readiness, starts and completes");
  await p.evaluate(() => { SlotIQSim.U.view = "patient"; SlotIQSim.render(); });
  ok(/Go to ECG/.test(await p.locator(".ph-now").textContent()), "patient pass now directs Alex to ECG");
  await p.evaluate(() => { SlotIQSim.U.view = "leadership"; SlotIQSim.render(); });
  ok(/Completed services\s*1/.test(await p.locator(".cards").textContent()), "leadership counts the completed service from the same events");
  await p.evaluate(() => { SlotIQSim.U.view = "events"; SlotIQSim.render(); });
  ok(await p.locator("table.ev tbody tr").count() > 40, "event log lists every event with actor and source");
  await p.screenshot({ path: OUT + "sim-events.png" });
  await click(p, "#autoall");
  await p.evaluate(() => { SlotIQSim.sim.advance(150); SlotIQSim.render(); });
  ok((await st(p)).over && await p.locator(".md h2").count() === 1, "auto-run finishes the visit and opens the debrief");
  await p.screenshot({ path: OUT + "sim-debrief.png" });
  await p.close();

  /* ---- scenarios 2-5 through the guided tour ---- */
  for (const id of ["rush", "delay", "late", "assisted"]) {
    p = await open("?scenario=" + id);
    await tour(p, 25);
    for (let k = 0; k < 40 && !(await st(p)).over; k++) { await p.evaluate(() => { SlotIQSim.sim.advance(3); SlotIQSim.render(); }); await tour(p, 5); }
    ok((await st(p)).over, "scenario '" + id + "' reaches its objective through the guided tour");
    const S = await p.evaluate(() => { const S = SlotIQSim.state; return { noShows: Object.keys(S.appts).filter(k => S.appts[k].status === "no_show").length, events: S.events.map(e => e.type) }; });
    if (id === "delay") ok(S.events.indexOf("appointment.updated") > S.events.indexOf("appointment.proposed") && S.events.indexOf("appointment.cancelled") < 0, "delay: proposal confirmed before the itinerary changes; nothing cancelled");
    if (id === "late") ok(S.noShows === 0 && S.events.includes("waitlist.booked"), "late: no automatic no-show; slot recovered from the waitlist");
    if (id === "assisted") ok(S.events.includes("pass.printed"), "assisted: printed pass issued");
    await p.screenshot({ path: OUT + "sim-" + id + ".png" });
    await p.close();
  }

  /* ---- gates explain themselves ---- */
  p = await open("?scenario=late&tour=off");
  await p.evaluate(() => { SlotIQSim.sim.advance(30); SlotIQSim.U.view = "coord"; SlotIQSim.render(); });
  ok(/Send a reminder|Too early/.test(await p.locator(".panel").nth(1).textContent()), "disabled no-show button says why");
  await p.close();

  /* ---- hospital floor: play as staff ---- */
  p = await open("?scenario=rush&tour=off");
  ok((await st(p)).view === "floor", "free play opens on the hospital floor");
  await p.evaluate(() => { SlotIQSim.sim.advance(14); SlotIQSim.render(); });
  ok(await p.locator(".flsvg .pp").count() >= 8, "patients are drawn on the floor");
  await click(p, '[data-a="frole"][data-v="technician"]');
  const needs = await p.locator(".flsvg .pp.need").count();
  ok(needs > 0, "patients who need the technician show a '!'");
  await click(p, ".flsvg .pp.need");
  const sel = await p.evaluate(() => SlotIQSim.U.sel);
  ok(!!sel && await p.locator("#right .acts .b.pri").count() > 0, "clicking a person opens what the technician can do");
  await click(p, "#right .acts .b.pri");
  ok(await p.evaluate(s0 => SlotIQSim.state.appts[s0].phase, sel) !== "in_service" || await p.locator(".flsvg .pp.need").count() !== needs, "acting from the floor moves the patient on");
  await click(p, '[data-a="frole"][data-v="manager"]');
  await click(p, '.flsvg [data-a="open_station"]');
  ok(await p.evaluate(() => SlotIQSim.state.stations["L3"] && SlotIQSim.state.stations["L3"].open), "manager opens Collection 3 by clicking it on the floor");
  await p.screenshot({ path: OUT + "sim-floor.png" });
  await p.close();

  /* ---- keyboard and phone width ---- */
  p = await open("?tour=off", 390, 844);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, "no horizontal scroll at 390px (patient)");
  for (const v of ["overview", "dept", "coord", "leadership", "kiosk", "display", "config", "events"]) {
    await p.evaluate(v => { SlotIQSim.U.view = v; SlotIQSim.render(); }, v);
    const w = await p.evaluate(() => document.documentElement.scrollWidth);
    if (w > 390) ok(false, "no horizontal scroll at 390px (" + v + "): " + w);
  }
  await p.screenshot({ path: OUT + "sim-mobile.png" });
  await p.keyboard.press("Space");
  ok(await p.evaluate(() => SlotIQSim.U.playing), "Space toggles Play");
  await p.close();

  /* ---- overview page ---- */
  const types = { html: "text/html", css: "text/css", js: "application/javascript", svg: "image/svg+xml", webp: "image/webp", woff2: "font/woff2", png: "image/png", jpg: "image/jpeg" };
  for (const w of [1440, 390]) {
    p = await browser.newPage({ viewport: { width: w, height: 900 } });
    p.on("pageerror", e => errs.push(e.message));
    const missing = [];
    await p.route("http://site.local/**", r => { let u = new URL(r.request().url()).pathname.replace("/tsb-healthcare-preview", ""); if (u.endsWith("/")) u += "index.html"; const f = path.join(ROOT, u); if (!fs.existsSync(f)) { missing.push(u); return r.fulfill({ status: 404, body: "" }); } r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); });
    await p.goto("http://site.local/tsb-healthcare-preview/visit-pass/overview/");
    if (w === 1440) {
      const txt = await p.locator("main").textContent();
      ok(/One patient\. One pass\. One connected/.test(txt), "overview headline");
      ok(["Request a pilot", "Explore interactive demo", "View how it works"].every(t => txt.includes(t)), "overview has the three CTAs");
      ok(!/\$\d|per month|ROI|Fraser|Vancouver Coastal|Interior Health|Island Health|Northern Health|Providence|PHSA|compliant|certified/i.test(txt), "no pricing, named authorities or compliance claims");
      const links = await p.$$eval('a[href^="/tsb-healthcare-preview/"]', as => [...new Set(as.map(a => a.getAttribute("href").split("#")[0]))]);
      const broken = links.filter(l => { let u = l.replace("/tsb-healthcare-preview", ""); if (u.endsWith("/")) u += "index.html"; return !fs.existsSync(path.join(ROOT, u)); });
      ok(!broken.length, "all site links resolve" + (broken.length ? ": " + broken.join(", ") : ""));
      ok(!missing.length, "all assets load" + (missing.length ? ": " + missing.join(", ") : ""));
    } else ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, "overview has no horizontal scroll at 390px");
    await p.close();
  }

  ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "all passed");
  process.exit(fails ? 1 : 0);
})();
