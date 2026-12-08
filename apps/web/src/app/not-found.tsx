import Link from 'next/link';

import { getTranslator } from '@/server/i18n/request-locale';

export const instant = false;

export default async function NotFound() {
  const t = await getTranslator();
  return (
    <main className="page">
      <h1 className="brand">OwnHealth</h1>
      <section className="card" aria-labelledby="not-found-heading">
        <h2 id="not-found-heading">{t('notFound.heading')}</h2>
        <p>
          <Link href="/" prefetch={false}>
            {t('notFound.home')}
          </Link>
        </p>
      </section>
    </main>
  );
}
