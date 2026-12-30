import { randomBytes } from 'node:crypto';
import { config } from '../../config';
import { newId, nowIso } from '../../db/memoryStore';
import { getStore } from '../../db/store';
import type { VoltNode } from '../../db/types';
import type { AccessProvider, UnlockDoorInput, UnlockDoorResult } from './AccessProvider';

export class VoltNodeProviderError extends Error {
  code: 'OFFLINE' | 'DENIED' | 'TIMEOUT';
  constructor(code: 'OFFLINE' | 'DENIED' | 'TIMEOUT', message?: string) {
    super(message ?? code);
    this.name = 'VoltNodeProviderError';
    this.code = code;
  }
}

export interface VoltNodeProviderOptions {
  heartbeatFreshMs?: number;
  commandTtlMs?: number;
  ackWaitMs?: number;
  ackPollMs?: number;
}

export function isNodeOnline(node: VoltNode, heartbeatFreshMs: number, now = Date.now()): boolean {
  if (node.status !== 'ACTIVE' || !node.lastSeenAt) return false;
  return now - new Date(node.lastSeenAt).getTime() <= heartbeatFreshMs;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Path A provider: Volt owns the reader + inside controller; the controller
 * pulses an isolated relay wired to a listed fail-secure electric strike.
 * Unlocks are short-lived commands the device claims over its authenticated
 * poll channel and acks with the command nonce. Nothing here can unlock a
 * door whose node is disabled or whose heartbeat is stale.
 */
export class VoltNodeProvider implements AccessProvider {
  private heartbeatFreshMs: number;
  private commandTtlMs: number;
  private ackWaitMs: number;
  private ackPollMs: number;

  constructor(options: VoltNodeProviderOptions = {}) {
    this.heartbeatFreshMs = options.heartbeatFreshMs ?? config.voltNodeHeartbeatFreshMs;
    this.commandTtlMs = options.commandTtlMs ?? config.voltNodeCommandTtlMs;
    this.ackWaitMs = options.ackWaitMs ?? config.voltNodeAckWaitMs;
    this.ackPollMs = options.ackPollMs ?? config.voltNodeAckPollMs;
  }

  async getDoorStatus(providerDoorId: string): Promise<'ONLINE' | 'OFFLINE' | 'UNKNOWN'> {
    const node = await getStore().getVoltNode(providerDoorId);
    if (!node) return 'OFFLINE'; // unknown node fails closed, never UNKNOWN-open
    return isNodeOnline(node, this.heartbeatFreshMs) ? 'ONLINE' : 'OFFLINE';
  }

  async unlockDoor(input: UnlockDoorInput): Promise<UnlockDoorResult> {
    const store = getStore();
    const node = await store.getVoltNode(input.providerDoorId);
    if (!node || !isNodeOnline(node, this.heartbeatFreshMs)) {
      throw new VoltNodeProviderError('OFFLINE', 'Volt Node is offline or disabled');
    }

    const issuedAt = nowIso();
    const command = {
      id: newId('cmd'),
      deviceId: node.id,
      doorId: node.doorId,
      userId: input.userId,
      nonce: randomBytes(16).toString('base64url'),
      issuedAt,
      expiresAt: new Date(Date.now() + this.commandTtlMs).toISOString(),
      status: 'PENDING' as const,
      deliveredAt: null,
      ackedAt: null,
      ackResult: null,
    };
    await store.createUnlockCommand(command);

    const deadline = Date.now() + this.ackWaitMs;
    for (;;) {
      const current = await store.getUnlockCommand(command.id);
      if (current?.status === 'ACKED') {
        return { success: true, providerEventId: command.id };
      }
      if (current?.status === 'FAILED') {
        throw new VoltNodeProviderError('DENIED', 'Volt Node reported unlock failure');
      }
      if (current?.status === 'EXPIRED') {
        throw new VoltNodeProviderError('TIMEOUT', 'Unlock command expired before ack');
      }
      if (Date.now() >= deadline) break;
      await sleep(Math.min(this.ackPollMs, Math.max(1, deadline - Date.now())));
    }

    // No ack in time: expire the command so it can never be delivered late.
    // (If the device already claimed it and is mid-pulse, the ack route will
    // reject the late ack; the strike relocks on its own timer regardless.)
    const current = await store.getUnlockCommand(command.id);
    if (current && (current.status === 'PENDING' || current.status === 'DELIVERED')) {
      await store.updateUnlockCommand(command.id, { status: 'EXPIRED' });
    } else if (current?.status === 'ACKED') {
      return { success: true, providerEventId: command.id };
    }
    throw new VoltNodeProviderError('TIMEOUT', 'Volt Node did not ack the unlock command');
  }
}
