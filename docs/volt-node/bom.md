# Volt Node BOM (estimates)

Planning ranges checked December 29, 2026. Recheck before ordering; these are
not vendor quotes.

## Bench prototype (test frame, no real door)

| Part | Purpose | Rough cost |
|---|---|---:|
| 2x ESP32-S3 dev boards | Reader + controller | $25–$60 total |
| PN532 NFC module | Fob/card reading (stub in firmware) | $10–$40 |
| NTAG 424 DNA cards/fobs, small pack | Cryptographic credentials | $20–$50 |
| Isolated relay module | Strike switching | $8–$20 |
| Door contact switch | Open/closed state | $5–$15 |
| LED, buzzer, tamper switch, buttons | Feedback + inputs | $10–$25 |
| 24V supply, buck converter, terminals, cable | Power + wiring | $25–$60 |
| Project enclosures | Reader/controller housings | $20–$50 |
| Demo electric strike or solenoid + test frame | Physical unlock demo | $25–$75 |
| **Bench total** | | **about $150–$300** |

## Pilot per-door estimate (low volume)

| Item | Rough cost |
|---|---:|
| Reader (PCB, enclosure, NFC/BLE) | $45–$80 |
| Controller (PCB, enclosure, Ethernet/Wi-Fi) | $55–$95 |
| 24VDC supply + battery backup | $45–$75 |
| Electric strike (Adams Rite 7100 / HES 5000 class, retail) | ~$124 |
| Door contact, cable, terminals | $20–$35 |
| Assembly, test, packaging | $25–$40 |
| **Total** | **roughly $314–$449** |

Against the $699/door hardware target, before support, warranty, shipping,
and installation (installer paid separately by the gym). Software at
$149/month/location is the margin engine. Benchmark: Kisi controller + one
reader lists at $1,325 before installation.

Optional vision hub for tailgating counts (Pi 5 + AI HAT + camera, about
$260–$445) is deliberately not in v1: do not buy it until access works and
an owner confirms tailgating is a paid problem. No facial recognition.
