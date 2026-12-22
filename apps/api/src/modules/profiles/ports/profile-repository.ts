import type { DevicePlatform } from '@evully/contracts';

export interface ServerProfile {
  id: string;
  householdId: string;
  ownerUserId: string;
  /** ISO 8601 UTC. */
  createdAt: string;
  deletedAt: string | null;
  /** From the synced profile data; null until it arrives. */
  name: string | null;
}

export interface NewServerProfile {
  id: string;
  householdId: string;
  ownerUserId: string;
  /** ISO 8601 UTC. */
  now: string;
}

export interface ProfileRepository {
  find(id: string): Promise<ServerProfile | null>;
  /** Inserts the profile unless its id exists; returns whether it inserted. */
  create(profile: NewServerProfile): Promise<boolean>;
  /** Active profiles owned by one account, oldest first. */
  listOwnedBy(userId: string): Promise<ServerProfile[]>;
}

export interface StoredDevice {
  id: string;
  platform: DevicePlatform;
  name: string;
  /** ISO 8601 UTC. */
  lastSeenAt: string;
}

export interface DeviceRegistration {
  id: string;
  userId: string;
  platform: DevicePlatform;
  name: string;
  /** ISO 8601 UTC. */
  now: string;
}

export interface DeviceOwner {
  userId: string;
  revoked: boolean;
}

export interface DeviceRepository {
  find(id: string): Promise<DeviceOwner | null>;
  /**
   * Creates the device, or refreshes its name and last access when it already
   * belongs to the same account. Returns null when the id belongs to another
   * account.
   */
  register(device: DeviceRegistration): Promise<StoredDevice | null>;
}

export const PROFILE_REPOSITORY = Symbol('ProfileRepository');
export const DEVICE_REPOSITORY = Symbol('DeviceRepository');
