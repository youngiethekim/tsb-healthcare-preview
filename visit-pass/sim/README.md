# Slot IQ Visit Pass: simulator and event core

A playable, full-screen hospital operations simulator for Visit Pass, built on its own event-sourced core.
It sits **alongside** the existing Visit Pass demo (`/visit-pass/`) and the Cardiff demo; neither was changed.

| Page | Path | What it is |
|---|---|---|
| **Lab day (game)** | `/visit-pass/lab/` | The simple way in: run one lab room for a morning, like a sim |
| Simulator | `/visit-pass/simulator/` | Five playable scenarios, all role views on one event log |
| Product page | `/visit-pass/overview/` | Public overview on the site template, generic BC wording |
| Existing demo | `/visit-pass/` | Unchanged patient walkthrough, Play a day, modeller |

Everything here is a **demo**: fictional hospital ("Harbourview General Hospital (fictional)"), synthetic patients
(aliases plus `SIM-` IDs), demo-only QR tokens (`DEMO-…-NOT-A-CREDENTIAL`), and mock scheduling adapters.
Nothing is sent anywhere or stored; the simulator writes no browser storage.

## Screens

| | |
|---|---|
| ![Lab day game](screens/lab-day.webp) | ![Hospital floor](screens/hospital-floor.webp) |
| ![Patient pass](screens/patient-pass.webp) | ![Department queue](screens/department-queue.webp) |
| ![Coordinator, late arrival](screens/coordinator-late.webp) | ![Debrief](screens/debrief.webp) |
| ![Overview page](screens/overview.webp) | |

## Lab day: the simple game

`/visit-pass/lab/` is the easiest way to try Visit Pass. You are the lab team for one fictional morning
(21 synthetic patients, 08:00 to about 09:10, a few walk-ins and one person without a phone).

1. Press **Start the day**. Patients walk in through the entrance.
2. A green diamond bobs over anyone who needs you. Click them and pick one big action:
   *Check in at the desk*, *Check registration*, *Call to Chair N* or *Start blood draw*. Draws finish by themselves.
3. Faces turn amber, then red, as waits grow. Click **Chair 3** to open it when it gets busy.
4. At the end you get 1 to 3 stars, patients served, typical and longest wait, and the share who waited 15 minutes or less.

It runs on the same event core as the simulator (`GAMES.labday` in `sim/scenarios.js`), so arrival,
registration, readiness and service are still separate events. Scores are illustrative.

## Playing it like a sim

Free play opens on the **Hospital floor**: a top-down plan of the fictional hospital. Pick who you are
(Reception, Technician, Coordinator, Manager or the simulated Scheduler) and press Play.

- Patients walk in from outside, through the lobby, to each department's reception desk, the waiting chairs and a station.
  Where they stand comes from their derived phase, so the floor always matches the event log.
- A yellow **!** bobs over anyone who needs the role you're playing (verify registration, call, confirm readiness,
  start, complete, review a late arrival, propose a time, confirm a change). The bar above the floor lists them.
- Click a person (or Tab to them and press Enter) to open their journey on the right and act.
- As Manager, click a station to open or close it. The coordinator office shows open exceptions; click it to play coordinator.
- The table, board, coordinator and leadership screens are still there for the detail.

The simulator uses the existing demo's look: navy header, Slot IQ mark, teal gradients, pill buttons and rounded panels.

## Files

| File | Role |
|---|---|
| `sim/events.js` | Event core (`SlotIQEvents`): log, ingestion, derive, actions and permissions, metrics. UMD, no dependencies |
| `sim/scenarios.js` | Facility configuration, scenarios 1–5 and the seeded simulation driver (`SlotIQScenarios`) |
| `sim/ui.js` | Browser UI, including the hospital floor. Every view renders from `derive(log, now)` |
| `sim/sim.css` | Simulator styles |
| `simulator/index.html` | Simulator page |
| `lab/index.html`, `sim/labgame.js`, `sim/labgame.css` | Lab day game |
| `overview/index.html` | Product page (uses `/assets/css/site.css` and the site nav and footer) |
| `tests/sim-events.js` | Node unit and scenario tests for the core |
| `tests/labgame.js` | Playwright test: plays a full Lab day and checks the score card |
| `tests/sim-e2e.js` | Playwright tests: cross-view updates, all scenarios, 390px layout, overview copy and links |

## Architecture

```mermaid
flowchart LR
  subgraph Actors["Actors (demo role switch, not authentication)"]
    P[Patient pass] --- K[Kiosk] --- R[Reception] --- T[Technician] --- C[Coordinator] --- M[Manager]
    SCH["Scheduling system<br/>(mock adapter)"] --- SYS["Slot IQ rules<br/>(simulated)"]
  end
  Actors -- "act(action, ctx)<br/>can() checks role + state" --> EVS["events for the action"]
  EVS -- "ingest: dedupe by id and<br/>idempotency key" --> LOG[(Append-only event log)]
  DRV["Scenario driver<br/>seeded clock, scripts, triggers,<br/>simulated staff"] -- ingest --> LOG
  LOG -- "derive(F, log, now)<br/>sorted by occurrence time,<br/>corrections void targets" --> S[Derived state]
  S --> V1[Patient / Kiosk / Display]
  S --> V2[Department workspace]
  S --> V3[Coordinator]
  S --> V4["Leadership metrics<br/>(computed from events)"]
  S --> V5[Event log + inspector]
```

In production, the log would live server-side per tenant, `can()` would be enforced on the server behind staff SSO,
and the scheduler and clinical roles would be real interfaces to the systems that own appointments and clearance.

## States

An appointment has two independent fields: **status** (`scheduled`, `completed`, `cancelled`, `no_show`) and **phase**:

```
expected → at_facility → arrived → registered → waiting → called → ready → in_service → completed
           (building)   (dept.)   (clerk only)  (queue)   (staff)  (gate)   (staff)      (staff only)
```

- Arrival (patient, kiosk or reception) never sets registration. Only `reception` can run `verify`.
- Readiness is a separate gate per department (`gates.readiness`). `start` is blocked until it's confirmed.
- Only staff completion ends a service. Patient taps are never needed.
- A visit completes when its last scheduled appointment completes.
- Cancelled and no-show appointments are set only by staff actions, never by rules.

## Events

Every event carries `id`, `seq`, `schema`, `type`, `t` (occurrence, simulated minutes), `ingestedAt`, `tenant`,
`facility`, `dept`, `visit`, `appt`, `patientRef` (pseudonymous), `correlation`, `actor {role, id}`, `source`,
`verification` (`verified` or `unverified`), optional `key` (idempotency) and `data`.

| Type | Raised by | Effect on derived state |
|---|---|---|
| `patient.registered_synthetic`, `visit.created`, `appointment.confirmed`, `pass.issued` | Scenario seed (scheduler mock) | Patients, visits, appointments, opaque pass token |
| `facility.arrived` | Patient, kiosk, reception | Phase `at_facility`; closes a late review |
| `department.arrived` | Patient, kiosk, reception | Phase `arrived`; records arrival verification |
| `registration.verified` + `queue.joined` | Reception | Phase `registered` then `waiting` |
| `queue.called` | Technician | Phase `called`; station occupied |
| `readiness.confirmed` / `readiness.pending` | Technician | Phase `ready` / readiness blocked |
| `service.started` / `service.completed` | Technician | Phase `in_service` / `completed`; station freed |
| `queue.returned` | Technician | Back to `waiting` |
| `visit.completed` | Technician (with the last completion) | Visit closed |
| `appointment.at_risk` | Slot IQ rules (simulated) | Risk flag only; nothing cancelled |
| `appointment.proposed` | Coordinator | Proposal stored; original time kept |
| `appointment.updated` | Scheduler (mock) | Time changes; risk resolved; patient notified |
| `appointment.cancelled` | Coordinator (needs patient reply) | Status `cancelled`, reason kept |
| `appointment.no_show_verified` | Reception, coordinator (after reminder and wait) | Status `no_show` |
| `exception.raised` / `exception.resolved` | Rules, reception, coordinator | Late reviews, assistance requests |
| `notification.sent`, `patient.responded` | Coordinator, patient (unverified) | Reminder and reply |
| `waitlist.added` / `offered` / `accepted` / `booked` | Seed, coordinator, patient, scheduler | One active offer per released slot |
| `station.opened` / `station.closed` | Manager | Capacity |
| `department.delay` | Scenario script | Calls paused until a time |
| `priority.set`, `pass.printed`, `assistance.requested` | Staff, patient, kiosk | As named |
| `event.corrected` | Staff, with a required reason | Voids the target event; both stay in the log |

**Ingestion:** duplicates by `id` or `key` are dropped and counted (`log.dropped`), so retries never inflate metrics.
**Ordering:** `derive` sorts by occurrence time then sequence, so late-arriving events land in the right place.
**Corrections:** append-only; the original stays visible (struck through) in the event log.

## Roles and actions

Defined in `ACTIONS` in `events.js` and shown on the simulator's Configuration view. Disabled buttons show the reason
returned by `can()`. Release, no-show, staff priority and corrections ask for confirmation with a reason.

## Scenarios (this PR: 1–5)

| # | Scenario | What it demonstrates |
|---|---|---|
| 1 | Normal lab + ECG visit | Separate arrival, registration, readiness and service; one log drives pass, queue and leadership |
| 2 | Morning rush | 12 patients, two stations; the manager opens a third. The debrief compares against a two-station rerun of the same seed |
| 3 | Department delay | A 40-minute lab pause raises an ECG risk; coordinator proposes; the scheduler mock confirms; then the pass updates |
| 4 | Late arrival and waitlist | Missing scan → review (not a no-show) → reminder → "cannot attend" → release with reason → eligible offer → booking |
| 5 | Patient without a smartphone | Assisted arrival, registration still separate, printed pass with directions and no clinical details |

Each scenario is seeded, so a reset replays the same day. Scenarios 6–8 (imaging preparation, oncology clearance
gate, interface outage and reconciliation) are planned for the next PR.

## Feature matrix

| Capability | Existing (before) | Implemented in demo | Production dependency | Deferred |
|---|---|---|---|---|
| Patient pass and itinerary | Yes (`/visit-pass/`) | Multi-department, directions, updates, printable pass | Pass service, secure links, approved content | Wallet passes |
| Facility and department arrival | Merged with check-in | Separate events, kiosk and assisted | QR/NFC location codes, kiosk hardware | Indoor location |
| Registration verification | No | Clerk-only gate | Existing registration workflow (stays authoritative) | — |
| Readiness gate | No | Per-department gate | Department policy | Clinical rules engine (never inferred) |
| Department queue | Yes (pooled) | Table, board, sticky call-next, station status | Staff SSO, server-side permissions | — |
| Downstream risk and reschedule | No | Alert → propose → mock confirm → notify | Scheduling interface with write permission | Predictive disruption models |
| Late arrival and no-show | Partly | Review task, reminder, reply, verified no-show | SMS provider, generic lock-screen wording | — |
| Waitlist recovery | No | Eligibility set by staff, one offer per slot, booking via mock | Scheduling interface | Automated matching |
| Leadership metrics | Static numbers | Derived from events, with n and definitions | Data warehouse, small-cell suppression | Forecasting |
| Event log, dedupe, corrections | No | Append-only, idempotent, out-of-order safe, audited corrections | Durable store, tenant isolation, retention | — |
| Roles | No | Demo role switch with `can()` | Authentication, authorization, audit | Proxy (caregiver) access |
| Interface status | No | Shown as "Up" (mock) | Monitoring and freshness indicators | Scenario 8 (outage) next PR |
| Product page | No | `/visit-pass/overview/` | Approved copy and contact routing | Named-authority pages |

## Prioritized production backlog

1. **Server event store** per tenant: durable append-only log, idempotency keys, schema versioning, retention and deletion.
2. **Authentication and authorization:** staff SSO (OIDC/SAML), server-side enforcement of `ACTIONS`, audit records.
3. **Scheduling adapter** (read-only first): appointment and encounter feeds; reconciliation and freshness indicators.
4. **Pass service:** opaque, scoped, expiring, revocable tokens validated server-side; secure link delivery.
5. **Registration boundary:** confirm the existing registration workflow remains authoritative; capture only the verified event.
6. **Notifications:** SMS/email provider, generic lock-screen text, reply handling marked unverified.
7. **Outage and downtime:** stale-data banner, manual fallback, reconciliation of duplicate and out-of-order events (scenario 8).
8. **Readiness and clearance gates** sourced from authorized staff or systems (scenarios 6–7).
9. **Analytics pipeline:** definitions, denominators, sample sizes, small-cell suppression, equity measures.
10. **Accessibility:** WCAG 2.2 AA audit and testing with real users, including assisted-access paths.
11. **Laravel port** of the core: `events.js` maps to an `OperationalEvent` model with an `apply()` projector; `can()` maps to policies.

## Privacy and safety gaps (known, not yet addressed)

- Role switching is not authentication. There's no server, so `can()` is advisory in the browser.
- No real identity matching. Wrong-patient matching risk is not modelled.
- Pass tokens are static demo strings: not expiring, scoped or revocable.
- No tenant isolation, encryption, retention or deletion (nothing is stored).
- Notification wording is illustrative and hasn't had privacy review.
- Wait estimates are illustrative (people ahead ÷ open stations × typical length), not a validated model.
- No clinical hazard register yet. Hazards to cover: wrong-patient match, stale appointment, incorrect directions,
  unauthorized proxy, incorrect queue priority, missing events, wrong no-show, unapproved reschedule, outages.
- Accessibility has been checked for keyboard use, text-plus-icon status and 390px layout only; no assistive-technology testing yet.
- Privacy impact assessment, threat and risk assessment, and FOIPPA review are needed before any real data.

## Tests

```bash
node visit-pass/tests/sim-events.js
```

```bash
NODE_PATH=$(npm root -g) node visit-pass/tests/sim-e2e.js
```

```bash
NODE_PATH=$(npm root -g) node visit-pass/tests/labgame.js
```

The existing suites (`engine.js`, `scheduler.js`, `labsim.js`, `e2e.js`, `cardiff.js`) are unchanged and still pass.

## Deploying

GitHub Pages serves the `gh-pages` branch. Merging the PR into `gh-pages` publishes `/visit-pass/simulator/` and
`/visit-pass/overview/` on the preview site. There's no build step. Pages are `noindex`. Production deployment, or
connecting any real data, needs separate approval.
