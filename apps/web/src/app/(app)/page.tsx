import { requireSession } from '@/server/auth/current-session';

export const instant = false;

export default async function LandingPage() {
  const session = await requireSession();
  return (
    <main>
      <section className="card" aria-labelledby="welcome-heading">
        <h2 id="welcome-heading">Welcome, {session.user.name}</h2>
        <p>
          You are signed in. This is the foundation of OwnHealth: accounts, sessions and the
          deployment are in place.
        </p>
        <p className="muted">
          Diary features (trackers, entries, charts, reports and the Android app) are not
          implemented yet.
        </p>
      </section>
    </main>
  );
}
