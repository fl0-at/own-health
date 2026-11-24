import Link from 'next/link';

export const instant = false;

export default function NotFound() {
  return (
    <main className="page">
      <h1 className="brand">OwnHealth</h1>
      <section className="card" aria-labelledby="not-found-heading">
        <h2 id="not-found-heading">Page not found</h2>
        <p>
          <Link href="/" prefetch={false}>
            Go to the start page
          </Link>
        </p>
      </section>
    </main>
  );
}
