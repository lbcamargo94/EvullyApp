import {
  buildCoachContext,
  COACH_QUESTION_DAYS,
  COACH_QUESTION_IDS,
  COACH_QUESTIONS,
  localToday,
  useAskCoachQuestion,
  type CoachContextSources,
  type CoachQuestionId,
} from '@evully/app-core';
import { Alert, Button } from '@evully/ui';
import { useState } from 'react';
import { coachMessages as m } from './messages.pt-BR';

/**
 * Ready-made questions (README §21.6), in place of the free chat: each one
 * reads its module over the last 30 days with fixed rules on the computer.
 */
export function QuestionActions({
  profileId,
  sources,
  onStarted,
}: {
  profileId: string;
  sources: CoachContextSources;
  onStarted: (id: string) => void;
}) {
  const ask = useAskCoachQuestion(profileId);
  const [asking, setAsking] = useState<CoachQuestionId | null>(null);
  const run = (question: CoachQuestionId) => {
    if (ask.isPending) return;
    setAsking(question);
    const { module } = COACH_QUESTIONS[question];
    const context = buildCoachContext(sources, [module], COACH_QUESTION_DAYS, localToday());
    ask.mutate(
      { question, context },
      { onSuccess: (result) => result.ok && onStarted(result.conversation.id) },
    );
  };

  return (
    <section aria-labelledby="coach-questions-title" className="flex flex-col gap-2">
      <h2 id="coach-questions-title" className="text-body font-medium">
        {m.questionsTitle}
      </h2>
      <p className="text-caption text-text-muted">{m.questionsHint}</p>
      <div className="flex flex-wrap gap-2">
        {COACH_QUESTION_IDS.map((id) => (
          <Button
            key={id}
            variant="secondary"
            busy={ask.isPending && asking === id}
            onClick={() => run(id)}
          >
            {COACH_QUESTIONS[id].text}
          </Button>
        ))}
      </div>
      {(ask.isError || ask.data?.ok === false) && <Alert tone="danger" title={m.questionError} />}
    </section>
  );
}
