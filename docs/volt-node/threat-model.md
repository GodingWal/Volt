# Volt Node threat model (v1)

Scope: one-door 24/7 gym, reader outside, controller inside, listed
fail-secure electric strike, Volt API in the cloud. Bench firmware is not
production; items marked TODO are known gaps, not solved problems.

## Assets

Door unlock authority, member credentials, device secret, pairing code,
access audit trail, member PII (kept off the device by design).

## Threats and mitigations

**Reader rip-off / shorting wires.** The reader holds no relay and no lock
wiring; tearing it off yields a credential reader. Lock wiring and relay
are on the secure side. Reader tamper switch reports removal (reader
hardware/firmware still to build; controller tamper input exists).

**Cloneable credentials.** Plain NFC UIDs are cloneable and are never a
credential. Planned: NTAG 424 DNA / DESFire EV3 cryptographic fobs, BLE
challenge-response phone credential, 60-second single-use QR fallback.
All three are stubs or existing Volt paths today — do not sell them as
working until they are.

**Command replay.** Unlock commands are single-use, carry a random nonce
the device must echo in its ack, expire in 15s, and are claimed atomically
exactly once. Expired commands are never delivered; late acks are rejected.
A captured command cannot be replayed to unlock again.

**Device impersonation.** Per-device secret issued once at enrollment in
exchange for a one-time, expiring pairing code; only hashes stored;
timing-safe comparison; generic enrollment rejection (no oracle for which
part failed). No shared fleet secret, so one compromised node cannot
impersonate another. Remote disable fails closed for both auth and unlock.
TODO: pairing-code attempt rate limiting and enrollment audit alerting.

**Unknown/misconfigured provider.** Provider resolution fails closed:
unknown provider names throw instead of falling back to the mock provider
(which reports success). Regression-tested.

**Offline cache + revocation lag.** The credential cache expires after 24h.
A member suspended while the node is offline may retain entry until the
cache expires or the node reconnects. That tradeoff must be explicit in the
pilot agreement; owners who cannot accept it choose fail-closed offline
behavior. Online unlocks always re-check membership. TODO: membership
mutations do not yet auto-bump the cache version; offline verification
itself is still a firmware stub.

**Network loss / API down.** No new online unlocks; door stays locked
outside (fail-secure), free mechanical egress inside. Events queue on the
device with persistent sequence numbers and upload idempotently.

**Power loss.** Strike stays locked (fail-secure), battery backup keeps the
controller reporting; relay defaults off on boot/watchdog. Inside egress is
mechanical and unaffected. Fire-alarm release and life-safety behavior
belong to the building's listed systems and local code, not custom logic.

**Tailgating / credential sharing.** Audit trail + door-held/forced events
now; overhead person-counting (no facial recognition) is a later, optional
hub. A tailgating flag is an investigative lead, not proof.

**Firmware/supply chain.** TODO before production: TLS certificate pinning
(bench uses `setInsecure()`), signed OTA with rollback, secure boot + flash
encryption, encrypted credential/key storage, pre-certified radio modules
for FCC, UL 294 evaluation of the controller, product-liability insurance.

**PII minimization.** The credential cache carries user IDs, status, and
access windows only — no emails, no NFC UIDs, no secrets. Unlock commands
do not carry member identity to the device beyond the command itself.
