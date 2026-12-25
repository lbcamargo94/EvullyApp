import { PRIVACY_POLICY } from '@evully/legal';
import type { Metadata } from 'next';
import { LegalPage } from '../../components/legal-page';

export const metadata: Metadata = { title: PRIVACY_POLICY.title };

export default function PrivacyPage() {
  return <LegalPage text={PRIVACY_POLICY} />;
}
