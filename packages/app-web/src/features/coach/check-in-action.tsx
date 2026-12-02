import {
  buildCoachContext,
  COACH_CHECKIN_DAYS,
  COACH_MODULES,
  localToday,
  useRequestCoachCheckIn,
  type CoachContextSources,
} from '@evully/app-core';
import { Alert, Button } from '@evully/ui';
import { coachMessages as m } from './messages.pt-BR';

/**
 * "Fazer o check-in da semana" (README §21.6): every module of the last 7
 * days, read by fixed rules on the computer. No AI, key or network.
 */
export function CheckInAction({
  profileId,
  sources,
  onStarted,
}: {
  profileId: string;
  sources: CoachContextSources;
  onStarted: (id: string) => void;
}) {
  const checkIn = useRequestCoachCheckIn(profileId);
  const ask = () => {
    if (checkIn.isPending) return;
    const context = buildCoachContext(sources, COACH_MODULES, COACH_CHECKIN_DAYS, localToday());
    checkIn.mutate(
      { context },
      { onSuccess: (result) => result.ok && onStarted(result.conversation.id) },
    );
  };

  return (
    <section aria-labelledby="coach-check-in-title" className="flex flex-col gap-2">
      <h2 id="coach-check-in-title" className="text-body font-medium">
        {m.checkInTitle}
      </h2>
      <p className="text-caption text-text-muted">{m.checkInHint}</p>
      <div>
        <Button busy={checkIn.isPending} onClick={ask}>
          {m.checkIn}
        </Button>
      </div>
      {(checkIn.isError || checkIn.data?.ok === false) && (
        <Alert tone="danger" title={m.checkInError} />
      )}
    </section>
  );
}
