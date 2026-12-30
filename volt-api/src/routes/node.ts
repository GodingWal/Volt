import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  deviceToken,
  generateDeviceSecret,
  hashSecret,
  normalizePairingCode,
  parseDeviceToken,
  safeEqual,
  verifySecret,
} from '../access/voltNodeAuth';
import { newId, nowIso } from '../db/memoryStore';
import { getStore } from '../db/store';
import type { VoltNode } from '../db/types';

/**
 * Volt Node device plane. Every route except enrollment is authenticated by
 * the node's own secret (`Authorization: Bearer <deviceId>.<secret>`); only
 * the secret's hash is stored. Enrollment exchanges a one-time pairing code
 * for that secret, shown exactly once in the enrollment response.
 */

const enrollSchema = z.object({
  deviceId: z.string().min(1),
  pairingCode: z.string().min(1),
  firmwareVersion: z.string().max(64).optional(),
});

const heartbeatSchema = z.object({
  firmwareVersion: z.string().max(64).optional(),
  doorState: z.enum(['OPEN', 'CLOSED', 'UNKNOWN']).optional(),
  tamper: z.boolean().optional(),
  appliedCredentialCacheVersion: z.number().int().nonnegative().optional(),
});

const ackSchema = z.object({
  nonce: z.string().min(1),
  result: z.enum(['UNLOCKED', 'FAILED']),
  detail: z.string().max(256).optional(),
});

const eventsSchema = z.object({
  events: z
    .array(
      z.object({
        seq: z.number().int().nonnegative(),
        type: z.string().min(1).max(64),
        occurredAt: z.string().max(64).optional(),
        payload: z.record(z.unknown()).optional(),
      })
    )
    .min(1)
    .max(100),
});

/** Resolve + authenticate the calling node, or send 401/403 and return null. */
async function requireNode(req: FastifyRequest, reply: FastifyReply): Promise<VoltNode | null> {
  const parsed = parseDeviceToken(req.headers.authorization);
  if (!parsed) {
    reply.code(401).send({ code: 'DEVICE_UNAUTHORIZED', message: 'Device authentication required' });
    return null;
  }
  const node = await getStore().getVoltNode(parsed.deviceId);
  if (!node || !verifySecret(parsed.secret, node.secretHash)) {
    reply.code(401).send({ code: 'DEVICE_UNAUTHORIZED', message: 'Device authentication failed' });
    return null;
  }
  if (node.status === 'DISABLED') {
    reply.code(403).send({ code: 'DEVICE_DISABLED', message: 'This Volt Node is disabled' });
    return null;
  }
  if (node.status !== 'ACTIVE') {
    reply.code(401).send({ code: 'DEVICE_UNAUTHORIZED', message: 'Device is not enrolled' });
    return null;
  }
  return node;
}

export async function registerNodeRoutes(app: FastifyInstance): Promise<void> {
  app.post('/v1/node/enroll', async (req, reply) => {
    const parsed = enrollSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ code: 'INVALID_REQUEST', message: 'Invalid request' });
      return;
    }
    const store = getStore();
    const node = await store.getVoltNode(parsed.data.deviceId);
    // One generic rejection for unknown device, wrong/expired/reused code:
    // enrollment must not leak which part failed.
    const reject = (): void => {
      reply.code(401).send({ code: 'ENROLLMENT_REJECTED', message: 'Enrollment rejected' });
    };
    if (!node || node.status !== 'PENDING_ENROLLMENT' || !node.pairingCodeHash) {
      reject();
      return;
    }
    if (
      node.pairingCodeExpiresAt &&
      new Date(node.pairingCodeExpiresAt).getTime() <= Date.now()
    ) {
      reject();
      return;
    }
    if (!verifySecret(normalizePairingCode(parsed.data.pairingCode), node.pairingCodeHash)) {
      reject();
      return;
    }
    const secret = generateDeviceSecret();
    await store.updateVoltNode(node.id, {
      secretHash: hashSecret(secret),
      pairingCodeHash: null,
      pairingCodeExpiresAt: null,
      status: 'ACTIVE',
      lastSeenAt: nowIso(),
      firmwareVersion: parsed.data.firmwareVersion ?? node.firmwareVersion,
      updatedAt: nowIso(),
    });
    reply.code(200).send({
      deviceId: node.id,
      doorId: node.doorId,
      // Shown once. The server keeps only its hash; store it in device NVS.
      deviceSecret: deviceToken(node.id, secret),
      credentialCacheVersion: node.credentialCacheVersion,
    });
  });

  app.post('/v1/node/heartbeat', async (req, reply) => {
    const node = await requireNode(req, reply);
    if (!node) return;
    const parsed = heartbeatSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ code: 'INVALID_REQUEST', message: 'Invalid request' });
      return;
    }
    const updated = await getStore().updateVoltNode(node.id, {
      lastSeenAt: nowIso(),
      firmwareVersion: parsed.data.firmwareVersion ?? node.firmwareVersion,
      doorState: parsed.data.doorState ?? node.doorState,
      tamper: parsed.data.tamper ?? node.tamper,
      updatedAt: nowIso(),
    });
    reply.code(200).send({
      ok: true,
      serverTime: nowIso(),
      credentialCacheVersion: updated?.credentialCacheVersion ?? node.credentialCacheVersion,
    });
  });

  app.get('/v1/node/commands/next', async (req, reply) => {
    const node = await requireNode(req, reply);
    if (!node) return;
    const store = getStore();
    // Polling also proves liveness, same as a heartbeat.
    await store.updateVoltNode(node.id, { lastSeenAt: nowIso(), updatedAt: nowIso() });
    const command = await store.claimNextUnlockCommand(node.id, nowIso());
    if (!command) {
      reply.code(200).send({ command: null });
      return;
    }
    reply.code(200).send({
      command: {
        id: command.id,
        type: 'UNLOCK',
        doorId: command.doorId,
        nonce: command.nonce,
        issuedAt: command.issuedAt,
        expiresAt: command.expiresAt,
        unlockWindowMs: 5000,
      },
    });
  });

  app.post('/v1/node/commands/:id/ack', async (req, reply) => {
    const node = await requireNode(req, reply);
    if (!node) return;
    const { id } = req.params as { id: string };
    const parsed = ackSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ code: 'INVALID_REQUEST', message: 'Invalid request' });
      return;
    }
    const store = getStore();
    const command = await store.getUnlockCommand(id);
    if (!command || command.deviceId !== node.id) {
      reply.code(404).send({ code: 'COMMAND_NOT_FOUND', message: 'Command not found' });
      return;
    }
    if (!safeEqual(parsed.data.nonce, command.nonce)) {
      reply.code(401).send({ code: 'NONCE_MISMATCH', message: 'Ack rejected' });
      return;
    }
    if (command.status === 'ACKED' || command.status === 'FAILED') {
      // Duplicate ack of a settled command is a no-op success.
      reply.code(200).send({ ok: true, status: command.status });
      return;
    }
    if (command.status !== 'DELIVERED' || new Date(command.expiresAt).getTime() <= Date.now()) {
      if (command.status === 'PENDING' || command.status === 'DELIVERED') {
        await store.updateUnlockCommand(command.id, { status: 'EXPIRED' });
      }
      reply.code(410).send({ code: 'COMMAND_EXPIRED', message: 'Command is no longer valid' });
      return;
    }
    const status = parsed.data.result === 'UNLOCKED' ? 'ACKED' : 'FAILED';
    await store.updateUnlockCommand(command.id, {
      status,
      ackedAt: nowIso(),
      ackResult: parsed.data.detail ? `${parsed.data.result}:${parsed.data.detail}` : parsed.data.result,
    });
    reply.code(200).send({ ok: true, status });
  });

  app.post('/v1/node/events', async (req, reply) => {
    const node = await requireNode(req, reply);
    if (!node) return;
    const parsed = eventsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ code: 'INVALID_REQUEST', message: 'Invalid request' });
      return;
    }
    const store = getStore();
    let accepted = 0;
    let duplicates = 0;
    for (const e of parsed.data.events) {
      const inserted = await store.createVoltNodeEvent({
        id: newId('nodeevt'),
        deviceId: node.id,
        seq: e.seq,
        type: e.type,
        payload: e.payload ?? null,
        occurredAt: e.occurredAt ?? null,
        createdAt: nowIso(),
      });
      if (inserted) accepted++;
      else duplicates++;
    }
    reply.code(200).send({ ok: true, accepted, duplicates });
  });

  app.get('/v1/node/credential-cache', async (req, reply) => {
    const node = await requireNode(req, reply);
    if (!node) return;
    const store = getStore();
    const door = await store.getDoor(node.doorId);
    if (!door) {
      reply.code(404).send({ code: 'DOOR_NOT_FOUND', message: 'Door not found' });
      return;
    }
    const now = Date.now();
    const memberships = await store.listMembershipsByGym(door.gymId);
    // Active memberships for this door only. No NFC UIDs, no secrets, no
    // emails: the node needs an allowlist shape, not member PII. Offline
    // credential verification against this snapshot is firmware work that is
    // still stubbed; the online authorize path remains authoritative.
    const entries = memberships
      .filter(
        (m) =>
          m.status === 'ACTIVE' &&
          new Date(m.startsAt).getTime() <= now &&
          new Date(m.expiresAt).getTime() > now &&
          (m.locationIds.length === 0 || m.locationIds.includes(door.locationId))
      )
      .map((m) => ({
        userId: m.userId,
        status: m.status,
        startsAt: m.startsAt,
        expiresAt: m.expiresAt,
        accessHours: door.accessHours,
      }));
    reply.code(200).send({
      version: node.credentialCacheVersion,
      doorId: door.id,
      generatedAt: nowIso(),
      // Offline cache must expire; a member suspended while the node is
      // offline may retain entry until this passes. Owners choose fail-open
      // cache vs fail-closed in the pilot agreement.
      expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
      entries,
    });
  });
}
