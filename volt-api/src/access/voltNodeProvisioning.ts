import { newId, nowIso } from '../db/memoryStore';
import { getStore } from '../db/store';
import type { VoltNode } from '../db/types';
import { generatePairingCode, hashSecret, normalizePairingCode } from './voltNodeAuth';

/**
 * Operator-side provisioning for a Volt Node.
 *
 * There is no admin UI/route for this yet (Volt has no admin role system);
 * provisioning is a deliberate operator action, e.g. from a seed/admin script:
 *
 *   const { deviceId, pairingCode } = await provisionVoltNode({ doorId });
 *   // create/update the Door with provider 'VOLT_NODE' and
 *   // providerDoorId = deviceId, then give the installer the pairing code.
 *
 * The pairing code is returned once and only its hash is stored.
 */

export const DEFAULT_PAIRING_TTL_MS = 24 * 60 * 60 * 1000;

export interface ProvisionResult {
  deviceId: string;
  pairingCode: string;
  pairingCodeExpiresAt: string;
}

export async function provisionVoltNode(input: {
  doorId: string;
  pairingTtlMs?: number;
}): Promise<ProvisionResult> {
  const store = getStore();
  const door = await store.getDoor(input.doorId);
  if (!door) throw new Error(`Door not found: ${input.doorId}`);
  const existing = await store.getVoltNodeByDoorId(input.doorId);
  if (existing && existing.status !== 'DISABLED') {
    throw new Error(`Door ${input.doorId} already has Volt Node ${existing.id}`);
  }
  const pairingCode = generatePairingCode();
  const pairingCodeExpiresAt = new Date(
    Date.now() + (input.pairingTtlMs ?? DEFAULT_PAIRING_TTL_MS)
  ).toISOString();
  const node: VoltNode = {
    id: newId('node'),
    doorId: input.doorId,
    secretHash: null,
    pairingCodeHash: hashSecret(normalizePairingCode(pairingCode)),
    pairingCodeExpiresAt,
    status: 'PENDING_ENROLLMENT',
    lastSeenAt: null,
    firmwareVersion: null,
    doorState: 'UNKNOWN',
    tamper: false,
    credentialCacheVersion: 1,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await store.createVoltNode(node);
  return { deviceId: node.id, pairingCode, pairingCodeExpiresAt };
}

/** Issue a fresh pairing code for a node that has not enrolled yet. */
export async function rotatePairingCode(
  deviceId: string,
  pairingTtlMs = DEFAULT_PAIRING_TTL_MS
): Promise<ProvisionResult> {
  const store = getStore();
  const node = await store.getVoltNode(deviceId);
  if (!node) throw new Error(`Volt Node not found: ${deviceId}`);
  if (node.status === 'ACTIVE') {
    throw new Error(`Volt Node ${deviceId} is already enrolled; disable it before re-pairing`);
  }
  const pairingCode = generatePairingCode();
  const pairingCodeExpiresAt = new Date(Date.now() + pairingTtlMs).toISOString();
  await store.updateVoltNode(deviceId, {
    pairingCodeHash: hashSecret(normalizePairingCode(pairingCode)),
    pairingCodeExpiresAt,
    status: 'PENDING_ENROLLMENT',
    secretHash: null,
    updatedAt: nowIso(),
  });
  return { deviceId, pairingCode, pairingCodeExpiresAt };
}

/** Remote disable: unlocks and device auth both fail closed after this. */
export async function disableVoltNode(deviceId: string): Promise<void> {
  const store = getStore();
  const node = await store.getVoltNode(deviceId);
  if (!node) throw new Error(`Volt Node not found: ${deviceId}`);
  await store.updateVoltNode(deviceId, {
    status: 'DISABLED',
    pairingCodeHash: null,
    pairingCodeExpiresAt: null,
    updatedAt: nowIso(),
  });
}

/**
 * Bump the credential-cache version so nodes refetch on their next heartbeat.
 * NOTE: membership mutations do not call this automatically yet; the online
 * authorize path is authoritative and the cache carries a 24h expiry.
 */
export async function bumpCredentialCacheVersion(deviceId: string): Promise<number> {
  const store = getStore();
  const node = await store.getVoltNode(deviceId);
  if (!node) throw new Error(`Volt Node not found: ${deviceId}`);
  const next = node.credentialCacheVersion + 1;
  await store.updateVoltNode(deviceId, { credentialCacheVersion: next, updatedAt: nowIso() });
  return next;
}
