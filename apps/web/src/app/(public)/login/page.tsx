import { redirect } from 'next/navigation';

import { LanguageSelect } from '@/components/i18n/language-select';
import { LoginForm } from '@/components/login-form';
import { getCurrentSession } from '@/server/auth/current-session';
import { getLanguageChoices, getTranslator } from '@/server/i18n/request-locale';

export const instant = false;

export default async function LoginPage() {
  if (await getCurrentSession()) {
    redirect('/');
  }
  const [{ languages, stored }, t] = await Promise.all([getLanguageChoices(), getTranslator()]);
  return (
    <main className="page">
      <h1 className="brand">OwnHealth</h1>
      <p className="tagline">{t('auth.tagline')}</p>
      <section className="card" aria-labelledby="sign-in-heading">
        <h2 id="sign-in-heading">{t('auth.heading')}</h2>
        <LoginForm />
      </section>
      <LanguageSelect languages={languages} initial={stored} />
    </main>
  );
}
