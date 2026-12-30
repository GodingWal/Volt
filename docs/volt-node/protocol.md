# Volt Node API protocol (v1)

Device plane in `volt-api` (`src/routes/node.ts`,
`src/access/providers/VoltNodeProvider.ts`). A door uses it by setting
`provider = 'VOLT_NODE'` and `providerDoorId = <node id>`.

## Provisioning (operator)

No admin route exists yet (Volt has no admin role system). Provisioning is a
deliberate operator action from a seed/admin script:

```ts
import { provisionVoltNode } from '../src/access/voltNodeProvisioning';
const { deviceId, pairingCode, pairingCodeExpiresAt } =
  await provisionVoltNode({ doorId });
// Set the door's provider to VOLT_NODE and providerDoorId to deviceId.
// Give the installer the pairing code (shown once, 24h default expiry).
```

`disableVoltNode(deviceId)` remote-disables a node;
`bumpCredentialCacheVersion(deviceId)` forces a cache refetch on next
heartbeat (membership mutations do not bump automatically yet).

## Authentication

Per-device secret, issued once at enrollment. No shared fleet secret, no
dev-default secret. Server stores only SHA-256 hashes; comparisons are
timing-safe.

```text
Authorization: Bearer <deviceId>.<secret>
```

## Endpoints

### `POST /v1/node/enroll` (unauthenticated, one-time)

Body: `{ deviceId, pairingCode, firmwareVersion? }`
Returns `{ deviceId, doorId, deviceSecret, credentialCacheVersion }`.
The secret is shown exactly once. Wrong, expired, or reused pairing codes
all get the same generic `401 ENROLLMENT_REJECTED`.

### `POST /v1/node/heartbeat`

Body: `{ firmwareVersion?, doorState?, tamper?, appliedCredentialCacheVersion? }`
Returns `{ ok, serverTime, credentialCacheVersion }`. A node is ONLINE for
unlock purposes while its heartbeat (or command poll) is fresh
(`VOLT_NODE_HEARTBEAT_FRESH_MS`, default 45s).

### `GET /v1/node/commands/next`

Claims the oldest unexpired unlock command (marks it DELIVERED) or returns
`{ command: null }`. Expired commands are marked EXPIRED and never
delivered. Command: `{ id, type: 'UNLOCK', doorId, nonce, issuedAt,
expiresAt, unlockWindowMs }`. Commands live 15s by default
(`VOLT_NODE_COMMAND_TTL_MS`).

### `POST /v1/node/commands/:id/ack`

Body: `{ nonce, result: 'UNLOCKED' | 'FAILED', detail? }`. The nonce must
echo the command's single-use nonce. Duplicate acks of a settled command are
no-op successes; acks after expiry get `410 COMMAND_EXPIRED`.

Unlock flow: member unlock -> `authorizeDoorAccess` policy checks ->
`VoltNodeProvider` enqueues a command and waits up to
`VOLT_NODE_ACK_WAIT_MS` (default 8s) for the ack. Timeout expires the
command so it can never be delivered late, and the member gets a provider
error. Disabled or stale-heartbeat nodes are denied as `DOOR_OFFLINE`
before any command is created.

### `POST /v1/node/events`

Body: `{ events: [{ seq, type, occurredAt?, payload? }] }` (max 100).
Idempotent on `(deviceId, seq)`; returns `{ accepted, duplicates }`.
Retries after network loss never duplicate the audit trail.

### `GET /v1/node/credential-cache`

Versioned snapshot of active memberships for the node's door:
`{ version, doorId, generatedAt, expiresAt (+24h), entries: [{ userId,
status, startsAt, expiresAt, accessHours }] }`. No NFC UIDs, no secrets, no
member PII. Offline verification against this snapshot is firmware work
that is still stubbed; the online authorize path is authoritative.

## Configuration

| Env | Default | Meaning |
|---|---:|---|
| `VOLT_NODE_HEARTBEAT_FRESH_MS` | 45000 | Heartbeat freshness for ONLINE |
| `VOLT_NODE_COMMAND_TTL_MS` | 15000 | Unlock command lifetime |
| `VOLT_NODE_ACK_WAIT_MS` | 8000 | How long unlock waits for device ack |
| `VOLT_NODE_ACK_POLL_MS` | 100 | Ack poll interval |
