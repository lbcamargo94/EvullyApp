import { errorCode, useAcceptTerms } from '@evully/app-core';
import {
  LEGAL_DRAFT,
  LEGAL_DRAFT_NOTICE,
  legalVersionLabel,
  PRIVACY_POLICY,
  TERMS_OF_USE,
  type LegalText,
} from '@evully/legal';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@evully/ui';
import { useEffect, useRef, useState } from 'react';
import { accountMessages as m } from './messages.pt-BR';

/** A terms text, read inside the app: works offline, same text as the site. */
function LegalDialog({ text, onClose }: { text: LegalText; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogTitle>{text.title}</DialogTitle>
        <DialogDescription>{m.legalVersion(legalVersionLabel(text.version))}</DialogDescription>
        {LEGAL_DRAFT && <Alert tone="caution" title={LEGAL_DRAFT_NOTICE} />}
        <p className="text-body">{text.summary}</p>
        {text.sections.map((section) => (
          <section key={section.title} className="flex flex-col gap-2">
            <h3 className="text-body font-semibold">{section.title}</h3>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="text-body">
                {paragraph}
              </p>
            ))}
            {section.items && (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <div className="flex justify-end">
          <Button type="button" onClick={onClose}>
            {m.close}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The consent checkbox (LGPD art. 8 and 11): never checked by default, and
 * the texts open in the app before accepting.
 */
export function TermsAgreement({
  id,
  checked,
  onChange,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const [reading, setReading] = useState<LegalText | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-2">
        <Checkbox
          id={id}
          className="mt-0.5"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <label htmlFor={id} className="text-body">
          {m.termsAgree}
        </label>
      </div>
      <p className="flex flex-wrap items-center gap-x-1 pl-7 text-caption text-text-muted">
        {m.termsRead}
        <Button type="button" variant="ghost" onClick={() => setReading(TERMS_OF_USE)}>
          {m.termsOfUse}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setReading(PRIVACY_POLICY)}>
          {m.privacyPolicy}
        </Button>
      </p>
      {reading && <LegalDialog text={reading} onClose={() => setReading(null)} />}
    </div>
  );
}

/**
 * The account has not accepted the terms in force: after Google sign-in, or
 * when a new version comes out. `acceptedAtSignUp` sends the acceptance given
 * on the sign-up form of this same visit, once.
 */
export function ConsentPending({
  profileId,
  acceptedAtSignUp,
}: {
  profileId: string;
  acceptedAtSignUp: boolean;
}) {
  const accept = useAcceptTerms(profileId);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(false);
  const { mutate } = accept;

  useEffect(() => {
    if (!acceptedAtSignUp || sent.current) return;
    sent.current = true;
    mutate();
  }, [acceptedAtSignUp, mutate]);

  const submit = () => {
    if (!checked) return setError(m.consentRequired);
    setError(null);
    accept.mutate();
  };
  const failure = accept.isError
    ? (m.errors[errorCode(accept.error) ?? ''] ?? m.genericError)
    : error;

  return (
    <Alert tone="caution" title={m.consentTitle}>
      <div className="flex flex-col gap-3">
        <p>{m.consentBody}</p>
        <TermsAgreement id={`consent-${profileId}`} checked={checked} onChange={setChecked} />
        {failure && (
          <p role="alert" className="text-body text-danger">
            {failure}
          </p>
        )}
        <div>
          <Button type="button" busy={accept.isPending} onClick={submit}>
            {accept.isPending ? m.acceptingTerms : m.acceptTerms}
          </Button>
        </div>
      </div>
    </Alert>
  );
}
