import { TERMS_OF_USE } from '@evully/legal';
import type { Metadata } from 'next';
import { LegalPage } from '../../components/legal-page';

export const metadata: Metadata = { title: TERMS_OF_USE.title };

export default function TermsPage() {
  return <LegalPage text={TERMS_OF_USE} />;
}
