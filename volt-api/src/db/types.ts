export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
export type MembershipStatus = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE' | 'EXPIRED' | 'CANCELLED';
export type GymStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type LocationStatus = 'ACTIVE' | 'INACTIVE';
export type DoorStatus = 'ONLINE' | 'OFFLINE' | 'UNKNOWN' | 'DISABLED' | 'MAINTENANCE';
export type ProviderName = 'MOCK' | 'KISI' | 'VOLT_NODE';
export type AccessEventResult = 'GRANTED' | 'DENIED' | 'ERROR';

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  phone?: string | null;
  status: UserStatus;
  emailVerified: boolean;
  createdAt: string;
}

export interface Profile {
  id: string;
  userId: string;
  weeklyTargetH: number;
  goal: string;
  activities: string[];
  homeGymId: string | null;
  privacy: Record<string, unknown>;
  units: string;
  experience: string;
  notifications: Record<string, unknown>;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface ProfilePatch {
  weeklyTargetH?: number;
  goal?: string;
  activities?: string[];
  homeGymId?: string | null;
  privacy?: Record<string, unknown>;
  units?: string;
  experience?: string;
  notifications?: Record<string, unknown>;
  onboardingCompleted?: boolean;
}

export interface Gym {
  id: string;
  name: string;
  status: GymStatus;
  createdAt: string;
}

export interface GymLocation {
  id: string;
  gymId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  timezone: string;
  status: LocationStatus;
  createdAt: string;
}

export interface Membership {
  id: string;
  userId: string;
  gymId: string;
  locationIds: string[];
  status: MembershipStatus;
  membershipType: string;
  startsAt: string;
  expiresAt: string;
  accessLevel: string;
  createdAt: string;
}

export interface DoorAccessHours {
  start: string;
  end: string;
  days: number[];
}

export interface Door {
  id: string;
  locationId: string;
  gymId: string;
  name: string;
  provider: ProviderName;
  providerDoorId: string;
  enabled: boolean;
  requiresProximity: boolean;
  radiusMeters: number;
  status: DoorStatus;
  accessHours: DoorAccessHours | null;
  createdAt: string;
}

export interface AccessProviderConnection {
  id: string;
  gymId?: string | null;
  locationId?: string | null;
  provider: ProviderName;
  encryptedCredentials: string;
  status: string;
  createdAt: string;
}

export interface AccessEvent {
  id: string;
  userId: string;
  doorId: string;
  gymId: string;
  action: string;
  result: AccessEventResult;
  reason: string | null;
  provider: string;
  providerEventId: string | null;
  deviceId?: string | null;
  ip: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAt: string;
}

export interface AccessRule {
  id: string;
  doorId: string;
  gymId: string;
  locationId?: string | null;
  membershipType?: string | null;
  accessLevel?: string | null;
  accessHours: DoorAccessHours | null;
  requiresProximity: boolean;
  radiusMeters: number;
  enabled: boolean;
  createdAt: string;
}

export interface RefreshTokenRecord {
  hash: string;
  userId: string;
  expiresAt: number;
  revoked: boolean;
  createdAt: number;
}

// --- Volt Node (Path A: Volt reader + inside controller driving a listed
// electric strike; Volt does not manufacture the lock mechanism) ---

export type VoltNodeStatus = 'PENDING_ENROLLMENT' | 'ACTIVE' | 'DISABLED';
export type VoltNodeDoorState = 'OPEN' | 'CLOSED' | 'UNKNOWN';
export type UnlockCommandStatus = 'PENDING' | 'DELIVERED' | 'ACKED' | 'EXPIRED' | 'FAILED';

/**
 * One physical Volt Node controller. `id` doubles as the door's
 * `providerDoorId` when the door's provider is VOLT_NODE.
 * Only hashes of the pairing code and device secret are ever stored.
 */
export interface VoltNode {
  id: string;
  doorId: string;
  secretHash: string | null;
  pairingCodeHash: string | null;
  pairingCodeExpiresAt: string | null;
  status: VoltNodeStatus;
  lastSeenAt: string | null;
  firmwareVersion: string | null;
  doorState: VoltNodeDoorState;
  tamper: boolean;
  /** Latest credential-cache version the server has issued for this node. */
  credentialCacheVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface VoltUnlockCommand {
  id: string;
  deviceId: string;
  doorId: string;
  userId: string;
  /** Single-use replay guard; the device must echo it in the ack. */
  nonce: string;
  issuedAt: string;
  expiresAt: string;
  status: UnlockCommandStatus;
  deliveredAt: string | null;
  ackedAt: string | null;
  ackResult: string | null;
}

/** Device-reported event. Idempotent on (deviceId, seq). */
export interface VoltNodeEvent {
  id: string;
  deviceId: string;
  seq: number;
  type: string;
  payload: Record<string, unknown> | null;
  occurredAt: string | null;
  createdAt: string;
}
