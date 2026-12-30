# Volt Node install + safety checklist

Access control is safety and security infrastructure, not a novelty gadget.
Nothing in this repo is UL-listed, and the bench firmware must not be wired
to a real gym door until every gate below is cleared.

## Before a real door (hard gates)

- [ ] Owner validation: access/sharing is a serious paid problem for this
      gym, pilot pricing ($699 + $149/month) discussed, deposit or LOI.
- [ ] Licensed low-voltage installer inspects door, lock, frame, power,
      egress hardware, and fire-alarm interface.
- [ ] Local authority/code review where required. Access-control products
      commonly face UL 294 expectations; the strike itself carries its own
      listing (UL 1034 class) — keep it that way by using listed strikes.
      Custom radio hardware needs FCC compliance, ideally pre-certified
      modules.
- [ ] Door is a single swinging door (storefront aluminum or hollow-metal/
      wood). Double doors and frameless glass are out of v1.
- [ ] Fail-secure strike confirmed; inside lever/panic bar gives free
      mechanical egress with power and network removed — physically tested.
- [ ] No secondary deadbolt that can be thrown (removed or disabled).
- [ ] Owner key override works and is controlled by the gym owner.
- [ ] Fire door? Fire-rated strike and labeled-door rules are the
      installer's call (e.g. HES 5000 is not fire-rated).
- [ ] Written pilot agreement: hardware ownership, support hours, lockout
      procedure, data retention, camera signage (if vision is ever added),
      insurance, removal/restoration, termination.
- [ ] Spare reader + controller on site or same-day replacement plan.
- [ ] No pilot on a door that is the only emergency exit unless the
      installer and authority having jurisdiction approve the exact
      configuration.

## Install checks

- [ ] Reader outside has no relay and no lock wiring; removing it cannot
      unlock the door (test by disconnecting it).
- [ ] Controller, relay, and strike power are on the secure side.
- [ ] Strike on its own fused 24VDC supply with flyback protection; battery
      backup sized and tested by pulling mains power.
- [ ] Unlock window 5s; relock on door-contact open; door-held and
      door-forced events visible in Volt.
- [ ] Suspended member is denied on the next online attempt; offline-cache
      behavior and revocation lag explained to the owner in writing.
- [ ] Rebooting the controller cannot leave the relay energized.
- [ ] Tamper switch reports when the controller enclosure opens.

## Kill criteria

Stop or pivot if fewer than 3 of 10 interviewed owners rank access/sharing/
tailgating as a serious paid problem, no owner will discuss a deposit after
the bench demo, installed cost cannot beat the incumbent total without
losing money on support, or interested gyms require Apple Wallet tap /
multi-door enterprise features that turn the pilot into a year-long build.
