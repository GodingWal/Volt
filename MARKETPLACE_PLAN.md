# Volt Marketplace Plan

_An addendum to LAUNCH_PLAN.md. The launch plan covers the B2B member-access
SaaS. This document covers the three marketplace revenue lines Goding added on
November 29, 2026: traveler temporary access, trainer-to-customer matching,
and group fitness activities — in the order they should be built, and why._

## The one-sentence version

Volt sells a gym's spare capacity three ways — temporary access to travelers,
trainer time to customers, and spots in group activities — and takes a cut of
every transaction, on top of the gym's SaaS subscription.

## Why this order

Marketplaces fail on cold start, not on features. Each phase below supplies
the next one:

1. **Member-access SaaS first** (LAUNCH_PLAN.md). Partner gyms are the supply
   side of everything else. No gyms, no marketplace.
2. **Traveler passes second.** They run on infrastructure that already exists
   (see "Why a traveler pass is a small build"), they give gyms a reason to
   join before their own members use the app ("we sell your empty overnight
   capacity"), and they produce transaction revenue earliest.
3. **Trainers third, partner-gym trainers only.** The gym vouches for the
   trainer, sessions happen behind Volt door access, and Volt does not have
   to recruit or vet strangers at launch.
4. **Paid group activities last.** Meetups already exist in the product.
   Free meetups build engagement now; paid hosted sessions are a trainer
   selling a group slot instead of a 1-on-1, so they depend on Phase 3.

Geography: one metro first — Minneapolis / St. Paul and southern Minnesota,
matching LAUNCH_PLAN.md Phase 19. A marketplace needs supply and demand in
the same city at the same time; density beats coverage.

## Phase 2: Traveler temporary access

### Product

- A traveler (or anyone without a membership at that gym) buys a **day pass,
  multi-day pass, or week pass** to a specific partner gym, in the app or on
  volt-web.
- On purchase they receive a **temporary membership**: a real membership
  record with `startsAt` / `expiresAt` set to the pass window. Access,
  proximity checks, access-hours rules, rate limits, and audit logging work
  exactly as they do for full members, because the authorization path is the
  same one (`authorizeDoorAccess`).
- Entry uses the existing mechanisms: mobile unlock where the gym's provider
  supports it, or the existing 60-second single-use QR token.
- The differentiator against TrainAway, DayPass, FTNSS, and similar
  front-desk pass sellers: **Volt opens the actual door.** Competitor passes
  are scanned by staff; a Volt pass works at an unstaffed 24/7 gym at 1 AM.
  That is the segment this product is built for.

### Money

- The gym sets its pass prices (day / multi-day / week). Volt takes a
  **transaction fee — target 20%** at launch, revisited after the design
  partner's data comes in.
- Gyms keep the rest; payouts via Stripe Connect (see "Payments").
- Worked example at plan prices: a $20 day pass = $16 to the gym, $4 to
  Volt. A design-partner gym selling 100 traveler passes a month adds
  ~$1,600/month of found revenue for the gym and ~$400/month for Volt —
  on top of its SaaS fee, for capacity that was sitting empty.

### Rules the product must enforce

- **Capacity protection for full members.** The gym sets how many traveler
  passes may be active per day and can black out peak hours. Full-price
  members are never crowded out by discount visitors — this is the objection
  every owner raises about aggregator platforms, and the answer must be a
  setting, not a promise.
- **Digital waiver before first entry.** No waiver acceptance, no active
  pass. Waiver text is the gym's, presented and stored by Volt with a
  timestamped acceptance record.
- **Identity basics.** Pass is bound to the buyer's account and device;
  passes are non-transferable; the existing audit trail records every entry.
- **Refunds.** Unused pass, gym-side failure (door offline, gym closed):
  full refund. Pass used at least once: no refund. Rules are shown before
  purchase, not after a dispute.

## Phase 3: Trainers

### Product

- Trainers who work out of partner gyms get a Volt profile: credentials,
  specialties, rates, availability. The Trainers screen and hire flow
  already exist in the mobile app; this phase wires them to real data and
  payments.
- Customers book and pay in Volt. The session is checked in through the
  gym's door access, so attendance is verified by the building, not by
  either party's say-so.

### Money

- Volt takes **15% of the session price** at launch. The trainer sets their
  rate; the gym may take its own cut of trainer revenue under its own
  agreement with the trainer — that is between gym and trainer, settled
  inside the same payout flow.

### Leakage — the known failure mode, addressed up front

Once a trainer and client meet, both are tempted to book off-platform and
skip the fee. Volt's defenses are structural, not contractual:

- Payment, scheduling, and door access stay in Volt — a session booked
  off-platform does not open the door as a trainer session.
- New-client discovery only exists on-platform.
- Verified attendance protects both sides in a dispute; off-platform
  sessions have no record.

### Vetting

- Partner-gym trainers only at launch: the gym's existing relationship is
  the first vetting layer.
- Before any independent (non-gym) trainers are admitted: certification
  verification, proof of liability insurance, and a background check become
  requirements. Do not skip this when the phase expands.

## Phase 4: Group fitness activities

- **Now (free):** meetups, already built — members and travelers discover
  and RSVP to group activities at partner gyms and public spots. This is
  engagement and retention, not revenue.
- **Later (paid):** hosted sessions — a trainer or gym publishes a group
  activity with a per-spot price and a capacity; Volt sells the spots and
  takes the same 15% as trainer sessions. Entry is verified by door access
  or QR like everything else.
- The host is responsible for the activity; Volt is the booking and access
  layer. That boundary goes in the host agreement (see LAUNCH_PLAN.md
  Phase 8 — the same "Volt provides software orchestration, not the
  physical activity" line).

## Payments — the build that gates all of it

There is currently **no payments layer in the repo.** Nothing in this plan
can charge a dollar until this exists:

- **Stripe Connect** (Express accounts for gyms and trainers) so money
  splits at charge time: buyer pays Volt's platform, Stripe routes the
  gym/trainer share to their account and the fee to Volt. Volt never holds
  other people's money in its own bank account.
- **Data model additions** (Prisma, volt-api): pass products and purchases,
  trainer profiles and bookings, paid-activity listings and spot purchases,
  payout/ledger records. Temporary memberships reuse the existing
  membership model.
- **Obligations that come with marketplaces:** refund and dispute handling,
  sales-tax treatment of passes and sessions, 1099 reporting for trainers
  (handled largely by Stripe Connect, but Volt owns the relationship),
  and chargeback exposure. Budget support time for this; it is not
  fire-and-forget.
- **Secrets/config:** Stripe keys follow the existing production-secrets
  pattern in volt-api — the API already refuses to boot in production with
  dev-default secrets; Stripe gets the same treatment.

## Risks specific to the marketplace lines

- **Liability.** A traveler injured at an unstaffed gym at 1 AM will name
  everyone. The waiver flow, the gym agreement's responsibility boundary,
  and the insurance stack in LAUNCH_PLAN.md Phase 9 are prerequisites for
  Phase 2, not paperwork for later.
- **Aggregator resentment.** Gym owners have mixed feelings about ClassPass-
  style platforms paying below retail and training members to not join.
  Volt's counter is structural: the gym sets its own pass prices, caps
  volume, and Volt's primary product is the gym's own membership system —
  passes are the side door, not the front door.
- **Two-sided support.** Every transaction can generate a buyer complaint
  and a seller complaint. The severity/support model in LAUNCH_PLAN.md
  Phase 14 extends to marketplace disputes.

## Metrics that decide whether this is working

Per LAUNCH_PLAN.md Phase 15, extended for the marketplace:

- Traveler passes sold per gym per month, and Volt fee revenue per gym
- Traveler → member conversion (a pass buyer who joins that gym is the
  gym's favorite statistic — report it to the owner monthly)
- Trainer booking repeat rate (the leakage canary: first bookings on
  platform, repeat bookings vanishing = leakage)
- Group activity fill rate and repeat attendance
- Refund/dispute rate per 100 transactions

## Build order, concretely

1. Stripe Connect onboarding for gyms + the payments data model.
2. Traveler pass purchase → temporary membership → door/QR entry → payout.
   (Reuses: membership model, authorization path, QR tokens, audit events.)
3. Gym-side pass controls: pricing, daily caps, blackout hours. This needs
   the operator surface — it lands with, or immediately after, the gym
   operator dashboard named as the largest gap in STATUS.md.
4. Trainer profiles wired to the existing Trainers UI + booking + payout.
5. Paid group activities on the existing meetups foundation.
