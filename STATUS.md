# Volt — Build Status

_Last verified: September 23, 2026 (merge of PR #7, commit `7f29d8e`)._
_This file states what is actually built and verified. The business plan is in
LAUNCH_PLAN.md; when the two disagree about product state, this file wins._

## Verified working (PR #7 verification, local, Node 24)

- `npm run test:all` green: mobile Jest 57/57, backend 49 passed + 1 skipped
  (Prisma integration test, needs `DATABASE_URL`), web 14/14.
- `next build` clean (45 routes + middleware); production server checked:
  `/` 200, `/app` 307 to login, `/api/health` proxied 200.
- Playwright 10/10 smoke (desktop + mobile).
- CI (`.github/workflows/ci.yml`) runs mobile lint/format/test, backend
  build/test, web typecheck/test/build, Playwright smoke, dependency review,
  and gitleaks secret scanning.

## What is real

- **volt-api auth**: register/login/refresh (rotated, reuse rejected), email
  verification, password reset, profile endpoints — in-memory store by default,
  Prisma/Postgres store when `DATABASE_URL` is set.
- **Door access**: membership-gated authorization with a documented deny-code
  order (membership status, expiry, access hours, proximity, rate limits),
  Mock + Kisi provider adapters, Kisi webhook ingestion, full audit events,
  60-second single-use QR tokens.
- **Social/fitness API**: activities CRUD, feed posts/reactions/comments,
  meetups + RSVP, conversations/messaging (Prisma models, migration
  `0003_social`).
- **volt-web**: public pages, 5-step resumable onboarding, full `/app`
  (dashboard, activities, discover, community, meetups, messages,
  profile/settings, gym access with short-lived QR), HTTP-only cookie sessions
  via same-origin proxies. The browser never receives lock-provider credentials
  and cannot unlock a door — unlocking stays on the mobile app by design.
- **Mobile (API-backed)**: auth flows, profile, gym access screens
  (membership status, QR pass, access history).

## What is still mock / seed-backed

- Mobile fitness and social surfaces run on `AppContext` + seed data in
  `src/data/` as their fallback; not every screen is wired to the social API
  yet.
- The seeded POI fallback dataset predates the gym-access pivot — treat map
  discovery data as demo content, not production data.
- The API seed gym is a single demo tenant (Snap Fitness, Albert Lea, MN)
  with Mock-provider doors. No real gym tenant exists yet.

## Known limitations (named in PR #7)

- Messaging transport is polling — no WebSocket/SSE yet.
- No gym-operator dashboard. `/for-gyms` on volt-web is informational only;
  the paying customer in LAUNCH_PLAN.md is the gym owner, so this is the
  largest product gap.
- No web live-GPS activity tracking (by design).

## Release blockers

1. **EAS project not initialized.** `app.json` carries the all-zeros
   placeholder project ID (`extra.eas.projectId`, `updates.url`). Run
   `eas init` under the real Expo account and commit the assigned ID before
   any build, submit, or OTA update.
2. **Production database migration.** A production Postgres must run
   `prisma generate` + `prisma migrate deploy` (through `0003_social`)
   before the social endpoints work there. The in-memory default is
   unaffected — and is not a production database.
3. **Production secrets.** `volt-api` refuses to boot in production with the
   dev-default `AUTH_JWT_SECRET` / `QR_SECRET` / `KISI_WEBHOOK_SECRET`
   (by design). Set real values in the deployment environment.
4. **Access-provider agreement.** A public Kisi API key is not a commercial
   integration agreement. Confirm partner/commercial terms with Kisi (or the
   chosen first provider) before selling access features — see LAUNCH_PLAN.md
   Phase 6.
5. **No design-partner gym yet.** LAUNCH_PLAN.md Phases 3–5 (20–30 owner
   interviews, pricing validation, one design partner) have not been done.
   The code is ahead of the customer discovery; closing that gap is the
   next milestone, not more consumer features.
