import Link from 'next/link';

/** The full site comes in V2.3 (README §29.1); V2.0 has the legal pages only. */
export default function HomePage() {
  return (
    <>
      <h1 className="text-display font-semibold">Evully</h1>
      <p className="text-body">
        Acompanhe peso, medidas, alimentação, treinos, cardio, hábitos e sono, com seus dados no seu
        computador. A conta Evully é opcional e sincroniza seus perfis entre aparelhos.
      </p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
        <li>
          <Link href="/termos/" className="text-text underline">
            Termos de uso
          </Link>
        </li>
        <li>
          <Link href="/privacidade/" className="text-text underline">
            Política de privacidade
          </Link>
        </li>
      </ul>
    </>
  );
}
