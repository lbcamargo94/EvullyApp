import {
  coachContextSchema,
  type AddConsultQuestionInput,
  type ConsultQuestion,
  type ConsultQuestionIdInput,
  type ExportCoachReportInput,
  type ExportCoachReportResult,
} from '@evully/contracts';
import {
  buildCoachReport,
  COACH_REPORT_DAYS,
  coachReportFileName,
  NotFoundError,
  ValidationError,
} from '@evully/domain';
import { GetProfile } from '../../profiles/application/get-profile';
import type { CoachDeps } from './manage-coach';

/** Questions for the consultation (README §21.6), oldest first. */
export class ListConsultQuestions {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId }: { profileId: string }): Promise<ConsultQuestion[]> {
    await new GetProfile(this.deps.profiles).execute({ id: profileId });
    return this.deps.consultQuestions.list(profileId);
  }
}

export class AddConsultQuestion {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, text }: AddConsultQuestionInput): Promise<ConsultQuestion[]> {
    const { deps } = this;
    await new GetProfile(deps.profiles).execute({ id: profileId });
    await deps.consultQuestions.insert(profileId, {
      id: deps.ids.next(),
      text: text.trim(),
      createdAt: deps.clock.nowIso(),
    });
    return deps.consultQuestions.list(profileId);
  }
}

/** Removes a question from the list; it stays in the database as deleted. */
export class RemoveConsultQuestion {
  constructor(private readonly deps: CoachDeps) {}

  async execute({ profileId, id }: ConsultQuestionIdInput): Promise<ConsultQuestion[]> {
    const { deps } = this;
    await new GetProfile(deps.profiles).execute({ id: profileId });
    const removed = await deps.consultQuestions.softDelete(profileId, id, deps.clock.nowIso());
    if (!removed) throw new NotFoundError('coach.question_not_found', 'Question not found');
    return deps.consultQuestions.list(profileId);
  }
}

/**
 * "Gerar relatório em PDF" (README §21.6): the figures the person chose, the
 * questions and, only when marked, the latest exam's results outside the
 * range. Made and saved on the computer; nothing leaves it.
 */
export class ExportCoachReport {
  constructor(private readonly deps: CoachDeps) {}

  async execute(input: ExportCoachReportInput): Promise<ExportCoachReportResult> {
    const { deps } = this;
    const profile = await new GetProfile(deps.profiles).execute({ id: input.profileId });
    const context = coachContextSchema.parse(input.context);
    if (!(COACH_REPORT_DAYS as readonly number[]).includes(context.days)) {
      throw new ValidationError('coach.report_period', 'The report covers 30 or 60 days');
    }
    const [questions, exams] = await Promise.all([
      deps.consultQuestions.list(input.profileId),
      input.includeExams ? deps.healthExams.list(input.profileId) : Promise.resolve(null),
    ]);
    const today = deps.clock.today();
    const report = buildCoachReport({
      profileName: profile.name,
      today,
      context,
      exams,
      questions: questions.map((q) => q.text),
    });
    const fileName = await deps.reportFiles.savePdf(coachReportFileName(today), report);
    return fileName === null ? null : { fileName };
  }
}
