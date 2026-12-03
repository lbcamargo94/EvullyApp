import type { IpcHandlers } from '../../../shared/ipc-channels';
import { AskCoachQuestion, RequestCoachCheckIn } from '../application/local-coach';
import { ProposeLocalTarget, ProposeLocalWorkout } from '../application/local-proposals';
import {
  AddConsultQuestion,
  ExportCoachReport,
  ListConsultQuestions,
  RemoveConsultQuestion,
} from '../application/report';
import {
  DeleteCoachConversation,
  GetCoachConversation,
  ListCoachConversations,
  RequestCoachSummary,
  SendCoachMessage,
} from '../application/chat-coach';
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
import {
  DecideCoachProposal,
  ListCoachProposals,
  RequestCoachProposal,
} from '../application/propose-coach';
import {
  DecideCoachWorkoutProposal,
  ListCoachWorkoutProposals,
  RequestCoachWorkoutProposal,
} from '../application/propose-workout';

type CoachChannels =
  | 'coach:settings'
  | 'coach:set-enabled'
  | 'coach:save-key'
  | 'coach:remove-key'
  | 'coach:set-model'
  | 'coach:test-connection'
  | 'coach:usage'
  | 'coach:send'
  | 'coach:conversations'
  | 'coach:conversation'
  | 'coach:delete-conversation'
  | 'coach:summary'
  | 'coach:check-in'
  | 'coach:ask-local'
  | 'coach:propose-local-target'
  | 'coach:propose-local-workout'
  | 'coach:export-report'
  | 'coach:consult-questions'
  | 'coach:add-consult-question'
  | 'coach:remove-consult-question'
  | 'coach:propose-target'
  | 'coach:proposals'
  | 'coach:decide'
  | 'coach:propose-workout'
  | 'coach:workout-proposals'
  | 'coach:decide-workout';

export function coachIpcHandlers(deps: CoachDeps): Pick<IpcHandlers, CoachChannels> {
  return {
    'coach:settings': (input) => new GetCoachSettings(deps).execute(input),
    'coach:set-enabled': (input) => new SetCoachEnabled(deps).execute(input),
    'coach:save-key': (input) => new SaveCoachKey(deps).execute(input),
    'coach:remove-key': (input) => new RemoveCoachKey(deps).execute(input),
    'coach:set-model': (input) => new SetCoachModel(deps).execute(input),
    'coach:test-connection': (input) => new TestCoachConnection(deps).execute(input),
    'coach:usage': (input) => new GetCoachUsage(deps).execute(input),
    'coach:send': (input) => new SendCoachMessage(deps).execute(input),
    'coach:summary': (input) => new RequestCoachSummary(deps).execute(input),
    'coach:check-in': (input) => new RequestCoachCheckIn(deps).execute(input),
    'coach:ask-local': (input) => new AskCoachQuestion(deps).execute(input),
    'coach:propose-local-target': (input) => new ProposeLocalTarget(deps).execute(input),
    'coach:propose-local-workout': (input) => new ProposeLocalWorkout(deps).execute(input),
    'coach:export-report': (input) => new ExportCoachReport(deps).execute(input),
    'coach:consult-questions': (input) => new ListConsultQuestions(deps).execute(input),
    'coach:add-consult-question': (input) => new AddConsultQuestion(deps).execute(input),
    'coach:remove-consult-question': (input) => new RemoveConsultQuestion(deps).execute(input),
    'coach:propose-target': (input) => new RequestCoachProposal(deps).execute(input),
    'coach:proposals': (input) => new ListCoachProposals(deps).execute(input),
    'coach:decide': (input) => new DecideCoachProposal(deps).execute(input),
    'coach:propose-workout': (input) => new RequestCoachWorkoutProposal(deps).execute(input),
    'coach:workout-proposals': (input) => new ListCoachWorkoutProposals(deps).execute(input),
    'coach:decide-workout': (input) => new DecideCoachWorkoutProposal(deps).execute(input),
    'coach:conversations': (input) => new ListCoachConversations(deps).execute(input),
    'coach:conversation': (input) => new GetCoachConversation(deps).execute(input),
    'coach:delete-conversation': (input) => new DeleteCoachConversation(deps).execute(input),
  };
}
