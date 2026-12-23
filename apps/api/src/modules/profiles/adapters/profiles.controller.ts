import { Body, Controller, Get, Inject, Param, Put, UseGuards } from '@nestjs/common';
import {
  type AccountProfile,
  connectProfileInputSchema,
  registerDeviceInputSchema,
  type Device,
  type ProfileConnection,
} from '@evully/contracts';
import type { Actor } from '../../../common/actor';
import { idSchema, parseInput } from '../../../common/validation';
import { CurrentActor, SessionGuard } from '../../auth/adapters/session.guard';
import { ConnectProfile, ListProfiles, RegisterDevice } from '../application/connect-profile';

@Controller('v1')
@UseGuards(SessionGuard)
export class ProfilesController {
  constructor(
    @Inject(RegisterDevice) private readonly registerDevice: RegisterDevice,
    @Inject(ConnectProfile) private readonly connectProfile: ConnectProfile,
    @Inject(ListProfiles) private readonly listProfiles: ListProfiles,
  ) {}

  @Put('devices/:id')
  device(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<Device> {
    return this.registerDevice.execute(
      actor,
      parseInput(idSchema, id),
      parseInput(registerDeviceInputSchema, body),
    );
  }

  @Put('profiles/:id/connection')
  connect(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ProfileConnection> {
    return this.connectProfile.execute(
      actor,
      parseInput(idSchema, id),
      parseInput(connectProfileInputSchema, body),
    );
  }

  @Get('profiles')
  profiles(@CurrentActor() actor: Actor): Promise<AccountProfile[]> {
    return this.listProfiles.execute(actor);
  }
}
