import type {
  AccountProfile,
  ConnectProfileInput,
  Device,
  ProfileConnection,
  RegisterDeviceInput,
} from '@evully/contracts';
import { ConflictError, NotFoundError } from '@evully/domain';
import type { Actor } from '../../../common/actor';
import type { Clock } from '../../../common/ports';
import type { HouseholdRepository } from '../../accounts/ports/household-repository';
import type {
  DeviceRepository,
  ProfileRepository,
  ServerProfile,
} from '../ports/profile-repository';

function connectionOf(profile: ServerProfile): ProfileConnection {
  return {
    profileId: profile.id,
    householdId: profile.householdId,
    connectedAt: profile.createdAt,
  };
}

/** Registers an installation of the account (BACKEND.md §4.1, "Dispositivo"). */
export class RegisterDevice {
  constructor(
    private readonly devices: DeviceRepository,
    private readonly clock: Clock,
  ) {}

  async execute(actor: Actor, id: string, input: RegisterDeviceInput): Promise<Device> {
    const device = await this.devices.register({
      id,
      userId: actor.id,
      platform: input.platform,
      name: input.name,
      now: this.clock.nowIso(),
    });
    if (!device) throw new ConflictError('device.taken', 'Device belongs to another account');
    return device;
  }
}

/**
 * Connects a local profile to the account (BACKEND.md §7.2): the profile
 * keeps its id and joins one of the account's households, with the account as
 * owner. Connecting again is a no-op; a profile owned by another account is a
 * conflict.
 */
export class ConnectProfile {
  constructor(
    private readonly profiles: ProfileRepository,
    private readonly households: HouseholdRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    actor: Actor,
    profileId: string,
    input: ConnectProfileInput,
  ): Promise<ProfileConnection> {
    const memberships = await this.households.listForUser(actor.id);
    if (!memberships.some((household) => household.id === input.householdId)) {
      throw new NotFoundError('household.not_found', 'Household not found');
    }
    const existing = await this.profiles.find(profileId);
    if (existing) return this.ownedBy(actor, existing);
    const created = await this.profiles.create({
      id: profileId,
      householdId: input.householdId,
      ownerUserId: actor.id,
      now: this.clock.nowIso(),
    });
    const profile = await this.profiles.find(profileId);
    if (!profile) throw new NotFoundError('profile.not_found', 'Profile not found');
    // Another request may have created it first.
    return created ? connectionOf(profile) : this.ownedBy(actor, profile);
  }

  private ownedBy(actor: Actor, profile: ServerProfile): ProfileConnection {
    if (profile.ownerUserId !== actor.id || profile.deletedAt !== null) {
      throw new ConflictError('profile.taken', 'Profile is connected to another account');
    }
    return connectionOf(profile);
  }
}

/** The account's own connected profiles; never another account's (BACKEND.md §4.2). */
export class ListProfiles {
  constructor(private readonly profiles: ProfileRepository) {}

  async execute(actor: Actor): Promise<AccountProfile[]> {
    const profiles = await this.profiles.listOwnedBy(actor.id);
    return profiles.map((profile) => ({ ...connectionOf(profile), name: profile.name }));
  }
}
