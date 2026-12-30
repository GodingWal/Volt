#pragma once
// Copy to config.h (gitignored) and fill in bench values. Placeholders only
// in this example; never commit real Wi-Fi credentials, pairing codes, or
// device secrets.

// Bench Wi-Fi (controller is inside the secure side; production should
// prefer Ethernet with Wi-Fi as fallback).
#define VOLT_WIFI_SSID "YOUR_BENCH_WIFI_SSID"
#define VOLT_WIFI_PASSWORD "YOUR_BENCH_WIFI_PASSWORD"

// Volt API base URL, no trailing slash. Use HTTPS outside a bench LAN.
#define VOLT_API_BASE_URL "https://your-volt-api.example.com"

// From provisionVoltNode() on the server. The pairing code is one-time:
// after enrollment the device secret lives in NVS and these can be removed.
#define VOLT_DEVICE_ID "node_REPLACE_ME"
#define VOLT_PAIRING_CODE "XXXX-XXXX"

#define VOLT_FIRMWARE_VERSION "bench-0.1.0"
