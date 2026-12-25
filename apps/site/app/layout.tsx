import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Evully', template: '%s · Evully' },
  description:
    'Evully: acompanhe peso, medidas, alimentação, treinos, hábitos e sono, com seus dados no seu computador.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <div className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-8">
          <header>
            <Link href="/" className="text-heading font-semibold text-text">
              Evully
            </Link>
          </header>
          <main className="flex flex-col gap-6">{children}</main>
          <footer className="mt-auto flex flex-wrap gap-4 border-t border-border pt-4 text-caption text-text-muted">
            <Link href="/termos/" className="underline">
              Termos de uso
            </Link>
            <Link href="/privacidade/" className="underline">
              Política de privacidade
            </Link>
          </footer>
        </div>
      </body>
    </html>
  );
}
