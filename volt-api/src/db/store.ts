import type {
  AccessEvent,
  AccessProviderConnection,
  Door,
  Gym,
  GymLocation,
  Membership,
  Profile,
  ProfilePatch,
  RefreshTokenRecord,
  User,
  VoltNode,
  VoltNodeEvent,
  VoltUnlockCommand,
} from './types';
import {
  accessEvents,
  doors,
  findDoorByProviderDoorId as findDoorByProviderDoorIdMem,
  findMembershipForGym as findMembershipForGymMem,
  gyms,
  listEventsForUser as listEventsForUserMem,
  locations,
  memberships,
  profiles,
  refreshTokens,
  seenKisiEventIds,
  users,
  usersByEmail,
  voltNodeEvents,
  voltNodes,
  voltUnlockCommands,
} from './memoryStore';

export interface Store {
  kind: 'memory' | 'prisma';
  reset(): Promise<void>;
  getUserById(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(u: User): Promise<void>;
  updateUser(id: string, patch: Partial<User>): Promise<User | undefined>;
  revokeAllRefreshForUser(userId: string): Promise<void>;
  getProfileByUserId(userId: string): Promise<Profile | undefined>;
  createProfile(p: Profile): Promise<void>;
  updateProfile(userId: string, patch: ProfilePatch): Promise<Profile | undefined>;
  getGym(id: string): Promise<Gym | undefined>;
  createGym(g: Gym): Promise<void>;
  getLocation(id: string): Promise<GymLocation | undefined>;
  listLocationsByGym(gymId: string): Promise<GymLocation[]>;
  createLocation(l: GymLocation): Promise<void>;
  getMembership(id: string): Promise<Membership | undefined>;
  listMembershipsByUser(userId: string): Promise<Membership[]>;
  findMembershipForGym(userId: string, gymId: string): Promise<Membership | undefined>;
  createMembership(m: Membership): Promise<void>;
  getDoor(id: string): Promise<Door | undefined>;
  listDoorsByLocation(locationId: string): Promise<Door[]>;
  findDoorByProviderDoorId(providerDoorId: string): Promise<Door | undefined>;
  createDoor(d: Door): Promise<void>;
  listEventsForUser(userId: string): Promise<AccessEvent[]>;
  createAccessEvent(e: AccessEvent): Promise<void>;
  getRefreshRecord(hash: string): Promise<RefreshTokenRecord | undefined>;
  saveRefreshRecord(rec: RefreshTokenRecord): Promise<void>;
  deleteRefreshRecord(hash: string): Promise<void>;
  hasRefreshRecord(hash: string): Promise<boolean>;
  hasSeenKisiEvent(id: string): Promise<boolean>;
  addSeenKisiEvent(id: string): Promise<void>;
  createProviderConnection(c: AccessProviderConnection): Promise<void>;
  listMembershipsByGym(gymId: string): Promise<Membership[]>;
  // Volt Node device plane
  createVoltNode(n: VoltNode): Promise<void>;
  getVoltNode(id: string): Promise<VoltNode | undefined>;
  getVoltNodeByDoorId(doorId: string): Promise<VoltNode | undefined>;
  updateVoltNode(id: string, patch: Partial<VoltNode>): Promise<VoltNode | undefined>;
  createUnlockCommand(c: VoltUnlockCommand): Promise<void>;
  getUnlockCommand(id: string): Promise<VoltUnlockCommand | undefined>;
  updateUnlockCommand(
    id: string,
    patch: Partial<VoltUnlockCommand>
  ): Promise<VoltUnlockCommand | undefined>;
  /**
   * Atomically claim the oldest unexpired PENDING command for a device
   * (marks it DELIVERED). Expired PENDING commands are marked EXPIRED and
   * are never delivered.
   */
  claimNextUnlockCommand(deviceId: string, nowIso: string): Promise<VoltUnlockCommand | undefined>;
  /** Insert a device event; returns false if (deviceId, seq) already exists. */
  createVoltNodeEvent(e: VoltNodeEvent): Promise<boolean>;
  listVoltNodeEvents(deviceId: string): Promise<VoltNodeEvent[]>;
}

class MemoryStore implements Store {
  kind = 'memory' as const;

  async reset(): Promise<void> {
    users.clear();
    usersByEmail.clear();
    profiles.clear();
    gyms.clear();
    locations.clear();
    memberships.clear();
    doors.clear();
    accessEvents.clear();
    refreshTokens.clear();
    seenKisiEventIds.clear();
    voltNodes.clear();
    voltUnlockCommands.clear();
    voltNodeEvents.clear();
    const { providerConnections, accessRules } = await import('./memoryStore');
    providerConnections.clear();
    accessRules.clear();
    const { resetAccountTokens } = await import('../auth/accountTokens');
    resetAccountTokens();
    const { resetSocial } = await import('../social/store');
    resetSocial();
  }

  async getUserById(id: string): Promise<User | undefined> {
    return users.get(id);
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const id = usersByEmail.get(email.toLowerCase());
    return id ? users.get(id) : undefined;
  }

  async createUser(u: User): Promise<void> {
    users.set(u.id, u);
    usersByEmail.set(u.email.toLowerCase(), u.id);
  }

  async updateUser(id: string, patch: Partial<User>): Promise<User | undefined> {
    const cur = users.get(id);
    if (!cur) return undefined;
    const next: User = { ...cur };
    if (patch.passwordHash !== undefined) next.passwordHash = patch.passwordHash;
    if (patch.emailVerified !== undefined) next.emailVerified = patch.emailVerified;
    if (patch.name !== undefined) next.name = patch.name;
    if (patch.phone !== undefined) next.phone = patch.phone;
    if (patch.status !== undefined) next.status = patch.status;
    users.set(id, next);
    return next;
  }

  async revokeAllRefreshForUser(userId: string): Promise<void> {
    for (const rec of refreshTokens.values()) {
      if (rec.userId === userId) rec.revoked = true;
    }
  }

  async getProfileByUserId(userId: string): Promise<Profile | undefined> {
    return profiles.get(userId);
  }

  async createProfile(p: Profile): Promise<void> {
    profiles.set(p.userId, p);
  }

  async updateProfile(userId: string, patch: ProfilePatch): Promise<Profile | undefined> {
    const cur = profiles.get(userId);
    if (!cur) return undefined;
    const { nowIso } = await import('./memoryStore');
    const next: Profile = { ...cur };
    if (patch.weeklyTargetH !== undefined) next.weeklyTargetH = patch.weeklyTargetH;
    if (patch.goal !== undefined) next.goal = patch.goal;
    if (patch.activities !== undefined) next.activities = patch.activities;
    if (patch.homeGymId !== undefined) next.homeGymId = patch.homeGymId;
    if (patch.privacy !== undefined) next.privacy = patch.privacy;
    if (patch.units !== undefined) next.units = patch.units;
    if (patch.experience !== undefined) next.experience = patch.experience;
    if (patch.notifications !== undefined) next.notifications = patch.notifications;
    if (patch.onboardingCompleted !== undefined) next.onboardingCompleted = patch.onboardingCompleted;
    next.updatedAt = nowIso();
    profiles.set(userId, next);
    return next;
  }

  async getGym(id: string): Promise<Gym | undefined> {
    return gyms.get(id);
  }

  async createGym(g: Gym): Promise<void> {
    gyms.set(g.id, g);
  }

  async getLocation(id: string): Promise<GymLocation | undefined> {
    return locations.get(id);
  }

  async listLocationsByGym(gymId: string): Promise<GymLocation[]> {
    return [...locations.values()].filter((l) => l.gymId === gymId);
  }

  async createLocation(l: GymLocation): Promise<void> {
    locations.set(l.id, l);
  }

  async getMembership(id: string): Promise<Membership | undefined> {
    return memberships.get(id);
  }

  async listMembershipsByUser(userId: string): Promise<Membership[]> {
    return [...memberships.values()].filter((m) => m.userId === userId);
  }

  async findMembershipForGym(userId: string, gymId: string): Promise<Membership | undefined> {
    return findMembershipForGymMem(userId, gymId);
  }

  async createMembership(m: Membership): Promise<void> {
    memberships.set(m.id, m);
  }

  async getDoor(id: string): Promise<Door | undefined> {
    return doors.get(id);
  }

  async listDoorsByLocation(locationId: string): Promise<Door[]> {
    return [...doors.values()].filter((d) => d.locationId === locationId);
  }

  async findDoorByProviderDoorId(providerDoorId: string): Promise<Door | undefined> {
    return findDoorByProviderDoorIdMem(providerDoorId);
  }

  async createDoor(d: Door): Promise<void> {
    doors.set(d.id, d);
  }

  async listEventsForUser(userId: string): Promise<AccessEvent[]> {
    return listEventsForUserMem(userId);
  }

  async createAccessEvent(e: AccessEvent): Promise<void> {
    accessEvents.set(e.id, e);
  }

  async getRefreshRecord(hash: string): Promise<RefreshTokenRecord | undefined> {
    return refreshTokens.get(hash);
  }

  async saveRefreshRecord(rec: RefreshTokenRecord): Promise<void> {
    refreshTokens.set(rec.hash, rec);
  }

  async deleteRefreshRecord(hash: string): Promise<void> {
    refreshTokens.delete(hash);
  }

  async hasRefreshRecord(hash: string): Promise<boolean> {
    return refreshTokens.has(hash);
  }

  async hasSeenKisiEvent(id: string): Promise<boolean> {
    return seenKisiEventIds.has(id);
  }

  async addSeenKisiEvent(id: string): Promise<void> {
    seenKisiEventIds.add(id);
  }

  async createProviderConnection(c: AccessProviderConnection): Promise<void> {
    const { providerConnections } = await import('./memoryStore');
    providerConnections.set(c.id, c);
  }

  async listMembershipsByGym(gymId: string): Promise<Membership[]> {
    return [...memberships.values()].filter((m) => m.gymId === gymId);
  }

  async createVoltNode(n: VoltNode): Promise<void> {
    voltNodes.set(n.id, n);
  }

  async getVoltNode(id: string): Promise<VoltNode | undefined> {
    return voltNodes.get(id);
  }

  async getVoltNodeByDoorId(doorId: string): Promise<VoltNode | undefined> {
    for (const n of voltNodes.values()) {
      if (n.doorId === doorId) return n;
    }
    return undefined;
  }

  async updateVoltNode(id: string, patch: Partial<VoltNode>): Promise<VoltNode | undefined> {
    const cur = voltNodes.get(id);
    if (!cur) return undefined;
    const next: VoltNode = { ...cur, ...patch, id: cur.id };
    voltNodes.set(id, next);
    return next;
  }

  async createUnlockCommand(c: VoltUnlockCommand): Promise<void> {
    voltUnlockCommands.set(c.id, c);
  }

  async getUnlockCommand(id: string): Promise<VoltUnlockCommand | undefined> {
    return voltUnlockCommands.get(id);
  }

  async updateUnlockCommand(
    id: string,
    patch: Partial<VoltUnlockCommand>
  ): Promise<VoltUnlockCommand | undefined> {
    const cur = voltUnlockCommands.get(id);
    if (!cur) return undefined;
    const next: VoltUnlockCommand = { ...cur, ...patch, id: cur.id };
    voltUnlockCommands.set(id, next);
    return next;
  }

  async claimNextUnlockCommand(
    deviceId: string,
    nowIso: string
  ): Promise<VoltUnlockCommand | undefined> {
    const now = new Date(nowIso).getTime();
    const pending = [...voltUnlockCommands.values()]
      .filter((c) => c.deviceId === deviceId && c.status === 'PENDING')
      .sort((a, b) => (a.issuedAt < b.issuedAt ? -1 : 1));
    for (const c of pending) {
      if (new Date(c.expiresAt).getTime() <= now) {
        voltUnlockCommands.set(c.id, { ...c, status: 'EXPIRED' });
        continue;
      }
      const claimed: VoltUnlockCommand = { ...c, status: 'DELIVERED', deliveredAt: nowIso };
      voltUnlockCommands.set(c.id, claimed);
      return claimed;
    }
    return undefined;
  }

  async createVoltNodeEvent(e: VoltNodeEvent): Promise<boolean> {
    const key = `${e.deviceId}:${e.seq}`;
    if (voltNodeEvents.has(key)) return false;
    voltNodeEvents.set(key, e);
    return true;
  }

  async listVoltNodeEvents(deviceId: string): Promise<VoltNodeEvent[]> {
    return [...voltNodeEvents.values()]
      .filter((e) => e.deviceId === deviceId)
      .sort((a, b) => a.seq - b.seq);
  }
}

const memoryStore = new MemoryStore();

// Lazily loaded so `prisma`/`@prisma/client` are only required when DATABASE_URL is set.
let prismaStore: Store | null = null;

export function getStoreKind(): 'memory' | 'prisma' {
  return process.env.DATABASE_URL ? 'prisma' : 'memory';
}

export function getStore(): Store {
  if (getStoreKind() === 'prisma') {
    if (!prismaStore) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getPrismaStore } = require('./prismaStore') as { getPrismaStore: () => Store };
      prismaStore = getPrismaStore();
    }
    return prismaStore;
  }
  return memoryStore;
}

/** Test-only: drop the cached Prisma singleton so env changes take effect. */
export function __resetStoreCache(): void {
  prismaStore = null;
}
