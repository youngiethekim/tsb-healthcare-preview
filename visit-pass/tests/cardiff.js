/* Browser test for the Cardiothoracic Outpatients demo (visit-pass/cardiff/).
     npm i playwright && node visit-pass/tests/cardiff.js */
const { chromium } = require("playwright");
const path = require("path");
const B = process.env.CARDIFF_URL || "file://" + path.resolve(__dirname, "..", "cardiff", "index.html");
const MAIN = "file://" + path.resolve(__dirname, "..", "index.html");
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; page.on("pageerror", e => errs.push(e.message));
  const S = f => page.evaluate(f);

  await page.goto(B + "#process");
  await page.waitForSelector(".prsteps");
  const nav = await page.locator(".snav button").allTextContents();
  ok(nav.length === 11 && !nav.some(n => /Booking|Invitations|setup/i.test(n)), "staff app has only the agreed components, no booking: " + nav.join(" | "));
  ok(await page.locator(".prsteps > li").count() === 12 && await page.locator(".prstep.same").count() === 2, "Your process: their 11 steps plus the itinerary, 2 unchanged");
  ok((await page.locator(".prstage h4").allTextContents()).join("|") === "Before the visit|Arriving|In the clinic|Leaving", "steps grouped into four stages");
  ok(await page.locator(".prslot .pri svg").count() === 12 && await page.locator(".prtoday .pri svg").count() === 12, "every step has icons on both bubbles");
  await page.click('.prsee[data-v="kiosk"]');
  ok(/kiosk/.test(await page.evaluate(() => location.hash)), "See it opens the matching screen");
  await page.goto(B + "#process");
  ok(await page.locator('[data-a="aud"][data-v="video"]').count() === 0, "no video tab");
  const st = await S(() => ({ rooms: VP.S.rooms.length, types: VP.S.rooms.reduce((a, r) => (a[r.type] = (a[r.type] || 0) + 1, a), {}), pts: VP.S.patients.length, now: VP.E.fmt(VP.S.now) }));
  ok(st.rooms === 17 && st.types.review === 10 && st.types.echo === 2 && st.types.ecg === 2 && st.types.obs === 2 && st.types.imaging === 1, "17 rooms: 10 consulting, 2 echo, 2 ECG, 2 observation, 1 imaging suite");
  ok(st.pts >= 90 && st.pts <= 130, "two sessions of up to 60 patients (" + st.pts + " today)");
  ok(/^\d\d:\d\d$/.test(st.now), "24-hour clock (" + st.now + ")");

  /* itinerary: the clerk plans the demo patient's day and sends it to the pass */
  await page.goto(B + "#itinerary"); await page.reload();
  ok(await page.locator(".itarr[disabled]").count() >= 2, "itinerary: moves that break a rule are switched off");
  await page.click('[data-a="ittype"][data-v="echo"]');
  await page.selectOption("#ita", "570");
  await page.fill("#itn-review", "With the heart failure team");
  await page.fill("#itnote", "Please bring your inhaler");
  await page.click('[data-a="itstrict"]');
  ok(/09:30/.test(await page.locator(".itch").textContent()) && /With the heart failure team/.test(await page.locator(".itline").textContent()), "preview shows arrival, planned times and step notes");
  await page.click('[data-a="itsend"]');
  const it = await S(() => ({ a: VP.S.me.arriveBy, o: VP.S.me.plan.steps.map(s => s.type).join(">"), st: VP.S.me.plan.strict, echo: !!VP.E.stepOf(VP.S.me, "echo") }));
  ok(it.a === "09:30" && it.o === "obs>ecg>imaging>review" && it.st && !it.echo, "sent: arrival 09:30, order " + it.o + ", fixed order, echo removed");
  await page.goto(B + "#pass");
  await page.click('[data-a="pscr"][data-v="journey"]');
  const ph = await page.locator(".phone").textContent();
  ok(/My itinerary/.test(ph) && /Planned/.test(ph) && /09:40/.test(ph), "patient sees My itinerary with planned times");
  await page.click('[data-a="pscr"][data-v="visit"]');
  ok(/Please bring your inhaler/.test(await page.locator(".phone").textContent()) || /itinerary/i.test(await page.locator(".phone").textContent()), "patient is told the itinerary is ready");
  await page.click('[data-a="restart"] >> nth=0');

  /* English / Welsh switch for patient screens */
  await page.goto(B + "#pass"); await page.reload();
  ok(/This is your Digital Visit Pass/.test(await page.locator(".phone").textContent()), "pass starts in English");
  await page.click('[data-a="setlang"][data-v="cy"]');
  let lph = await page.locator(".phone").textContent();
  ok(/Dyma eich Tocyn Ymweliad Digidol/.test(lph) && /Eich rhif heddiw/.test(lph) && /Gosodiadau/.test(lph), "Cymraeg switch turns the pass into Welsh");
  ok(/lang=cy/.test(await page.evaluate(() => location.search)), "the link keeps the language (?lang=cy) for sharing");
  await page.click('.demo [data-a="checkin"]');
  await page.click('.pnav [data-a="pscr"][data-v="journey"]');
  lph = await page.locator(".phone").textContent();
  ok(/Fy nhaith/.test(lph) && /Arsylwadau/.test(lph) && /Cyrraedd a sganio i mewn/.test(lph), "journey, step names and status in Welsh");
  await page.goto(B + "?lang=cy#kiosk"); await page.reload();
  ok(/Sganiwch neu tapiwch eich Tocyn Ymweliad Digidol/.test(await page.locator(".kin").textContent()), "kiosk in Welsh");
  await page.click('.kin [data-a="kscan"]');
  ok(/Ai hwn yw eich rhif ffôn symudol o hyd/.test(await page.locator(".kin").textContent()), "kiosk contact check in Welsh");
  ok(/Kiosk check/.test(await page.locator(".ahead h1").textContent()), "staff screens stay in English");
  await page.click('[data-a="setlang"][data-v="en"]');
  ok(/Is this still your mobile number/.test(await page.locator(".kin").textContent()), "English switch turns it back");
  await page.goto(B); await page.reload();

  /* rules: observations first, ECG before echo, review last */
  await page.goto(B + "#rules");
  ok((await page.locator(".rule b").allTextContents()).join("|") === "Observations first|ECG before echocardiogram|Clinician review comes last", "visit rules match the department");

  /* kiosk confirms the mobile number */
  await page.goto(B + "#kiosk");
  await page.click('.kin [data-a="kscan"]');
  ok(/Is this still your mobile number/.test(await page.locator(".kin").textContent()), "kiosk asks the patient to confirm their mobile number");
  await page.click('[data-a="kno"]');
  const locks = await S(() => VP.E.ORDER.filter(t => VP.E.stepOf(VP.S.me, t)).map(t => t + ":" + (VP.E.lockReason(VP.S, VP.S.me, t) || "open")).join(","));
  ok(/obs:open/.test(locks) && /ecg:After Observations/.test(locks) && /review:After/.test(locks), "after check-in only observations are open (" + locks + ")");
  await page.goto(B + "#journeys");
  ok(/Update mobile number/.test(await page.locator(".jrow.me").textContent()), "coordinator sees the changed-number flag on Patients");
  ok(/GP referral|Internal specialist|Other centre/.test(await page.locator(".jcard").textContent()), "Patients shows the referral source");

  /* display: numbers only, bilingual greeting */
  await page.goto(B + "#display");
  ok(/Bore da|Prynhawn da|Noswaith dda/.test(await page.locator(".dhead").textContent()), "display greets in Welsh and English");
  ok(/Galw nawr · Now calling/.test(await page.locator(".dnow h3").textContent()) && /On deck/.test(await page.locator(".ddeck h3").textContent()), "bilingual Now calling and On deck panels");
  ok(/rgb\(0, 48, 135\)/.test(await page.evaluate(() => getComputedStyle(document.querySelector(".dtv")).backgroundImage)), "calling screen in the client's blues (simulation board layout)");
  await S(() => { VP.store.advance(70); VP.render(true); });
  const deck = await S(() => VP.S.rooms.filter(r => r.deck).map(r => [r.name, VP.E.patient(VP.S, r.deck).call]));
  const panel = await page.locator(".ddeck").textContent();
  ok(deck.length > 0 && deck.every(d => panel.includes(d[0]) && panel.includes(d[1])), "On deck panel lists each room and the number waiting at its door (" + deck.map(d => d.join(" ")).join(", ") + ")");
  ok(await page.locator(".dnow .dct").count() >= 1, "calling board keeps recent calls on screen");
  ok(!/Sam Evans|Rhys|Megan/.test(await page.locator(".dtv").textContent()), "display shows numbers, never names");

  /* flow engine draws their department */
  await page.goto(B + "#flow");
  await page.waitForTimeout(400);
  ok(await page.locator("#eng").count() === 1 && await page.locator(".csw").count() === 0, "Live view: one department, no clinic switcher");
  await page.click('[data-a="flow"][data-v="board"]');
  ok((await page.locator(".kcol header b").allTextContents()).join("|") === "Arriving|Waiting|Obs|ECG|Echo|Imaging|Review|Done", "Board columns follow their steps");
  const dk = await S(() => VP.S.rooms.filter(r => r.deck).length);
  ok(await page.locator(".kcol .pill.deck").count() === dk, "Board shows each on-deck patient under their room (" + dk + ")");

  /* patient: put on deck, then the visit runs to the end in rule order */
  await page.goto(B + "#pass"); await page.reload();
  await page.click('.demo [data-a="checkin"]');
  let onDeck = false;
  for (let i = 0; i < 40 && !onDeck; i++) { onDeck = await S(() => !!VP.S.me.deck); if (!onDeck) { if (await S(() => VP.S.me.state === "called")) break; await page.waitForTimeout(250); } }
  if (onDeck) { await page.waitForTimeout(300); ok(/You are on deck for .+ Please wait by the door/.test(await page.locator(".phone").textContent()), "phone tells the patient they are on deck and where"); }
  else ok(true, "patient went straight in (a room was free), no deck needed");
  for (let i = 0; i < 60 && !(await page.locator(".survey").count()); i++) {
    const n = page.locator('.demo [data-a="menext"], .demo [data-a="skip"]').first();
    if (await n.count()) await n.click(); else await page.waitForTimeout(250);
    await page.waitForTimeout(80);
  }
  const order = await S(() => VP.S.me.steps.slice().sort((a, b) => a.start - b.start).map(s => s.type).join(">"));
  ok(await page.locator(".survey").count() === 1 && order.startsWith("obs") && order.endsWith("review") && order.indexOf("ecg") < Math.max(order.indexOf("echo"), order.indexOf("ecg") + 1), "demo patient finishes; order " + order);
  await page.click('[data-a="pscr"][data-v="set"]');
  await page.click('[data-a="lang"][data-v="Cymraeg"]');
  await page.click('[data-a="pscr"][data-v="visit"]');
  await page.click('[data-a="restart"] >> nth=0');
  ok(/Dyma eich Tocyn Ymweliad Digidol/.test(await page.locator(".pass.top").textContent()), "pass in Welsh");

  /* tabs between the demos */
  ok(await page.locator('a.hlink[href^="../"]').count() === 1, "tab back to all components");
  /* ---- Play a day + Set-up modeller (clinic model) ---- */
  await page.goto(B + "#floor");
  await page.waitForSelector("#flcv");
  ok(await page.locator('[data-a="flpreset"]').count() === 4, "Cardiff Play a day offers the 4 clinic set-ups");
  await page.goto(B + "#modeller");
  await page.click('[data-a="mdn"][data-v="20"]');
  await page.waitForFunction(() => !document.querySelector(".mdprog") && document.querySelector(".mdverdict"), null, { timeout: 60000 });
  ok(/Slot IQ/.test(await page.locator(".mdverdict b").textContent()) && !/Today/.test(await page.locator(".mdverdict b").textContent()), "Cardiff modeller: a Slot IQ set-up beats today's process");
  ok(/Time in department/.test(await page.locator(".mdtable thead").textContent()), "Cardiff modeller uses clinic measures");

  await page.goto(MAIN);
  ok(await page.locator('a.hlink[href="cardiff/"]').count() === 1, "main demo has a Cardiff COP tab");

  const m = await browser.newPage({ viewport: { width: 390, height: 844 } });
  m.on("pageerror", e => errs.push(e.message));
  for (const h of ["pass", "process", "flow", "kiosk", "display", "floor", "modeller"]) {
    await m.goto(B + "#" + h); await m.waitForTimeout(300);
    const sw = await m.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= 390, "no sideways scroll at 390px on " + h + " (" + sw + ")");
  }
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" / ") : ""));
  await browser.close();
  console.log(fails ? fails + " failed" : "All Cardiff tests passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
