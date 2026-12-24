import { useDismissSyncNotice, useSyncNotices } from '@evully/app-core';
import { Alert, Button } from '@evully/ui';
import { accountMessages as m } from './messages.pt-BR';

/** `YYYY-MM-DD` as the person reads it, without crossing time zones. */
function localDate(date: string | null): string | null {
  if (!date) return null;
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * What sync decided on its own about a record (BACKEND.md §7.4): shown until
 * the person dismisses it on this computer.
 */
export function SyncNotices({ profileId, count }: { profileId: string; count: number }) {
  const { data: notices = [] } = useSyncNotices(profileId, count);
  const dismiss = useDismissSyncNotice(profileId);
  if (count === 0 || notices.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={m.noticesTitle}>
      <h3 className="text-body font-semibold">{m.noticesTitle}</h3>
      {notices.map((notice) => (
        <Alert
          key={notice.id}
          tone="info"
          title={m.noticeSubject(notice.table, localDate(notice.recordDate))}
        >
          <p>{m.noticeBody[notice.kind]}</p>
          <Button
            className="mt-2"
            type="button"
            variant="secondary"
            disabled={dismiss.isPending}
            onClick={() => dismiss.mutate(notice.id)}
          >
            {m.noticeDismiss}
          </Button>
        </Alert>
      ))}
    </section>
  );
}
