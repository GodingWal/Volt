# Volt Improvement Plan

Created 2026-11-29 after the repo review, the marketplace expansion
(MARKETPLACE_PLAN.md), and the live dev-mode login bug fixed in PR #10.
Sequencing logic: make the repo trustworthy, then sellable, then real,
then revenue, then depth — with the business track running in parallel
from day one, because it decides whether the code matters.

Status key: [ ] not started · [~] in progress · [x] done

---

## Phase 0 — Fix the floor (days)

- [ ] Merge PR #9 (MARKETPLACE_PLAN.md) and PR #10 (dev CSP fix).
- [~] **Fail-closed auth forms.** Login, signup, forgot-password, and
  reset-password forms get `method="post"`, so if hydration ever breaks
  again the browser cannot fall back to a GET that leaks credentials
  into the URL, browser history, and server logs (the PR #10 bug).
  Acceptance: with JavaScript disabled, submitting the login form
  produces a POST, never a GET with credentials in the address bar.
- [~] **Dev-mode regression coverage.** CI only exercised the production
  build, which is how the CSP bug shipped. Add: (a) a unit test asserting
  the dev CSP contains 'unsafe-eval' and the production CSP does not;
  (b) a CI job that boots `next dev` and runs a Playwright login smoke
  test with the seed account, asserting a POST to /api/auth/login and
  navigation to /app. Acceptance: reverting the PR #10 fix turns CI red.
- [~] **Dependency Review CI job.** It fails on every PR because the
  repo's Dependency Graph is disabled. Interim: mark the job
  continue-on-error with an explanatory comment. Permanent fix: enable
  Dependency Graph in repo Settings → Security (owner action), then
  remove continue-on-error.
- [ ] **`.env.example` key audit.** Confirm the Google Maps key line is
  a placeholder; if it is a real key, rotate it (public repo history).
- [ ] **EAS init (owner, ~10 min).** Replace the all-zeros EAS project
  ID in `app.json`, run one preview build. Acceptance: an installable
  build of the mobile app on a real phone.
- [ ] **Branch protection on master** (owner, repo settings): require
  CI to pass before merge.

## Phase 1 — Gym operator dashboard (~1–2 weeks)

The paying customer (the gym) currently has no UI at all.

- API: `GYM_ADMIN` role; every operator endpoint scoped to the admin's
  own gym(s). Locations/doors with live status, member roster,
  membership activate/suspend/revoke, access-history audit feed, stats
  (entries/day, failed attempts, active members).
- Web: `/operator` section in volt-web reusing the existing session
  auth — roster with one-click suspend, door status board, audit feed,
  stats cards.
- Acceptance (seed data, end to end): log in as gym admin → suspend the
  seed member → the member's next unlock is denied with
  MEMBERSHIP_SUSPENDED → the denial appears in the operator audit feed.
  This loop is the sales demo.

## Phase 2 — Production deployment (parallel with Phase 1)

- One hosting target for API + web + Postgres, recorded in STATUS.md.
  `prisma migrate deploy` through `0003_social`; real production
  secrets (the API already refuses dev defaults).
- Automated Postgres backups; uptime check on `/health`; Sentry wired
  for web and mobile (telemetry plumbing exists; DSN and
  `@sentry/react-native` do not).
- Kisi commercial track (start now, it is slow): partner/commercial
  terms with Kisi — a public API key is not a license to sell access
  features. Spec the Brivo adapter behind the existing ProviderFactory
  so provider #2 is ready when a prospect needs it.

## Phase 3 — Payments + traveler passes (~2–3 weeks)

First marketplace revenue, per MARKETPLACE_PLAN.md.

- Stripe Connect (Express) for gyms; webhooks for payment
  success/failure/disputes; keys under the production-secrets pattern.
- Data model: `PassProduct`, `PassPurchase`, payout ledger. A pass is a
  temporary membership — reuse the existing membership, authorization,
  and QR path; no new access logic.
- Purchase flow (web + mobile): buy → timestamped waiver acceptance →
  pass activates → entry via unlock/QR → split at charge time (gym
  price, Volt 20%).
- Operator controls (Phase 1 UI): pass pricing, daily traveler caps,
  peak-hour blackouts.
- Refund rules encoded and shown pre-purchase: unused pass or gym-side
  failure = full refund.
- Acceptance: a test-mode $20 day-pass purchase creates a temporary
  membership that opens the Mock door inside its window, is denied
  outside it, expires on schedule, and shows a $16/$4 split in the
  ledger.

## Phase 4 — Kill the mock in mobile (parallel with Phase 3)

- Wire fitness/social screens to the existing social API (activities
  CRUD, feed, meetups, conversations). `src/data/` seeds become an
  offline fallback only.
- Replace the leftover San Diego seed POI dataset; demo data centers on
  the seed gym (Albert Lea) or the Places proxy.
- Acceptance: create an activity on mobile, see it in volt-web
  `/app/activities`, API as the only source.

## Phase 5 — Trainers (~2 weeks, after Phase 3)

- Trainer profiles API wired to the existing Trainers UI; booking and
  payment with the 15% split; session check-in verified by a door
  access event.
- Partner-gym trainers only at first. Certification/insurance
  verification is a hard gate for independent trainers.

## Phase 6 — Paid group activities + realtime

- Paid hosted sessions on the existing meetups (per-spot price,
  capacity, 15% split).
- Replace polling messaging with WebSocket/SSE behind the existing
  routes; push notifications.

## Business track — parallel from day one

- 20–30 gym-owner interviews (LAUNCH_PLAN.md Phase 3 script): current
  access system, revocation workflow, current spend, day-pass demand.
  Targets: independent 24/7 gyms, Twin Cities + southern MN first.
- One design partner on a signed agreement: free/discounted 3 months
  for feedback + case-study rights.
- Foundation: LLC + EIN + business bank account; gym customer agreement
  with the liability boundary (Volt = software orchestration, gym =
  physical plant); waiver template review; insurance quotes (tech E&O,
  cyber, general liability) disclosing the door-access integration.
- Pricing validation inside the interviews: $99/$199/$299 per location
  and the 20% pass fee are hypotheses until owners react to them.
