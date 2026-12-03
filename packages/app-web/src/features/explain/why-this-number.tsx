import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Icon,
  IconButton,
} from '@evully/ui';
import { CircleHelp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { explainMessages as m } from './messages.pt-BR';

export interface Figure {
  label: string;
  value: string;
}

/**
 * "Por que este número?" (README §21.6): a small button beside a number that
 * opens what it was made of: the rule, the records read and the period.
 */
export function WhyThisNumber({
  title,
  how,
  figures,
  children,
}: {
  title: string;
  how: string;
  figures: readonly Figure[];
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton label={`${m.open} ${title}`} onClick={() => setOpen(true)}>
        <Icon icon={CircleHelp} />
      </IconButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{how}</DialogDescription>
          {figures.length > 0 && (
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-body">
              {figures.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-text-muted">{f.label}</dt>
                  <dd className="text-right font-medium tabular-nums">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {children}
        </DialogContent>
      </Dialog>
    </>
  );
}
