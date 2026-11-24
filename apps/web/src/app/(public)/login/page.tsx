import { redirect } from 'next/navigation';

import { LoginForm } from '@/components/login-form';
import { getCurrentSession } from '@/server/auth/current-session';

export const instant = false;

export default async function LoginPage() {
  if (await getCurrentSession()) {
    redirect('/');
  }
  return (
    <main className="page">
      <h1 className="brand">OwnHealth</h1>
      <p className="tagline">Your health. Your data.</p>
      <section className="card" aria-labelledby="sign-in-heading">
        <h2 id="sign-in-heading">Sign in</h2>
        <LoginForm />
      </section>
    </main>
  );
}
