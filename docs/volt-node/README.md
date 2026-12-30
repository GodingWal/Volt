# Volt Node — Path A hardware

## Decision

**Volt builds the reader + inside controller and controls existing listed
commercial locks. Volt does not manufacture the lock mechanism.**

Building our own lock means competing with a ~$124 listed electric strike
while taking on mechanical engineering, die-cast/mold tooling, BHMA A156.25
and UL 1034/294 testing, variant explosion (handing, backset, finish, keyway,
fire rating), and full burglary/egress liability — 12–24 months and a
$50k–$200k+ planning envelope before a sellable listed product, for a lock
that still doesn't fit storefront panic-bar doors without another product.
Controlling existing locks gets a pilot in weeks, one controller for every
door type (swap the strike), and no orphan hardware: if Volt disappears, any
access vendor can drive the same strike.

Revisit an own-brand lock only if install data shows one door type dominates
(>70%) or as a private-label version of an already-listed strike.

## System shape

```text
Member phone / fob / QR
          |
          v
[Reader OUTSIDE]  -- wired link -->  [Controller INSIDE, secure side]
 NFC / BLE / QR                        offline cache, isolated relay,
 LED + buzzer, tamper                  door-contact + REX inputs, event log
 (NO relay, NO lock wiring)                     |
                                                v
                                   listed fail-secure electric strike
                                   in the door frame (existing lock)
                                                |
                                   inside lever / panic bar =
                                   free mechanical egress, always
                                                |
                                           Volt API
```

The relay must not live in the outdoor reader. If someone tears the reader
off the wall, they get a credential reader, not wires they can short to
unlock the door.

## Hardware spec (pilot target)

- **Reader (outside):** ESP32-S3 class, PN532 NFC for cryptographic fobs
  (NTAG 424 DNA / DESFire EV3 — never plain NFC UIDs), BLE phone credential,
  QR fallback via Volt's existing 60-second single-use tokens, status LED,
  buzzer, tamper switch. No Apple Wallet tap-to-enter promise (requires
  Apple's access program + certified hardware). No facial recognition.
- **Controller (inside):** ESP32-S3 class, Ethernet preferred / Wi-Fi
  fallback, offline credential cache, isolated relay output, door-contact
  and request-to-exit inputs, tamper input, event logging with sequence
  numbers, watchdog, relay-off on boot/power loss.
- **Lock (existing, listed):** fail-secure electric strike in the frame.
  - Storefront aluminum door: Adams Rite 7100 class, 24VDC fail-secure.
  - Hollow-metal / wood door, cylindrical lever: HES 5000 class,
    field-selectable fail mode set to fail-secure. (That model is not
    fire-rated; fire doors need a fire-rated strike — installer decides.)
  - Maglock only as an exception (glass/double doors): always fail-safe,
    needs REX sensor + push-to-exit + fire-alarm release. **Double doors and
    frameless glass are out of v1.**
- **Power:** 24VDC lock supply with battery backup, separate fused supply for
  the strike (never off the controller's regulator), flyback protection on
  the strike solenoid. A fail-secure strike draws power for ~5 seconds per
  entry, so battery backup is cheap; a maglock draws continuously and opens
  the gym when the battery dies.
- **Fail mode:** fail-secure outside (locked on power loss, key override
  retained), free mechanical egress inside via lever/panic bar — exit never
  depends on Volt, power, or network.
- **No secondary deadbolt rule:** a thrown deadbolt defeats an electric
  strike completely. Pilot installs remove/disable any secondary deadbolt;
  the owner's key override is the latch key.

## Pricing target to validate

- Hardware: **$699 per door** (benchmark: Kisi controller + one reader lists
  at $1,325 before installation)
- Software: **$149/month per location**
- Installation: paid separately to a licensed low-voltage installer
- Pilot deposit: $250 refundable, credited toward hardware

## Status

API device plane + bench firmware are in this repo. The firmware is a bench
prototype: not production, not UL-listed, not hardware-verified. NFC/BLE
credential reading and offline verification are stubs. No real gym door
until owner validation, licensed-installer inspection, and egress/code
review. See `install-safety.md`.
