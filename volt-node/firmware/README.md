# Volt Node bench firmware

ESP32-S3 (Arduino/PlatformIO) controller firmware for Path A: Volt builds the
reader + inside controller and drives a listed fail-secure electric strike.
Volt does not manufacture the lock mechanism.

> **Bench prototype only.** Not production, not UL-listed, and not
> hardware-verified against a real strike. Do not wire this to a real gym
> door until a licensed low-voltage installer and an egress/code review sign
> off. See `docs/volt-node/install-safety.md`.

## Build (bench)

1. Copy `src/config.example.h` to `src/config.h` (gitignored) and fill in
   bench Wi-Fi, API base URL, device ID, and the one-time pairing code from
   `provisionVoltNode()` (see `docs/volt-node/protocol.md`).
2. `pio run -e esp32s3 -t upload`
3. `pio device monitor`

## Implemented

- Relay forced OFF on boot, before Wi-Fi; watchdog reset
- One-time enrollment (pairing code -> per-device secret in NVS)
- Heartbeat with door state / tamper / firmware version
- Unlock-command poll (1s), relay pulse (5s default, relock on door-open),
  nonce-echo ack
- Door-contact, request-to-exit, and tamper inputs; LED/buzzer feedback
- Event queue with persistent sequence numbers (server dedupes re-uploads)

## Stubs — not implemented

- NFC fob/card reading (PN532; NTAG 424 DNA / DESFire EV3 auth). A plain NFC
  UID is cloneable and must never be accepted as a credential.
- BLE phone-credential challenge-response
- Offline credential verification (cache is fetched and counted only)
- Reader<->controller encrypted wired link (single-board bench)
- TLS certificate pinning (bench uses `setInsecure()`)
- Signed OTA updates with rollback
- Ethernet (Wi-Fi only on the bench)
