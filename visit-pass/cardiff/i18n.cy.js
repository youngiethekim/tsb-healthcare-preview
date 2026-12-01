/* Welsh (Cymraeg) for what patients see: the Digital Visit Pass on their
 * phone and the check-in kiosk. Staff screens stay in English.
 *
 * DRAFT: written by TSB, not yet checked by a Welsh speaker. Please have the
 * health board's Welsh language team review it before patients see it.
 *
 * How it works (app.js, VP.translate): after a patient screen is drawn, each
 * piece of text is looked up here.
 *   exact     whole phrase -> Welsh
 *   patterns  [regex, Welsh with {1}, {2} for the captured parts]; the parts
 *             are translated too (room names, step names, times stay as they are)
 * Phrases joined with " · " or ", " are translated piece by piece.
 * Anything not found stays in English.
 */
window.VISIT_PASS_I18N = window.VISIT_PASS_I18N || {};
window.VISIT_PASS_I18N.cy = {
  exact: {
    // places and steps
    "University Hospital of Wales": "Ysbyty Athrofaol Cymru",
    "Cardiothoracic Outpatients": "Cleifion Allanol Cardiothorasig",
    "Cardiothoracic Outpatients (demo)": "Cleifion Allanol Cardiothorasig (demo)",
    "Observations": "Arsylwadau", "ECG": "ECG", "Echocardiogram": "Ecocardiogram",
    "Cardiac imaging": "Delweddu cardiaidd", "Clinician review": "Adolygiad clinigydd",
    "Cardiac Imaging Suite": "Swît Delweddu Cardiaidd",
    "Observation rooms": "Ystafelloedd arsylwi", "ECG rooms": "Ystafelloedd ECG", "Echo rooms": "Ystafelloedd Echo", "Consulting rooms": "Ystafelloedd ymgynghori",
    "Main entrance": "Prif fynedfa", "Main entrance, Door A": "Prif fynedfa, Drws A", "Door A": "Drws A",
    "Waiting area": "Ardal aros", "Check-in": "Cofrestru", "Coordinator": "Cydlynydd", "You": "Chi", "In": "Mewn",
    "CONSULTING ROOMS": "YSTAFELLOEDD YMGYNGHORI", "TESTS · ECG · ECHO · IMAGING": "PROFION · ECG · ECHO · DELWEDDU", "ENTRANCE · WAITING · OBSERVATIONS": "MYNEDFA · AROS · ARSYLWADAU",
    "example directions": "cyfarwyddiadau enghreifftiol", "(example directions)": "(cyfarwyddiadau enghreifftiol)",
    // pass
    "The patient’s phone": "Ffôn y claf",
    "This is your Digital Visit Pass": "Dyma eich Tocyn Ymweliad Digidol",
    "Your number today": "Eich rhif heddiw",
    "Yours all day. Scan it at every door.": "Eich rhif chi drwy’r dydd. Sganiwch ef wrth bob drws.",
    "Add to Apple Wallet": "Ychwanegu at Apple Wallet", "✓ In Apple Wallet": "✓ Yn Apple Wallet", "✓ Pass is in Apple Wallet": "✓ Mae’r tocyn yn Apple Wallet",
    "Scan or tap in": "Sganio neu dapio i mewn", "Scan or tap in at the door": "Sganio neu dapio i mewn wrth y drws",
    "At the check-in point by the main entrance": "Wrth y pwynt cofrestru ger y brif fynedfa",
    "What to do now": "Beth i’w wneud nawr", "Message from staff": "Neges gan y staff", "Staff:": "Staff:",
    "Your visit is booked. Scan in at the main entrance when you arrive.": "Mae eich ymweliad wedi’i drefnu. Sganiwch i mewn wrth y brif fynedfa pan fyddwch yn cyrraedd.",
    "Directions in Google Maps": "Cyfarwyddiadau yn Google Maps", "Directions to the hospital in Google Maps": "Cyfarwyddiadau i’r ysbyty yn Google Maps",
    "Arrange a ride to the hospital": "Trefnu taith i’r ysbyty", "Arrange a ride home": "Trefnu taith adref",
    "What to bring": "Beth i ddod gyda chi", "Instructions from staff": "Cyfarwyddiadau gan y staff",
    "After this": "Ar ôl hyn", "Next": "Nesaf", "See my journey ›": "Gweld fy nhaith ›",
    "Now": "Nawr", "now": "nawr", "My journey": "Fy nhaith", "My itinerary": "Fy nheithlen", "Help": "Help", "Settings": "Gosodiadau",
    "Every stop today, in order. Tap one to see where it is.": "Pob arhosfan heddiw, yn eu trefn. Tapiwch un i weld ble mae.",
    "Arrive and scan in": "Cyrraedd a sganio i mewn", "Arrive by": "Cyrraedd erbyn", "Planned": "Wedi’i gynllunio", "On deck": "Nesaf wrth y drws",
    "Scan in when you arrive": "Sganiwch i mewn pan fyddwch yn cyrraedd", "Opens after you scan in": "Yn agor ar ôl i chi sganio i mewn",
    "Done": "Wedi gorffen", "Waiting": "Yn aros", "Later": "Yn nes ymlaen", "you are next": "chi sydd nesaf", "Your turn": "Eich tro chi", "go now": "ewch nawr",
    "You are here": "Rydych chi yma", "please wait by the door": "arhoswch wrth y drws",
    "Map and directions": "Map a chyfarwyddiadau", "← Back to my visit": "← Yn ôl i fy ymweliad", "Where to go": "Ble i fynd",
    "Hospital map · example": "Map yr ysbyty · enghraifft", "When your code is called": "Pan gaiff eich cod ei alw",
    "How to check in": "Sut i gofrestru", "Take a photo of the QR code, or tap NFC": "Tynnwch lun o’r cod QR, neu tapiwch NFC",
    "Take a photo of the QR code, then tap the link": "Tynnwch lun o’r cod QR, yna tapiwch y ddolen", "or": "neu",
    "Tap your phone on the NFC spot": "Tapiwch eich ffôn ar y man NFC",
    "Find the check-in point.": "Dewch o hyd i’r pwynt cofrestru.", "A small stand at the entrance and beside each room door.": "Stand fach wrth y fynedfa ac wrth ymyl drws pob ystafell.",
    "Take a photo of the QR code and tap the link.": "Tynnwch lun o’r cod QR a thapio’r ddolen.", "Or tap your phone on the NFC spot.": "Neu tapiwch eich ffôn ar y man NFC.",
    "Look for the green tick.": "Chwiliwch am y tic gwyrdd.", "Your pass then shows where to go next.": "Bydd eich tocyn wedyn yn dangos ble i fynd nesaf.",
    "No phone with you? Tell staff your number,": "Dim ffôn gyda chi? Dywedwch eich rhif wrth y staff,",
    "That is your last stop today": "Dyna eich arhosfan olaf heddiw",
    "Break time. We will call you when your next appointment opens.": "Amser egwyl. Byddwn yn eich galw pan fydd eich apwyntiad nesaf ar agor.",
    "You scanned in at the main entrance.": "Fe wnaethoch sganio i mewn wrth y brif fynedfa.",
    "All done. You can go home.": "Wedi gorffen. Gallwch fynd adref.", "All done!": "Wedi gorffen!",
    "Your itinerary is ready": "Mae eich teithlen yn barod",
    // settings and accessibility
    "Bigger text": "Testun mwy", "Makes everything on this screen larger.": "Yn gwneud popeth ar y sgrin hon yn fwy.",
    "Read my call aloud": "Darllen fy ngalwad yn uchel", "Says your number and room when it is your turn.": "Yn dweud eich rhif a’ch ystafell pan ddaw eich tro.",
    "Notify me when it is my turn": "Rhoi gwybod i mi pan ddaw fy nhro", "A notification on this phone when your number is called.": "Hysbysiad ar y ffôn hwn pan gaiff eich rhif ei alw.",
    "Text me when it is my turn": "Anfon neges destun ataf pan ddaw fy nhro", "A text with your number and the room.": "Neges destun gyda’ch rhif a’r ystafell.",
    "Language": "Iaith", "Sample translation of the pass only.": "Drafft: i’w wirio gan siaradwr Cymraeg.",
    "Sample translation of the pass. The rest of this demo stays in English.": "Drafft: i’w wirio gan siaradwr Cymraeg.",
    "Copy my visit link to share": "Copïo dolen fy ymweliad i’w rhannu",
    "This link holds a code and today’s list of rooms. It has no name, no health card number and no health details.": "Mae’r ddolen hon yn cynnwys cod a rhestr ystafelloedd heddiw. Does dim enw, rhif cerdyn iechyd na manylion iechyd ynddi.",
    "Language and accessibility": "Iaith a hygyrchedd", "✕ Close": "✕ Cau", "Text": "Testun", "Contrast": "Cyferbyniad", "Listen": "Gwrando",
    "Step-free route": "Llwybr heb risiau", "I need extra help": "Mae angen help ychwanegol arnaf", "Interpreter": "Cyfieithydd", "Flash when called": "Fflachio pan gaf fy ngalw",
    "Choose your language": "Dewiswch eich iaith",
    "Language and accessibility settings": "Gosodiadau iaith a hygyrchedd", "Phone screen, scrolls": "Sgrin y ffôn, yn sgrolio", "Digital Visit Pass QR code": "Cod QR y Tocyn Ymweliad Digidol",
    "Patient link": "Dolen y claf", "Close settings": "Cau’r gosodiadau", "Close language menu": "Cau’r ddewislen iaith", "Dismiss notification": "Cau’r hysbysiad",
    // ride and wallet
    "Your first appointment: arrive by": "Eich apwyntiad cyntaf: cyrraedd erbyn", ". Main entrance, Door A.": ". Prif fynedfa, Drws A.",
    "Taxi": "Tacsi", "Books a taxi for your pickup time and door.": "Yn archebu tacsi ar gyfer eich amser a’ch drws casglu.",
    "Ride share": "Rhannu taith", "Opens your Uber or Lyft app with the pickup door set.": "Yn agor eich ap Uber neu Lyft gyda’r drws casglu wedi’i osod.",
    "Accessible transit": "Trafnidiaeth hygyrch", "A wheelchair-friendly ride. Best booked a day ahead.": "Taith sy’n addas i gadeiriau olwyn. Gorau archebu ddiwrnod ymlaen llaw.",
    "Family or friend": "Teulu neu ffrind", "Texts them your pickup time and door.": "Yn anfon neges atynt gyda’ch amser a’ch drws casglu.", "Cancel my ride": "Canslo fy nhaith",
    "Digital Visit Pass": "Tocyn Ymweliad Digidol", "Date": "Dyddiad", "Your number": "Eich rhif", "Where": "Ble", "Reference": "Cyfeirnod",
    "Hold near reader to tap in · no name on this pass": "Daliwch ger y darllenydd i dapio i mewn · dim enw ar y tocyn hwn", "Cancel": "Canslo", "Add": "Ychwanegu",
    // clinic content (config.cardiff.js)
    "This pass, on your phone or printed": "Y tocyn hwn, ar eich ffôn neu wedi’i argraffu", "Your appointment letter": "Eich llythyr apwyntiad",
    "A list of the medicines you take": "Rhestr o’r meddyginiaethau rydych yn eu cymryd", "Something to read. Your visit may take about 2 hours.": "Rhywbeth i’w ddarllen. Gall eich ymweliad gymryd tua 2 awr.",
    "Arrive 10 minutes before your appointment time.": "Cyrhaeddwch 10 munud cyn amser eich apwyntiad.",
    "Wear a top that is easy to open for the ECG and echo.": "Gwisgwch dop sy’n hawdd ei agor ar gyfer yr ECG a’r echo.",
    "Take your usual medicines unless your letter says otherwise.": "Cymerwch eich meddyginiaethau arferol oni bai bod eich llythyr yn dweud fel arall.",
    "Written by the clinic that booked your visit.": "Wedi’i ysgrifennu gan y clinig a drefnodd eich ymweliad.",
    "The clinic is running about 15 minutes behind. Thank you for waiting.": "Mae’r clinig tua 15 munud ar ei hôl hi. Diolch am aros.",
    "Please come to the coordinator desk when you can.": "Dewch at ddesg y cydlynydd pan allwch chi, os gwelwch yn dda.",
    "Please return to the waiting area. You will be called soon.": "Dychwelwch i’r ardal aros, os gwelwch yn dda. Byddwch yn cael eich galw cyn bo hir.",
    // survey
    "1. How easy was it to find your way?": "1. Pa mor hawdd oedd dod o hyd i’ch ffordd?", "1 = hard, 5 = very easy": "1 = anodd, 5 = hawdd iawn",
    "2. How did the waiting feel?": "2. Sut oedd yr aros?", "Shorter than expected": "Byrrach na’r disgwyl", "About right": "Tua’n iawn", "Too long": "Rhy hir",
    "3. Would you use one pass for a whole visit again?": "3. A fyddech chi’n defnyddio un tocyn ar gyfer ymweliad cyfan eto?", "Yes": "Byddwn", "Not sure": "Ddim yn siŵr", "No": "Na fyddwn",
    "4. Anything we should fix? Optional": "4. Unrhyw beth y dylem ei wella? Dewisol",
    "Signs were unclear": "Roedd yr arwyddion yn aneglur", "Calls were easy to miss": "Roedd yn hawdd colli’r galwadau", "The phone was confusing": "Roedd y ffôn yn ddryslyd", "Nothing, all good": "Dim byd, popeth yn iawn",
    "Answer the first three to send.": "Atebwch y tri cyntaf i anfon.", "Send my answers": "Anfon fy atebion", "Thank you.": "Diolch.",
    "Your answers go to the clinic team to improve the visit. They are not added to your health record.": "Mae eich atebion yn mynd i dîm y clinig i wella’r ymweliad. Nid ydynt yn cael eu hychwanegu at eich cofnod iechyd.",
    "Quick survey": "Arolwg cyflym",
    // kiosk
    "Scan or tap your Digital Visit Pass": "Sganiwch neu tapiwch eich Tocyn Ymweliad Digidol", "Scan or tap your pass": "Sganiwch neu tapiwch eich tocyn",
    "Hold the QR code on your phone or printed letter under the scanner.": "Daliwch y cod QR ar eich ffôn neu’ch llythyr o dan y sganiwr.", "Scan pass": "Sganio’r tocyn",
    "Is this still your mobile number?": "Ai hwn yw eich rhif ffôn symudol o hyd?", "Mobile on file": "Rhif symudol ar gofnod",
    "Yes, that’s right": "Ie, mae hynny’n gywir", "No, it has changed": "Na, mae wedi newid", "You’re checked in": "Rydych wedi cofrestru",
    "One number for every room. Watch the screen.": "Un rhif ar gyfer pob ystafell. Gwyliwch y sgrin.", "Check-in point": "Pwynt cofrestru", "Door scanner": "Sganiwr drws",
    "Scan the same pass. It logs that you are in the right place.": "Sganiwch yr un tocyn. Mae’n cofnodi eich bod yn y lle iawn.",
    "Your stop is": "Eich arhosfan yw", "Staff can see you scanned here.": "Gall y staff weld eich bod wedi sganio yma.", "OK, take me to the right door": "Iawn, ewch â fi at y drws cywir",
    "Arrival recorded": "Cyrraedd wedi’i gofnodi", "Staff know you are in the room.": "Mae’r staff yn gwybod eich bod yn yr ystafell.",
    "All done for today": "Wedi gorffen am heddiw", "Every appointment on this pass is complete. The pass has now expired.": "Mae pob apwyntiad ar y tocyn hwn wedi’i gwblhau. Mae’r tocyn wedi dod i ben nawr.",
    "red": "coch", "teal": "gwyrddlas", "purple": "porffor", "blue": "glas", "orange": "oren", "signs.": "."
  },
  patterns: [
    [/^Observations (\d+)$/, "Arsylwadau {1}"], [/^Obs (\d+)$/, "Arsylwi {1}"], [/^ECG room (\d+)$/, "Ystafell ECG {1}"], [/^Echo room (\d+)$/, "Ystafell Echo {1}"],
    [/^Consulting room (\d+)$/, "Ystafell ymgynghori {1}"], [/^Room (\d+)$/, "Ystafell {1}"],
    [/^(\d+) min$/, "{1} munud"], [/^(\d+) h (\d+) min$/, "{1} awr {2} munud"], [/^(\d+) h $/, "{1} awr"], [/^about (\d+) min$/, "tua {1} munud"], [/^~(\d+) min$/, "~{1} munud"],
    [/^arrive by (.+)$/, "cyrraedd erbyn {1}"], [/^we will call (.+)$/, "byddwn yn galw {1}"],
    [/^After (.+) \(your itinerary\)$/, "Ar ôl {1} (eich teithlen)"], [/^After (.+)$/, "Ar ôl {1}"], [/^after (.+)$/, "ar ôl {1}"], [/^Opens (.+)$/, "Yn agor {1}"],
    [/^Go to (.+)$/, "Ewch i {1}"], [/^At the check-in point for (.+)$/, "Wrth y pwynt cofrestru ar gyfer {1}"],
    [/^(.+), it is your turn$/, "{1}, eich tro chi yw hi"], [/^(.+), you are on deck$/, "{1}, chi sydd nesaf wrth y drws"], [/^(.+), you are called here$/, "{1}, rydych yn cael eich galw yma"],
    [/^Your turn\. Go to (.+)\.$/, "Eich tro chi. Ewch i {1}."],
    [/^You scanned in at (.+)\. Nothing to do right now\.$/, "Fe wnaethoch sganio i mewn yn {1}. Dim byd i’w wneud ar hyn o bryd."],
    [/^(.+) is done\.$/, "{1}: wedi gorffen."],
    [/^Wait by the door of (.+)$/, "Arhoswch wrth ddrws {1}"],
    [/^You are on deck for (.+)\. Please wait by the door\. You are next\.$/, "Chi sydd nesaf ar gyfer {1}. Arhoswch wrth y drws, os gwelwch yn dda."],
    [/^Wait here\. We will call (.+) when a room is ready\.$/, "Arhoswch yma. Byddwn yn galw {1} pan fydd ystafell yn barod."],
    [/^Your itinerary for today: (\d+) appointments?, arrive by (.+)\. See My itinerary\.$/, "Eich teithlen ar gyfer heddiw: {1} apwyntiad, cyrraedd erbyn {2}. Gweler Fy nheithlen."],
    [/^(\d+) appointments? in (.+)\. You can go home\.$/, "{1} apwyntiad mewn {2}. Gallwch fynd adref."],
    [/^(\d+) appointments? today$/, "{1} apwyntiad heddiw"], [/^(\d+) things$/, "{1} peth"], [/^(\d+) notes$/, "{1} nodyn"], [/^(\d+) new$/, "{1} newydd"], [/^(\d+) taps$/, "{1} tap"],
    [/^Welcome, (.+)$/, "Croeso, {1}"], [/^Estimated wait: (.+)$/, "Amser aros tebygol: {1}"], [/^Booking reference (.+)$/, "Cyfeirnod archebu {1}"],
    [/^Not this door, (.+)$/, "Nid y drws hwn, {1}"], [/^, (.+)\. Follow the$/, ", {1}. Dilynwch yr arwyddion"],
    [/^Follow the signs to (.+)$/, "Dilynwch yr arwyddion i {1}"], [/^About (\d+) min walk from where you are$/, "Tua {1} munud o gerdded o ble rydych chi"],
    [/^(\d+) out of 5$/, "{1} allan o 5"], [/^Ref (.+)$/, "Cyf {1}"]
  ]
};
