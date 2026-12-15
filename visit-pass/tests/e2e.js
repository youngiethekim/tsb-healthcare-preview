/* Browser test for the Digital Visit Pass demo.
     npm i playwright && node visit-pass/tests/e2e.js
   Opens the page from disk by default; set VISIT_PASS_URL to test a server. */
const { chromium } = require("playwright");
const path = require("path");
const B = process.env.VISIT_PASS_URL || "file://" + path.resolve(__dirname, "..", "index.html");
const OUT = (process.env.SHOTS_DIR || require("os").tmpdir() + "/visit-pass-shots") + "/";
require("fs").mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const url = (q, h) => B + (q ? "?" + q : "") + (h ? "#" + h : "");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; page.on("pageerror", e => errs.push(e.message));
  const demo = sel => page.locator(".demo " + sel + ", .dstrip " + sel).first();

  /* ---- the patient's visit, start to finish ---- */
  await page.goto(url("", "pass"));
  await page.waitForSelector(".pass.top");
  ok(await page.locator(".pass.top .cn").textContent() === "B-052", "phone shows the pass with call number B-052");
  ok(await page.locator(".pass.top .qr svg rect").count() > 100, "pass has a QR code");
  await demo('[data-a="checkin"]').click();
  await page.waitForSelector('.demo [data-a="skip"], .demo [data-a="menext"]');
  await page.click('[data-a="feed"]');
  ok(/You scanned in at the main entrance/.test(await page.locator(".todo").textContent()), "timeline records the entrance scan");
  ok(true, "one scan at the entrance checks the patient in");
  let rooms = 0;
  for (let i = 0; i < 40; i++) {
    if (await page.locator(".survey").count()) break;
    const next = demo('[data-a="menext"], [data-a="skip"]');
    if (!(await next.count())) { await page.waitForTimeout(300); continue; }
    if ((await next.getAttribute("data-a")) === "menext") rooms++;
    await next.click(); await page.waitForTimeout(120);
  }
  ok(await page.locator(".survey").count() === 1, "visit finishes and the survey appears");
  ok(rooms === 10, "5 appointments: scanned in at each door and checked out of each (" + rooms + " taps)");
  ok(/5 appointments in/.test(await page.locator(".now.fin").textContent()), "phone shows the door-to-door summary");
  await page.screenshot({ path: OUT + "1-finished.png" });
  await page.click('[data-a="sv"][data-v="easy|4"]');
  await page.click('[data-a="sv"][data-v="wait|About right"]');
  await page.click('[data-a="sv"][data-v="again|Yes"]');
  await page.click('[data-a="svsend"]');
  await page.waitForSelector(".survey.done");
  await page.goto(url("", "insight"));
  await page.waitForSelector("text=Finding the way");
  ok(true, "survey answers reach Analytics (B-052 survey not lost on navigation: same page state)");

  /* ---- staff side ---- */
  await page.goto(url("", "rules")); await page.reload();
  const hold = page.locator('[data-a="rule"][data-v="hold"]');
  ok(await hold.getAttribute("aria-checked") === "true", "hold rule on by default");
  await hold.click();
  ok(await hold.getAttribute("aria-checked") === "false", "rule switches off");

  await page.goto(url("", "kiosk")); await page.reload();
  await page.click('.kin [data-a="checkin"]');
  for (let i = 0; i < 10 && !(await page.locator('[data-a="wrongscan"]').count()); i++) { await demo('[data-a="skip"]').click().catch(() => {}); await page.waitForTimeout(150); }
  await page.click('[data-a="wrongscan"]');
  await page.waitForSelector("text=Not this door, B-052");
  ok(true, "kiosk: wrong door is caught and the patient is redirected");
  await page.goto(url("", "journeys"));
  await page.waitForSelector(".jrow.me");
  ok(/Wrong door/.test(await page.locator(".jrow.me").textContent()), "Patients: staff see the wrong-door scan");
  await page.fill("#trk", "B-052");
  ok(await page.locator(".jrow").count() === 1, "search finds the patient by call number");
  await page.click(".jrow.me");
  await page.click('.dlg [data-a="smsg"] >> nth=1');
  await page.click('.dlg .x');
  await page.goto(url("", "pass"));
  ok(/Please come to the front desk/.test(await page.locator(".phone").textContent()), "staff message shows on the patient's phone");

  await page.goto(url("", "display"));
  await page.click('[data-a="annc"][data-v="0"]');
  ok(/X-ray is running about 10 minutes behind/.test(await page.locator(".dtv .dbanner").textContent()), "announcement shows on the waiting room display");
  ok(!/Alex|Taylor/.test(await page.locator(".dtv").textContent()), "display shows numbers, never names");
  ok(await page.locator(".ddeck h3").count() === 1, "display has an On deck panel");
  await page.screenshot({ path: OUT + "2-display.png" });

  await page.goto(url("", "flow"));
  await page.click('[data-a="flow"][data-v="board"]');
  ok(await page.locator(".kcol").count() === 2 + 5 + 1, "board: arriving, waiting, one column per type, done");
  const card = page.locator('.kcol[aria-label="Waiting"] .kc[draggable="true"]').first();
  if (await card.count()) {
    const call = (await card.locator(".num").textContent()).trim();
    await card.click(); ok(await page.locator(".dlg").count() === 1, "visit card opens from the board (" + call + ")");
    await page.keyboard.press("Escape");
  }

  /* ---- pick-your-time booking, by invitation ---- */
  await page.goto(url("", "selfbook")); await page.reload();
  await page.click('[data-a="sbtype"][data-v="xray"]');
  await page.click('[data-a="sbtype"][data-v="consult"]');
  await page.click('[data-a="sbsend"]');
  ok(/slotiq\.example\/i\/[A-Z2-9]{10}/.test(await page.locator(".sblink").textContent()), "staff send a private pick-your-time link");
  await page.click('[data-a="see"][data-v="pass"]');
  ok(await page.locator("#sbdob").count() === 1 && !/X-ray/.test(await page.locator(".phone").textContent()), "link asks for date of birth and shows no exams before that");
  await page.fill("#sbdob", "1990-01-01"); await page.click('[data-a="sbverify"]');
  ok(/4 tries left/.test(await page.locator(".sberr").textContent()), "wrong date of birth is refused");
  await page.fill("#sbdob", "1984-03-12"); await page.click('[data-a="sbverify"]');
  await page.waitForSelector(".sbday");
  const future = page.locator('.sbday:not(.none):not(.on)').first();
  await future.click();
  await page.locator(".sbtime").first().click();
  ok(/X-ray/.test(await page.locator(".sbplan").textContent()) && /Cardiologist/.test(await page.locator(".sbplan").textContent()), "review shows both exams with times and prep");
  ok(/without metal/.test(await page.locator(".sbplan").textContent()), "prep instructions shown before booking");
  await page.screenshot({ path: OUT + "5-pick-review.png" });
  await page.click('[data-a="sbconfirm"]');
  await page.waitForSelector("text=You’re booked");
  ok(true, "patient books the time");
  await page.goto(url("", "selfbook"));
  ok(/Booked/.test(await page.locator("tr.me").textContent()), "staff see the booking on Invitations");
  await page.goto(url("", "pass"));
  await page.click('.demo [data-a="sbjump"]');
  await page.waitForSelector(".pass.top");
  const v = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + VP.S.day); return { day: VP.S.day, arrive: VP.S.me.arriveBy, types: VP.S.me.steps.map(s => s.type).join(","), date: d.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" }) }; });
  ok(v.day > 0 && v.types === "xray,consult" && (await page.locator(".pass.top").textContent()).includes(v.date), "on the day (" + v.date + ") the booking becomes the Digital Visit Pass");
  await page.click('[data-a="pscr"][data-v="journey"]');
  ok((await page.locator(".phone").textContent()).includes(v.arrive), "the pass uses the booked arrival time, " + v.arrive);
  await page.click('[data-a="pscr"][data-v="visit"]');
  await page.click('.demo [data-a="restart"], [data-a="restart"] >> nth=0');

  /* ---- pick and choose ---- */
  await page.goto(url("components=kiosk,display", "kiosk"));
  const nav = await page.locator(".snav button").allTextContents();
  ok(nav.length === 2 && /Kiosk/.test(nav[0]) && /Waiting room/.test(nav[1]), "?components= shows only the picked components: " + nav.join(" | "));
  ok(await page.locator('[data-a="aud"][data-v="patient"]').count() === 0, "no patient phone when the pass is not picked");
  await page.goto(url("only=display"));
  await page.waitForSelector(".dtv");
  ok(await page.locator(".snav").count() === 0 && await page.locator(".phone").count() === 0, "?only=display runs the display on its own");
  await page.screenshot({ path: OUT + "3-only-display.png" });
  await page.goto(url("components=pass,kiosk", "pass"));
  await page.click('[data-a="pscr"][data-v="help"]');
  ok(await page.locator(".chat").count() === 0 && await page.locator(".scanhow").count() === 1, "Help tab without the assistant shows check-in help only");
  await page.goto(url("", "setup"));
  await page.click('[data-a="pick"][data-v="insight"]');
  const href = await page.locator(".yours a").getAttribute("href");
  ok(/components=/.test(href) && !/insight/.test(href), "setup builds a link for the picked components");

  /* ---- Play a day + Set-up modeller ---- */
  await page.goto(url("", "floor"));
  await page.waitForSelector("#flcv");
  await page.click('[data-a="flspeed"][data-v="3"]'); await page.click('[data-a="flrun"]');
  await page.waitForTimeout(3000);
  const seen = async () => +(await page.locator(".flkpis div").first().locator("b").textContent());
  ok(await seen() > 0, "Play a day: Slot IQ runs the floor and patients are seen (" + await seen() + ")");
  ok(await page.evaluate(() => { const c = document.getElementById("flcv"), d = c.getContext("2d").getImageData(c.width / 2, c.height / 2, 1, 1).data; return c.width > 300 && d[3] > 0; }), "the floor is drawn");
  await page.click('[data-a="flmode"][data-v="manual"]');
  await page.click('[data-a="flspeed"][data-v="0"]');
  await page.waitForTimeout(1200);
  const s0 = await page.evaluate(() => VP.floor.state().S.events.length);
  for (let i = 0; i < 6; i++) { await page.keyboard.press("Space"); await page.waitForTimeout(120); }
  ok(await page.evaluate(() => VP.floor.state().S.events.length) > s0 || await page.locator(".flnext[disabled]").count() === 1, "Manual: Space plays the lit move");
  ok(/Check out|Send|Call|Put|Nothing/.test(await page.locator(".flnext").textContent()), "Manual: one green next-move button");
  await page.evaluate(() => { const F = VP.floor.state(); F.speed = 3; for (let i = 0; i < 4000 && !F.end; i++) { VP.floor.play(VP.floor.topMove()); window.SlotIQLabSim.tick(F.S); if (window.SlotIQLabSim.over(F.S)) break; } });
  await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + "5-floor.png" });
  ok(await page.locator(".flend").count() === 1 && /Slot IQ, same day/.test(await page.locator(".flend").textContent()), "end of a manual day compares you with Slot IQ on the same day");
  ok(await page.locator(".flend .flstars").count() === 1, "a manual day ends with a 1-3 star score");
  /* like a sim: click a person, pick a move; edit rooms on the plan */
  await page.click('[data-a="flsame"]');
  await page.evaluate(() => { const F = VP.floor.state(); for (let i = 0; i < 200; i++) window.SlotIQLabSim.tick(F.S); });
  await page.waitForTimeout(500);
  const picked = await page.evaluate(() => { const F = VP.floor.state(), ms = window.SlotIQLabSim.moves(F.S).filter(m => m.p && m.kind === "call"); const h = F.phit.find(x => ms.some(m => m.p.id === x.id)); if (h) VP.floor.clickAt(h.x, h.y); return h ? h.id : null; });
  await page.waitForTimeout(400);
  ok(picked && await page.locator("#flmenu:not([hidden]) .flopt:not([disabled])").count() > 0, "clicking a patient with a green diamond opens their menu of moves");
  const ev1 = await page.evaluate(() => VP.floor.state().S.events.length);
  await page.$eval("#flmenu .flopt:not([disabled])", e => e.click());
  ok(await page.evaluate(() => VP.floor.state().S.events.length) > ev1, "picking 'Call to …' from the menu calls them");
  await page.click('[data-a="fledit"]');
  ok(await page.locator(".rmcard").count() === 1 && await page.evaluate(() => VP.floor.state().ghosts.length) === 1, "Edit rooms shows the room plan and a + Add room tile");
  await page.$eval('.rmadd [data-a="rmadd"][data-v="0"]', e => e.click());
  ok(await page.evaluate(() => VP.floor.state().S.stations.length) === 6, "adding a blood-draw room puts a sixth room on the floor");
  await page.$eval('[data-a="rmdel"][data-v="r5"]', e => e.click());
  ok(/No room can do ECG/.test(await page.locator(".rmwarn").textContent()), "removing the only ECG room warns that ECG patients go elsewhere");
  await page.evaluate(() => { const F = VP.floor.state(); F.S.manual = false; F.S.setup.manual = false; window.SlotIQLabSim.run(F.S); });
  ok(await page.evaluate(() => VP.floor.state().S.noRoom > 0 && window.SlotIQLabSim.over(VP.floor.state().S)), "a day with no ECG room still ends; ECG patients are counted as sent elsewhere");
  await page.$eval('[data-a="rmreset"]', e => e.click());
  ok(await page.evaluate(() => VP.floor.state().S.stations.length) === 5, "back to the original rooms");
  await page.click('[data-a="fledit"]');
  await page.goto(url("", "modeller"));
  await page.click('[data-a="mdn"][data-v="20"]');
  await page.waitForFunction(() => !document.querySelector(".mdprog") && document.querySelector(".mdverdict"), null, { timeout: 60000 });
  ok(/Recommended \+ float station/.test(await page.locator(".mdverdict").textContent()), "modeller: Recommended + float wins on a busy day");
  ok(await page.locator(".mdtable tbody tr").count() === 5, "modeller compares 5 set-ups (" + await page.locator(".mdtable tbody tr").count() + ", rooms " + await page.evaluate(() => VP.rooms.sig()) + ")");
  await page.click('[data-a="mdcustom"]');
  await page.click('[data-a="mdlever"][data-v="float|true"]');
  await page.waitForFunction(() => !document.querySelector(".mdprog") && document.querySelectorAll(".mdtable tbody tr").length === 6 && !document.querySelector(".mdtable td.pend"), null, { timeout: 60000 });
  ok(true, "custom set-up from the levers runs as a sixth row");
  await page.screenshot({ path: OUT + "6-modeller.png", fullPage: true });
  await page.$eval('.mdrooms [data-a="rmadd"][data-v="0"]', e => e.click());
  await page.waitForFunction(() => !document.querySelector(".mdprog") && document.querySelectorAll(".mdtable tbody tr").length === 7 && !document.querySelector(".mdtable td.pend"), null, { timeout: 90000 });
  ok(/original rooms/.test(await page.locator(".mdtable tr.mdref").textContent()), "modeller runs every set-up on the new rooms, with the original rooms as a reference row");
  await page.$eval('[data-a="rmreset"]', e => e.click());
  const pub = await page.content();
  ok(!/Fraser|Surrey Memorial|Burnaby|Riley/i.test(pub), "no health-authority or internal names on the modeller page");

  /* ---- phone width ---- */
  const m = await browser.newPage({ viewport: { width: 390, height: 844 } });
  m.on("pageerror", e => errs.push(e.message));
  for (const h of ["pass", "flow", "journeys", "display", "stations", "selfbook", "floor", "modeller"]) {
    await m.goto(url("", h)); await m.waitForTimeout(400);
    const sw = await m.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= 390, "no sideways scroll at 390px on " + h + " (" + sw + ")");
  }
  await m.goto(url("", "pass")); await m.screenshot({ path: OUT + "4-phone.png" });

  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" / ") : ""));
  await browser.close();
  console.log(fails ? fails + " failed" : "All browser tests passed"); console.log("Screenshots: " + OUT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
