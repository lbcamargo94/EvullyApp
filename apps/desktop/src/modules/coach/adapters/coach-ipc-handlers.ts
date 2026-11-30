import type { IpcHandlers } from '../../../shared/ipc-channels';
import {
  GetCoachSettings,
  GetCoachUsage,
  RemoveCoachKey,
  SaveCoachKey,
  SetCoachEnabled,
  SetCoachModel,
  TestCoachConnection,
  type CoachDeps,
} from '../application/manage-coach';

type CoachChannels =
  | 'coach:settings'
  | 'coach:set-enabled'
  | 'coach:save-key'
  | 'coach:remove-key'
  | 'coach:set-model'
  | 'coach:test-connection'
  | 'coach:usage';

export function coachIpcHandlers(deps: CoachDeps): Pick<IpcHandlers, CoachChannels> {
  return {
    'coach:settings': (input) => new GetCoachSettings(deps).execute(input),
    'coach:set-enabled': (input) => new SetCoachEnabled(deps).execute(input),
    'coach:save-key': (input) => new SaveCoachKey(deps).execute(input),
    'coach:remove-key': (input) => new RemoveCoachKey(deps).execute(input),
    'coach:set-model': (input) => new SetCoachModel(deps).execute(input),
    'coach:test-connection': (input) => new TestCoachConnection(deps).execute(input),
    'coach:usage': (input) => new GetCoachUsage(deps).execute(input),
  };
}
