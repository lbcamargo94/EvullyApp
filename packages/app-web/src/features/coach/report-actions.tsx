import {
  buildCoachContext,
  COACH_MODULES,
  COACH_REPORT_DAYS,
  localToday,
  useAddConsultQuestion,
  useConsultQuestions,
  useExportCoachReport,
  useRemoveConsultQuestion,
  type CoachContextSources,
  type CoachModule,
} from '@evully/app-core';
import { CONSULT_QUESTION_MAX_LENGTH } from '@evully/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Field,
  Icon,
  IconButton,
  Input,
  SegmentedControl,
} from '@evully/ui';
import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { coachModuleLabels, reportMessages as m } from './messages.pt-BR';

type Days = (typeof COACH_REPORT_DAYS)[number];

/**
 * "Relatório para o profissional" (README §21.6): the period and the modules
 * the person chooses, exams only when marked, made as a PDF on the computer.
 */
export function ReportActions({
  profileId,
  sources,
}: {
  profileId: string;
  sources: CoachContextSources;
}) {
  const [days, setDays] = useState<Days>(30);
  const [modules, setModules] = useState<CoachModule[]>([...COACH_MODULES]);
  const [includeExams, setIncludeExams] = useState(false);
  const report = useExportCoachReport(profileId);
  const toggle = (module: CoachModule, on: boolean) =>
    setModules((list) => (on ? [...list, module] : list.filter((x) => x !== module)));
  const generate = () => {
    if (report.isPending || modules.length === 0) return;
    const ordered = COACH_MODULES.filter((x) => modules.includes(x));
    const context = buildCoachContext(sources, ordered, days, localToday());
    report.mutate({ includeExams, context });
  };

  return (
    <section
      aria-labelledby="coach-report-title"
      className="flex flex-col gap-3 border-t border-border pt-4"
    >
      <h2 id="coach-report-title" className="text-body font-medium">
        {m.title}
      </h2>
      <p className="text-caption text-text-muted">{m.hint}</p>
      <SegmentedControl
        label={m.period}
        options={COACH_REPORT_DAYS.map((d) => ({ value: String(d), label: m.days(d) }))}
        value={String(days)}
        onChange={(v) => setDays(Number(v) as Days)}
      />
      <div className="flex flex-wrap gap-x-5 gap-y-2" role="group" aria-label={m.modules}>
        {COACH_MODULES.map((module) => (
          <label key={module} className="flex min-h-11 items-center gap-2 text-body">
            <Checkbox
              checked={modules.includes(module)}
              onChange={(e) => toggle(module, e.target.checked)}
            />
            {coachModuleLabels[module]}
          </label>
        ))}
        <label className="flex min-h-11 items-center gap-2 text-body">
          <Checkbox checked={includeExams} onChange={(e) => setIncludeExams(e.target.checked)} />
          {m.exams}
        </label>
      </div>
      <ConsultQuestions profileId={profileId} />
      <div>
        <Button disabled={modules.length === 0} busy={report.isPending} onClick={generate}>
          {m.generate}
        </Button>
      </div>
      {report.data && <Alert tone="success" title={m.saved(report.data.fileName)} />}
      {report.isError && <Alert tone="danger" title={m.error} />}
    </section>
  );
}

/** "Perguntas para a consulta": printed on the report's opening page. */
function ConsultQuestions({ profileId }: { profileId: string }) {
  const { data: questions = [] } = useConsultQuestions(profileId);
  const add = useAddConsultQuestion(profileId);
  const remove = useRemoveConsultQuestion(profileId);
  const [text, setText] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (add.isPending || text.trim() === '') return;
    add.mutate(text, { onSuccess: () => setText('') });
  };

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-body font-medium">{m.questionsTitle}</h3>
      {questions.length === 0 ? (
        <p className="text-caption text-text-muted">{m.noQuestions}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {questions.map((q) => (
            <li key={q.id} className="flex items-center justify-between gap-2 text-body">
              <span className="min-w-0 break-words">{q.text}</span>
              <IconButton label={m.removeQuestion(q.text)} onClick={() => remove.mutate(q.id)}>
                <Icon icon={Trash2} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field id="coach-consult-question" label={m.newQuestion}>
            <Input
              id="coach-consult-question"
              value={text}
              maxLength={CONSULT_QUESTION_MAX_LENGTH}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
        </div>
        <Button type="submit" variant="secondary" busy={add.isPending}>
          {m.addQuestion}
        </Button>
      </form>
    </div>
  );
}
