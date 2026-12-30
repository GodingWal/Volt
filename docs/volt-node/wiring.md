# Volt Node wiring + pinout (bench)

> Bench prototype wiring. A licensed low-voltage installer owns the real
> door: lock prep, frame cutting, power, egress hardware, fire-alarm
> interface, and local code. This page is for the test frame.

## Controller pinout (ESP32-S3 bench board)

Matches `volt-node/firmware/src/main.cpp`.

| GPIO | Signal | Notes |
|---:|---|---|
| 4 | Relay module input | Isolated relay, active HIGH. Relay contact switches strike power; controller GPIO never powers the strike. |
| 5 | Door contact | Reed switch, `INPUT_PULLUP`, LOW = door closed |
| 6 | Request-to-exit | Button/switch, `INPUT_PULLUP`, LOW = pressed. Log only — egress is mechanical. |
| 7 | Tamper | Enclosure switch, `INPUT_PULLUP`, LOW = tampered |
| 8 | Status LED | On while relay is energized (bench) |
| 9 | Buzzer | Short beep on unlock, long beep on tamper |

Reader board (separate, outside) is not in the bench firmware yet; the
reader<->controller encrypted wired link is a stub. On the bench, credential
input is the Volt app unlock path (API command -> controller relay).

## Power + strike wiring (concept)

```text
24VDC supply (+ battery backup)
   |                    |
   +-- fused --> relay COM        relay NO --> strike (+)
   |                                          strike (-) --> supply (-)
   +-- buck --> controller 5V/3.3V
Flyback diode/MOV across the strike coil.
Strike: fail-secure, 24VDC (Adams Rite 7100 class storefront /
HES 5000 class cylindrical). Verify voltage/current against the strike
datasheet before energizing; HES 5000 draws 0.12A at 24VDC.
```

Rules that do not bend:

- Strike power comes from its own fused 24VDC supply, never the ESP32
  regulator or a GPIO.
- Relay and all lock wiring live on the secure (inside) side. Nothing
  outside the door can be shorted to unlock it.
- Relay defaults OFF on boot, watchdog reset, and power loss
  (fail-secure: door stays locked outside, free exit inside).
- Door contact and REX are inputs only; they never gate mechanical egress.
- No secondary deadbolt on a pilot door (see README).
