import { LEGAL_DRAFT, LEGAL_DRAFT_NOTICE, legalVersionLabel, type LegalText } from '@evully/legal';

/** A legal text from `@evully/legal`, the same one the apps show. */
export function LegalPage({ text }: { text: LegalText }) {
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-display font-semibold">{text.title}</h1>
        <p className="text-caption text-text-muted">Versão de {legalVersionLabel(text.version)}</p>
        {LEGAL_DRAFT && (
          <p
            role="note"
            className="rounded-md border border-caution bg-caution-soft p-3 text-body text-text"
          >
            {LEGAL_DRAFT_NOTICE}
          </p>
        )}
        <p className="text-body">{text.summary}</p>
      </header>
      {text.sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h2 className="text-heading font-semibold">{section.title}</h2>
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
    </article>
  );
}
