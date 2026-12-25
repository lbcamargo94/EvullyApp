import { LEGAL_VERSION } from '@evully/domain';
import { describe, expect, it } from 'vitest';
import { CONTROLLER, legalVersionLabel, PRIVACY_POLICY, TERMS_OF_USE } from '../src';

const TEXTS = [TERMS_OF_USE, PRIVACY_POLICY];

function wholeText(text: (typeof TEXTS)[number]): string {
  return [
    text.title,
    text.summary,
    ...text.sections.flatMap((s) => [s.title, ...s.paragraphs, ...(s.items ?? [])]),
  ].join('\n');
}

describe('legal texts', () => {
  it('carry the version in force', () => {
    for (const text of TEXTS) expect(text.version).toBe(LEGAL_VERSION);
  });

  it('name the controller and the privacy contact', () => {
    for (const text of TEXTS) {
      expect(wholeText(text)).toContain(CONTROLLER.name);
      expect(wholeText(text)).toContain(CONTROLLER.email);
    }
  });

  it('never publish a CPF, a CNPJ or a phone number', () => {
    for (const text of TEXTS) {
      expect(wholeText(text)).not.toMatch(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/);
      expect(wholeText(text)).not.toMatch(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/);
      expect(wholeText(text)).not.toMatch(/\(\d{2}\)\s?\d{4,5}-?\d{4}/);
    }
  });

  it('have no empty section', () => {
    for (const text of TEXTS) {
      for (const section of text.sections) {
        expect(section.paragraphs.length + (section.items?.length ?? 0)).toBeGreaterThan(0);
      }
    }
  });

  it('show the version as a date in Portuguese', () => {
    expect(legalVersionLabel('2026-12-24')).toBe('24 de dezembro de 2026');
    expect(legalVersionLabel('2027-03-01')).toBe('1 de março de 2027');
  });
});
