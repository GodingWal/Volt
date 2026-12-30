// Volt Node bench firmware — Path A controller (ESP32-S3, Arduino/PlatformIO).
//
// BENCH PROTOTYPE ONLY. Not production, not UL-listed, never hardware-verified
// against a real strike in this repo. Do not wire this to a real gym door
// until a licensed low-voltage installer and egress/code review sign off
// (see docs/volt-node/install-safety.md).
//
// Architecture: this controller lives INSIDE the secure side and pulses an
// isolated relay wired to a listed fail-secure electric strike. The outside
// reader holds no relay and no lock wiring. Inside egress (lever/panic bar)
// is mechanical and never depends on this firmware, power, or network.
//
// Implemented: Wi-Fi, one-time enrollment, heartbeat, unlock-command
// poll/claim/ack, relay pulse (5s, relock on door-contact open), door
// contact / request-to-exit / tamper inputs, LED+buzzer states, event queue
// with persistent sequence numbers, watchdog, relay-off on boot.
//
// STUBS (not implemented, do not claim otherwise):
//   - NFC fob/card reading (PN532, NTAG 424 DNA / DESFire EV3 auth)
//   - BLE phone credential challenge-response
//   - Offline credential verification against the credential cache
//     (the cache is fetched and counted only)
//   - Reader<->controller encrypted wired link (single-board bench for now)
//   - TLS certificate pinning (bench uses setInsecure; see TODO below)
//   - Signed OTA updates with rollback

#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_task_wdt.h>

#include "config.h"

// ---- Pinout (bench; see docs/volt-node/wiring.md) ----
static constexpr int PIN_RELAY = 4;        // isolated relay module input (active HIGH)
static constexpr int PIN_DOOR_CONTACT = 5; // reed switch, LOW = door closed
static constexpr int PIN_REX = 6;          // request-to-exit button, LOW = pressed
static constexpr int PIN_TAMPER = 7;       // enclosure tamper switch, LOW = tampered
static constexpr int PIN_LED = 8;          // status LED
static constexpr int PIN_BUZZER = 9;       // piezo buzzer

static constexpr uint32_t HEARTBEAT_MS = 15000;
static constexpr uint32_t COMMAND_POLL_MS = 1000;
static constexpr uint32_t EVENT_FLUSH_MS = 10000;
static constexpr uint32_t UNLOCK_WINDOW_MS = 5000;
static constexpr uint32_t WATCHDOG_S = 30;

static Preferences prefs;
static String deviceSecret; // "<deviceId>.<secret>", stored in NVS after enroll
static uint32_t nextEventSeq = 1;
static int appliedCacheVersion = 0;

static uint32_t lastHeartbeat = 0;
static uint32_t lastPoll = 0;
static uint32_t lastEventFlush = 0;
static bool relayOn = false;
static uint32_t relayOffAt = 0;
static bool lastDoorClosed = true;
static bool lastTamper = false;

// ---- Event queue (RAM; seq persists in NVS so reboots don't reuse seqs) ----
struct QueuedEvent {
  uint32_t seq;
  const char* type;
};
static constexpr size_t EVENT_QUEUE_MAX = 32;
static QueuedEvent eventQueue[EVENT_QUEUE_MAX];
static size_t eventQueueLen = 0;

static void queueEvent(const char* type) {
  if (eventQueueLen >= EVENT_QUEUE_MAX) return; // drop oldest policy: keep first N
  eventQueue[eventQueueLen++] = {nextEventSeq++, type};
  prefs.putUInt("nextSeq", nextEventSeq);
}

static void setRelay(bool on) {
  relayOn = on;
  digitalWrite(PIN_RELAY, on ? HIGH : LOW);
  digitalWrite(PIN_LED, on ? HIGH : LOW);
}

static void beep(int ms) {
  digitalWrite(PIN_BUZZER, HIGH);
  delay(ms);
  digitalWrite(PIN_BUZZER, LOW);
}

// ---- HTTP helpers ----
static bool httpJson(const char* method, const String& path, const String& body,
                     JsonDocument& out) {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiClientSecure client;
  // TODO(production): pin the API CA / use setCACert. setInsecure is a bench
  // shortcut only and must not ship.
  client.setInsecure();
  HTTPClient http;
  http.setTimeout(5000);
  if (!http.begin(client, String(VOLT_API_BASE_URL) + path)) return false;
  http.addHeader("Content-Type", "application/json");
  if (deviceSecret.length() > 0) {
    http.addHeader("Authorization", "Bearer " + deviceSecret);
  }
  int code = (strcmp(method, "GET") == 0) ? http.GET() : http.POST(body);
  bool ok = code >= 200 && code < 300;
  if (ok) {
    String payload = http.getString();
    if (payload.length() > 0) deserializeJson(out, payload);
  } else {
    Serial.printf("[volt-node] %s %s -> HTTP %d\n", method, path.c_str(), code);
  }
  http.end();
  return ok;
}

static bool enrollIfNeeded() {
  deviceSecret = prefs.getString("secret", "");
  if (deviceSecret.length() > 0) return true;
  JsonDocument req;
  req["deviceId"] = VOLT_DEVICE_ID;
  req["pairingCode"] = VOLT_PAIRING_CODE;
  req["firmwareVersion"] = VOLT_FIRMWARE_VERSION;
  String body;
  serializeJson(req, body);
  JsonDocument res;
  if (!httpJson("POST", "/v1/node/enroll", body, res)) return false;
  deviceSecret = res["deviceSecret"].as<String>();
  if (deviceSecret.length() == 0) return false;
  prefs.putString("secret", deviceSecret);
  Serial.println("[volt-node] enrolled; device secret stored in NVS");
  queueEvent("ENROLLED");
  return true;
}

static void sendHeartbeat() {
  JsonDocument req;
  req["firmwareVersion"] = VOLT_FIRMWARE_VERSION;
  req["doorState"] = lastDoorClosed ? "CLOSED" : "OPEN";
  req["tamper"] = lastTamper;
  req["appliedCredentialCacheVersion"] = appliedCacheVersion;
  String body;
  serializeJson(req, body);
  JsonDocument res;
  if (httpJson("POST", "/v1/node/heartbeat", body, res)) {
    int serverVersion = res["credentialCacheVersion"] | 0;
    if (serverVersion > appliedCacheVersion) {
      // Fetch + count only. STUB: offline verification against this snapshot
      // is not implemented; online authorize remains authoritative.
      JsonDocument cache;
      if (httpJson("GET", "/v1/node/credential-cache", "", cache)) {
        appliedCacheVersion = cache["version"] | serverVersion;
        prefs.putInt("cacheVer", appliedCacheVersion);
        Serial.printf("[volt-node] credential cache v%d, %u entries (offline verify: STUB)\n",
                      appliedCacheVersion,
                      (unsigned)(cache["entries"].as<JsonArray>().size()));
      }
    }
  }
}

static void flushEvents() {
  if (eventQueueLen == 0) return;
  JsonDocument req;
  JsonArray events = req["events"].to<JsonArray>();
  for (size_t i = 0; i < eventQueueLen; i++) {
    JsonObject e = events.add<JsonObject>();
    e["seq"] = eventQueue[i].seq;
    e["type"] = eventQueue[i].type;
  }
  String body;
  serializeJson(req, body);
  JsonDocument res;
  if (httpJson("POST", "/v1/node/events", body, res)) {
    eventQueueLen = 0; // server dedupes on (deviceId, seq); safe to clear
  }
}

static void ackCommand(const String& commandId, const String& nonce, bool unlocked) {
  JsonDocument req;
  req["nonce"] = nonce;
  req["result"] = unlocked ? "UNLOCKED" : "FAILED";
  String body;
  serializeJson(req, body);
  JsonDocument res;
  httpJson("POST", "/v1/node/commands/" + commandId + "/ack", body, res);
}

static void pollCommands() {
  JsonDocument res;
  if (!httpJson("GET", "/v1/node/commands/next", "", res)) return;
  JsonVariant command = res["command"];
  if (command.isNull()) return;
  String commandId = command["id"].as<String>();
  String nonce = command["nonce"].as<String>();
  uint32_t windowMs = command["unlockWindowMs"] | UNLOCK_WINDOW_MS;
  // The server only delivers unexpired commands and rejects late acks; the
  // relay timer below relocks regardless of network state.
  Serial.printf("[volt-node] UNLOCK command %s\n", commandId.c_str());
  setRelay(true);
  relayOffAt = millis() + windowMs;
  beep(80);
  queueEvent("UNLOCK_GRANTED");
  ackCommand(commandId, nonce, true);
}

// ---- Credential input STUBS ----
// STUB: PN532 NFC (NTAG 424 DNA / DESFire EV3 cryptographic auth; a plain
// NFC UID is cloneable and must never be accepted as a credential).
static void pollNfcReaderStub() {}
// STUB: BLE phone credential challenge-response from the Volt app.
static void pollBleCredentialStub() {}

void setup() {
  Serial.begin(115200);
  // Relay OFF before anything else: a reboot must never leave the strike
  // energized or the door unlocked.
  pinMode(PIN_RELAY, OUTPUT);
  setRelay(false);
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_DOOR_CONTACT, INPUT_PULLUP);
  pinMode(PIN_REX, INPUT_PULLUP);
  pinMode(PIN_TAMPER, INPUT_PULLUP);

  esp_task_wdt_init(WATCHDOG_S, true);
  esp_task_wdt_add(nullptr);

  prefs.begin("volt-node", false);
  nextEventSeq = prefs.getUInt("nextSeq", 1);
  appliedCacheVersion = prefs.getInt("cacheVer", 0);

  WiFi.mode(WIFI_STA);
  WiFi.begin(VOLT_WIFI_SSID, VOLT_WIFI_PASSWORD);
  Serial.println("[volt-node] bench firmware starting (not production, not UL-listed)");
  queueEvent("BOOT");
}

void loop() {
  esp_task_wdt_reset();
  uint32_t now = millis();

  if (WiFi.status() != WL_CONNECTED) {
    static uint32_t lastReconnect = 0;
    if (now - lastReconnect > 5000) {
      lastReconnect = now;
      WiFi.reconnect();
    }
  } else if (enrollIfNeeded()) {
    if (now - lastHeartbeat >= HEARTBEAT_MS) {
      lastHeartbeat = now;
      sendHeartbeat();
    }
    if (now - lastPoll >= COMMAND_POLL_MS) {
      lastPoll = now;
      pollCommands();
    }
    if (now - lastEventFlush >= EVENT_FLUSH_MS) {
      lastEventFlush = now;
      flushEvents();
    }
  }

  // Relay window: relock on timer, or immediately when the door opens.
  bool doorClosed = digitalRead(PIN_DOOR_CONTACT) == LOW;
  if (relayOn && (now >= relayOffAt || !doorClosed)) {
    setRelay(false);
  }
  if (doorClosed != lastDoorClosed) {
    lastDoorClosed = doorClosed;
    queueEvent(doorClosed ? "DOOR_CLOSED" : "DOOR_OPENED");
  }

  // Request-to-exit: log only. Egress is mechanical (lever/panic bar) and
  // must never wait on this firmware.
  static bool lastRex = false;
  bool rex = digitalRead(PIN_REX) == LOW;
  if (rex && !lastRex) queueEvent("REX");
  lastRex = rex;

  bool tamper = digitalRead(PIN_TAMPER) == LOW;
  if (tamper && !lastTamper) {
    queueEvent("TAMPER");
    beep(200);
  }
  lastTamper = tamper;

  pollNfcReaderStub();
  pollBleCredentialStub();
  delay(10);
}
