import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { authorizeDoorAccess, AuthorizeError } from '../src/access/authorize';
import { getAccessProvider, UnknownProviderError } from '../src/access/providers/ProviderFactory';
import { VoltNodeProvider } from '../src/access/providers/VoltNodeProvider';
import { resetRateLimits } from '../src/access/rateLimit';
import {
  disableVoltNode,
  provisionVoltNode,
} from '../src/access/voltNodeProvisioning';
import {
  doors,
  gyms,
  locations,
  memberships,
  newId,
  nowIso,
  resetStore,
  users,
  usersByEmail,
  voltNodes,
} from '../src/db/memoryStore';
import { getStore } from '../src/db/store';

let app: FastifyInstance;

interface Fixture {
  userId: string;
  gymId: string;
  locationId: string;
  doorId: string;
  deviceId: string;
  pairingCode: string;
}

function makeFixture(): Fixture {
  const gymId = newId('gym');
  gyms.set(gymId, { id: gymId, name: 'Node Gym', status: 'ACTIVE', createdAt: nowIso() });
  const locationId = newId('loc');
  locations.set(locationId, {
    id: locationId,
    gymId,
    name: 'Main',
    address: '1 Main St',
    latitude: 43.65,
    longitude: -93.37,
    timezone: 'America/Chicago',
    status: 'ACTIVE',
    createdAt: nowIso(),
  });
  const userId = newId('user');
  users.set(userId, {
    id: userId,
    email: 'node-member@volt.test',
    passwordHash: 'unused',
    name: 'Node Member',
    phone: null,
    status: 'ACTIVE',
    emailVerified: true,
    createdAt: nowIso(),
  });
  usersByEmail.set('node-member@volt.test', userId);
  const membershipId = newId('mem');
  memberships.set(membershipId, {
    id: membershipId,
    userId,
    gymId,
    locationIds: [],
    status: 'ACTIVE',
    membershipType: 'STANDARD',
    startsAt: new Date(Date.now() - 86400000).toISOString(),
    expiresAt: new Date(Date.now() + 365 * 86400000).toISOString(),
    accessLevel: 'FULL',
    createdAt: nowIso(),
  });
  const doorId = newId('door');
  // providerDoorId is set to the node id after provisioning (see below).
  doors.set(doorId, {
    id: doorId,
    locationId,
    gymId,
    name: 'front-entrance',
    provider: 'VOLT_NODE',
    providerDoorId: 'pending',
    enabled: true,
    requiresProximity: false,
    radiusMeters: 150,
    status: 'UNKNOWN',
    accessHours: null,
    createdAt: nowIso(),
  });
  return { userId, gymId, locationId, doorId, deviceId: '', pairingCode: '' };
}

async function provision(f: Fixture): Promise<Fixture> {
  const { deviceId, pairingCode } = await provisionVoltNode({ doorId: f.doorId });
  const door = doors.get(f.doorId)!;
  doors.set(f.doorId, { ...door, providerDoorId: deviceId });
  return { ...f, deviceId, pairingCode };
}

async function enroll(f: Fixture): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/node/enroll',
    payload: { deviceId: f.deviceId, pairingCode: f.pairingCode, firmwareVersion: 'bench-0.1.0' },
  });
  expect(res.statusCode).toBe(200);
  return res.json().deviceSecret as string;
}

function deviceHeaders(secret: string): Record<string, string> {
  return { authorization: `Bearer ${secret}` };
}

async function heartbeat(secret: string): Promise<void> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/node/heartbeat',
    headers: deviceHeaders(secret),
    payload: { firmwareVersion: 'bench-0.1.0', doorState: 'CLOSED', tamper: false },
  });
  expect(res.statusCode).toBe(200);
}

beforeAll(async () => {
  app = await buildApp();
});

beforeEach(() => {
  resetStore();
  resetRateLimits();
});

describe('volt node enrollment', () => {
  it('enrolls once with the pairing code and rejects reuse + wrong codes', async () => {
    const f = await provision(makeFixture());

    const wrong = await app.inject({
      method: 'POST',
      url: '/v1/node/enroll',
      payload: { deviceId: f.deviceId, pairingCode: 'XXXX-XXXX' },
    });
    expect(wrong.statusCode).toBe(401);

    const secret = await enroll(f);
    expect(secret.startsWith(`${f.deviceId}.`)).toBe(true);

    // Pairing code is one-time: a second enrollment with it must fail.
    const reuse = await app.inject({
      method: 'POST',
      url: '/v1/node/enroll',
      payload: { deviceId: f.deviceId, pairingCode: f.pairingCode },
    });
    expect(reuse.statusCode).toBe(401);

    // Only hashes are stored server-side.
    const node = voltNodes.get(f.deviceId)!;
    expect(node.pairingCodeHash).toBeNull();
    expect(node.secretHash).toBeTruthy();
    expect(secret).not.toContain(node.secretHash!);
  });

  it('rejects enrollment with an expired pairing code', async () => {
    const f0 = makeFixture();
    const { deviceId, pairingCode } = await provisionVoltNode({
      doorId: f0.doorId,
      pairingTtlMs: -1000,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/node/enroll',
      payload: { deviceId, pairingCode },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('volt node device auth', () => {
  it('rejects wrong secret, missing auth, and disabled devices', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);

    const noAuth = await app.inject({ method: 'POST', url: '/v1/node/heartbeat', payload: {} });
    expect(noAuth.statusCode).toBe(401);

    const wrongSecret = await app.inject({
      method: 'POST',
      url: '/v1/node/heartbeat',
      headers: deviceHeaders(`${f.deviceId}.not-the-secret`),
      payload: {},
    });
    expect(wrongSecret.statusCode).toBe(401);

    await heartbeat(secret);

    await disableVoltNode(f.deviceId);
    const disabled = await app.inject({
      method: 'POST',
      url: '/v1/node/heartbeat',
      headers: deviceHeaders(secret),
      payload: {},
    });
    expect(disabled.statusCode).toBe(403);
  });
});

describe('volt node unlock flow', () => {
  it('enqueue -> claim -> ack succeeds end to end through authorizeDoorAccess', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);
    await heartbeat(secret);

    const authorizePromise = authorizeDoorAccess(f.userId, f.doorId);

    // Device polls for the command (retry briefly until it is enqueued).
    let command: { id: string; nonce: string; type: string } | null = null;
    for (let i = 0; i < 50 && !command; i++) {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/node/commands/next',
        headers: deviceHeaders(secret),
      });
      expect(res.statusCode).toBe(200);
      command = res.json().command;
      if (!command) await new Promise((r) => setTimeout(r, 20));
    }
    expect(command).toBeTruthy();
    expect(command!.type).toBe('UNLOCK');

    const ack = await app.inject({
      method: 'POST',
      url: `/v1/node/commands/${command!.id}/ack`,
      headers: deviceHeaders(secret),
      payload: { nonce: command!.nonce, result: 'UNLOCKED' },
    });
    expect(ack.statusCode).toBe(200);

    const result = await authorizePromise;
    expect(result.doorId).toBe(f.doorId);
    expect(result.providerEventId).toBe(command!.id);
  });

  it('denies unlock when the node heartbeat is stale (offline)', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);
    await heartbeat(secret);
    // Age the heartbeat past the freshness window.
    const node = voltNodes.get(f.deviceId)!;
    voltNodes.set(f.deviceId, {
      ...node,
      lastSeenAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    });

    await expect(authorizeDoorAccess(f.userId, f.doorId)).rejects.toMatchObject({
      code: 'DOOR_OFFLINE',
    } satisfies Partial<AuthorizeError>);
  });

  it('denies unlock for a disabled node', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);
    await heartbeat(secret);
    await disableVoltNode(f.deviceId);
    await expect(authorizeDoorAccess(f.userId, f.doorId)).rejects.toMatchObject({
      code: 'DOOR_OFFLINE',
    });
  });

  it('never delivers an expired command and expires un-acked commands on timeout', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);
    await heartbeat(secret);
    const store = getStore();

    // A command that expired while pending must not be claimed.
    await store.createUnlockCommand({
      id: 'cmd_expired',
      deviceId: f.deviceId,
      doorId: f.doorId,
      userId: f.userId,
      nonce: 'nonce-expired',
      issuedAt: new Date(Date.now() - 60000).toISOString(),
      expiresAt: new Date(Date.now() - 1000).toISOString(),
      status: 'PENDING',
      deliveredAt: null,
      ackedAt: null,
      ackResult: null,
    });
    const claim = await app.inject({
      method: 'GET',
      url: '/v1/node/commands/next',
      headers: deviceHeaders(secret),
    });
    expect(claim.json().command).toBeNull();
    expect((await store.getUnlockCommand('cmd_expired'))!.status).toBe('EXPIRED');

    // Provider timeout: command is expired so it cannot be delivered late.
    const provider = new VoltNodeProvider({ ackWaitMs: 150, ackPollMs: 20 });
    await expect(
      provider.unlockDoor({ providerDoorId: f.deviceId, userId: f.userId })
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    const lateClaim = await app.inject({
      method: 'GET',
      url: '/v1/node/commands/next',
      headers: deviceHeaders(secret),
    });
    expect(lateClaim.json().command).toBeNull();
  });

  it('rejects an ack with the wrong nonce', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);
    await heartbeat(secret);
    const store = getStore();
    await store.createUnlockCommand({
      id: 'cmd_nonce',
      deviceId: f.deviceId,
      doorId: f.doorId,
      userId: f.userId,
      nonce: 'real-nonce',
      issuedAt: nowIso(),
      expiresAt: new Date(Date.now() + 15000).toISOString(),
      status: 'PENDING',
      deliveredAt: null,
      ackedAt: null,
      ackResult: null,
    });
    const claim = await app.inject({
      method: 'GET',
      url: '/v1/node/commands/next',
      headers: deviceHeaders(secret),
    });
    expect(claim.json().command.id).toBe('cmd_nonce');
    const ack = await app.inject({
      method: 'POST',
      url: '/v1/node/commands/cmd_nonce/ack',
      headers: deviceHeaders(secret),
      payload: { nonce: 'wrong-nonce', result: 'UNLOCKED' },
    });
    expect(ack.statusCode).toBe(401);
    expect((await store.getUnlockCommand('cmd_nonce'))!.status).toBe('DELIVERED');
  });
});

describe('volt node events + credential cache', () => {
  it('device events are idempotent on (deviceId, seq)', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);
    const payload = {
      events: [
        { seq: 1, type: 'DOOR_OPENED', payload: { source: 'REX' } },
        { seq: 2, type: 'DOOR_CLOSED' },
      ],
    };
    const first = await app.inject({
      method: 'POST',
      url: '/v1/node/events',
      headers: deviceHeaders(secret),
      payload,
    });
    expect(first.json()).toMatchObject({ accepted: 2, duplicates: 0 });

    const replay = await app.inject({
      method: 'POST',
      url: '/v1/node/events',
      headers: deviceHeaders(secret),
      payload,
    });
    expect(replay.json()).toMatchObject({ accepted: 0, duplicates: 2 });
    expect(await getStore().listVoltNodeEvents(f.deviceId)).toHaveLength(2);
  });

  it('credential cache lists active members for the door without secrets or UIDs', async () => {
    const f = await provision(makeFixture());
    const secret = await enroll(f);
    const res = await app.inject({
      method: 'GET',
      url: '/v1/node/credential-cache',
      headers: deviceHeaders(secret),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.version).toBe(1);
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].userId).toBe(f.userId);
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('uid');
    expect(serialized).not.toContain('@volt.test');
  });
});

describe('provider factory fails closed', () => {
  it('unknown providers throw instead of falling back to mock success', () => {
    expect(() => getAccessProvider('SOME_UNKNOWN_PROVIDER')).toThrow(UnknownProviderError);
    expect(() => getAccessProvider('')).toThrow(UnknownProviderError);
    expect(getAccessProvider('VOLT_NODE')).toBeInstanceOf(VoltNodeProvider);
  });

  it('a door with an unknown provider is denied, never granted', async () => {
    const f = makeFixture();
    const door = doors.get(f.doorId)!;
    doors.set(f.doorId, {
      ...door,
      provider: 'BOGUS' as never,
      providerDoorId: 'whatever',
      status: 'ONLINE',
    });
    await expect(authorizeDoorAccess(f.userId, f.doorId)).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
    });
  });
});
